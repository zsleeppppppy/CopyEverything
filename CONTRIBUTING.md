# Contributing to CopyEverything

Read [AGENTS.md](AGENTS.md) before editing. Keep all runtime processing local. Use synthetic clipboard examples in tests, screenshots and bug reports.

## Develop

Use Node.js 24 and stable Rust. See the [README](README.md) for platform tools. Run `npm ci` to reproduce the lockfile, then `npm run dev` for the browser mock at `http://localhost:1420` or `npm run tauri:dev` for the desktop app.

Keep native calls inside `src/lib/bridge.ts` and implement their browser equivalents. Changes to shared data must keep `src/types/clip.ts` and `src-tauri/src/models.rs` compatible.

## Add a smart card

1. Write a pure parser in `src/features/smart-cards/detectors/`. Accept text, bound expensive work, return metadata for a match and `null` otherwise.
2. Register the parser in `src/features/smart-cards/registry.ts` with a distinct priority above the plain fallback. For a new type, update `DetectedType`, the native classifier in `src-tauri/src/clipboard/classify.rs` and the relevant renderers and filters.
3. Cover valid data, malformed input, limits and overlapping detectors with Vitest. Check the card in both the Quick Bar and canvas, including dark and light themes.

## Before a pull request

```sh
npm run typecheck
npm test
npm run build
cargo check --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

Describe the change, the platforms tested and any remaining gaps. Include before-and-after screenshots for UI changes. For clipboard changes, check ignored sources, expiry, self-capture and the copy-only fallback on a machine without Accessibility access.

## Releases

Maintainers update the app version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` together, refresh both lockfiles and verify the installers. Pushing a matching `v*` tag publishes the macOS and Windows packages with `SHA256SUMS` through [Release](.github/workflows/release.yml).

The release job also runs the packaged executable with `--self-test` on a matching Mac architecture and on Windows. This mode creates a temporary profile, skips global keyboard and clipboard monitoring, and starts the bundled WebView. It returns success when React loads settings and clipboard history via Tauri IPC and commits its first view. It times out after 15 seconds. Check cross-app paste and system permission prompts separately.
