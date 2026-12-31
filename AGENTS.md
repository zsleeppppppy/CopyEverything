# AGENTS.md — CopyEverything Engineering & Architecture Specification

> Read this entire file before writing code, refactoring modules, or spawning subagents.
> This repository is **CopyEverything**: an open-source, local-first visual clipboard manager, offline developer/designer decoder, and spatial scratchpad canvas built with **Tauri v2 (Rust) + React 19 + TypeScript + Tailwind CSS v4 + SQLite FTS5**.

---

## 1. Non-Negotiable Product Principles

1. **Zero LLM / Zero Cloud Runtime Dependency**
   - CopyEverything MUST NOT call any remote API, LLM endpoint, telemetry server, or cloud sync service at runtime.
   - Every smart feature (color conversion, JSON parsing/Diff, JWT/Base64/Timestamp/Cron/URL decoding, math evaluation, image mosaic/crop/eyedropper, Pinyin search) MUST be 100% deterministic, offline, and local.
2. **Speed Is Survival (Fast Lane First)**
   - Users will uninstall a clipboard manager if it feels 100ms slower than Maccy or Raycast.
   - Global hotkey reveal -> search -> `Enter` to paste MUST be fully keyboard-operable without touching the mouse.
   - Filtering 10,000 items must stay under 16ms on the UI thread (use SQLite FTS5 in Tauri mode; memoized indexed filtering in Browser Mock Mode).
3. **Dual-Mode Identity (`Tab` Switching)**
   - **Quick Bar Mode**: Compact, high-density, keyboard-first vertical list + live rich preview pane.
   - **Spatial Scratchpad Canvas Mode**: Infinite zoomable/pannable 2D board where clipboard items become draggable interactive cards that can be grouped, linked, annotated, and batch-exported to Markdown or a stitched image.
4. **Dual-Runtime Compatibility (Browser Mock Mode + Tauri Desktop Mode)**
   - Every frontend call to the Rust backend MUST go through `src/lib/bridge.ts`.
   - `src/lib/bridge.ts` MUST preserve a rich, persistent (`localStorage`-backed or in-memory) Browser Mock fallback when `window.__TAURI_INTERNALS__` is absent.
   - Why: enables instant `npm run dev`, Vitest unit tests, and Playwright UI verification even on machines without Rust compiled yet.
5. **High-Craft Visual Aesthetics (Linear / Raycast Standard)**
   - Crisp monochrome surfaces (`zinc-950` / `zinc-900` dark, clean `zinc-50` / `white` light), subtle 1px translucent borders, restrained `indigo` accent, `JetBrains Mono` / system monospace for code/data, tactile hover/focus states.
   - NO bloated gradients, NO childish cartoon icons, NO clutter. Every pixel must earn its place.

---

## 2. Tech Stack & Toolchain

- **Frontend**: React 19, TypeScript (strict), Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), Zustand, `lucide-react`, `pinyin-pro`, `diff`, Vitest.
- **Backend**: Tauri v2, Rust (2021 edition), `rusqlite` (bundled SQLite + FTS5), `blake3`, `clipboard-rs`, `enigo`, `image`, `chrono`, `uuid`, `serde`.
- **Commands**:
  - Frontend typecheck: `npm run typecheck`
  - Frontend unit tests: `npm test`
  - Frontend production build: `npm run build`
  - Frontend browser dev server: `npm run dev` (port `1420`)
  - Full desktop dev (requires Rust): `npm run tauri:dev`
  - Rust checks (when `cargo` is installed): `cd src-tauri && cargo check && cargo test`

> **Environment Note**: If `cargo` is not installed in the current shell environment, STILL write idiomatic, syntactically clean Rust code matching the crate versions in `src-tauri/Cargo.toml`, and thoroughly run all frontend typechecks, Vitest suites, Vite production builds, and browser verification. When `cargo` IS available, `cargo check && cargo test` is a mandatory gate.

---

## 3. Architecture & Parallel Subagent Ownership Map

When orchestrating multiple subagents in parallel, partition ownership strictly along these boundaries to prevent file conflicts:

