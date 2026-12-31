import { blake3 } from "@noble/hashes/blake3.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type {
  AppSettings,
  BoardState,
  CanvasBoard,
  ClipItem,
} from "@/types/clip";
import { detectContentType } from "@/features/smart-cards/registry";
import { isSecret } from "@/features/privacy/secretDetector";
import { indexClip } from "./search";

export const defaults: AppSettings = {
  language: "en",
  shortcut: "CommandOrControl+Shift+V",
  keybindings: {},
  maxHistoryItems: 5000,
  retentionDays: 90,
  ignoredApps: [
    "1Password",
    "Bitwarden",
    "Keychain Access",
    "Passwords",
    "KeePassXC",
  ],
  sensitiveAutoExpireMinutes: 5,
  protectJwt: true,
  enablePinyinSearch: true,
  theme: "dark",
  startHidden: false,
  paused: false,
};
// Preserve existing browser profiles across the product rename.
const key = "clipbench_mock_v1";
type Mock = {
  items: ClipItem[];
  settings: AppSettings;
  boards: CanvasBoard[];
  data: Record<string, BoardState>;
};
let instance: Mock | undefined;

export function createMockClip(
  text: string,
  source = "Browser",
  image?: string,
  at = Date.now(),
  settings = defaults,
): ClipItem {
  const normalized = text.replace(/\r\n/g, "\n");
  const kind = image ? "image" : "text";
  const detectedType = image ? "plain" : detectContentType(normalized).type;
  const sensitive =
    !image &&
    (isSecret(normalized, settings.protectJwt) ||
      (settings.protectJwt && detectedType === "jwt"));
  const hash = bytesToHex(
    blake3(new TextEncoder().encode(kind + "\0" + (image ?? normalized))),
  );
  return {
    id: crypto.randomUUID(),
    kind,
    contentHash: hash,
    textContent: normalized,
    detectedType,
    previewMeta: {},
    sourceApp: source,
    blobPath: image ?? null,
    thumbnailPath: null,
    isPinned: false,
    isSensitive: sensitive,
    expiresAt:
      sensitive && settings.sensitiveAutoExpireMinutes
        ? at + settings.sensitiveAutoExpireMinutes * 60000
        : null,
    lastUsedAt: at,
    createdAt: at,
  };
}

