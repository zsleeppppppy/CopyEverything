use super::{now, search::read_clip, Storage};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::io::Write;

impl Storage {
    /// Keep SQLite metadata in one read transaction. Serialize at most one image at
    /// a time, so a large history need not fit in WebKit or a single IPC message.
    pub fn backup_to(&self, out: &mut impl Write) -> super::Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        let at = now();
        let settings = self.get_settings()?;
        let mut boards = Vec::new();
        for board in self.list_boards()? {
            let canvas = self.get_board_state(&board.id)?;
            let mut data = serde_json::to_value(board)?;
            data["nodes"] = serde_json::to_value(canvas.nodes)?;
            data["edges"] = serde_json::to_value(canvas.edges)?;
            boards.push(data);
        }
        write!(
            out,
            "{{\"format\":\"clipbench-1\",\"exportedAt\":\"{}\",\"settings\":",
            chrono::Utc::now().to_rfc3339()
        )?;
        serde_json::to_writer(&mut *out, &settings)?;
        out.write_all(b",\"boards\":")?;
        serde_json::to_writer(&mut *out, &boards)?;
        out.write_all(b",\"clips\":[")?;
        {
            let mut statement=tx.prepare("SELECT id,content_hash,kind,detected_type,text_content,preview_meta,blob_path,
             thumbnail_path,source_app,is_pinned,is_sensitive,expires_at,created_at,last_used_at
             FROM clip_items WHERE expires_at IS NULL OR expires_at>?1 ORDER BY is_pinned DESC,last_used_at DESC,rowid DESC")?;
            for (index, row) in statement.query_map([at], read_clip)?.enumerate() {
                let mut item = row?;
                if let Some(path) = item.blob_path.take() {
                    let png = std::fs::read(path)?;
                    item.blob_path =
                        Some(format!("data:image/png;base64,{}", STANDARD.encode(png)));
                    item.thumbnail_path = None;
                }
                if index > 0 {
                    out.write_all(b",")?;
                }
                serde_json::to_writer(&mut *out, &item)?;
            }
        }
        out.write_all(b"]}")?;
        out.flush()?;
        tx.commit()?;
        Ok(())
    }
}
