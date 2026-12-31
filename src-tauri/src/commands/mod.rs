mod file_image;
pub(crate) mod shortcut;

use crate::{
    clipboard,
    models::*,
    paste::{self, Output},
    AppState,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use clipboard_rs::{common::RustImage, RustImageData};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::GlobalShortcutExt;

type Cmd<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn decode_png(data_url: String) -> Cmd<Vec<u8>> {
    let data = data_url
        .strip_prefix("data:image/png;base64,")
        .ok_or("Expected a PNG")?;
    STANDARD.decode(data).map_err(err)
}
fn required(state: &AppState, id: &str) -> Cmd<ClipItem> {
    state
        .db()?
        .get_clip(id)
        .map_err(err)?
        .ok_or_else(|| "This clip was deleted or expired.".into())
}

#[tauri::command]
pub async fn list_clips(state: State<'_, AppState>, filter: SearchFilter) -> Cmd<Vec<ClipItem>> {
    state.db()?.list_clips(&filter).map_err(err)
}
#[tauri::command]
pub async fn get_clip(state: State<'_, AppState>, id: String) -> Cmd<Option<ClipItem>> {
    state.db()?.get_clip(&id).map_err(err)
}
#[tauri::command]
pub async fn paste_clip(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    plain_text_only: bool,
) -> Cmd<PasteResult> {
    Output::from_item(&required(&state, &id)?, plain_text_only)?.write(&state)?;
    paste::paste_to_previous_app(&app, &state)
}
#[tauri::command]
pub async fn copy_clip(state: State<'_, AppState>, id: String) -> Cmd<()> {
    Output::from_item(&required(&state, &id)?, false)?.write(&state)
}
#[tauri::command]
pub async fn copy_text(state: State<'_, AppState>, text: String) -> Cmd<()> {
    Output::Text(text).write(&state)
}
#[tauri::command]
pub async fn copy_image(state: State<'_, AppState>, data_url: String) -> Cmd<()> {
    Output::Image(decode_png(data_url)?).write(&state)
}
#[tauri::command]
pub async fn save_image(
    app: AppHandle,
    state: State<'_, AppState>,
    data_url: String,
) -> Cmd<ClipItem> {
    let input = clipboard::image_payload(
        RustImageData::from_bytes(&decode_png(data_url)?).map_err(err)?,
        Some("CopyEverything".into()),
        &state.settings()?,
    )?;
    let clip = state
        .db()?
        .upsert(&input.item, input.png.as_deref())
        .map_err(err)?;
    let _ = app.emit("copyeverything://clip-added", ());
    Ok(clip)
}
#[tauri::command]
pub async fn image_url(
    state: State<'_, AppState>,
    id: String,
    thumb: bool,
    file_index: Option<usize>,
) -> Cmd<String> {
    let mut item = required(&state, &id)?;
    // Limit concurrent decodes without occupying the UI thread or holding the DB lock.
    static DECODE: tauri::async_runtime::Mutex<()> = tauri::async_runtime::Mutex::const_new(());
    let guard = if item.kind == "file" {
        Some(match DECODE.try_lock() {
            Ok(guard) => guard,
            Err(_) => {
                drop(item);
                let guard = DECODE.lock().await;
                // The clip may have expired or been deleted while queued.
                item = required(&state, &id)?;
                guard
            }
        })
    } else {
        None
    };
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        file_image::image_url(&item, thumb, file_index.unwrap_or_default())
    })
    .await
    .map_err(err)?
}

#[tauri::command]
pub async fn toggle_pin_clip(state: State<'_, AppState>, id: String) -> Cmd<Option<ClipItem>> {
    state.db()?.toggle_pin(&id).map_err(err)
}
#[tauri::command]
pub async fn delete_clip(state: State<'_, AppState>, id: String) -> Cmd<()> {
    state.db()?.delete_clip(&id).map_err(err)
}
#[tauri::command]
pub async fn list_canvas_boards(state: State<'_, AppState>) -> Cmd<Vec<CanvasBoard>> {
    state.db()?.list_boards().map_err(err)
}
#[tauri::command]
pub async fn get_canvas_board_state(
    state: State<'_, AppState>,
    board_id: String,
) -> Cmd<CanvasBoardState> {
    state.db()?.get_board_state(&board_id).map_err(err)
}
#[tauri::command]
pub async fn save_board(
    state: State<'_, AppState>,
    board: CanvasBoard,
    data: CanvasBoardState,
) -> Cmd<()> {
    state.db()?.save_board(&board, &data).map_err(err)
}
#[tauri::command]
pub async fn delete_board(state: State<'_, AppState>, board_id: String) -> Cmd<()> {
    state.db()?.delete_board(&board_id).map_err(err)
}
#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Cmd<AppSettings> {
    state.settings()
}
#[tauri::command]
pub async fn stats(state: State<'_, AppState>, include_size: Option<bool>) -> Cmd<StorageStats> {
    state
        .db()?
        .summary(include_size.unwrap_or(true))
        .map_err(err)
}
#[tauri::command]
pub async fn clear_unpinned(state: State<'_, AppState>) -> Cmd<()> {
    state.db()?.clear_unpinned().map_err(err)
}
#[tauri::command]
pub fn hide_window(window: tauri::WebviewWindow) -> Cmd<()> {
    window.hide().map_err(err)
}

