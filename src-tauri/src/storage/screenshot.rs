// The macOS screenshot destination is a user preference, not a CopyEverything
// preference. Only an explicit changed switch may write it. Never change the
// directory, screenshot format, shortcut bindings or any other global value.
use super::{Result, Storage, StorageError};
use crate::models::AppSettings;
use rusqlite::OptionalExtension;

const CLIPBOARD: &str = "clipboard";
const WRITE_ERROR: &str = "Cannot change the macOS screenshot destination.";
#[cfg(target_os = "macos")]
const READ_ERROR: &str = "Cannot read the macOS screenshot destination.";

trait Destination {
    fn read(&self) -> Result<Option<String>>;
    fn write(&self, target: Option<&str>) -> Result<()>;
}

#[cfg(target_os = "macos")]
struct SystemDestination<'a>(&'a str);

#[cfg(target_os = "macos")]
const SCREENSHOT: SystemDestination<'static> = SystemDestination("com.apple.screencapture");

#[cfg(target_os = "macos")]
impl Destination for SystemDestination<'_> {
    fn read(&self) -> Result<Option<String>> {
        use objc2_core_foundation::{
            CFPreferencesAppSynchronize, CFPreferencesCopyAppValue, CFString,
        };
        let domain = CFString::from_str(self.0);
        if !CFPreferencesAppSynchronize(&domain) {
            return Err(StorageError::Invalid(READ_ERROR));
        }
        CFPreferencesCopyAppValue(&CFString::from_str("target"), &domain)
            .map(|value| {
                value
                    .downcast_ref::<CFString>()
                    .map(ToString::to_string)
                    .ok_or(StorageError::Invalid(READ_ERROR))
            })
            .transpose()
    }

    fn write(&self, target: Option<&str>) -> Result<()> {
        use objc2_core_foundation::{
            CFPreferencesAppValueIsForced, CFPreferencesSetAppValue, CFString,
        };
        let domain = CFString::from_str(self.0);
        let key = CFString::from_str("target");
        if CFPreferencesAppValueIsForced(&key, &domain) {
            return Err(StorageError::Invalid(WRITE_ERROR));
        }
        let value = target.map(CFString::from_str);
        // SAFETY: the only values passed to this property-list API are a live
        // CFString, or None to restore an originally absent key.
        unsafe {
            CFPreferencesSetAppValue(&key, value.as_deref().map(AsRef::as_ref), &domain);
        }
        Ok(())
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn enabled() -> Result<bool> {
    Ok(SCREENSHOT.read()?.as_deref() == Some(CLIPBOARD))
}

impl Storage {
    #[cfg(target_os = "macos")]
    pub(crate) fn save_screenshot_target(
        &self,
        settings: &AppSettings,
        enabled: bool,
    ) -> Result<()> {
        self.save_with_destination(settings, enabled, &SCREENSHOT)
    }

    fn save_with_destination(
        &self,
        settings: &AppSettings,
        enabled: bool,
        prefs: &impl Destination,
    ) -> Result<()> {
        let original = prefs.read()?;
        if enabled == (original.as_deref() == Some(CLIPBOARD)) {
            return self.save_settings(settings);
        }

        let tx = self.conn.unchecked_transaction()?;
        self.save_settings(settings)?;
        let desired = if enabled {
            // JSON null is distinct from "no backup" (a clipboard destination
            // chosen outside CopyEverything). Restore the actual previous target.
            tx.execute(
                "INSERT OR REPLACE INTO app_settings(key,value) VALUES('screenshot_previous',?1)",
                [serde_json::to_string(&original)?],
            )?;
            Some(CLIPBOARD.to_string())
        } else {
            let previous: Option<String> = tx
                .query_row(
                    "SELECT value FROM app_settings WHERE key='screenshot_previous'",
                    [],
                    |row| row.get(0),
                )
                .optional()?;
            tx.execute(
                "DELETE FROM app_settings WHERE key='screenshot_previous'",
                [],
            )?;
            match previous {
                Some(json) => serde_json::from_str::<Option<String>>(&json)?,
                None => Some("file".to_string()),
            }
        };
        prefs.write(desired.as_deref())?;
        // Reading synchronizes Core Foundation with the preferences service.
        // If verification or the database commit fails, revert both stores.
        let verified = matches!(prefs.read(), Ok(ref current) if current == &desired);
        let result = if verified {
            tx.commit().map_err(StorageError::from)
        } else {
            Err(StorageError::Invalid(WRITE_ERROR))
        };
        if result.is_err() {
            prefs.write(original.as_deref())?;
            prefs.read()?;
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};

    #[cfg(target_os = "macos")]
    #[test]
    fn core_foundation_roundtrip_in_disposable_domain() {
        // Exercise the OS preference API without writing the real screenshot domain.
        let domain = format!("dev.copyeverything.test.{}", uuid::Uuid::new_v4());
        let prefs = SystemDestination(&domain);
        let tmp = tempfile::tempdir().unwrap();
        let db = Storage::open(tmp.path()).unwrap();
        let settings = AppSettings::default();
        assert_eq!(prefs.read().unwrap(), None);
        db.save_with_destination(&settings, true, &prefs).unwrap();
        assert_eq!(prefs.read().unwrap().as_deref(), Some(CLIPBOARD));
        db.save_with_destination(&settings, false, &prefs).unwrap();
        assert_eq!(prefs.read().unwrap(), None);
    }

    #[derive(Default)]
    struct Fake {
        value: RefCell<Option<String>>,
        reject: Cell<bool>,
        writes: Cell<usize>,
    }
    impl Destination for Fake {
        fn read(&self) -> Result<Option<String>> {
            Ok(self.value.borrow().clone())
        }
        fn write(&self, next: Option<&str>) -> Result<()> {
            self.writes.set(self.writes.get() + 1);
            if !self.reject.get() {
                self.value.replace(next.map(str::to_owned));
            }
            Ok(())
        }
    }

    #[test]
    fn restores_previous_destination_even_after_restart() {
        for start in [None, Some("file"), Some("preview"), Some("mail")] {
            let tmp = tempfile::tempdir().unwrap();
            let prefs = Fake::default();
            prefs.value.replace(start.map(str::to_owned));
            let settings = AppSettings::default();
            let db = Storage::open(tmp.path()).unwrap();
            db.save_with_destination(&settings, true, &prefs).unwrap();
            assert_eq!(prefs.read().unwrap().as_deref(), Some("clipboard"));
            db.save_with_destination(&settings, true, &prefs).unwrap();
            assert_eq!(prefs.writes.get(), 1);
            drop(db);
            let db = Storage::open(tmp.path()).unwrap();
            db.save_with_destination(&settings, false, &prefs).unwrap();
            assert_eq!(prefs.read().unwrap().as_deref(), start);
        }
    }

    #[test]
    fn failed_system_change_rolls_back_settings_and_recovery_record() {
        let tmp = tempfile::tempdir().unwrap();
        let prefs = Fake::default();
        prefs.reject.set(true);
        let settings = AppSettings {
            paused: true,
            ..Default::default()
        };
        let db = Storage::open(tmp.path()).unwrap();
        assert!(db.save_with_destination(&settings, true, &prefs).is_err());
        assert!(!db.get_settings().unwrap().paused);
        assert_eq!(prefs.read().unwrap(), None);
        prefs.reject.set(false);
        prefs.value.replace(Some("clipboard".to_string()));
        db.save_with_destination(&settings, false, &prefs).unwrap();
        assert_eq!(prefs.read().unwrap().as_deref(), Some("file"));
    }
}
