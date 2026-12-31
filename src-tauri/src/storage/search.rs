use super::{now, Result, Storage};
use crate::models::{image_files, ClipGroup, ClipItem, SearchFilter};
use pinyin::ToPinyin;
use rusqlite::{functions::FunctionFlags, params, Connection, OptionalExtension, Row};

const COLUMNS: &str = "id,content_hash,kind,detected_type,text_content,preview_meta,blob_path,
    thumbnail_path,source_app,is_pinned,is_sensitive,expires_at,created_at,last_used_at";

pub(super) fn read_clip(row: &Row<'_>) -> rusqlite::Result<ClipItem> {
    let meta: String = row.get(5)?;
    Ok(ClipItem {
        id: row.get(0)?,
        content_hash: row.get(1)?,
        kind: row.get(2)?,
        detected_type: row.get(3)?,
        text_content: row.get(4)?,
        preview_meta: serde_json::from_str(&meta).unwrap_or_default(),
        blob_path: row.get(6)?,
        thumbnail_path: row.get(7)?,
        source_app: row.get(8)?,
        is_pinned: row.get(9)?,
        is_sensitive: row.get(10)?,
        expires_at: row.get(11)?,
        created_at: row.get(12)?,
        last_used_at: row.get(13)?,
    })
}

pub(super) fn pinyin_tokens(text: &str) -> String {
    if text.is_ascii() {
        return String::new();
    }
    let mut tokens = String::new();
    let mut initials = String::new();
    for syllable in text.to_pinyin().chain([None]) {
        if let Some(syllable) = syllable {
            if initials.is_empty() && !tokens.is_empty() {
                tokens.push(' ');
            }
            tokens.push_str(syllable.plain());
            initials.push_str(syllable.first_letter());
        } else if !initials.is_empty() {
            tokens.push(' ');
            tokens.push_str(&initials);
            initials.clear();
        }
    }
    tokens
}

// Keep punctuation (notably quotes, wildcard operators and URLs) literal.
// Query grammar is generated exclusively here and never assembled from raw FTS syntax.
fn prefix_query(query: &str, pinyin: bool) -> Option<String> {
    if query.len() > 512
        || !query
            .chars()
            .all(|c| c.is_alphanumeric() || c.is_whitespace())
    {
        return None;
    }
    let tokens: Vec<_> = query
        .split_whitespace()
        .map(|s| format!("\"{s}\"*"))
        .collect();
    if tokens.is_empty() || tokens.len() > 24 {
        return None;
    }
    let prefix = if pinyin {
        ""
    } else {
        "{text_content source_app} : "
    };
    Some(format!("{prefix}({})", tokens.join(" AND ")))
}

// This fallback runs only after FTS misses. A single pass avoids recursive wildcard
// matching on untrusted input. Non-ASCII text is compared by Unicode scalar.
fn matches_query(value: &str, query: &str, subsequence: bool) -> bool {
    if !subsequence {
        return value.contains(query)
            || (query.chars().any(char::is_lowercase) && value.to_lowercase().contains(query));
    }
    if query.is_ascii() {
        let mut bytes = value.bytes();
        return query
            .bytes()
            .all(|next| bytes.any(|v| v.eq_ignore_ascii_case(&next)));
    }
    let mut chars = value.chars().flat_map(char::to_lowercase);
    query.chars().all(|next| chars.any(|c| c == next))
}

