//! Read-only, on-demand previews of files copied in Finder or Explorer.
//! The only externally supplied selectors are the clip ID and image index.
use super::Cmd;
use crate::models::{image_files, ClipItem};
use base64::{engine::general_purpose::STANDARD, Engine};
use image::ImageFormat;
use std::{
    fs::{self, File, OpenOptions},
    io::Read,
    path::{Component, Path},
};

const MISSING: &str = "Image not available";
const INVALID: &str = "Invalid local image";
const MAX_BYTES: u64 = 48 * 1024 * 1024;
const MAX_SIDE: u32 = 16_384;
const MAX_PIXELS: u64 = 52_000_000;
const THUMB: u32 = 420;

pub(super) fn image_url(item: &ClipItem, thumb: bool, index: usize) -> Cmd<String> {
    let (mime, bytes) = match item.kind.as_str() {
        "image" if index == 0 => {
            let path = item
                .thumbnail_path
                .as_deref()
                .filter(|p| thumb && Path::new(p).exists())
                .or(item.blob_path.as_deref())
                .ok_or(MISSING)?;
            let bytes = fs::read(path).map_err(|_| MISSING)?;
            (
                if bytes.starts_with(b"RIFF") {
                    "webp"
                } else {
                    "png"
                },
                bytes,
            )
        }
        "file" => {
            let path = image_files(&item.preview_meta).nth(index).ok_or(MISSING)?;
            let bytes = read_local(Path::new(path)).ok_or(MISSING)?;
            let (mime, result) = decode(bytes, thumb).ok_or(INVALID)?;
            if result.len() as u64 > MAX_BYTES {
                return Err(INVALID.into());
            }
            (mime, result)
        }
        _ => return Err(MISSING.into()),
    };
    Ok(format!(
        "data:image/{mime};base64,{}",
        STANDARD.encode(bytes)
    ))
}

fn read_local(path: &Path) -> Option<Vec<u8>> {
    if !path.is_absolute()
        || path.components().any(|part| part == Component::ParentDir)
        || path.as_os_str().as_encoded_bytes().starts_with(b"//")
    {
        return None;
    }
    let file = open_local(path)?;
    let metadata = file.metadata().ok()?;
    if !metadata.is_file() || !(1..=MAX_BYTES).contains(&metadata.len()) {
        return None;
    }
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    // A file being saved concurrently can grow or shrink after the metadata check.
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes).ok()?;
    (bytes.len() as u64 == metadata.len()).then_some(bytes)
}

#[cfg(target_os = "macos")]
fn open_local(path: &Path) -> Option<File> {
    use std::os::{fd::AsRawFd, macos::fs::MetadataExt, unix::fs::OpenOptionsExt};
    // These two system aliases cover the usual macOS temporary paths. For
    // all other paths the kernel must not follow links, even in ancestors.
    let mapped;
    let path = if path.starts_with("/tmp") || path.starts_with("/var") {
        mapped = Path::new("/private").join(path.strip_prefix("/").ok()?);
        &mapped
    } else {
        path
    };
    if path.starts_with("/Network") || path.starts_with("/net") || path.starts_with("/dev") {
        return None;
    }

    // Inspect cached mount information first, without querying remote shares.
    let count = unsafe { libc::getfsstat(std::ptr::null_mut(), 0, libc::MNT_NOWAIT) };
    if !(1..=4096).contains(&count) {
        return None;
    }
    // SAFETY: statfs is a plain C record and getfsstat writes at most bufsize bytes.
    let mut mounts = vec![unsafe { std::mem::zeroed::<libc::statfs>() }; count as usize + 1];
    let size = std::mem::size_of_val(mounts.as_slice()) as i32;
    let used = unsafe { libc::getfsstat(mounts.as_mut_ptr(), size, libc::MNT_NOWAIT) };
    if used <= 0 || used > count {
        return None;
    }
    for mount in &mounts[..used as usize] {
        if mount.f_flags & (libc::MNT_LOCAL as u32) == 0 {
            let name = std::ffi::CStr::from_bytes_until_nul(
                // SAFETY: the kernel field is a fixed-length char array.
                unsafe {
                    std::slice::from_raw_parts(
                        mount.f_mntonname.as_ptr().cast(),
                        mount.f_mntonname.len(),
                    )
                },
            )
            .ok()?;
            use std::os::unix::ffi::OsStrExt;
            if path.starts_with(std::ffi::OsStr::from_bytes(name.to_bytes())) {
                return None;
            }
        }
    }

    // SF_DATALESS is a cloud placeholder; opening one could trigger a download.
    const SF_DATALESS: u32 = 0x4000_0000;
    let mut current = std::path::PathBuf::new();
    for component in path.components() {
        current.push(component);
        let meta = fs::symlink_metadata(&current).ok()?;
        if meta.is_symlink() || meta.st_flags() & SF_DATALESS != 0 {
            return None;
        }
        if current == path && !meta.is_file() {
            return None;
        }
    }
    let file = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW_ANY | libc::O_NONBLOCK)
        .open(path)
        .ok()?;
    // SAFETY: file owns the descriptor and info is writable for one statfs.
    let mut info: libc::statfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::fstatfs(file.as_raw_fd(), &mut info) } != 0
        || info.f_flags & (libc::MNT_LOCAL as u32) == 0
    {
        return None;
    }
    Some(file)
}

