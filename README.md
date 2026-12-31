<p align="center"><img src="public/copyeverything.svg" width="72" alt=""></p>

# CopyEverything

**An offline clipboard manager and spatial scratchpad for macOS and Windows.** Find a clip by typing, inspect it where you are, or press <kbd>Tab</kbd> to arrange several clips on a board.

English · [简体中文](README.zh-CN.md) · [Install](#install) · [Shortcuts](#shortcuts) · [Privacy](#privacy-and-storage) · [Development](#development) · [MIT](LICENSE)

![Quick Bar with searchable history and an interactive preview](docs/quick.png)

## Try it in a minute

1. Copy `#6366F1` in a design file. Open Quick Bar with <kbd>⌘ Shift V</kbd> on macOS or <kbd>Ctrl Shift V</kbd> on Windows. Copy its OKLCH value or check contrast on light and dark backgrounds.
2. Copy two versions of a JSON response. Select the first, then **Shift-click** the second. Switch between the split and unified diff, with optional JSON formatting.
3. Use **Add to canvas** on a clip. Drag in a screenshot from **History**, double-click empty space to add a note, then drag from a card’s side connector to another card.
4. Draw a selection around the cards. Tidy them into a grid, copy Markdown in reading order, or copy or download a stitched PNG.

![Canvas with connected color and screenshot cards, a note, and a JSON tree](docs/canvas.png)

Both screenshots use sample data. CopyEverything processes content on your device without an account, runtime API calls, telemetry, cloud sync or a language model.

## Install

Choose an asset from this repository’s **Releases** page.

**Upgrading** · Quit the previous version from the menu bar or system tray before opening CopyEverything. The data directory, database name and backup format are unchanged, so clips, boards and keyboard shortcuts carry over automatically.

**Language** · Open **Settings → General → Language** with <kbd>⌘ ,</kbd> or <kbd>Ctrl ,</kbd>. Choose **English**, **简体中文** or **繁體中文**, then save. The dialog previews the language immediately. Saving updates the app and tray without a restart. English is the default, including for existing profiles. The preference stays on this device and leaves clips and board content unchanged.

| System | Packages | How to start |
| --- | --- | --- |
| Apple Silicon Mac | `CopyEverything-macOS-arm64.dmg` or `CopyEverything-macOS-arm64.app.zip` | Open the disk image or extract the ZIP. Move `CopyEverything.app` to Applications. |
| Intel Mac | `CopyEverything-macOS-x64.dmg` or `CopyEverything-macOS-x64.app.zip` | Move the app to Applications and open it from there. |
| Windows x64 | `CopyEverything-Windows-x64-setup.exe` or `CopyEverything-Windows-x64.msi` | Run either installer. Both use the offline WebView2 installer. |
| Windows x64, portable | `CopyEverything-Windows-x64-portable.zip` | Extract the ZIP and launch `CopyEverything.exe`. The system needs WebView2 Runtime. History stays in the user profile. |

### First launch of unsigned builds

Release packages have no verified publisher identity. The macOS app uses an ad hoc signature without Developer ID or notarization. **Check the source of your download** and compare its SHA-256 with the matching line of `SHA256SUMS`. The checksum detects changes to the file but cannot establish who published it.

```sh
# macOS, Apple Silicon example
shasum -a 256 CopyEverything-macOS-arm64.dmg
```

```powershell
# Windows installer example
Get-FileHash .\CopyEverything-Windows-x64-setup.exe -Algorithm SHA256
```

- **macOS** — Try opening CopyEverything once. If the warning concerns an unidentified developer and you trust the build, use **System Settings → Privacy & Security → Open Anyway** for this app. [Apple’s app safety guide](https://support.apple.com/en-us/102445)
- **Windows** — If SmartScreen reports an unrecognized app, review **More info**. Choose **Run anyway** only for a trusted file and where local policy permits. [Microsoft’s SmartScreen guide](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)
- Stop if you see a malware warning, a damaged package, or a checksum mismatch. Keep platform protection enabled.

For one-key paste on macOS, grant CopyEverything access under **System Settings → Privacy & Security → Accessibility** only if you trust it. Without access, CopyEverything copies the selection and shows a message so you can paste manually. [Apple’s permission guide](https://support.apple.com/guide/mac-help/allow-accessibility-apps-to-access-your-mac-mh43185/mac)

Closing the window keeps CopyEverything in the menu bar or system tray. Use **Quit CopyEverything** there to stop it. If another app owns the default shortcut, open **Settings → General**, record a different combination and save.

## What you can do

| Task | Quick Bar | Canvas |
| --- | --- | --- |
| Recall a clip | Filter by type, pin or source. Find `剪贴板` with `jiantieban` or `jtb`. | Search the collapsible history dock. Click or drag a clip onto the board. |
| Inspect content | Expand JSON, highlight code, clean a URL or transform text. | Use the same interactive cards alongside notes, groups and labeled links. |
| Compare versions | Select a pair of text or JSON clips. | Select two text cards and choose **Compare selected**. |
| Share a result | Paste into the previous app or copy the selected conversion. | Arrange cards, then export Markdown or a vertical PNG. |

### Filters and local images

The top buttons filter history together with the search term and source app. **Text** includes plain text, rich text, URLs, colors, code and JSON. **Code** includes snippets and JSON. **Images** includes screenshots, clipboard pixels and local images copied from Finder or File Explorer. The original file selection also appears under **More → Files**. Choose **Reset filters** if the current combination returns no matches.

Browse individual images in a multi-file selection. **Copy image** copies the displayed pixels. **Copy** and **Paste** in the footer keep the entire original file selection, and <kbd>Shift Enter</kbd> pastes paths. Paths copied as text never trigger file reads.

Previews read the original files on demand. If a file moves, is removed or becomes inaccessible, its path remains in history. Network shares, cloud placeholders and symbolic links are excluded. Supported formats include PNG, JPEG, WebP, GIF, BMP and TIFF, plus HEIC, HEIF and AVIF where macOS can decode them. The per-file limits are 48 MiB, 16,384 pixels per side and 52 megapixels. Images copied as pixels are still stored independently.

### Save Mac screenshots to the clipboard

Under **Settings → General**, turn on **Save Mac screenshots to the clipboard** and save. This sets the macOS screenshot destination for <kbd>⇧⌘3</kbd> and <kbd>⇧⌘4</kbd> across the entire user account, even after quitting CopyEverything. Turn it off and save to restore the previous destination. If the clipboard was already selected outside CopyEverything and no previous destination is available, the switch falls back to file output. The configured directory and image format are left alone.

Opening settings reads the current system value. Saving unrelated preferences leaves it untouched. Pausing history does not change the screenshot destination. For a single screenshot, hold <kbd>Control</kbd> with the usual shortcut. [Apple screenshot guide](https://support.apple.com/en-ie/102646)

**More things to copy**

- `https://example.com/?page=2&utm_source=demo` → **Copy clean URL** keeps `page=2`. Review the query table first when a service needs a share token or referral parameter.
- `0 9 * * 1-5` → English and Chinese descriptions plus the next five local run times. Cron previews do not schedule jobs.
- `sqrt(144) * 2^5`, `256MB to GB`, `100px` or `72F to C` → local arithmetic and conversions. MB and GB use decimal units, MiB and GiB use binary units, and 1 rem uses 16 px.
- Unix or ISO timestamps, Base64 text and JWTs → inspect decoded values. JWT time checks do **not** verify signatures.
- A screenshot → pick a HEX color, mosaic a region, annotate or crop. **Copy image** sends the edit to the clipboard. **Save as new clip** keeps a separate result when the pixels change. Check edited images before sharing, especially where pixelation covers text.

## Shortcuts

Open **Settings → Shortcuts** and select an action. Click the keys on the on-screen keyboard or press a combination, then choose **Use shortcut → Save changes**. To change only the global shortcut, click its keycaps in **Settings → General**.

![Selecting the global shortcut with the on-screen keyboard](docs/shortcuts.png)

The picker highlights selected keys and names any conflicting action. Quick Bar and Canvas can reuse a combination when their actions run in separate views. The desktop app checks whether it can register the global shortcut when you save. **Restore default** resets one action. **Reset all** resets every shortcut. Mouse gestures remain fixed.

The table shows the defaults. **Mod** means <kbd>⌘</kbd> on macOS and <kbd>Ctrl</kbd> on Windows.

| Shortcut or gesture | Action |
| --- | --- |
| `Mod Shift V` | Toggle the desktop window from another app |
| `Tab` · `Mod K` | Switch views · focus history search |
| `↑` / `↓` · `Enter` | Select a clip · paste into the previous app |
| `Shift Enter` · `Mod 1–9` | Paste plain text or file paths · paste a visible result by position |
| `Mod C` · `Mod P` | Copy original · pin or unpin |
| `Mod Backspace` · `Mod Z` | Delete a clip · undo while the toast is visible |
| `Esc` · `Mod ,` · `?` | Clear filters or hide Quick Bar · settings · customize shortcuts |
| `Space` + drag · middle drag | Pan the canvas |
| `Mod` + wheel · trackpad pinch | Zoom toward the pointer |
| Drag a card header · hold `Shift` while dragging | Move a card or group · bypass grid snapping |
| Drag empty space · `Shift` + click · `Mod A` | Select an area · toggle a card · select all |
| `Mod Z` · `Mod Shift Z` | Undo and redo canvas edits, up to 50 steps on the open board |

Use the global shortcut while the destination window is active. If CopyEverything cannot restore focus, use the regular paste command in the destination.

## Privacy and storage

- **Before copying secrets**, pause recording via **Listening** or the tray. Clipboard exclusion flags and ignored app names skip many password-manager copies. Source detection and pattern matching can miss sensitive content, including text in images.
- Recognized secrets are masked. By default they expire after **5 minutes**, even on boards. Pinning cancels expiration. Unpinning starts a fresh timer under the current policy. Expired clips are excluded from queries and a cleanup pass runs every 30 seconds. Expiration does not clear the system clipboard, backups or other apps’ copies.
- Ordinary history defaults to **5,000 entries and 90 days**. Pins and board references survive normal pruning and **Clear unpinned history**. Manually deleting a source clip removes its linked cards. Removing a card leaves the source clip in history.
- **Local data is unencrypted.** SQLite stores text, metadata, notes, boards and settings. Image files live in `blobs/` and previews in `thumbs/`. File clips store paths. OS backups, roaming profiles and system clipboard sync can operate independently of CopyEverything.
- **Settings → Storage → Export backup (JSON)** writes a plaintext snapshot to Downloads, including images and sensitive clips. Keep it private. The app currently supports export only. Protected clips are excluded from canvas batch exports by blocking the export until you deselect them.

| Runtime | Default storage |
| --- | --- |
| macOS | `~/Library/Application Support/dev.clipbench.desktop/clipbench.db` |
| Windows | `%APPDATA%\dev.clipbench.desktop\clipbench.db` |
| Browser mock | Site-local `localStorage` under `clipbench_mock_v1` |

## Development

Use Node.js 24 with npm. For the desktop app, install [stable Rust](https://rustup.rs/) and the [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/). On macOS, install Xcode Command Line Tools with `xcode-select --install`. On Windows, use the MSVC Rust toolchain, the C++ desktop workload and WebView2. Initial dependency installation and packaging can require downloads.

```sh
npm ci
npm run dev
```

Visit [localhost:1420](http://localhost:1420) for the browser mock. Paste sample text or an image into Quick Bar to add it. Browser mode keeps its own history, uses browser clipboard permissions and cannot monitor other apps, register system shortcuts or paste back into another process. Stop Vite before running `npm run tauri:dev`, which starts its own server.

```sh
npm run typecheck
npm test
npm run build
cargo check --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml
npx playwright install chromium
npm run test:e2e
npm run tauri:build
```

Local bundles are under `src-tauri/target/release/bundle/`. [CI](.github/workflows/ci.yml) checks the frontend and Rust on macOS and Windows for pushes and pull requests. Pushing a `v*` tag starts [Release](.github/workflows/release.yml). It builds both Mac architectures and Windows x64 in parallel and publishes the seven packages with `SHA256SUMS` after all builds succeed.

On macOS, install both Rust targets with `rustup target add aarch64-apple-darwin x86_64-apple-darwin` and run `bash scripts/package-macos.sh` to generate the DMGs, app ZIPs and SHA-256 manifest under `releases/`. The script runs the host build with `--self-test` against a temporary profile. This checks WebView startup and the first React query via native IPC without monitoring the system clipboard.

### Architecture

```mermaid
flowchart LR
  OS[System clipboard] <--> Native[Rust watcher and paste]
  Native <--> Store[(SQLite WAL and FTS5)]
  Store --- Files[Images and thumbnails]
  UI[Quick Bar and Canvas] --- Cards[Offline smart cards]
  UI <--> Bridge[TypeScript bridge]
  Bridge <--> IPC[Tauri commands]
  IPC <--> Native
  IPC <--> Store
  Bridge <--> Mock[Browser localStorage]
```

The [bridge](src/lib/bridge.ts) is the only frontend entry to native commands. Rust handles privacy checks, BLAKE3 deduplication, indexing and retention. React 19, TypeScript and Tailwind CSS v4 share the [card registry](src/features/smart-cards/registry.ts) across both views.

Read the [contribution guide](CONTRIBUTING.md) and [engineering rules](AGENTS.md) before making changes. CopyEverything is available under the [MIT license](LICENSE).
