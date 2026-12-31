CREATE TABLE IF NOT EXISTS clip_items (
    id TEXT PRIMARY KEY,
    content_hash TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    detected_type TEXT NOT NULL DEFAULT 'plain',
    text_content TEXT NOT NULL DEFAULT '',
    pinyin_tokens TEXT NOT NULL DEFAULT '',
    preview_meta TEXT NOT NULL DEFAULT '{}',
    blob_path TEXT,
    thumbnail_path TEXT,
    source_app TEXT,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_sensitive INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS history_order ON clip_items(is_pinned DESC, last_used_at DESC);
CREATE INDEX IF NOT EXISTS history_expiry ON clip_items(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS history_source ON clip_items(source_app COLLATE NOCASE);

CREATE VIRTUAL TABLE IF NOT EXISTS clip_fts USING fts5(
    id UNINDEXED, text_content, pinyin_tokens, source_app, prefix='2 3 4'
);
INSERT INTO clip_fts(clip_fts,rank) VALUES('secure-delete',1);
CREATE TRIGGER IF NOT EXISTS clips_index AFTER INSERT ON clip_items BEGIN
    INSERT INTO clip_fts(rowid,id,text_content,pinyin_tokens,source_app)
    VALUES(new.rowid,new.id,new.text_content,new.pinyin_tokens,new.source_app);
END;
CREATE TRIGGER IF NOT EXISTS clips_reindex
AFTER UPDATE OF text_content, pinyin_tokens, source_app ON clip_items
WHEN old.text_content IS NOT new.text_content OR old.pinyin_tokens IS NOT new.pinyin_tokens OR old.source_app IS NOT new.source_app
BEGIN
    UPDATE clip_fts SET text_content=new.text_content, pinyin_tokens=new.pinyin_tokens,
                        source_app=new.source_app WHERE rowid=old.rowid;
END;

CREATE TABLE IF NOT EXISTS canvas_boards (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    viewport_x REAL NOT NULL DEFAULT 0,
    viewport_y REAL NOT NULL DEFAULT 0,
    zoom REAL NOT NULL DEFAULT 1.0,
    updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS canvas_nodes (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES canvas_boards(id) ON DELETE CASCADE,
    node_type TEXT NOT NULL,
    clip_id TEXT,
    title TEXT,
    note_content TEXT,
    x REAL NOT NULL,
    y REAL NOT NULL,
    width REAL NOT NULL,
    height REAL NOT NULL,
    color TEXT,
    z_index INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS canvas_clips ON canvas_nodes(clip_id);
CREATE INDEX IF NOT EXISTS canvas_by_board ON canvas_nodes(board_id,z_index);
CREATE TABLE IF NOT EXISTS canvas_edges (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES canvas_boards(id) ON DELETE CASCADE,
    source_node_id TEXT NOT NULL,
    target_node_id TEXT NOT NULL,
    label TEXT
);
CREATE INDEX IF NOT EXISTS canvas_from ON canvas_edges(source_node_id);
CREATE INDEX IF NOT EXISTS canvas_to ON canvas_edges(target_node_id);
CREATE INDEX IF NOT EXISTS canvas_edges_by_board ON canvas_edges(board_id);

-- Triggers also cover legacy databases created without foreign keys on clip_id or endpoints.
CREATE TRIGGER IF NOT EXISTS remove_clip AFTER DELETE ON clip_items BEGIN
    DELETE FROM clip_fts WHERE rowid=old.rowid;
    DELETE FROM canvas_nodes WHERE clip_id=old.id;
END;
CREATE TRIGGER IF NOT EXISTS remove_links AFTER DELETE ON canvas_nodes BEGIN
    DELETE FROM canvas_edges WHERE source_node_id=old.id OR target_node_id=old.id;
END;

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