#[cfg(target_os = "windows")]
fn open_local(path: &Path) -> Option<File> {
    use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
    use windows_sys::Win32::{
        Storage::FileSystem::{
            GetDriveTypeW, FILE_ATTRIBUTE_OFFLINE, FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS,
            FILE_ATTRIBUTE_RECALL_ON_OPEN, FILE_ATTRIBUTE_REPARSE_POINT,
            FILE_FLAG_OPEN_REPARSE_POINT,
        },
        System::WindowsProgramming::{DRIVE_CDROM, DRIVE_FIXED, DRIVE_RAMDISK, DRIVE_REMOVABLE},
    };
    let Component::Prefix(prefix) = path.components().next()? else {
        return None;
    };
    let std::path::Prefix::Disk(letter) = prefix.kind() else {
        return None;
    };
    let root = [letter as u16, b':' as u16, b'\\' as u16, 0];
    // SAFETY: root is a NUL-terminated drive root, never a UNC or device path.
    if !matches!(
        unsafe { GetDriveTypeW(root.as_ptr()) },
        DRIVE_FIXED | DRIVE_REMOVABLE | DRIVE_RAMDISK | DRIVE_CDROM
    ) {
        return None;
    }
    const UNSAFE_FILE: u32 = FILE_ATTRIBUTE_REPARSE_POINT
        | FILE_ATTRIBUTE_OFFLINE
        | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS
        | FILE_ATTRIBUTE_RECALL_ON_OPEN;
    let mut current = std::path::PathBuf::new();
    for component in path.components() {
        current.push(component);
        if let Component::Normal(name) = component {
            if name.as_encoded_bytes().contains(&b':') {
                return None;
            }
            let meta = fs::symlink_metadata(&current).ok()?;
            if meta.file_attributes() & UNSAFE_FILE != 0 || (current == path && !meta.is_file()) {
                return None;
            }
        }
    }
    let file = OpenOptions::new()
        .read(true)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)
        .ok()?;
    (file.metadata().ok()?.file_attributes() & UNSAFE_FILE == 0).then_some(file)
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn open_local(_path: &Path) -> Option<File> {
    None
}

fn valid_size(width: u32, height: u32) -> bool {
    (1..=MAX_SIDE).contains(&width)
        && (1..=MAX_SIDE).contains(&height)
        && u64::from(width) * u64::from(height) <= MAX_PIXELS
}

