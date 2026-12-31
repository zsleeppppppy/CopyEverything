use super::*;
use crate::models::{CanvasBoardState, CanvasEdge, CanvasNode, SearchFilter};
use std::{
    fs,
    io::Cursor,
    path::PathBuf,
    time::{Duration, Instant},
};
use tempfile::TempDir;

fn database() -> (TempDir, Storage) {
    let dir = tempfile::tempdir().unwrap();
    let db = Storage::open(dir.path()).unwrap();
    (dir, db)
}

fn clip(text: &str) -> ClipItem {
    ClipItem {
        id: uuid::Uuid::new_v4().to_string(),
        content_hash: crate::clipboard::hash("text", text.as_bytes()),
        kind: "text".into(),
        detected_type: "plain".into(),
        text_content: text.into(),
        preview_meta: serde_json::json!({}),
        blob_path: None,
        thumbnail_path: None,
        source_app: Some("Terminal".into()),
        is_pinned: false,
        is_sensitive: false,
        expires_at: None,
        created_at: now(),
        last_used_at: now(),
    }
}

fn query(db: &Storage, q: &str) -> Vec<ClipItem> {
    db.list_clips(&SearchFilter {
        query: q.into(),
        ..Default::default()
    })
    .unwrap()
}

fn indexed(db: &Storage, q: &str) -> usize {
    db.conn
        .query_row(
            "SELECT count(*) FROM clip_fts WHERE clip_fts MATCH ?1",
            [q],
            |r| r.get(0),
        )
        .unwrap()
}

fn canvas(id: &str, clip_id: &str) -> CanvasBoardState {
    let note = CanvasNode {
        id: "n1".into(),
        board_id: id.into(),
        node_type: "note".into(),
        clip_id: None,
        title: None,
        note_content: Some("保留".into()),
        x: -25.25,
        y: 30.0,
        width: 230.0,
        height: 110.0,
        color: Some("#ABC".into()),
        z_index: 3,
    };
    let card = CanvasNode {
        id: "n2".into(),
        node_type: "clip".into(),
        clip_id: Some(clip_id.into()),
        note_content: None,
        z_index: 5,
        ..note.clone()
    };
    let edge = CanvasEdge {
        id: "e1".into(),
        board_id: id.into(),
        source_node_id: note.id.clone(),
        target_node_id: card.id.clone(),
        label: Some("link".into()),
    };
    CanvasBoardState {
        nodes: vec![note, card],
        edges: vec![edge],
    }
}

#[test]
fn wal_hash_dedup_fts_and_rollback() {
    let (_dir, db) = database();
    assert_eq!(
        db.conn
            .query_row("PRAGMA journal_mode", [], |r| r.get::<_, String>(0))
            .unwrap(),
        "wal"
    );
    assert!(db
        .conn
        .query_row("PRAGMA foreign_keys", [], |r| r.get::<_, bool>(0))
        .unwrap());
    let first = clip("alpha beta");
    db.upsert(&first, None).unwrap();
    db.toggle_pin(&first.id).unwrap();
    let mut repeated = clip("alpha beta");
    repeated.source_app = Some("Figma".into());
    repeated.last_used_at += 200;
    let actual = db.upsert(&repeated, None).unwrap();
    assert_eq!(actual.id, first.id);
    assert_eq!(actual.created_at, first.created_at);
    assert_eq!(actual.last_used_at, repeated.last_used_at);
    assert!(actual.is_pinned);
    assert_eq!(actual.source_app, repeated.source_app);
    assert_eq!(db.stats().unwrap().count, 1);
    assert_eq!(indexed(&db, "alpha"), 1);
    assert_eq!(indexed(&db, "Terminal"), 0);
    assert_eq!(indexed(&db, "Figma"), 1);
    repeated.source_app = None;
    assert_eq!(
        db.upsert(&repeated, None).unwrap().source_app,
        actual.source_app
    );
    db.conn
        .execute_batch("BEGIN; DELETE FROM clip_items; ROLLBACK;")
        .unwrap();
    assert_eq!(indexed(&db, "Figma"), 1);
    db.delete_clip(&first.id).unwrap();
    assert_eq!(indexed(&db, "alpha"), 0);
    assert!(db.get_clip(&first.id).unwrap().is_none());
}