| Domain | Owned Paths | Responsibilities |
| :--- | :--- | :--- |
| **Shared Contracts** | `src/types/*`, `src/lib/bridge.ts`, `src-tauri/src/models.rs` | Canonical TypeScript + Rust DTOs (`camelCase` JSON contract). Freeze/update FIRST before fanning out parallel workers. |
| **Rust Storage & Search** | `src-tauri/src/storage/*` | SQLite WAL, FTS5 sync triggers/queries, BLAKE3 dedup, blob/thumbnail disk I/O, retention pruning, canvas persistence. |
| **Rust Clipboard & Privacy** | `src-tauri/src/clipboard/*`, `src-tauri/src/paste/*`, `src-tauri/src/commands/*` | OS clipboard watcher, self-capture guard, password manager concealed-type skip, ignored apps, foreground window restore, simulated paste. |
| **Quick Bar & Shell** | `src/features/quick-bar/*`, `src/features/settings/*`, `src/store/*`, `src/App.tsx` | Keyboard navigation, filter chips, Pinyin search, split preview pane, settings modal, theme switching, toast feedback. |
| **Smart Card Engine** | `src/features/smart-cards/*` | Pure detector plugins (`detectors/`), inline rich card UIs (`renderers/`), JSON/Text Diff modal, Image editor (eyedropper, mosaic, crop). |
| **Spatial Canvas** | `src/features/canvas/*` | Infinite viewport math, node drag/resize/snap, history sidebar drag-in, sticky notes, group frames, Bezier edges, marquee selection, Markdown/PNG export. |

---

## 4. Database Schema & Storage Invariants

The SQLite database lives at `<app_data_dir>/clipbench.db` (WAL mode, `foreign_keys = ON`), with image assets under `<app_data_dir>/blobs/` and thumbnails under `<app_data_dir>/thumbs/`.

### Mandatory Invariants
1. **BLAKE3 Deduplication**:
   - Compute `content_hash = blake3(normalized_payload)`.
   - If `content_hash` already exists in `clip_items`, DO NOT insert a duplicate row; instead update `last_used_at = now` (and `source_app` if newly known) so the item bubbles cleanly to the top.
2. **FTS5 Synchronization**:
   - Every insert, update, delete, or expiration purge on `clip_items` MUST keep `clip_fts` synchronized in the same SQLite transaction.
   - Store space-separated Pinyin full + initial tokens (e.g., `"剪贴板"` -> `"jiantieban jtb"`) in `pinyin_tokens` so Chinese users can search `"jtb"` seamlessly.
3. **Never Store Raw Images Inside SQLite**:
   - Save original PNG/JPEG bytes to `blobs/<hash>.png` and asynchronously generate a max-420px-wide thumbnail to `thumbs/<hash>.webp` (or `.png`).
   - Deleting a clip MUST also delete its unreferenced blob & thumbnail files (check `COUNT(*)` by `content_hash` first).
4. **Retention & Expiration**:
   - Pinned clips (`is_pinned = 1`) and clips referenced by any `canvas_nodes.clip_id` MUST NEVER be auto-pruned by `maxHistoryItems` or `retentionDays`.
   - Clips with `expires_at <= now` (burn-after-reading sensitive clips) MUST be purged on a background timer (every 30s) and excluded from every query immediately.

---

## 5. OS-Level Pitfalls & Mandatory Defenses

Every backend contributor MUST enforce these five rules:

1. **Prevent Self-Capture Infinite Loops**:
   - Before CopyEverything writes anything back to the OS clipboard (paste, clean-URL copy, formatted JSON copy, edited image copy), set `AppState::ignore_next_hash` to the payload's BLAKE3 hash (with a 2-second TTL).
   - The clipboard watcher MUST check and clear `ignore_next_hash` before persisting.
2. **Skip Password Managers & Concealed Data**:
   - On macOS, inspect pasteboard types for `org.nspasteboard.ConcealedType`, `org.nspasteboard.TransientType`, `org.nspasteboard.AutoGeneratedType`, and `com.agilebits.onepassword`. If present, immediately ignore the clipboard event.
   - On Windows, ignore `ExcludeClipboardContentFromMonitorProcessing` and `CanIncludeInClipboardHistory` (when 0).
   - Also check the current foreground application name against `AppSettings.ignoredApps` (case-insensitive substring match).
