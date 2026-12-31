use crate::{
    clipboard::{hash, os, WriteGuard},
    models::{ClipItem, PasteResult},
    AppState,
};
#[cfg(not(target_os = "macos"))]
use clipboard_rs::ClipboardContent;
use clipboard_rs::{common::RustImage, Clipboard, ClipboardContext, RustImageData};
use enigo::{Direction, Enigo, Key, Keyboard, Settings};
use std::{
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

pub enum Output {
    Text(String),
    Html(String, String),
    Files(Vec<String>),
    Image(Vec<u8>),
}
impl Output {
    pub fn from_item(item: &ClipItem, plain: bool) -> Result<Self, String> {
        if plain && item.kind == "image" {
            return Err("Images have no plain text representation.".into());
        }
        if !plain {
            match item.kind.as_str() {
                "image" => {
                    return Ok(Self::Image(
                        std::fs::read(item.blob_path.as_ref().ok_or("Missing image")?)
                            .map_err(|e| e.to_string())?,
                    ))
                }
                "file" => {
                    return Ok(Self::Files(
                        serde_json::from_value(item.preview_meta["files"].clone()).unwrap_or_else(
                            |_| item.text_content.lines().map(str::to_owned).collect(),
                        ),
                    ))
                }
                "html" => {
                    if let Some(html) = item.preview_meta["html"].as_str() {
                        return Ok(Self::Html(item.text_content.clone(), html.into()));
                    }
                }
                _ => {}
            }
        }
        Ok(Self::Text(item.text_content.clone()))
    }
    fn fingerprint(&self) -> String {
        match self {
            Self::Text(t) => hash("text", t.replace("\r\n", "\n").as_bytes()),
            Self::Html(t, _) => hash("html", t.as_bytes()),
            Self::Files(f) => hash("file", f.join("\n").as_bytes()),
            Self::Image(png) => hash("image", png),
        }
    }
    pub fn write(self, state: &AppState) -> Result<(), String> {
        let ctx = ClipboardContext::new().map_err(|e| e.to_string())?;
        let mut guard = state.ignore_next_hash.lock().map_err(|e| e.to_string())?;
        #[cfg(target_os = "macos")]
        let file_items = match &self {
            Self::Files(paths) => paths
                .iter()
                .map(|p| {
                    let url =
                        url::Url::from_file_path(p).map_err(|_| "File path is not absolute")?;
                    Ok::<_, String>(vec![("public.file-url", url.to_string())])
                })
                .collect::<Result<Vec<_>, _>>()?,
            _ => Vec::new(),
        };
        *guard = Some(WriteGuard {
            hash: self.fingerprint(),
            at: Instant::now(),
            sequence: None,
        });
        let result = match self {
            Self::Text(t) => ctx.set_text(t),
            #[cfg(target_os = "macos")]
            Self::Html(t, html) => os::write_items(vec![vec![
                ("public.utf8-plain-text", t),
                ("public.html", html),
            ]]),
            #[cfg(target_os = "macos")]
            Self::Files(_) => os::write_items(file_items),
            #[cfg(not(target_os = "macos"))]
            Self::Html(t, html) => {
                #[cfg(target_os = "windows")]
                let html = cf_html(&html);
                ctx.set(vec![
                    ClipboardContent::Text(t),
                    ClipboardContent::Html(html),
                ])
            }
            #[cfg(not(target_os = "macos"))]
            Self::Files(paths) => Clipboard::set_files(&ctx, paths),
            Self::Image(bytes) => {
                RustImageData::from_bytes(&bytes).and_then(|img| ctx.set_image(img))
            }
        };
        if let Err(e) = result {
            *guard = None;
            return Err(e.to_string());
        }
        if let Some(g) = guard.as_mut() {
            g.sequence = Some(os::sequence());
            g.at = Instant::now()
        }
        Ok(())
    }
}

#[cfg(target_os = "macos")]
fn trusted() -> bool {
    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
    }
    // SAFETY: query-only Accessibility API, no pointers or permission prompt.
    unsafe { AXIsProcessTrusted() }
}
#[cfg(not(target_os = "macos"))]
fn trusted() -> bool {
    true
}

fn send_keys() -> Result<(), String> {
    let mut enigo = Enigo::new(&Settings {
        open_prompt_to_get_permissions: false,
        ..Default::default()
    })
    .map_err(|e| e.to_string())?;
    let modifier = if cfg!(target_os = "macos") {
        Key::Meta
    } else {
        Key::Control
    };
    enigo
        .key(modifier, Direction::Press)
        .map_err(|e| e.to_string())?;
    let v = enigo.key(Key::Unicode('v'), Direction::Click);
    let release = enigo.key(modifier, Direction::Release);
    v.and(release).map_err(|e| e.to_string())
}

pub fn paste_to_previous_app(app: &AppHandle, state: &AppState) -> Result<PasteResult, String> {
    let copied = |message: &str| {
        Ok(PasteResult {
            pasted: false,
            message: message.into(),
        })
    };
    if !trusted() {
        return copied("Copied! Grant Accessibility permission for 1-click auto-paste.");
    }
    let Some(target) = *state.target.lock().map_err(|e| e.to_string())? else {
        return copied("Copied. Open CopyEverything with the global shortcut to paste back.");
    };
    let window = app.get_webview_window("main").ok_or("Window unavailable")?;
    window.hide().map_err(|e| e.to_string())?;
    os::activate(target);
    for _ in 0..5 {
        thread::sleep(Duration::from_millis(40));
        if os::foreground().is_some_and(|(id, _)| id == target) {
            if send_keys().is_ok() {
                return Ok(PasteResult {
                    pasted: true,
                    message: "Pasted".into(),
                });
            }
            break;
        }
    }
    let _ = window.show();
    let _ = window.set_focus();
    copied("Copied. Could not restore focus or send the paste shortcut.")
}

/// Multi-format Win32 clipboard writes require byte offsets in the CF_HTML envelope.
#[cfg(any(test, target_os = "windows"))]
fn cf_html(fragment: &str) -> String {
    let header = |start: usize, end: usize, first: usize, last: usize| {
        format!(
        "Version:1.0\r\nStartHTML:{start:010}\r\nEndHTML:{end:010}\r\nStartFragment:{first:010}\r\nEndFragment:{last:010}\r\n"
    )
    };
    let before = "<html><body><!--StartFragment-->";
    let after = "<!--EndFragment--></body></html>";
    let start = header(0, 0, 0, 0).len();
    let first = start + before.len();
    let last = first + fragment.len();
    let head = header(start, last + after.len(), first, last);
    format!("{head}{before}{fragment}{after}")
}
#[test]
fn html_offsets_are_utf8_bytes() {
    let fragment = "<em>剪贴板</em>";
    let raw = cf_html(fragment);
    let offsets: Vec<usize> = raw
        .lines()
        .skip(1)
        .take(4)
        .map(|v| v.split_once(':').unwrap().1.parse().unwrap())
        .collect();
    assert_eq!(&raw[offsets[2]..offsets[3]], fragment);
    assert_eq!(offsets[1], raw.len());
}
