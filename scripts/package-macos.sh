#!/usr/bin/env bash
# Build both CPU variants. Install both rustup targets before invoking this script.
set -euo pipefail
cd "$(dirname "$0")/.."
output_dir="${COPYEVERYTHING_OUTPUT_DIR:-${CLIPBENCH_OUTPUT_DIR:-releases}}"
mkdir -p "$output_dir"
export CI=true
export APPLE_SIGNING_IDENTITY="${APPLE_SIGNING_IDENTITY:--}"
host="$(rustc -vV | sed -n 's/^host: //p')"
for triple in aarch64-apple-darwin x86_64-apple-darwin; do
  arch=arm64
  if [[ "$triple" == x86_64-* ]]; then arch=x64; fi
  if [[ "$host" == "$triple" ]]; then
    npm run tauri:build -- --ci --bundles app,dmg -- --locked
    bundle=src-tauri/target/release/bundle
  else
    npm run tauri:build -- --ci --target "$triple" --bundles app,dmg -- --locked
    bundle="src-tauri/target/$triple/release/bundle"
  fi
  app="$bundle/macos/CopyEverything.app"
  out="$output_dir/CopyEverything-macOS-$arch"
  codesign --verify --deep --strict "$app"
  file "$app/Contents/MacOS/CopyEverything"
  if [[ "$host" == "$triple" ]]; then "$app/Contents/MacOS/CopyEverything" --self-test; fi
  version="$(node -p "require('./package.json').version")"
  dmgtag="$arch"
  if [[ "$arch" == "arm64" ]]; then dmgtag=aarch64; fi
  cp "$bundle/dmg/CopyEverything_${version}_${dmgtag}.dmg" "$out.dmg"
  hdiutil verify "$out.dmg"
  ditto -c -k --sequesterRsrc --keepParent "$app" "$out.app.zip"
  unzip -tq "$out.app.zip"
done
cd "$output_dir"
shasum -a 256 CopyEverything-macOS-{arm64,x64}.{app.zip,dmg} > SHA256SUMS
shasum -a 256 --check SHA256SUMS
