use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipItem {
    pub id: String,
    pub content_hash: String,
    pub kind: String,
    pub detected_type: String,
    pub text_content: String,
    pub preview_meta: Value,
    pub blob_path: Option<String>,
    pub thumbnail_path: Option<String>,
    pub source_app: Option<String>,
    pub is_pinned: bool,
    pub is_sensitive: bool,
    pub expires_at: Option<i64>,
    pub created_at: i64,
    pub last_used_at: i64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ClipGroup {
    Text,
    Images,
    Code,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SearchFilter {
    pub group: Option<ClipGroup>,
    pub query: String,
    pub kind: Option<String>,
    pub detected_type: Option<String>,
    pub pinned_only: Option<bool>,
    pub source_app: Option<String>,
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasBoard {
    pub id: String,
    pub title: String,
    pub viewport_x: f64,
    pub viewport_y: f64,
    pub zoom: f64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasNode {
    pub id: String,
    pub board_id: String,
    pub node_type: String,
    pub clip_id: Option<String>,
    pub title: Option<String>,
    pub note_content: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub color: Option<String>,
    pub z_index: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasEdge {
    pub id: String,
    pub board_id: String,
    pub source_node_id: String,
    pub target_node_id: String,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasBoardState {
    pub nodes: Vec<CanvasNode>,
    pub edges: Vec<CanvasEdge>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Language {
    #[serde(rename = "zh-CN")]
    Simplified,
    #[serde(rename = "zh-TW")]
    Traditional,
    #[default]
    #[serde(rename = "en", other)]
    English,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppSettings {
    pub language: Language,
    pub paused: bool,
    pub start_hidden: bool,
    pub protect_jwt: bool,
    pub shortcut: String,
    pub keybindings: std::collections::BTreeMap<String, String>,
    pub max_history_items: usize,
    pub retention_days: usize,
    pub ignored_apps: Vec<String>,
    pub sensitive_auto_expire_minutes: usize,
    pub enable_pinyin_search: bool,
    pub theme: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: Language::default(),
            paused: false,
            start_hidden: false,
            protect_jwt: true,
            shortcut: "CommandOrControl+Shift+V".to_string(),
            keybindings: Default::default(),
            max_history_items: 5000,
            retention_days: 90,
            ignored_apps: vec![
                "1Password".to_string(),
                "Bitwarden".to_string(),
                "Keychain Access".to_string(),
                "Passwords".to_string(),
                "KeePassXC".to_string(),
            ],
            sensitive_auto_expire_minutes: 5,
            enable_pinyin_search: true,
            theme: "dark".to_string(),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct StorageStats {
    pub count: usize,
    pub pinned: usize,
    pub bytes: u64,
    pub sources: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct PasteResult {
    pub pasted: bool,
    pub message: String,
}

// Keep in sync with src/lib/imageFiles.ts. Only native file entries qualify,
// never a path-shaped string from a text or HTML clipboard.
pub fn image_files(meta: &Value) -> impl Iterator<Item = &str> {
    meta.get("files")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|path| {
            if path.starts_with("//") || path.starts_with('\\') {
                return false;
            }
            let path = std::path::Path::new(path);
            path.is_absolute()
                && path.extension().and_then(|v| v.to_str()).is_some_and(|v| {
                    matches!(
                        v.to_ascii_lowercase().as_str(),
                        "png"
                            | "jpg"
                            | "jpeg"
                            | "jfif"
                            | "webp"
                            | "gif"
                            | "bmp"
                            | "tif"
                            | "tiff"
                            | "heic"
                            | "heif"
                            | "avif"
                    )
                })
        })
}