#[test]
fn pinyin_fuzzy_prefix_and_literal_search() {
    let (dir, db) = database();
    let first = clip("剪贴板 Visual Clipboard 100%_free");
    db.upsert(&first, None).unwrap();
    db.upsert(&clip("foobar"), None).unwrap();
    assert_eq!(search::pinyin_tokens("剪贴板"), "jiantieban jtb");
    assert_eq!(indexed(&db, "pinyin_tokens:jtb"), 1);
    for q in [
        "JTB",
        "jiant",
        "cPbRd",
        "贴板",
        "%_",
        "clip vis",
        "visual clip",
        "Terminal vis",
    ] {
        let result = query(&db, q);
        assert_eq!(result.len(), 1, "{q}");
        assert_eq!(result[0].id, first.id, "{q}");
    }
    for q in ["*", "(' OR 1=1", " OR *", "_bad", "%q", "\"", "\0"] {
        assert!(query(&db, q).is_empty(), "{q}");
    }
    db.save_settings(&AppSettings {
        enable_pinyin_search: false,
        paused: true,
        ..Default::default()
    })
    .unwrap();
    drop(db);
    let db = Storage::open(dir.path()).unwrap();
    assert!(db.get_settings().unwrap().paused);
    assert!(query(&db, "jtb").is_empty());
    assert_eq!(query(&db, "剪贴").len(), 1);
    assert_eq!(indexed(&db, "jtb"), 1);
}

#[test]
fn filters_pins_and_paging() {
    let (_dir, db) = database();
    let mut first = clip("#FFF");
    first.detected_type = "color".into();
    first.source_app = Some("Figma".into());
    let mut second = clip("hello");
    second.last_used_at += 500;
    db.upsert(&first, None).unwrap();
    db.upsert(&second, None).unwrap();
    assert_eq!(query(&db, "")[0].id, second.id);
    db.toggle_pin(&first.id).unwrap();
    assert_eq!(query(&db, "")[0].id, first.id);
    let mut f = SearchFilter {
        source_app: Some("figma".into()),
        kind: Some("text".into()),
        detected_type: Some("color".into()),
        pinned_only: Some(true),
        ..Default::default()
    };
    assert_eq!(db.list_clips(&f).unwrap()[0].id, first.id);
    f.kind = Some("image".into());
    assert!(db.list_clips(&f).unwrap().is_empty());
    let page = SearchFilter {
        limit: Some(1),
        offset: Some(1),
        ..Default::default()
    };
    assert_eq!(db.list_clips(&page).unwrap()[0].id, second.id);
    let stats = db.stats().unwrap();
    assert_eq!(stats.pinned, 1);
    assert_eq!(stats.sources, ["Figma", "Terminal"]);
    assert!(stats.bytes > 0);
}

#[test]
fn retention_exempts_pins_and_board_references() {
    let (_dir, db) = database();
    let mut old = clip("old");
    old.last_used_at -= 2 * 86_400_000;
    let mut pinned = clip("pinned");
    pinned.last_used_at = old.last_used_at;
    pinned.is_pinned = true;
    let mut linked = clip("linked");
    linked.last_used_at = old.last_used_at;
    let mut recent = clip("recent");
    recent.last_used_at -= 500;
    let newest = clip("newest");
    for item in [&pinned, &old, &linked, &recent, &newest] {
        db.upsert(item, None).unwrap();
    }
    let board = db.list_boards().unwrap().remove(0);
    db.save_board(&board, &canvas(&board.id, &linked.id))
        .unwrap();
    let mut settings = AppSettings {
        retention_days: 1,
        ..Default::default()
    };
    db.save_settings(&settings).unwrap();
    assert_eq!(db.prune().unwrap(), 1);
    assert_eq!(indexed(&db, "old"), 0);
    settings.max_history_items = 1;
    db.save_settings(&settings).unwrap();
    assert_eq!(db.prune().unwrap(), 1);
    assert!(db.get_clip(&recent.id).unwrap().is_none());
    assert!(db.get_clip(&newest.id).unwrap().is_some());
    db.clear_unpinned().unwrap();
    assert_eq!(db.stats().unwrap().count, 2);
    assert_eq!(indexed(&db, "linked"), 1);
    assert_eq!(indexed(&db, "pinned"), 1);
    db.delete_board(&board.id).unwrap();
    db.clear_unpinned().unwrap();
    assert_eq!(db.stats().unwrap().count, 1);
}

