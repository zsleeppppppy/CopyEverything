use super::{Result, StorageError};
use rusqlite::Connection;
use std::{
    fs,
    io::{Cursor, ErrorKind, Write},
    path::{Path, PathBuf},
    sync::mpsc,
};

type Job = (PathBuf, PathBuf);

pub(super) struct Assets {
    root: PathBuf,
    sender: mpsc::Sender<Job>,
}

fn valid_hash(hash: &str) -> bool {
    hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_hexdigit())
}

fn unlink(path: &Path) -> Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

fn publish(path: &Path, bytes: &[u8]) -> Result<()> {
    let stage = path.with_extension(format!("{}.part", uuid::Uuid::new_v4()));
    let result = (|| {
        let mut file = fs::File::create_new(&stage)?;
        file.write_all(bytes)?;
        drop(file);
        fs::rename(&stage, path)
    })();
    if result.is_err() {
        let _ = unlink(&stage);
    }
    Ok(result?)
}

fn thumbnail(blob: &Path, thumb: &Path) {
    if thumb.exists() {
        return;
    }
    let Ok(image) = image::open(blob) else {
        return;
    };
    let mut bytes = Cursor::new(Vec::new());
    let small = if image.width() > 420 || image.height() > 420 {
        image.thumbnail(420, 420)
    } else {
        image
    };
    if small.write_to(&mut bytes, image::ImageFormat::Png).is_ok()
        && publish(thumb, bytes.get_ref()).is_ok()
        && !blob.exists()
    {
        // A purge may finish between reading the blob and publishing its thumbnail.
        let _ = unlink(thumb);
    }
}

impl Assets {
    pub fn new(root: &Path) -> Result<Self> {
        let root = std::path::absolute(root)?;
        fs::create_dir_all(root.join("blobs"))?;
        fs::create_dir_all(root.join("thumbs"))?;
        let (sender, receiver) = mpsc::channel::<Job>();
        // Only paths enter the queue. At most one image is decoded at a time.
        std::thread::Builder::new()
            .name("copyeverything-thumbnails".into())
            .spawn(move || {
                for (blob, thumb) in receiver {
                    thumbnail(&blob, &thumb);
                }
            })?;
        Ok(Self { root, sender })
    }

    fn paths(&self, hash: &str) -> Job {
        let name = format!("{hash}.png");
        (
            self.root.join("blobs").join(&name),
            self.root.join("thumbs").join(name),
        )
    }

    pub fn store(&self, hash: &str, bytes: &[u8]) -> Result<(String, String)> {
        if !valid_hash(hash) || !matches!(image::guess_format(bytes), Ok(image::ImageFormat::Png)) {
            return Err(StorageError::Invalid("Invalid image hash or PNG data"));
        }
        let (blob, thumb) = self.paths(hash);
        if !blob.exists() {
            publish(&blob, bytes)?;
        }
        Ok((
            blob.to_string_lossy().into_owned(),
            thumb.to_string_lossy().into_owned(),
        ))
    }

    pub fn queue(&self, hash: &str) {
        let paths = self.paths(hash);
        if !paths.1.exists() {
            let _ = self.sender.send(paths);
        }
    }

    pub fn remove_if_unused(&self, conn: &Connection, hash: &str) -> Result<()> {
        if !valid_hash(hash) {
            return Ok(());
        }
        let count: i64 = conn
            .prepare_cached("SELECT count(*) FROM clip_items WHERE content_hash=?1")?
            .query_row([hash], |r| r.get(0))?;
        if count == 0 {
            let (blob, thumb) = self.paths(hash);
            unlink(&blob)?;
            unlink(&thumb)?;
        }
        Ok(())
    }

    /// Reconcile only CopyEverything-owned files after an interrupted save, purge or thumbnail job.
    pub fn reconcile(&self, conn: &Connection) -> Result<()> {
        for dir in ["blobs", "thumbs"] {
            for file in fs::read_dir(self.root.join(dir))? {
                let path = file?.path();
                let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                    continue;
                };
                if let Some(hash) = name.strip_suffix(".png") {
                    self.remove_if_unused(conn, hash)?;
                } else if name.ends_with(".part")
                    && valid_hash(name.split('.').next().unwrap_or(""))
                {
                    unlink(&path)?;
                }
            }
        }
        let mut query =
            conn.prepare("SELECT content_hash FROM clip_items WHERE blob_path IS NOT NULL")?;
        for hash in query.query_map([], |r| r.get::<_, String>(0))? {
            let hash = hash?;
            if valid_hash(&hash) {
                self.queue(&hash);
            }
        }
        Ok(())
    }

    pub fn disk_usage(&self) -> Result<u64> {
        let mut total = 0;
        for dir in ["blobs", "thumbs", ""] {
            for file in fs::read_dir(self.root.join(dir))? {
                let file = file?;
                let name = file.file_name();
                let name = name.to_string_lossy();
                if (dir.is_empty()
                    && matches!(
                        name.as_ref(),
                        "clipbench.db" | "clipbench.db-wal" | "clipbench.db-shm"
                    ))
                    || (!dir.is_empty() && name.ends_with(".png"))
                {
                    match file.metadata() {
                        Ok(meta) => total += meta.len(),
                        Err(e) if e.kind() == ErrorKind::NotFound => {}
                        Err(e) => return Err(e.into()),
                    }
                }
            }
        }
        Ok(total)
    }
}