3. **Sensitive Pattern Masking (Zero False-Confidence)**:
   - Run local regex detectors for common secrets (`sk-[A-Za-z0-9_-]{20,}`, `ghp_[A-Za-z0-9]{30,}`, `AKIA[0-9A-Z]{16}`, private key headers `-----BEGIN .* PRIVATE KEY-----`, JWT bearer tokens when flagged).
   - Mark `is_sensitive = true`, blur preview by default with click-to-reveal, and auto-set `expires_at = now + sensitiveAutoExpireMinutes` unless user explicitly pins it.
4. **Focus Restoration & Paste Reliability**:
   - When `paste_clip` runs: write target payload -> hide CopyEverything window -> wait 40ms for OS focus return -> simulate `Cmd+V` (macOS) or `Ctrl+V` (Windows/Linux).
   - If macOS Accessibility permission is NOT granted, NEVER crash or silently fail: copy to system clipboard, hide or keep window cleanly, and return a structured status so the frontend shows a clear non-blocking toast (`"Copied! Grant Accessibility permission for 1-click auto-paste"`).
5. **Global Shortcut Safety**:
   - Unregister previous shortcut cleanly before registering a new one from Settings; return a human-readable error if the shortcut conflicts with an OS binding.

---

## 6. Smart Card Detector Specification (Offline Plugin System)

All detectors live under `src/features/smart-cards/detectors/` and register via `src/features/smart-cards/registry.ts`.

### Required Detectors & Priority Order (High -> Low)
1. **`jwt`** (priority 100): Valid 3-part base64url JWT (`header.payload.sig`). Decode header + payload JSON locally (UTF-8 safe), highlight `exp` / `iat` expiration status (`Valid` vs `Expired X ago`).
2. **`color`** (priority 95): HEX (`#RGB`, `#RRGGBB`, `#RRGGBBAA`), `rgb()/rgba()`, `hsl()/hsla()`, `oklch()`. Compute WCAG 2.1 contrast ratio against `#FFFFFF` and `#09090B`, generate HEX/RGB/HSL/Tailwind nearest-color copy buttons.
3. **`json`** (priority 90): Valid JSON object or array (guard size <= 512KB before `JSON.parse`). Support collapsible tree view, pretty-print copy, minified copy, and "Compare with another JSON clip" (triggers Diff Modal).
4. **`url`** (priority 85): Valid `http://` or `https://` URL. Parse hostname, pathname, query parameter table, and compute **Clean URL** by stripping tracking parameters (`utm_*`, `spm`, `vd_source`, `fbclid`, `gclid`, `igshid`, `si`, `ref`, `yclid`, `mc_cid`, `mc_eid`, `_hsenc`, `share_token`).
5. **`timestamp`** (priority 80): 10-digit Unix seconds (`1_000_000_000..=4_102_444_800`) or 13-digit Unix milliseconds, or ISO-8601 datetime. Display Local time, UTC, relative time, and one-click conversion between sec/ms/ISO.
6. **`cron`** (priority 75): Standard 5-field cron expression (`* * * * *`). Explain in plain human language (Chinese + English) and compute next 5 scheduled fire times locally using a pure TypeScript evaluator (no external API).
7. **`math`** (priority 70): Safe arithmetic expressions (`+`, `-`, `*`, `/`, `^`, `%`, parentheses, basic functions `sqrt`, `abs`, `round`, `sin`, `cos`, `pi`) and byte/length/temperature unit conversions (`256MB to GB`, `100px`, `72F to C`). **NEVER use `eval()` or `new Function()`** — write a proper recursive-descent parser!
8. **`base64`** (priority 65): Valid Base64 strings (length >= 16, decodes to printable UTF-8 with >= 90% printable chars, not already matched by JWT). Show decoded preview + one-click copy.
9. **`code`** (priority 50): Heuristic detection of JS/TS, Python, Rust, SQL, Shell, HTML/CSS snippets (>= 2 lines or clear syntax markers) with clean monospace rendering and line count badge.
10. **`plain`** (priority 0): Default fallback with character/word/line counts and quick text transforms (`UPPER`, `lower`, `camelCase`, `snake_case`, `trim lines`, `dedupe lines`).