#[test]
fn expiry_immediately_hides_clip_and_edges_even_before_sweep() {
    let (_dir, db) = database();
    let mut item = clip("secret");
    item.is_sensitive = true;
    item.expires_at = Some(now() + 60_000);
    db.upsert(&item, None).unwrap();
    assert_eq!(db.toggle_pin(&item.id).unwrap().unwrap().expires_at, None);
    assert_eq!(db.upsert(&item, None).unwrap().expires_at, None);
    assert!(
        db.toggle_pin(&item.id)
            .unwrap()
            .unwrap()
            .expires_at
            .unwrap()
            > now()
    );
    let board = db.list_boards().unwrap().remove(0);
    let state = canvas(&board.id, &item.id);
    db.save_board(&board, &state).unwrap();
    db.conn
        .execute("UPDATE clip_items SET expires_at=?1", [now()])
        .unwrap();
    assert!(db.get_clip(&item.id).unwrap().is_none());
    assert!(db.toggle_pin(&item.id).unwrap().is_none());
    assert!(query(&db, "secret").is_empty());
    assert!(db.stats().unwrap().sources.is_empty());
    let active = db.get_board_state(&board.id).unwrap();
    assert_eq!(active.nodes.len(), 1);
    assert!(active.edges.is_empty());
    assert_eq!(db.prune().unwrap(), 1);
    assert_eq!(indexed(&db, "secret"), 0);
    db.save_board(&board, &state).unwrap();
    assert_eq!(db.get_board_state(&board.id).unwrap().nodes.len(), 1);
}

#[test]
fn canvas_atomic_snapshot_and_link_cleanup() {
    let (dir, db) = database();
    let item = clip("hello");
    db.upsert(&item, None).unwrap();
    let mut board = db.list_boards().unwrap().remove(0);
    board.id = "board-2".into();
    board.title = "新建".into();
    board.zoom = 1.75;
    board.viewport_x = -250.5;
    board.updated_at += 1;
    let state = canvas(&board.id, &item.id);
    db.save_board(&board, &state).unwrap();
    let mut invalid = state.clone();
    invalid.nodes.push(invalid.nodes[0].clone());
    assert!(db.save_board(&board, &invalid).is_err());
    drop(db);
    let db = Storage::open(dir.path()).unwrap();
    assert_eq!(db.list_boards().unwrap().len(), 2);
    assert_eq!(
        serde_json::to_value(&db.list_boards().unwrap()[0]).unwrap(),
        serde_json::to_value(&board).unwrap()
    );
    assert_eq!(
        serde_json::to_value(db.get_board_state(&board.id).unwrap()).unwrap(),
        serde_json::to_value(&state).unwrap()
    );
    db.delete_clip(&item.id).unwrap();
    assert!(db.get_board_state(&board.id).unwrap().edges.is_empty());
    db.delete_board(&board.id).unwrap();
    assert!(db.get_board_state(&board.id).unwrap().nodes.is_empty());
}

