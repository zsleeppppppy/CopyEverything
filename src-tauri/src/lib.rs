pub mod clipboard;
pub mod commands;
#[cfg(target_os = "macos")]
mod mac_menu;
pub mod models;
pub mod paste;
pub mod storage;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

pub struct AppState {
    storage: Mutex<storage::Storage>,
    ignore_next_hash: Mutex<Option<clipboard::WriteGuard>>,
    target: Mutex<Option<isize>>,
    tray: TrayItems,
    self_test: bool,
    initialized: AtomicBool,
    shortcut_picker_open: AtomicBool,
}

/// Show only after the first history query and React commit, avoiding a blank
/// window at startup. The packaged self-test uses the very same IPC handshake.
#[tauri::command]
fn frontend_ready(app: AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    if state.initialized.swap(true, Ordering::AcqRel) {
        return Ok(());
    }
    if state.self_test {
        match check_settings(&app, &state) {
            Ok(()) => {
                println!("CopyEverything self-test passed: WebView, React, IPC, SQLite, shortcut preferences, language switching and native menus.");
                app.exit(0);
            }
            Err(e) => {
                eprintln!("Settings self-test failed: {e}");
                app.exit(1);
            }
        }
    } else {
        let settings = state.settings()?;
        if !settings.start_hidden || !commands::shortcut::active(&app, &settings.shortcut) {
            reveal(&app, false);
        }
    }
    Ok(())
}
// Only called from the packaged self-test with a disposable database, no
// registered shortcuts and no clipboard watcher. Exercise the real save path.
fn check_settings(app: &AppHandle, state: &AppState) -> Result<(), String> {
    use models::Language::*;
    #[cfg(target_os = "macos")]
    if commands::screenshot_target()?.is_none() {
        return Err("macOS screenshot destination unavailable".into());
    }
    let mut settings = state.settings()?;
    settings.shortcut = "CommandOrControl+Alt+Space".into();
    settings.keybindings.insert("next".into(), "F7".into());
    commands::shortcut::parse(&settings.shortcut)?;
    for language in [Simplified, Traditional, English] {
        settings.language = language;
        commands::save_settings(app.clone(), settings.clone(), None)?;
        let prefs = state.tray.prefs.text().map_err(|e| e.to_string())?;
        let stored = state.settings()?;
        if stored.shortcut != settings.shortcut || stored.keybindings != settings.keybindings {
            return Err("Shortcut settings lost during language switch".into());
        }
        if stored.language != language || prefs != tray_labels(&settings).prefs {
            return Err(format!("Settings or tray out of sync for {language:?}"));
        }
        #[cfg(target_os = "macos")]
        {
            let menu = app.menu().ok_or("Missing macOS menu")?;
            let window = menu
                .get(tauri::menu::WINDOW_SUBMENU_ID)
                .ok_or("Missing Window menu")?;
            let label = window
                .as_submenu()
                .ok_or("Invalid Window menu")?
                .text()
                .map_err(|e| e.to_string())?;
            let expected = match language {
                Simplified => "窗口",
                Traditional => "視窗",
                English => "Window",
            };
            if label != expected {
                return Err(format!("Window menu out of sync for {language:?}"));
            }
        }
    }
    Ok(())
}

impl AppState {
    fn db(&self) -> Result<MutexGuard<'_, storage::Storage>, String> {
        self.storage.lock().map_err(|e| e.to_string())
    }
    fn settings(&self) -> Result<models::AppSettings, String> {
        self.db()?.get_settings().map_err(|e| e.to_string())
    }
}

fn reveal(app: &AppHandle, toggle: bool) {
    if let Some(w) = app.get_webview_window("main") {
        if toggle && w.is_focused().unwrap_or(false) && w.is_visible().unwrap_or(false) {
            let _ = w.hide();
            return;
        }
        if let Some(state) = app.try_state::<AppState>() {
            if let Ok(mut target) = state.target.lock() {
                *target = clipboard::os::foreground().map(|(id, _)| id);
            }
        }
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit("copyeverything://reveal", ());
    }
}

