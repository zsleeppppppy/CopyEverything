//! The global binding is an OS resource. Update SQLite only once registration
//! succeeds, and restore the previously active binding if either step fails.
use super::{err, Cmd};
use crate::models::AppSettings;
use tauri_plugin_global_shortcut::{GlobalShortcut, GlobalShortcutExt, Modifiers, Shortcut};

const INVALID: &str = "Invalid global shortcut";
const MODIFIER: &str = "Choose at least one modifier.";
const CONFLICT: &str = "Shortcut unavailable. Try another combination.";
const UNAVAILABLE: &str = "Global shortcut unavailable. Choose another in Settings.";

pub(crate) fn parse(value: &str) -> Cmd<Shortcut> {
    // Tauri calls the Windows key Super. Keep Win/Meta preferences usable across upgrades.
    value
        .split('+')
        .map(|token| match token.trim().to_ascii_lowercase().as_str() {
            "win" | "windows" | "meta" => "Super",
            _ => token.trim(),
        })
        .collect::<Vec<_>>()
        .join("+")
        .parse()
        .map_err(|_| INVALID.into())
}

pub(crate) fn active(app: &tauri::AppHandle, shortcut: &str) -> bool {
    parse(shortcut).is_ok_and(|key| app.global_shortcut().is_registered(key))
}

pub(super) trait Registry {
    fn owns(&self, key: Shortcut) -> bool;
    fn install(&self, key: Shortcut) -> Cmd<()>;
    fn remove(&self, key: Shortcut) -> Cmd<()>;
}

impl Registry for GlobalShortcut<tauri::Wry> {
    fn owns(&self, key: Shortcut) -> bool {
        self.is_registered(key)
    }
    fn install(&self, key: Shortcut) -> Cmd<()> {
        self.register(key).map_err(err)
    }
    fn remove(&self, key: Shortcut) -> Cmd<()> {
        self.unregister(key).map_err(err)
    }
}