#[test]
fn images_are_deduplicated_on_disk_and_collected() {
    let (dir, db) = database();
    let mut buf = Cursor::new(Vec::new());
    image::DynamicImage::new_rgb8(800, 200)
        .write_to(&mut buf, image::ImageFormat::Png)
        .unwrap();
    let bytes = buf.into_inner();
    let mut item = clip("Image");
    item.kind = "image".into();
    item.content_hash = crate::clipboard::hash("image", &bytes);
    let saved = db.upsert(&item, Some(&bytes)).unwrap();
    let blob = PathBuf::from(saved.blob_path.as_ref().unwrap());
    let thumb = PathBuf::from(saved.thumbnail_path.as_ref().unwrap());
    assert_eq!(fs::read(&blob).unwrap(), bytes);
    item.id = uuid::Uuid::new_v4().to_string();
    assert_eq!(db.upsert(&item, Some(&bytes)).unwrap().id, saved.id);
    assert_eq!(fs::read_dir(dir.path().join("blobs")).unwrap().count(), 1);
    let start = Instant::now();
    while !thumb.exists() && start.elapsed() < Duration::from_secs(5) {
        std::thread::sleep(Duration::from_millis(10));
    }
    assert_eq!(image::image_dimensions(&thumb).unwrap(), (420, 105));
    db.delete_clip(&saved.id).unwrap();
    assert!(!blob.exists());
    assert!(!thumb.exists());
    item.content_hash = "../outside".into();
    assert!(db.upsert(&item, Some(&bytes)).is_err());
}

#[test]
fn interrupted_image_purge_is_repaired_at_startup() {
    let (dir, db) = database();
    let orphan = dir
        .path()
        .join("blobs")
        .join(format!("{}.png", "a".repeat(64)));
    let unrelated = dir.path().join("blobs").join("custom.png");
    fs::write(&orphan, b"stale").unwrap();
    fs::write(&unrelated, b"keep").unwrap();
    drop(db);
    let _db = Storage::open(dir.path()).unwrap();
    assert!(!orphan.exists());
    assert!(unrelated.exists());
}

#[test]
fn search_10k() {
    let (_dir, db) = database();
    let tx = db.conn.unchecked_transaction().unwrap();
    let examples = [
        "剪贴板 快速检索内容示例",
        "#97A1B2",
        "export default function App() { return true; }",
        "https://github.com/user/repo?utm_source=testing",
        "Visual Clipboard for developers and designers",
    ];
    for i in 0..10000 {
        db.upsert(
            &clip(&format!("{} {i}", examples[i % examples.len()])),
            None,
        )
        .unwrap();
    }
    tx.commit().unwrap();
    assert_eq!(db.stats().unwrap().count, 10000);
    for (term, expected) in [
        ("", 100),
        ("jtb", 100),
        ("clip", 100),
        ("cpbrd", 100),
        ("9999", 1),
        ("nohits", 0),
    ] {
        let start = Instant::now();
        assert_eq!(query(&db, term).len(), expected);
        eprintln!("{term:?}: {:?}", start.elapsed());
    }
}

#[test]
fn self_contained_backup_excludes_expired_data() {
    let (_dir, db) = database();
    let item = clip("剪贴板");
    db.upsert(&item, None).unwrap();
    let mut stale = clip("expired private text");
    stale.expires_at = Some(now() - 2);
    db.upsert(&stale, None).unwrap();
    let mut pic = clip("pic");
    let mut png = Cursor::new(Vec::new());
    image::DynamicImage::new_rgba8(4, 4)
        .write_to(&mut png, image::ImageFormat::Png)
        .unwrap();
    pic.kind = "image".into();
    pic.content_hash = crate::clipboard::hash("image", png.get_ref());
    db.upsert(&pic, Some(png.get_ref())).unwrap();
    let board = &db.list_boards().unwrap()[0];
    db.save_board(board, &canvas(&board.id, &item.id)).unwrap();
    let mut bytes = Vec::new();
    db.backup_to(&mut bytes).unwrap();
    let dump: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(dump["format"], "clipbench-1");
    assert_eq!(dump["settings"]["protectJwt"], true);
    assert_eq!(dump["boards"][0]["nodes"].as_array().unwrap().len(), 2);
    let rows = dump["clips"].as_array().unwrap();
    assert_eq!(rows.len(), 2);
    assert!(rows.iter().any(|c| c["blobPath"]
        .as_str()
        .is_some_and(|url| url.starts_with("data:image/png;base64,iVBOR"))));
    assert!(!dump.to_string().contains("expired private"));
}

