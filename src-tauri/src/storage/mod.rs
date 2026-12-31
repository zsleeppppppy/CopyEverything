mod assets;
mod backup;
mod boards;
#[cfg(any(target_os = "macos", test))]
pub(crate) mod screenshot;
mod search;
#[cfg(test)]
mod tests;

use crate::models::{AppSettings, ClipItem, StorageStats};
use rusqlite::{params, Connection, OptionalExtension, Params};
use std::path::Path;

#[derive(Debug, thiserror::Error)]
pub enum StorageError {
    #[error(transparent)]
    Sql(#[from] rusqlite::Error),
    #[error(transparent)]
    File(#[from] std::io::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error("{0}")]
    Invalid(&'static str),
}

type Result<T> = std::result::Result<T, StorageError>;

fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

pub struct Storage {
    conn: Connection,
    assets: assets::Assets,
}

impl Storage {
    pub fn open(data_dir: &Path) -> Result<Self> {
        let assets = assets::Assets::new(data_dir)?;
        // Keep the original filename so upgrades open the same profile and WAL.
        let mut conn = Connection::open(data_dir.join("clipbench.db"))?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA secure_delete = ON;
             PRAGMA synchronous = NORMAL;",
        )?;
        search::register(&conn)?;
        let tx = conn.transaction()?;
        tx.execute_batch(include_str!("schema.sql"))?;
        // The original scaffold created an empty FTS table without synchronization.
        if tx.pragma_query_value(None, "user_version", |r| r.get::<_, i32>(0))? == 0 {
            tx.execute_batch(
                "DELETE FROM clip_fts;
                 INSERT INTO clip_fts(rowid,id,text_content,pinyin_tokens,source_app)
                 SELECT rowid,id,text_content,pinyin_tokens,source_app FROM clip_items;
                 PRAGMA user_version = 1;",
            )?;
        }
        tx.execute(
            "INSERT INTO canvas_boards(id,title,updated_at)
             SELECT 'board-default','Scratchpad',?1 WHERE NOT EXISTS (SELECT 1 FROM canvas_boards)",
            [now()],
        )?;
        tx.commit()?;
        let storage = Self { conn, assets };
        storage.prune()?;
        storage.assets.reconcile(&storage.conn)?;
        Ok(storage)
    }

    /// The trusted clipboard layer hashes the normalized payload before checking for self-capture.
    /// Never accept user-provided paths from the IPC layer here.
    pub fn upsert(&self, clip: &ClipItem, png: Option<&[u8]>) -> Result<ClipItem> {
        let hash = &clip.content_hash;
        let (blob, thumb) = match (clip.kind.as_str(), png) {
            ("image", Some(bytes)) => {
                let (blob, thumb) = self.assets.store(hash, bytes)?;
                (Some(blob), Some(thumb))
            }
            ("image", None) | (_, Some(_)) => {
                return Err(StorageError::Invalid("Missing or unexpected image data"))
            }
            _ => (None, None),
        };
        let result = self.conn.prepare_cached(
            "INSERT INTO clip_items
              (id,content_hash,kind,detected_type,text_content,pinyin_tokens,preview_meta,
               blob_path,thumbnail_path,source_app,is_pinned,is_sensitive,expires_at,created_at,last_used_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,
                     CASE WHEN ?11 THEN NULL ELSE ?13 END,?14,?15)
             ON CONFLICT(content_hash) DO UPDATE SET
               source_app=coalesce(excluded.source_app,clip_items.source_app),
               last_used_at=excluded.last_used_at,
               detected_type=excluded.detected_type,
               preview_meta=excluded.preview_meta,
               is_sensitive=excluded.is_sensitive,
               expires_at=CASE WHEN clip_items.is_pinned THEN NULL ELSE excluded.expires_at END
             RETURNING id,content_hash,kind,detected_type,text_content,preview_meta,
                       blob_path,thumbnail_path,source_app,is_pinned,is_sensitive,expires_at,created_at,last_used_at",
        )?.query_row(params![
            clip.id, hash, clip.kind,clip.detected_type,clip.text_content,search::pinyin_tokens(&clip.text_content),
            clip.preview_meta.to_string(),blob,thumb,clip.source_app,clip.is_pinned,clip.is_sensitive,clip.expires_at,
            clip.created_at,clip.last_used_at
        ], search::read_clip);
        if blob.is_some() {
            if result.is_ok() {
                self.assets.queue(hash);
            } else {
                self.assets.remove_if_unused(&self.conn, hash)?;
            }
        }
        Ok(result?)
    }

    pub fn toggle_pin(&self, id: &str) -> Result<Option<ClipItem>> {
        let at = now();
        let minutes = self.get_settings()?.sensitive_auto_expire_minutes;
        let expiry =
            (minutes > 0).then(|| at.saturating_add((minutes as i64).saturating_mul(60_000)));
        self.conn.execute(
            "UPDATE clip_items
             SET is_pinned=NOT is_pinned, expires_at=CASE WHEN is_pinned AND is_sensitive THEN ?2 END
             WHERE id=?1 AND (expires_at IS NULL OR expires_at>?3)",
            params![id,expiry,at],
        )?;
        self.get_clip(id)
    }

    fn remove(&self, predicate: &str, args: impl Params) -> Result<usize> {
        let tx = self.conn.unchecked_transaction()?;
        let sql = format!("DELETE FROM clip_items WHERE {predicate} RETURNING CASE WHEN blob_path IS NOT NULL THEN content_hash END");
        let mut hashes = Vec::new();
        let mut deleted = 0;
        {
            let mut stmt = tx.prepare_cached(&sql)?;
            let mut rows = stmt.query(args)?;
            while let Some(row) = rows.next()? {
                if let Some(hash) = row.get::<_, Option<String>>(0)? {
                    hashes.push(hash);
                }
                deleted += 1;
            }
        }
        tx.commit()?;
        for hash in hashes {
            self.assets.remove_if_unused(&self.conn, &hash)?;
        }
        Ok(deleted)
    }

    pub fn delete_clip(&self, id: &str) -> Result<()> {
        self.remove("id=?1", [id])?;
        Ok(())
    }

    pub fn clear_unpinned(&self) -> Result<()> {
        self.remove(
            "is_pinned=0 AND NOT EXISTS (SELECT 1 FROM canvas_nodes WHERE clip_id=clip_items.id)",
            [],
        )?;
        Ok(())
    }

    /// Age and capacity limits apply only to ordinary history. Expiry overrides canvas references.
    pub fn prune(&self) -> Result<usize> {
        let settings = self.get_settings()?;
        let at = now();
        let cutoff = if settings.retention_days == 0 {
            i64::MIN
        } else {
            at.saturating_sub((settings.retention_days as i64).saturating_mul(86_400_000))
        };
        self.remove(
            "expires_at<=?1 OR rowid IN (
                SELECT rowid FROM clip_items
                WHERE is_pinned=0 AND NOT EXISTS (SELECT 1 FROM canvas_nodes WHERE clip_id=clip_items.id)
                  AND (expires_at IS NULL OR expires_at>?1)
                ORDER BY last_used_at DESC, rowid DESC LIMIT -1 OFFSET ?2
             ) OR (is_pinned=0 AND last_used_at<?3
                  AND NOT EXISTS (SELECT 1 FROM canvas_nodes WHERE clip_id=clip_items.id))",
            params![at, settings.max_history_items, cutoff],
        )
    }

    pub fn get_settings(&self) -> Result<AppSettings> {
        let data: Option<String> = self
            .conn
            .prepare_cached("SELECT value FROM app_settings WHERE key='settings'")?
            .query_row([], |r| r.get(0))
            .optional()?;
        Ok(match data {
            None => AppSettings::default(),
            Some(json) => serde_json::from_str(&json)?,
        })
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<()> {
        self.conn.execute(
            "INSERT INTO app_settings(key,value) VALUES('settings',?1)
             ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            [serde_json::to_string(settings)?],
        )?;
        Ok(())
    }

    pub fn stats(&self) -> Result<StorageStats> {
        self.summary(true)
    }

    pub fn summary(&self, include_size: bool) -> Result<StorageStats> {
        let at = now();
        let (count, pinned) = self.conn.query_row(
            "SELECT count(*),coalesce(sum(is_pinned),0) FROM clip_items
             WHERE expires_at IS NULL OR expires_at>?1",
            [at],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        let sources = self
            .conn
            .prepare(
                "SELECT DISTINCT source_app COLLATE NOCASE FROM clip_items
             WHERE source_app IS NOT NULL AND (expires_at IS NULL OR expires_at>?1)
             ORDER BY source_app COLLATE NOCASE",
            )?
            .query_map([at], |row| row.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        let bytes = if include_size {
            self.assets.disk_usage()?
        } else {
            0
        };
        Ok(StorageStats {
            count,
            pinned,
            bytes,
            sources,
        })
    }
}