type Preview = (&'static str, Vec<u8>);

fn decode(bytes: Vec<u8>, thumb: bool) -> Option<Preview> {
    let format = image::guess_format(&bytes).ok();
    let mime = match format {
        Some(ImageFormat::Jpeg) => Some("jpeg"),
        Some(ImageFormat::Png) => Some("png"),
        Some(ImageFormat::WebP) => Some("webp"),
        Some(ImageFormat::Gif) => Some("gif"),
        Some(ImageFormat::Tiff | ImageFormat::Bmp) => None,
        #[cfg(target_os = "macos")]
        _ if bytes.get(4..8) == Some(b"ftyp")
            && matches!(
                bytes.get(8..12),
                Some(b"heic" | b"heix" | b"hevc" | b"hevx" | b"mif1" | b"msf1" | b"avif" | b"avis")
            ) =>
        {
            None
        }
        _ => return None,
    };
    #[cfg(target_os = "macos")]
    return objc2::rc::autoreleasepool(|_| mac_preview(bytes, thumb, mime));
    #[cfg(not(target_os = "macos"))]
    return portable_preview(bytes, thumb, mime);
}

#[cfg(target_os = "macos")]
fn mac_preview(bytes: Vec<u8>, thumb: bool, mime: Option<&'static str>) -> Option<Preview> {
    use objc2_core_foundation::{
        CFBoolean, CFData, CFDictionary, CFMutableData, CFNumber, CFString, CFType,
    };
    use objc2_image_io::{
        kCGImagePropertyPixelHeight, kCGImagePropertyPixelWidth,
        kCGImageSourceCreateThumbnailFromImageAlways, kCGImageSourceCreateThumbnailWithTransform,
        kCGImageSourceShouldCache, kCGImageSourceThumbnailMaxPixelSize, CGImageDestination,
        CGImageSource,
    };
    // SAFETY: ImageIO receives retained immutable data, never a URL or path.
    // All properties are checked before casting. The destination is private
    // and read only after the single frame has been finalized.
    unsafe {
        let source = CGImageSource::with_data(&CFData::from_bytes(&bytes), None)?;
        if source.count() == 0 {
            return None;
        }
        let info = source.properties_at_index(0, None)?;
        // ImageIO property dictionaries contain CFString keys and CF values.
        let info = info.cast_unchecked::<CFString, CFType>();
        let size = |key: &CFString| {
            u32::try_from(info.get(key)?.downcast_ref::<CFNumber>()?.as_i64()?).ok()
        };
        let (w, h) = (
            size(kCGImagePropertyPixelWidth)?,
            size(kCGImagePropertyPixelHeight)?,
        );
        if !valid_size(w, h) {
            return None;
        }
        if !thumb {
            if let Some(mime) = mime {
                return Some((mime, bytes));
            }
        }
        drop(bytes);
        let edge = CFNumber::new_i64(if thumb { THUMB.min(w.max(h)) } else { w.max(h) }.into());
        let yes = CFBoolean::new(true);
        let options = CFDictionary::<CFString, CFType>::from_slices(
            &[
                kCGImageSourceThumbnailMaxPixelSize,
                kCGImageSourceCreateThumbnailFromImageAlways,
                kCGImageSourceCreateThumbnailWithTransform,
                kCGImageSourceShouldCache,
            ],
            &[
                edge.as_ref(),
                yes.as_ref(),
                yes.as_ref(),
                CFBoolean::new(false).as_ref(),
            ],
        );
        let frame = source.thumbnail_at_index(0, Some(options.as_opaque()))?;
        let output = CFMutableData::new(None, 0)?;
        let destination =
            CGImageDestination::with_data(&output, &CFString::from_str("public.png"), 1, None)?;
        destination.add_image(&frame, None);
        if !destination.finalize() || output.len() as u64 > MAX_BYTES {
            return None;
        }
        Some(("png", output.to_vec()))
    }
}

#[cfg(any(not(target_os = "macos"), test))]
fn portable_preview(bytes: Vec<u8>, thumb: bool, mime: Option<&'static str>) -> Option<Preview> {
    use image::{DynamicImage, ImageDecoder, ImageReader, Limits};
    use std::io::Cursor;
    let mut reader = ImageReader::new(Cursor::new(bytes.as_slice()))
        .with_guessed_format()
        .ok()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SIDE);
    limits.max_image_height = Some(MAX_SIDE);
    limits.max_alloc = Some(256 * 1024 * 1024);
    reader.limits(limits.clone());
    let mut decoder = reader.into_decoder().ok()?;
    let (w, h) = decoder.dimensions();
    if !valid_size(w, h) {
        return None;
    }
    limits.reserve(decoder.total_bytes()).ok()?;
    if !thumb {
        if let Some(mime) = mime {
            drop(decoder);
            return Some((mime, bytes));
        }
    }
    decoder.set_limits(limits).ok()?;
    let orientation = decoder.orientation().ok()?;
    let mut image = DynamicImage::from_decoder(decoder).ok()?;
    image.apply_orientation(orientation);
    if thumb && w.max(h) > THUMB {
        image = image.thumbnail(THUMB, THUMB);
    }
    let mut png = Cursor::new(Vec::new());
    image.write_to(&mut png, ImageFormat::Png).ok()?;
    Some(("png", png.into_inner()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, GenericImageView};
    use serde_json::{json, Value};
    use std::io::Cursor;

    fn clip(meta: Value) -> ClipItem {
        ClipItem {
            id: "fixture".into(),
            content_hash: "fixture".into(),
            kind: "file".into(),
            detected_type: "plain".into(),
            text_content: String::new(),
            preview_meta: meta,
            source_app: None,
            is_pinned: false,
            is_sensitive: false,
            expires_at: None,
            blob_path: None,
            thumbnail_path: None,
            created_at: 0,
            last_used_at: 0,
        }
    }
    fn fixture(w: u32, h: u32, format: ImageFormat) -> Vec<u8> {
        let mut output = Cursor::new(Vec::new());
        DynamicImage::new_rgb8(w, h)
            .write_to(&mut output, format)
            .unwrap();
        output.into_inner()
    }
    fn unpack(url: &str) -> Vec<u8> {
        STANDARD
            .decode(url.split_once(";base64,").unwrap().1)
            .unwrap()
    }

    #[test]
    fn file_indices_filter_non_images_and_preserve_the_original() {
        let dir = tempfile::tempdir().unwrap();
        let first = dir.path().join("照片 1.PNG");
        let second = dir.path().join("second.jpg");
        let png = fixture(900, 450, ImageFormat::Png);
        let jpeg = fixture(120, 80, ImageFormat::Jpeg);
        fs::write(&first, &png).unwrap();
        fs::write(&second, &jpeg).unwrap();
        let item =
            clip(json!({"files":[dir.path().join("x.txt"),true,first,"relative.gif",second]}));
        assert_eq!(unpack(&image_url(&item, false, 0).unwrap()), png);
        let full = image_url(&item, false, 1).unwrap();
        assert!(full.starts_with("data:image/jpeg;base64,"));
        assert_eq!(unpack(&full), jpeg);
        let thumb = unpack(&image_url(&item, true, 0).unwrap());
        assert_eq!(
            image::load_from_memory(&thumb).unwrap().dimensions(),
            (420, 210)
        );
        assert!(image_url(&item, true, 2).is_err());
        assert!(image_url(&item, true, usize::MAX).is_err());
        assert_eq!(fs::read(first).unwrap(), png);
        assert_eq!(fs::read(second).unwrap(), jpeg);
        assert_eq!(item.kind, "file");
    }

    #[test]
    fn source_must_be_a_real_file_clip_with_native_metadata() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("image.png");
        let png = fixture(24, 18, ImageFormat::Png);
        fs::write(&path, &png).unwrap();
        let mut item = clip(json!({}));
        item.text_content = path.to_string_lossy().into_owned();
        assert!(image_url(&item, false, 0).is_err());
        item.preview_meta = json!({"files":[path]});
        for kind in ["text", "html"] {
            item.kind = kind.into();
            assert!(image_url(&item, false, 0).is_err());
        }
        item.kind = "image".into();
        item.blob_path = Some(item.text_content.clone());
        item.thumbnail_path = Some(
            dir.path()
                .join("deleted.png")
                .to_string_lossy()
                .into_owned(),
        );
        assert_eq!(unpack(&image_url(&item, true, 0).unwrap()), png);
        assert!(image_url(&item, false, 1).is_err());
    }

    #[test]
    fn missing_malformed_and_nonregular_files_are_not_read() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("photo.png");
        let item = clip(json!({"files":[path]}));
        assert!(image_url(&item, false, 0).is_err());
        fs::write(&path, b"<svg onload='alert(1)'/>").unwrap();
        assert_eq!(image_url(&item, true, 0).unwrap_err(), INVALID);
        let large = File::create(&path).unwrap();
        large.set_len(MAX_BYTES + 1).unwrap();
        drop(large);
        assert_eq!(image_url(&item, false, 0).unwrap_err(), MISSING);
        fs::remove_file(&path).unwrap();
        fs::create_dir(&path).unwrap();
        assert!(image_url(&item, false, 0).is_err());
        assert!(read_local(Path::new("fake.png")).is_none());
        assert!(read_local(Path::new("//server/share/file.png")).is_none());
        assert!(read_local(Path::new(r"\\server\share\file.png")).is_none());
        assert!(read_local(&dir.path().join("folder/../photo.png")).is_none());
        #[cfg(unix)]
        {
            let link = dir.path().join("link.png");
            let target = dir.path().join("original.png");
            fs::write(&target, fixture(12, 12, ImageFormat::Png)).unwrap();
            std::os::unix::fs::symlink(&target, &link).unwrap();
            assert!(read_local(&link).is_none());
        }
    }

    #[test]
    fn decode_limits_apply_before_pixel_allocation() {
        assert!(!valid_size(0, 1));
        assert!(!valid_size(u32::MAX, u32::MAX));
        assert!(!valid_size(10000, 10000));
        let wide = fixture(MAX_SIDE + 1, 1, ImageFormat::Png);
        assert!(decode(wide.clone(), true).is_none());
        assert!(portable_preview(wide, false, Some("png")).is_none());
    }

    #[test]
    fn native_and_portable_decoders_handle_common_formats() {
        for format in [
            ImageFormat::Png,
            ImageFormat::Jpeg,
            ImageFormat::Bmp,
            ImageFormat::Tiff,
            ImageFormat::WebP,
            ImageFormat::Gif,
        ] {
            let source = fixture(60, 40, format);
            for preview in [
                decode(source.clone(), true),
                portable_preview(source.clone(), true, None),
                decode(source, false),
            ] {
                let (_, data) = preview.unwrap_or_else(|| panic!("No preview for {format:?}"));
                assert_eq!(
                    image::load_from_memory(&data).unwrap().dimensions(),
                    (60, 40),
                    "{format:?}"
                );
            }
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn heic_file_is_rendered_as_png_with_no_source_changes() {
        use objc2_core_foundation::{CFData, CFMutableData, CFString};
        use objc2_image_io::{CGImageDestination, CGImageSource};
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("camera.HEIC");
        // A synthetic 128 × 64 black frame. The decoder test must not require
        // the system HEIC *encoder*, which is unavailable in sandboxed CI.
        let heic = STANDARD
            .decode(concat!(
                "AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABhW1ldGEAAAAAAAAAIWhkbHIAAAAA",
                "AAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAA",
                "DnBpdG0AAAAAAAEAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAOVpcHJwAAAAxGlw",
                "Y28AAAATY29scm5jbHgAAgACAAaAAAAADGNsbGkAywBAAAAAFGlzcGUAAAAAAAAAgAAAAEAAAAAJaXJv",
                "dAAAAAAQcGl4aQAAAAADCAgIAAAAcGh2Y0MBA3AAAACwAAAAAAAe8AD8/fj4AAALA6AAAQAXQAEMAf//",
                "A3AAAAMAsAAAAwAAAwAecCShAAEAIkIBAQNwAAADALAAAAMAAAMAHqAUIEHCPiHuRZVNwICBgCCiAAEA",
                "CUQBwGFyyEBTJAAAABlpcG1hAAAAAAAAAAEAAQaBAgMFhoQAAAAeaWxvYwAAAABEAAABAAEAAAABAAAB",
                "uQAAACMAAAABbWRhdAAAAAAAAAAzAAAAHygBr6LGR+3b//4lFb33EyZHf6J+oI1wPmcO9c0C0LA=",
            ))
            .unwrap();
        fs::write(&path, &heic).unwrap();
        // Probe the OS decoder independently. A restricted host can expose
        // ImageIO while blocking the HEVC system service it uses for pixels.
        let available = objc2::rc::autoreleasepool(|_| unsafe {
            let source = CGImageSource::with_data(&CFData::from_bytes(&heic), None).unwrap();
            let output = CFMutableData::new(None, 0).unwrap();
            let destination =
                CGImageDestination::with_data(&output, &CFString::from_str("public.png"), 1, None)
                    .unwrap();
            destination.add_image_from_source(&source, 0, None);
            destination.finalize()
        });
        let result = image_url(&clip(json!({"files":[path]})), false, 0);
        assert_eq!(fs::read(&path).unwrap(), heic);
        if !available {
            assert_eq!(result.unwrap_err(), INVALID);
            return;
        }
        let url = result.unwrap();
        assert!(url.starts_with("data:image/png;base64,"));
        assert_eq!(
            image::load_from_memory(&unpack(&url)).unwrap().dimensions(),
            (128, 64)
        );
    }
}