pub(super) fn register(conn: &Connection) -> Result<()> {
    // Classify native file lists from existing metadata, including older
    // databases. Filtering never opens the referenced files or probes a volume.
    conn.create_scalar_function(
        "clip_has_images",
        1,
        FunctionFlags::SQLITE_DETERMINISTIC
            | FunctionFlags::SQLITE_UTF8
            | FunctionFlags::SQLITE_INNOCUOUS,
        |args| {
            Ok(args
                .get_raw(0)
                .as_str()
                .ok()
                .and_then(|s| serde_json::from_str(s).ok())
                .is_some_and(|meta| image_files(&meta).next().is_some()))
        },
    )?;
    conn.create_scalar_function(
        "clip_match",
        6,
        FunctionFlags::SQLITE_DETERMINISTIC
            | FunctionFlags::SQLITE_UTF8
            | FunctionFlags::SQLITE_INNOCUOUS,
        |args| {
            let query = args.get_raw(0).as_str().unwrap_or_default();
            let subsequence: bool = args.get(1)?;
            Ok((2..args.len()).any(|i| {
                args.get_raw(i)
                    .as_str()
                    .is_ok_and(|s| matches_query(s, query, subsequence))
            }))
        },
    )?;
    Ok(())
}

impl Storage {
    pub fn get_clip(&self, id: &str) -> Result<Option<ClipItem>> {
        Ok(self
            .conn
            .prepare_cached(&format!(
            "SELECT {COLUMNS} FROM clip_items WHERE id=?1 AND (expires_at IS NULL OR expires_at>?2)"
        ))?
            .query_row(params![id, now()], read_clip)
            .optional()?)
    }

    pub fn list_clips(&self, f: &SearchFilter) -> Result<Vec<ClipItem>> {
        let query = f.query.trim().to_lowercase();
        let pinyin = !query.is_empty() && self.get_settings()?.enable_pinyin_search;
        let prefix = prefix_query(&query, pinyin);
        let fuzzy = query.len() <= 128
            && query.chars().all(char::is_alphanumeric)
            && !query.bytes().all(|b| b.is_ascii_digit());
        let mut sql = format!(
            "SELECT {COLUMNS} FROM clip_items
             WHERE (expires_at IS NULL OR expires_at>?1)
               AND (?2 IS NULL OR kind=?2)
               AND (?3 IS NULL OR detected_type=?3)
               AND (?4 IS NULL OR source_app=?4 COLLATE NOCASE)
               AND (?5=0 OR is_pinned=1)"
        );
        // Intersect broad categories with exact filters before sorting and paging.
        sql.push_str(match f.group {
            Some(ClipGroup::Text) => " AND kind IN ('text','html')",
            Some(ClipGroup::Images) => {
                " AND (kind='image' OR (kind='file' AND clip_has_images(preview_meta)))"
            }
            Some(ClipGroup::Code) => {
                " AND kind IN ('text','html') AND detected_type IN ('code','json')"
            }
            None => "",
        });
        if !query.is_empty() {
            sql.push_str(" AND (");
            if prefix.is_some() {
                sql.push_str("rowid IN (SELECT rowid FROM clip_fts WHERE clip_fts MATCH ?6) OR ");
            }
            sql.push_str("clip_match(?7,?8,detected_type,source_app,CASE WHEN ?9 THEN pinyin_tokens END,text_content))");
        }
        sql.push_str(" ORDER BY ");
        if fuzzy && !query.is_empty() {
            // A literal or pinyin hit is more useful than a loose match in long, pinned text.
            sql.push_str("clip_match(?7,0,detected_type,source_app,CASE WHEN ?9 THEN pinyin_tokens END,text_content) DESC,");
        }
        sql.push_str("is_pinned DESC,last_used_at DESC,rowid DESC LIMIT ?10 OFFSET ?11");
        let mut statement = self.conn.prepare_cached(&sql)?;
        let rows = statement.query_map(
            params![
                now(),
                f.kind.as_deref().filter(|s| *s != "all"),
                f.detected_type.as_deref().filter(|s| *s != "all"),
                f.source_app.as_deref().filter(|s| !s.is_empty()),
                f.pinned_only.unwrap_or(false),
                prefix,
                query,
                fuzzy,
                pinyin,
                f.limit.unwrap_or(100),
                f.offset.unwrap_or(0),
            ],
            read_clip,
        )?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}