#[derive(Debug, PartialEq, Eq)]
enum ShortcutAction {
    Reveal,
    Hide,
    Record,
}

fn shortcut_action(recording: bool, focused: bool, visible: bool) -> ShortcutAction {
    if !visible || !focused {
        ShortcutAction::Reveal
    } else if recording {
        ShortcutAction::Record
    } else {
        ShortcutAction::Hide
    }
}

fn global_shortcut_pressed(app: &AppHandle) {
    // Keep the OS registration live while recording. A background window must
    // still be reachable, even if it lost focus with the picker open.
    let recording = app
        .try_state::<AppState>()
        .is_some_and(|state| state.shortcut_picker_open.load(Ordering::Acquire));
    if let Some(window) = app.get_webview_window("main") {
        match shortcut_action(
            recording,
            window.is_focused().unwrap_or(false),
            window.is_visible().unwrap_or(false),
        ) {
            ShortcutAction::Record => {
                let _ = window.emit("copyeverything://shortcut-recorded", ());
            }
            ShortcutAction::Hide => {
                let _ = window.hide();
            }
            ShortcutAction::Reveal => reveal(app, false),
        }
    }
}

struct TrayItems {
    toggle: MenuItem<tauri::Wry>,
    pause: MenuItem<tauri::Wry>,
    prefs: MenuItem<tauri::Wry>,
    clear: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

struct TrayLabels {
    toggle: &'static str,
    pause: &'static str,
    prefs: &'static str,
    clear: &'static str,
    quit: &'static str,
}

fn tray_labels(settings: &models::AppSettings) -> TrayLabels {
    use models::Language::*;
    let paused = settings.paused;
    match settings.language {
        English => TrayLabels {
            toggle: "Toggle CopyEverything",
            pause: if paused {
                "Resume Recording"
            } else {
                "Pause Recording"
            },
            prefs: "Settings…",
            clear: "Clear Unpinned History…",
            quit: "Quit CopyEverything",
        },
        Simplified => TrayLabels {
            toggle: "显示或隐藏 CopyEverything",
            pause: if paused {
                "恢复记录"
            } else {
                "暂停记录"
            },
            prefs: "设置…",
            clear: "清除未置顶的历史记录…",
            quit: "退出 CopyEverything",
        },
        Traditional => TrayLabels {
            toggle: "顯示或隱藏 CopyEverything",
            pause: if paused {
                "繼續記錄"
            } else {
                "暫停記錄"
            },
            prefs: "設定…",
            clear: "清除未釘選的歷史記錄…",
            quit: "結束 CopyEverything",
        },
    }
}

impl TrayItems {
    fn update(&self, settings: &models::AppSettings) -> tauri::Result<()> {
        let labels = tray_labels(settings);
        self.toggle.set_text(labels.toggle)?;
        self.pause.set_text(labels.pause)?;
        self.prefs.set_text(labels.prefs)?;
        self.clear.set_text(labels.clear)?;
        self.quit.set_text(labels.quit)
    }
}

pub fn run() {
    let self_test = std::env::args_os().any(|arg| arg == "--self-test");
    let builder = tauri::Builder::default();
    let builder = if self_test {
        builder
    } else {
        builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            reveal(app, false)
        }))
    };
    let temp = self_test
        .then(tempfile::tempdir)
        .transpose()
        .expect("Could not open a temporary profile");
    let test_dir = temp.as_ref().map(|d| d.path().to_owned());
    builder
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state == ShortcutState::Pressed {
                        global_shortcut_pressed(app)
                    }
                })
                .build(),
        )
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if let Some(state) = window.try_state::<AppState>() {
                    state.shortcut_picker_open.store(false, Ordering::Release);
                }
                let _ = window.hide();
            }
        })
        .setup(move |app| {
            let dir = test_dir.unwrap_or(app.path().app_data_dir()?);
            std::fs::create_dir_all(&dir)?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700))?;
            }
            let db = storage::Storage::open(&dir)?;
            let settings = db.get_settings()?;
            #[cfg(target_os = "macos")]
            mac_menu::apply(app.handle(), settings.language)?;
            let labels = tray_labels(&settings);
            let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
            let tray = TrayItems {
                toggle: item("toggle", labels.toggle)?,
                pause: item("pause", labels.pause)?,
                prefs: item("settings", labels.prefs)?,
                clear: item("clear", labels.clear)?,
                quit: item("quit", labels.quit)?,
            };
            let menu = Menu::with_items(
                app,
                &[
                    &tray.toggle,
                    &tray.pause,
                    &tray.prefs,
                    &tray.clear,
                    &tray.quit,
                ],
            )?;
            app.manage(AppState {
                storage: Mutex::new(db),
                ignore_next_hash: Mutex::new(None),
                target: Mutex::new(None),
                tray,
                self_test,
                initialized: AtomicBool::new(false),
                shortcut_picker_open: AtomicBool::new(false),
            });
            TrayIconBuilder::with_id("copyeverything")
                .tooltip("CopyEverything")
                .menu(&menu)
                .icon(app.default_window_icon().ok_or("Missing app icon")?.clone())
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "toggle" => reveal(app, true),
                    "pause" => {
                        if let Ok(mut s) = app.state::<AppState>().settings() {
                            s.paused = !s.paused;
                            let _ = commands::save_settings(app.clone(), s, None);
                        }
                    }
                    "settings" | "clear" => {
                        reveal(app, false);
                        let _ = app.emit("copyeverything://preferences", e.id.as_ref());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;
            if !self_test {
                if let Ok(key) = commands::shortcut::parse(&settings.shortcut) {
                    let _ = app.global_shortcut().register(key);
                }
                clipboard::start_watcher(app.handle().clone());
            }
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(15));
                if !handle
                    .state::<AppState>()
                    .initialized
                    .load(Ordering::Acquire)
                {
                    if self_test {
                        eprintln!("WebView startup timed out");
                        handle.exit(1);
                    } else {
                        reveal(&handle, false);
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            frontend_ready,
            commands::list_clips,
            commands::get_clip,
            commands::paste_clip,
            commands::copy_clip,
            commands::copy_text,
            commands::copy_image,
            commands::save_image,
            commands::image_url,
            commands::toggle_pin_clip,
            commands::delete_clip,
            commands::list_canvas_boards,
            commands::get_canvas_board_state,
            commands::save_board,
            commands::delete_board,
            commands::get_settings,
            commands::screenshot_target,
            commands::save_settings,
            commands::stats,
            commands::clear_unpinned,
            commands::hide_window,
            commands::download,
            commands::export_backup,
            commands::shortcut_status,
            commands::set_shortcut_picker_open
        ])
        .build(tauri::generate_context!())
        .expect("Could not initialize CopyEverything")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } = _event
            {
                reveal(_app, false)
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use models::{AppSettings, Language};

    #[test]
    fn shortcut_picker_only_intercepts_while_focused_and_visible() {
        use ShortcutAction::*;
        assert_eq!(shortcut_action(true, true, true), Record);
        assert_eq!(shortcut_action(false, true, true), Hide);
        for recording in [true, false] {
            assert_eq!(shortcut_action(recording, true, false), Reveal);
            assert_eq!(shortcut_action(recording, false, true), Reveal);
            assert_eq!(shortcut_action(recording, false, false), Reveal);
        }
    }

    #[test]
    fn tray_controls_follow_saved_language_and_recording_state() {
        for (language, prefs, pause, resume) in [
            (
                Language::English,
                "Settings…",
                "Pause Recording",
                "Resume Recording",
            ),
            (Language::Simplified, "设置…", "暂停记录", "恢复记录"),
            (Language::Traditional, "設定…", "暫停記錄", "繼續記錄"),
        ] {
            let mut settings = AppSettings {
                language,
                ..Default::default()
            };
            assert_eq!(tray_labels(&settings).prefs, prefs);
            assert_eq!(tray_labels(&settings).pause, pause);
            settings.paused = true;
            assert_eq!(tray_labels(&settings).pause, resume);
        }
    }
}
