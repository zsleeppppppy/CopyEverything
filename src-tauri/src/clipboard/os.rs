/// Window handle (Windows) or PID (macOS) + human-readable source name.
#[cfg(target_os = "macos")]
pub fn foreground() -> Option<(isize, String)> {
    use objc2_app_kit::NSWorkspace;
    let app = NSWorkspace::sharedWorkspace().frontmostApplication()?;
    let bundle = app.bundleIdentifier().map(|s| s.to_string());
    // Keep the default exclusions effective on localized macOS installations.
    let name = match bundle.as_deref() {
        Some("com.apple.keychainaccess") => "Keychain Access".to_string(),
        Some("com.apple.Passwords") => "Passwords".to_string(),
        _ => app.localizedName().map(|s| s.to_string()).or(bundle)?,
    };
    let pid = app.processIdentifier();
    (pid > 0 && pid as u32 != std::process::id()).then_some((pid as isize, name))
}
#[cfg(target_os = "macos")]
pub fn activate(id: isize) {
    use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication};
    if let Some(app) = NSRunningApplication::runningApplicationWithProcessIdentifier(id as i32) {
        app.activateWithOptions(NSApplicationActivationOptions::empty());
    }
}
#[cfg(target_os = "macos")]
pub fn sequence() -> u64 {
    objc2_app_kit::NSPasteboard::generalPasteboard().changeCount() as u64
}

#[cfg(target_os = "windows")]
pub fn foreground() -> Option<(isize, String)> {
    use windows_sys::Win32::{
        Foundation::CloseHandle,
        System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
        },
        UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
    };
    // SAFETY: process handles are closed once, and the OS receives a live UTF-16 buffer of the advertised length.
    unsafe {
        let window = GetForegroundWindow();
        if window.is_null() {
            return None;
        }
        let mut pid = 0;
        GetWindowThreadProcessId(window, &mut pid);
        if pid == std::process::id() {
            return None;
        }
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let mut path = [0u16; 32768];
        let mut n = path.len() as u32;
        let ok = QueryFullProcessImageNameW(process, 0, path.as_mut_ptr(), &mut n);
        CloseHandle(process);
        if ok == 0 {
            return None;
        }
        let full = String::from_utf16_lossy(&path[..n as usize]);
        Some((
            window as isize,
            std::path::Path::new(&full)
                .file_stem()?
                .to_string_lossy()
                .into_owned(),
        ))
    }
}
#[cfg(target_os = "windows")]
pub fn activate(id: isize) {
    // SAFETY: SetForegroundWindow accepts a window handle returned by GetForegroundWindow.
    unsafe {
        windows_sys::Win32::UI::WindowsAndMessaging::SetForegroundWindow(id as _);
    }
}
#[cfg(target_os = "windows")]
pub fn sequence() -> u64 {
    // SAFETY: no arguments, only reads the OS sequence number.
    unsafe { windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber() as u64 }
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn foreground() -> Option<(isize, String)> {
    None
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn activate(_: isize) {}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn sequence() -> u64 {
    0
}

// Use the modern, typed file URL flavor. Unlike the legacy filenames property,
// it encodes one item per path and preserves newlines and non-ASCII characters.
#[cfg(target_os = "macos")]
pub fn file_urls() -> Option<Vec<String>> {
    use objc2_app_kit::NSPasteboard;
    use objc2_foundation::NSString;
    let items = NSPasteboard::generalPasteboard().pasteboardItems()?;
    let key = NSString::from_str("public.file-url");
    let files: Vec<_> = items
        .iter()
        .filter_map(|i| {
            let url = i.stringForType(&key)?;
            let path = url::Url::parse(&url.to_string())
                .ok()?
                .to_file_path()
                .ok()?;
            Some(path.to_string_lossy().into_owned())
        })
        .collect();
    (!files.is_empty()).then_some(files)
}

#[cfg(target_os = "macos")]
pub fn write_items(data: Vec<Vec<(&str, String)>>) -> clipboard_rs::Result<()> {
    use objc2::{rc::Retained, runtime::ProtocolObject};
    use objc2_app_kit::{NSPasteboard, NSPasteboardItem, NSPasteboardWriting};
    use objc2_foundation::{NSArray, NSString};
    let mut items: Vec<Retained<ProtocolObject<dyn NSPasteboardWriting>>> = Vec::new();
    for formats in data {
        let item = NSPasteboardItem::new();
        for (format, text) in formats {
            if !item.setString_forType(&NSString::from_str(&text), &NSString::from_str(format)) {
                return Err("Cannot encode the clipboard item".into());
            }
        }
        items.push(ProtocolObject::from_retained(item));
    }
    let board = NSPasteboard::generalPasteboard();
    board.clearContents();
    if !board.writeObjects(&NSArray::from_retained_slice(&items)) {
        return Err("Pasteboard busy".into());
    }
    Ok(())
}