function sample(n: number) {
  const colors = n
    ? ["#e5e6ff", "#948cff", "#4c4cb0", "#272555"]
    : ["#f5e8cb", "#f4a96c", "#b86045", "#532739"];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><rect width="960" height="540" fill="${colors[0]}"/><circle cx="680" cy="166" r="108" fill="${colors[1]}"/><path d="M0 340L260 94 487 308 591 204 913 482 960 460V540H0" fill="${colors[2]}"/><path d="M0 344L205 264 490 408 860 224 960 318V540H0" fill="${colors[3]}"/></svg>`;
  return "data:image/svg+xml;base64," + btoa(svg);
}

function seed(): Mock {
  const now = Date.now();
  const samples: [string, string, number, string?][] = [
    ["#6366F1", "Figma", 2],
    [
      '{"name":"CopyEverything","version":"0.1.0","features":{"offline":true,"canvas":true},"platforms":["macOS","Windows"]}',
      "VS Code",
      5,
    ],
    [
      "https://github.com/tauri-apps/tauri?utm_source=feed&tab=readme&ref=trending",
      "Arc",
      9,
    ],
    ["Image · 960 × 540", "Screenshot", 13, sample(1)],
    [
      "const groupBy = (items, key) => {\n  return Object.groupBy(items, x => x[key]);\n};",
      "VS Code",
      16,
    ],
    ["Design review — improve keyboard navigation", "Notes", 24],
    ["0 9 * * 1-5", "Terminal", 32],
    ["256MB to GB", "Raycast", 52],
    ["剪贴板灵感收集 · 设计系统配色方案", "Notes", 72],
    [String(Math.floor(now / 1000) - 5700), "Terminal", 95],
    [
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkZW1vIiwiZXhwIjoxODkzNDU2MDAwfQ.ZGVtbw",
      "Terminal",
      105,
    ],
    ["Q29weUV2ZXJ5dGhpbmcgaXMgb2ZmbGluZS4=", "Arc", 120],
    ["oklch(72% 0.16 32)", "Figma", 140],
    ["Image · 960 × 540", "Screenshot", 167, sample(0)],
    [
      '{"name":"CopyEverything","version":"0.2.0","features":{"offline":true,"canvas":true,"diff":true},"platforms":["macOS","Windows"]}',
      "VS Code",
      180,
    ],
    ["sqrt(144) * (2 ^ 5)", "Raycast", 230],
    [
      "SELECT id, title FROM boards\nORDER BY updated_at DESC;",
      "TablePlus",
      300,
    ],
    ["fix: preserve search on focus", "GitHub Desktop", 340],
  ];
  const items = samples.map(([text, source, min, image]) =>
    createMockClip(text, source, image, now - min * 60000),
  );
  items[0].isPinned = items[1].isPinned = true;
  // A mock token is new to this session even when it appears below earlier examples.
  for (const item of items) if (item.isSensitive) item.expiresAt = now + 300000;
  return {
    items,
    settings: { ...defaults },
    boards: [
      {
        id: "board-default",
        title: "Scratchpad",
        viewportX: 0,
        viewportY: 0,
        zoom: 1,
        updatedAt: now,
      },
    ],
    data: {},
  };
}
export function mock() {
  if (!instance) {
    const raw = globalThis.window?.localStorage?.getItem(key);
    instance = raw ? (JSON.parse(raw) as Mock) : seed();
    instance.settings.keybindings ??= {};
    if (!["en", "zh-CN", "zh-TW"].includes(instance.settings.language))
      instance.settings.language = defaults.language;
    for (const item of instance.items) indexClip(item);
    if (!raw) commit(instance);
  }
  return instance;
}
export function commit(m: Mock) {
  m.items.sort(
    (a, b) =>
      Number(b.isPinned) - Number(a.isPinned) || b.lastUsedAt - a.lastUsedAt,
  );
  try {
    globalThis.window?.localStorage?.setItem(key, JSON.stringify(m));
  } catch {
    window.dispatchEvent(
      new CustomEvent("mock-warning", {
        detail: "Browser storage full. Changes will only last this session.",
      }),
    );
  }
}
export function prune(m: Mock, clear = false, id?: string) {
  const now = Date.now(),
    refs = new Set(
      Object.values(m.data).flatMap((b) => b.nodes.map((n) => n.clipId)),
    );
  let ordinary = 0;
  const removed = new Set<string>();
  m.items = m.items.filter((i) => {
    if (
      i.id !== id &&
      (!i.expiresAt || i.expiresAt > now) &&
      (i.isPinned ||
        refs.has(i.id) ||
        (!clear &&
          now - i.lastUsedAt < m.settings.retentionDays * 86400000 &&
          ++ordinary <= m.settings.maxHistoryItems))
    )
      return true;
    removed.add(i.id);
    return false;
  });
  if (removed.size) {
    for (const board of Object.values(m.data)) {
      board.nodes = board.nodes.filter(
        (n) => !n.clipId || !removed.has(n.clipId),
      );
      const alive = new Set(board.nodes.map((n) => n.id));
      board.edges = board.edges.filter(
        (e) => alive.has(e.sourceNodeId) && alive.has(e.targetNodeId),
      );
    }
    commit(m);
  }
  return removed.size;
}
export function insert(text: string, image?: string, source = "Browser") {
  const m = mock();
  const item = createMockClip(text, source, image, Date.now(), m.settings);
  const i = m.items.findIndex((old) => old.contentHash === item.contentHash);
  if (i !== -1) {
    const [old] = m.items.splice(i, 1);
    Object.assign(item, {
      id: old.id,
      isPinned: old.isPinned,
      createdAt: old.createdAt,
    });
    if (old.isPinned) item.expiresAt = null;
  }
  indexClip(item);
  m.items.unshift(item);
  commit(m);
  prune(m);
  globalThis.window?.dispatchEvent(new Event("mock-added"));
  return item;
}