pub(super) fn commit(
    registry: &impl Registry,
    old: &AppSettings,
    new: &AppSettings,
    external_change: bool,
    persist: impl FnOnce() -> Cmd<()>,
) -> Cmd<()> {
    let previous = parse(&old.shortcut).ok();
    let next = match parse(&new.shortcut) {
        Ok(key) => key,
        // An unrecognized legacy binding must not block unrelated settings.
        Err(_) if old.shortcut == new.shortcut => return persist(),
        Err(e) => return Err(e),
    };
    let same = previous == Some(next);
    if !same
        && !next
            .mods
            .intersects(Modifiers::CONTROL | Modifiers::SUPER | Modifiers::ALT)
    {
        return Err(MODIFIER.into());
    }
    // CopyEverything sends this exact chord after restoring the paste target.
    // Registering it globally would intercept the app's own paste operation.
    if !same && next == parse("CommandOrControl+V")? {
        return Err(INVALID.into());
    }
    if registry.owns(next) {
        return if same {
            persist()
        } else {
            Err(CONFLICT.into())
        };
    }

    let prior = previous.filter(|&key| registry.owns(key));
    let restore = || -> Cmd<()> {
        if let Some(key) = prior {
            registry.install(key).map_err(|_| UNAVAILABLE.to_string())?;
        }
        Ok(())
    };
    if let Some(key) = prior {
        registry
            .remove(key)
            .map_err(|e| format!("{CONFLICT} ({e})"))?;
    }
    if let Err(error) = registry.install(next) {
        restore()?;
        if same {
            // A conflict at startup should be retried on save. If it persists,
            // keep unrelated changes (including the tray's recording toggle).
            let mut before = old.clone();
            before.shortcut.clone_from(&new.shortcut);
            if external_change
                || serde_json::to_value(&before).map_err(err)?
                    != serde_json::to_value(new).map_err(err)?
            {
                return persist();
            }
        }
        return Err(format!("{CONFLICT} ({error})"));
    }
    if let Err(error) = persist() {
        let cleanup = registry.remove(next);
        restore()?;
        cleanup.map_err(|_| UNAVAILABLE.to_string())?;
        return Err(error);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};

    #[derive(Default)]
    struct FakeRegistry {
        current: Cell<Option<Shortcut>>,
        taken: Vec<Shortcut>,
        changes: RefCell<Vec<(&'static str, Shortcut)>>,
    }
    impl FakeRegistry {
        fn with_current(key: Shortcut) -> Self {
            Self {
                current: Cell::new(Some(key)),
                ..Default::default()
            }
        }
    }
    impl Registry for FakeRegistry {
        fn owns(&self, key: Shortcut) -> bool {
            self.current.get() == Some(key)
        }
        fn install(&self, key: Shortcut) -> Cmd<()> {
            self.changes.borrow_mut().push(("install", key));
            assert!(
                self.current.get().is_none(),
                "old binding must be released first"
            );
            if self.taken.contains(&key) {
                return Err("in use".into());
            }
            self.current.set(Some(key));
            Ok(())
        }
        fn remove(&self, key: Shortcut) -> Cmd<()> {
            self.changes.borrow_mut().push(("remove", key));
            assert_eq!(self.current.take(), Some(key));
            Ok(())
        }
    }
    fn settings(key: &str) -> AppSettings {
        AppSettings {
            shortcut: key.into(),
            ..Default::default()
        }
    }

    #[test]
    fn virtual_keyboard_keys_are_supported_by_the_native_parser() {
        for key in [
            "Escape",
            "F1",
            "F12",
            "Delete",
            "Backquote",
            "0",
            "Minus",
            "Equal",
            "Backspace",
            "Tab",
            "Q",
            "BracketLeft",
            "BracketRight",
            "Backslash",
            "Semicolon",
            "Quote",
            "Enter",
            "Comma",
            "Period",
            "Slash",
            "Space",
            "ArrowLeft",
            "ArrowUp",
            "ArrowDown",
            "ArrowRight",
        ] {
            let value = format!("CommandOrControl+Alt+{key}");
            assert!(parse(&value).is_ok(), "Unsupported key {key}");
        }
    }

    #[test]
    fn aliases_share_one_registration_and_preserve_defaults() {
        let default = AppSettings::default();
        assert_eq!(default.shortcut, "CommandOrControl+Shift+V");
        let key = parse(&default.shortcut).unwrap();
        let registry = FakeRegistry::with_current(key);
        let local = if cfg!(target_os = "macos") {
            "Cmd"
        } else {
            "Ctrl"
        };
        for alias in ["Shift+CmdOrCtrl+KeyV", &format!(" {local} + shift + v ")] {
            let stored = Cell::new(false);
            commit(&registry, &default, &settings(alias), false, || {
                stored.set(true);
                Ok(())
            })
            .unwrap();
            assert!(stored.get());
            assert!(registry.changes.borrow().is_empty());
            assert!(registry.owns(key));
        }
        assert_eq!(parse("Win+P"), parse("Super+KeyP"));
        assert_eq!(parse("Option+K"), parse("Alt+KeyK"));
    }

    #[test]
    fn only_new_shortcuts_need_a_primary_modifier_and_one_main_key() {
        let old = AppSettings::default();
        let key = parse(&old.shortcut).unwrap();
        let registry = FakeRegistry::with_current(key);
        for (value, message) in [
            ("V", MODIFIER),
            ("Shift+V", MODIFIER),
            ("Shift+F1", MODIFIER),
            ("Ctrl+Shift", INVALID),
            ("Ctrl+", INVALID),
            ("Ctrl+V+C", INVALID),
            ("CommandOrControl+KeyV", INVALID),
            ("", INVALID),
        ] {
            assert_eq!(
                commit(&registry, &old, &settings(value), false, || panic!(
                    "must not persist"
                ))
                .unwrap_err(),
                message
            );
        }
        assert!(registry.changes.borrow().is_empty());
        for value in [
            "Control+F3",
            "Cmd+Shift+I",
            "Alt+Space",
            "Super+1",
            "Win+ArrowUp",
        ] {
            let registry = FakeRegistry::with_current(key);
            commit(&registry, &old, &settings(value), false, || Ok(())).unwrap();
            assert!(registry.owns(parse(value).unwrap()));
        }
        for legacy in ["Shift+Y", "unknown legacy binding"] {
            let old = settings(legacy);
            let mut new = old.clone();
            new.paused = true;
            commit(&FakeRegistry::default(), &old, &new, false, || Ok(())).unwrap();
        }
    }

    #[test]
    fn conflict_and_failed_database_write_restore_the_original_binding() {
        let old = AppSettings::default();
        let new = settings("Alt+Shift+J");
        let a = parse(&old.shortcut).unwrap();
        let b = parse(&new.shortcut).unwrap();
        let mut registry = FakeRegistry::with_current(a);
        registry.taken.push(b);
        let conflict =
            commit(&registry, &old, &new, false, || panic!("must not persist")).unwrap_err();
        assert!(conflict.starts_with(CONFLICT));
        assert!(registry.owns(a));
        assert_eq!(
            *registry.changes.borrow(),
            [("remove", a), ("install", b), ("install", a)]
        );
        registry.taken.clear();
        let error = commit(&registry, &old, &new, false, || Err("disk full".into())).unwrap_err();
        assert_eq!(error, "disk full");
        assert!(registry.owns(a));
        // If another process claims both keys during the rollback, surface the
        // unavailable status and allow the same saved key to be retried later.
        registry.taken = vec![a, b];
        assert_eq!(
            commit(&registry, &old, &new, false, || panic!()).unwrap_err(),
            UNAVAILABLE
        );
        assert!(registry.current.get().is_none());
        registry.taken.clear();
        commit(&registry, &old, &old, false, || Ok(())).unwrap();
        assert!(registry.owns(a));
    }

    #[test]
    fn unavailable_startup_binding_retries_without_blocking_unrelated_preferences() {
        let old = AppSettings::default();
        let key = parse(&old.shortcut).unwrap();
        let mut registry = FakeRegistry {
            taken: vec![key],
            ..Default::default()
        };
        let error = commit(&registry, &old, &old, false, || panic!()).unwrap_err();
        assert!(error.starts_with(CONFLICT));
        let mut paused = old.clone();
        paused.paused = true;
        let saved = Cell::new(false);
        commit(&registry, &old, &paused, false, || {
            saved.set(true);
            Ok(())
        })
        .unwrap();
        assert!(saved.get());
        assert!(registry.current.get().is_none());
        registry.taken.clear();
        commit(&registry, &paused, &paused, false, || Ok(())).unwrap();
        assert!(registry.owns(key));
        assert_eq!(*registry.changes.borrow(), [("install", key); 3]);
    }
}