### Required Inline Tools
- **Two-Card Diff Modal** (`src/features/smart-cards/tools/DiffModal.tsx`): Select any 2 text/JSON/code cards (from Quick Bar or Canvas), normalize/format JSON optionally, display side-by-side & unified line/word diff using `diff`.
- **Quick Image Editor Modal** (`src/features/smart-cards/tools/ImageEditorModal.tsx`): HTML5 Canvas editor for image clips with:
  1. **Eyedropper** (click any pixel -> copies HEX color + shows magnifier loupe),
  2. **Mosaic / Blur Brush & Rectangle** (pixelate sensitive regions cleanly),
  3. **Highlight Rectangle / Arrow** (simple annotation),
  4. **Crop Tool**,
  5. **Copy Edited Image to Clipboard** (and optionally save as new clip).

---

## 7. Spatial Scratchpad Canvas Specification

Located in `src/features/canvas/`.

### Interaction Model
- **Viewport**: Pan via `Space + Drag` or middle-mouse drag or trackpad two-finger scroll; zoom (`0.25x` to `2.5x`) via `Ctrl/Cmd + Wheel` or zoom controls, zooming toward cursor position.
- **Coordinate Math**:
  - `screenToWorld(sx, sy) = { x: (sx - viewportX) / zoom, y: (sy - viewportY) / zoom }`
  - `worldToScreen(wx, wy) = { x: wx * zoom + viewportX, y: wy * zoom + viewportY }`
- **Node Types**:
  1. `clip`: Live embedded smart card bound to `clipId` (renders color swatch, formatted JSON, image preview, URL card, etc.).
  2. `note`: Lightweight markdown/plain sticky note with customizable pastel/dark header tint.
  3. `group`: Resizable labeled backdrop container; moving a group moves nodes contained within its bounds.
- **Ergonomics**:
  - Collapsible **History Dock** on the left side of the canvas — drag any clipboard item straight onto the canvas to spawn a `clip` node at the drop coordinates.
  - Optional 20px grid snapping (`Shift` temporarily disables snap).
  - Multi-select via drag marquee box or `Shift+Click`.
  - Connect nodes with smooth cubic Bezier SVG edges by dragging from edge handles.
  - Undo/Redo stack (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`) for canvas edits (up to 50 steps).
- **Killer Batch Export (Marquee Selection Toolbar)**:
  - Selecting 2+ nodes reveals a floating action bar:
    1. **Copy as Markdown**: Orders selected nodes top-to-bottom / left-to-right and formats headings, code blocks, links, notes, and color swatches into clean Markdown copied to clipboard.
    2. **Export Stitched Image (PNG)**: Renders selected cards onto an offscreen high-DPI Canvas with clean padding, rounded card frames, and subtle background, then copies/downloads the PNG!
    3. **Align / Distribute** (Align Left, Align Top, Auto-Tidy Grid).

---

## 8. Quality Gates & Definition of Done

Before declaring ANY phase or task complete, you MUST verify:

1. **Zero Type Errors**: `npm run typecheck` exits with code 0.
2. **All Tests Pass**: `npm test` exits with code 0.
   - Every detector in `src/features/smart-cards/detectors/` MUST have dedicated unit tests covering happy paths, malformed inputs, and edge cases.
   - Canvas coordinate math, marquee intersection, Markdown export ordering, and safe math parser MUST have unit tests.
3. **Production Bundle Builds**: `npm run build` exits with code 0 with zero broken imports.
4. **Rust Compiles (when `cargo` is available)**: `cd src-tauri && cargo check && cargo test` exits with code 0.
5. **No Stubs Left Behind**: Never leave `// TODO` in shipped features of the active phase; every visible button in the UI must perform a real action or show a clear feedback toast.
6. **Keyboard Accessibility Check**: Verify `↑/↓`, `Enter`, `Esc`, `Tab`, `Cmd/Ctrl+K` (focus search), `Cmd/Ctrl+P` (pin), `Backspace/Delete` (with confirmation or undo toast) all behave predictably without focus traps.

---

## 9. Recommended Codex Parallel Workflow

To maximize throughput on complex phases:
1. First read `AGENTS.md` and inspect existing `src/types/clip.ts` + `src/lib/bridge.ts`.
2. Update shared types/interfaces first if needed.
3. Fan out independent workers across non-overlapping folders from the Ownership Map in Section 3 (e.g., Detector Plugins worker + Image Editor worker + Diff Modal worker in parallel).
4. Run full integration, `npm run typecheck`, `npm test`, and `npm run build` before finishing.
