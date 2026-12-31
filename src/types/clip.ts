export type ClipKind = "text" | "image" | "file" | "html";

export type DetectedType =
  | "plain"
  | "color"
  | "json"
  | "jwt"
  | "timestamp"
  | "cron"
  | "base64"
  | "url"
  | "math"
  | "code";

export interface ClipItem {
  id: string;
  contentHash: string;
  kind: ClipKind;
  detectedType: DetectedType;
  textContent: string;
  previewMeta: Record<string, unknown>;
  blobPath: string | null;
  thumbnailPath: string | null;
  sourceApp: string | null;
  isPinned: boolean;
  isSensitive: boolean;
  expiresAt: number | null;
  createdAt: number;
  lastUsedAt: number;
}

export interface SearchFilter {
  /** Inclusive Quick Bar categories, separate from an exact storage kind. */
  group?: "text" | "images" | "code";
  query: string;
  kind?: ClipKind | "all";
  detectedType?: DetectedType | "all";
  pinnedOnly?: boolean;
  sourceApp?: string | null;
  limit?: number;
  offset?: number;
}

export interface CanvasBoard {
  id: string;
  title: string;
  viewportX: number;
  viewportY: number;
  zoom: number;
  updatedAt: number;
}

export type CanvasNodeType = "clip" | "note" | "group";

export interface CanvasNode {
  id: string;
  boardId: string;
  nodeType: CanvasNodeType;
  clipId: string | null;
  title: string | null;
  noteContent: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string | null;
  zIndex: number;
}

export interface CanvasEdge {
  id: string;
  boardId: string;
  sourceNodeId: string;
  targetNodeId: string;
  label: string | null;
}

export type Language = "en" | "zh-CN" | "zh-TW";
export type ShortcutAction =
  | "toggle"
  | "switchMode"
  | "focusSearch"
  | "preferences"
  | "help"
  | "previous"
  | "next"
  | "paste"
  | "plainPaste"
  | "copy"
  | "pin"
  | "delete"
  | "undoDelete"
  | "dismiss"
  | "selectAll"
  | "canvasUndo"
  | "canvasRedo"
  | "canvasDelete"
  | "canvasClear"
  | `paste${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;
export type Keybindings = Partial<
  Record<Exclude<ShortcutAction, "toggle">, string>
>;
export interface AppSettings {
  language: Language;
  paused: boolean;
  startHidden: boolean;
  protectJwt: boolean;
  shortcut: string;
  keybindings: Keybindings;
  maxHistoryItems: number;
  retentionDays: number;
  ignoredApps: string[];
  sensitiveAutoExpireMinutes: number;
  enablePinyinSearch: boolean;
  theme: "dark" | "light" | "system";
}

export interface BoardState {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}
export interface StorageStats {
  count: number;
  pinned: number;
  bytes: number;
  sources: string[];
}
export interface PasteResult {
  pasted: boolean;
  message: string;
}
export type Notify = (message: string) => void;