#[test]
fn language_survives_upgrades_and_restarts_without_resetting_preferences() {
    use crate::models::Language;
    let (dir, db) = database();
    db.conn
        .execute(
            "INSERT OR REPLACE INTO app_settings(key, value) VALUES ('settings', ?1)",
            [r#"{"theme":"light","paused":true,"ignoredApps":["Private Tool"]}"#],
        )
        .unwrap();
    let mut settings = db.get_settings().unwrap();
    assert_eq!(settings.language, Language::English);
    drop(db);
    for (tag, language) in [
        ("zh-CN", Language::Simplified),
        ("zh-TW", Language::Traditional),
        ("en", Language::English),
    ] {
        settings.language = language;
        assert_eq!(serde_json::to_value(&settings).unwrap()["language"], tag);
        Storage::open(dir.path())
            .unwrap()
            .save_settings(&settings)
            .unwrap();
        let loaded = Storage::open(dir.path()).unwrap().get_settings().unwrap();
        assert_eq!(loaded.language, language);
        assert!(loaded.paused);
        assert_eq!(loaded.theme, "light");
        assert_eq!(loaded.ignored_apps, vec!["Private Tool"]);
    }
    let future: AppSettings =
        serde_json::from_str(r#"{"language":"unknown","paused":true}"#).unwrap();
    assert_eq!(future.language, Language::English);
    assert!(future.paused);
}

#[test]
fn broad_filters_handle_legacy_file_lists_rich_text_and_paging() {
    use crate::models::ClipGroup;
    use crate::paste::Output;
    let (dir, db) = database();
    let path = dir
        .path()
        .join("Poster 稿件.JpEg")
        .to_string_lossy()
        .into_owned();
    let other = dir.path().join("readme.md").to_string_lossy().into_owned();
    let files = vec![other.clone(), path.clone()];
    let mut file = clip(&files.join("\n"));
    file.kind = "file".into();
    file.source_app = Some("Finder".into());
    file.preview_meta = serde_json::json!({"files":files});
    let mut document = clip(&other);
    document.kind = "file".into();
    document.preview_meta = serde_json::json!({"files":[other]});
    let path_text = clip(&path);
    let mut rich = clip("Hello from a web page");
    rich.kind = "html".into();
    let mut json = clip("{\"number\":1}");
    json.kind = "html".into();
    json.detected_type = "json".into();
    let mut code = clip("const a = 1;");
    code.detected_type = "code".into();
    let mut color = clip("#123456");
    color.detected_type = "color".into();
    for item in [&file, &document, &path_text, &rich, &code, &json, &color] {
        db.upsert(item, None).unwrap();
    }
    let mut png = Cursor::new(Vec::new());
    image::DynamicImage::new_rgb8(20, 30)
        .write_to(&mut png, image::ImageFormat::Png)
        .unwrap();
    let mut pixels = clip("Image");
    pixels.kind = "image".into();
    pixels.content_hash = crate::clipboard::hash("image", png.get_ref());
    db.upsert(&pixels, Some(png.get_ref())).unwrap();
    db.toggle_pin(&file.id).unwrap();
    drop(db);
    let db = Storage::open(dir.path()).unwrap();
    let mut f = SearchFilter {
        group: Some(ClipGroup::Text),
        ..Default::default()
    };
    let result = db.list_clips(&f).unwrap();
    assert_eq!(result.len(), 5);
    assert!(result.iter().any(|i| i.id == rich.id));
    assert!(result.iter().any(|i| i.id == path_text.id));
    assert!(result.iter().any(|i| i.id == color.id));
    f.group = Some(ClipGroup::Code);
    let result = db.list_clips(&f).unwrap();
    assert_eq!(result.len(), 2);
    assert!(result.iter().any(|i| i.id == json.id));
    f.group = Some(ClipGroup::Images);
    let result = db.list_clips(&f).unwrap();
    assert_eq!(result.len(), 2);
    assert_eq!(result[0].id, file.id);
    assert_eq!(result[1].id, pixels.id);
    assert!(
        matches!(Output::from_item(&result[0], false).unwrap(), Output::Files(v) if v == files)
    );
    assert!(
        matches!(Output::from_item(&result[0], true).unwrap(), Output::Text(v) if v == file.text_content)
    );
    f.limit = Some(1);
    f.offset = Some(1);
    assert_eq!(db.list_clips(&f).unwrap()[0].id, pixels.id);
    f.offset = None;
    f.source_app = Some("Finder".into());
    f.query = "稿件".into();
    assert_eq!(db.list_clips(&f).unwrap()[0].id, file.id);
    f.group = None;
    f.kind = Some("file".into());
    assert_eq!(db.list_clips(&f).unwrap()[0].id, file.id);
    assert_eq!(query(&db, "").len(), 8);
}

#[test]
fn renamed_app_reopens_the_original_clipbench_database_in_place() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("clipbench.db");
    let item = clip("legacy clipboard entry");
    let board = crate::models::CanvasBoard {
        id: "legacy-board".into(),
        title: "设计草稿".into(),
        viewport_x: -45.0,
        viewport_y: 12.5,
        zoom: 1.25,
        updated_at: now(),
    };
    let snapshot = canvas(&board.id, &item.id);
    {
        // Seed the old filename independently of the current path resolver.
        let legacy = Storage {
            conn: Connection::open(&path).unwrap(),
            assets: assets::Assets::new(dir.path()).unwrap(),
        };
        legacy
            .conn
            .execute_batch(include_str!("schema.sql"))
            .unwrap();
        legacy.conn.pragma_update(None, "user_version", 1).unwrap();
        legacy.upsert(&item, None).unwrap();
        legacy.save_board(&board, &snapshot).unwrap();
        legacy
            .conn
            .execute(
                "INSERT INTO app_settings(key, value) VALUES ('settings', ?1)",
                [r#"{"shortcut":"Alt+Shift+J","keybindings":{"pin":"Control+P"}}"#],
            )
            .unwrap();
    }

    let db = Storage::open(dir.path()).unwrap();
    assert_eq!(
        fs::canonicalize(db.conn.path().unwrap()).unwrap(),
        fs::canonicalize(&path).unwrap()
    );
    let clips = query(&db, "legacy");
    assert_eq!(clips.len(), 1);
    assert_eq!(clips[0].id, item.id);
    assert_eq!(clips[0].text_content, item.text_content);
    assert_eq!(
        serde_json::to_value(db.list_boards().unwrap()).unwrap(),
        serde_json::json!([board])
    );
    assert_eq!(
        serde_json::to_value(db.get_board_state(&board.id).unwrap()).unwrap(),
        serde_json::to_value(snapshot).unwrap()
    );
    let settings = db.get_settings().unwrap();
    assert_eq!(settings.shortcut, "Alt+Shift+J");
    assert_eq!(settings.keybindings["pin"], "Control+P");
}

#[test]
fn shortcut_overrides_round_trip_without_replacing_legacy_global_preferences() {
    let (dir, db) = database();
    db.conn
        .execute(
            "INSERT OR REPLACE INTO app_settings(key, value) VALUES('settings', ?1)",
            [r#"{"shortcut":"Alt+Shift+Space","paused":true,"theme":"light"}"#],
        )
        .unwrap();
    let mut settings = db.get_settings().unwrap();
    assert_eq!(settings.shortcut, "Alt+Shift+Space");
    assert!(settings.keybindings.is_empty());
    settings
        .keybindings
        .insert("focusSearch".into(), "CommandOrControl+F".into());
    settings
        .keybindings
        .insert("canvasRedo".into(), "Alt+Shift+R".into());
    db.save_settings(&settings).unwrap();
    drop(db);
    let db = Storage::open(dir.path()).unwrap();
    let mut restored = db.get_settings().unwrap();
    assert_eq!(restored.keybindings, settings.keybindings);
    assert_eq!(restored.shortcut, settings.shortcut);
    assert!(restored.paused);
    assert_eq!(restored.theme, "light");
    let mut backup = Vec::new();
    db.backup_to(&mut backup).unwrap();
    let data: serde_json::Value = serde_json::from_slice(&backup).unwrap();
    assert_eq!(
        data["settings"]["keybindings"]["focusSearch"],
        "CommandOrControl+F"
    );
    restored.keybindings.clear();
    db.save_settings(&restored).unwrap();
    let reset = db.get_settings().unwrap();
    assert!(reset.keybindings.is_empty());
    assert_eq!(reset.shortcut, settings.shortcut);
}