#[tauri::command]
pub fn shortcut_status(app: AppHandle, state: State<'_, AppState>) -> Cmd<bool> {
    Ok(shortcut::active(&app, &state.settings()?.shortcut))
}

#[tauri::command]
pub fn set_shortcut_picker_open(state: State<'_, AppState>, open: bool) {
    state
        .shortcut_picker_open
        .store(open, std::sync::atomic::Ordering::Release);
}

#[tauri::command]
pub fn screenshot_target() -> Cmd<Option<bool>> {
    #[cfg(target_os = "macos")]
    return crate::storage::screenshot::enabled().map(Some).map_err(err);
    #[cfg(not(target_os = "macos"))]
    Ok(None)
}

#[tauri::command]
pub fn save_settings(
    app: AppHandle,
    settings: AppSettings,
    screenshots_to_clipboard: Option<bool>,
) -> Cmd<()> {
    let state = app.state::<AppState>();
    let old = state.settings()?;
    if !(1..=100000).contains(&settings.max_history_items)
        || !(1..=36500).contains(&settings.retention_days)
        || settings.sensitive_auto_expire_minutes > 525600
    {
        return Err("Check the history and expiry limits.".into());
    }
    let persist = || {
        state.db().and_then(|db| match screenshots_to_clipboard {
            #[cfg(target_os = "macos")]
            Some(enabled) if !state.self_test => {
                db.save_screenshot_target(&settings, enabled).map_err(err)
            }
            Some(_) => Err("Cannot change the macOS screenshot destination.".into()),
            None => db.save_settings(&settings).map_err(err),
        })
    };
    if state.self_test {
        persist()?;
    } else {
        shortcut::commit(
            app.global_shortcut(),
            &old,
            &settings,
            screenshots_to_clipboard.is_some(),
            persist,
        )?;
    }
    if settings.language != old.language || settings.paused != old.paused {
        let _ = state.tray.update(&settings);
    }
    #[cfg(target_os = "macos")]
    if settings.language != old.language {
        let _ = crate::mac_menu::apply(&app, settings.language);
    }
    let _ = app.emit("copyeverything://settings", ());
    if settings.retention_days != old.retention_days
        || settings.max_history_items != old.max_history_items
    {
        state.db()?.prune().map_err(err)?;
        let _ = app.emit("copyeverything://clip-added", ());
    }
    Ok(())
}

/// Only allow new, non-executable exports in Downloads. Never accept a path from the webview.
#[tauri::command]
pub async fn download(app: AppHandle, name: String, data_url: String) -> Cmd<String> {
    use std::io::Write;
    let downloads = app.path().download_dir().map_err(err)?;
    if !name.ends_with(".png") {
        return Err("Unsupported export".into());
    }
    let data = decode_png(data_url)?;
    if !data.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("Invalid PNG".into());
    }
    let ext = "png";
    let stem = name
        .strip_prefix("CopyEverything-")
        .unwrap_or(&name)
        .trim_end_matches(&format!(".{ext}"))
        .chars()
        .filter(|c| c.is_alphanumeric() || "-_ ".contains(*c))
        .take(75)
        .collect::<String>();
    let path = downloads.join(format!(
        "CopyEverything-{}-{}.{ext}",
        stem,
        chrono::Local::now().format("%Y%m%d-%H%M%S%.3f")
    ));
    let mut opts = std::fs::OpenOptions::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    opts.create_new(true)
        .write(true)
        .open(&path)
        .and_then(|mut file| file.write_all(&data))
        .map_err(err)?;
    Ok(path.display().to_string())
}

#[tauri::command]
pub async fn export_backup(app: AppHandle, state: State<'_, AppState>) -> Cmd<()> {
    let dir = app.path().download_dir().map_err(err)?;
    let name = format!(
        "CopyEverything-backup-{}.json",
        chrono::Local::now().format("%Y%m%d-%H%M%S%.3f")
    );
    let target = dir.join(name);
    let mut options = std::fs::OpenOptions::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = std::io::BufWriter::new(
        options
            .write(true)
            .create_new(true)
            .open(&target)
            .map_err(err)?,
    );
    let result = state.db()?.backup_to(&mut file).map_err(err);
    if result.is_err() {
        drop(file);
        let _ = std::fs::remove_file(target);
    }
    result
}
