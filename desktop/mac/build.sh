#!/bin/zsh
# Assembla "Deep Music.app" (macOS Apple Silicon) e il .dmg.
# Prerequisiti: bridge/dist/bridge.mjs (node scripts/build-mobile.mjs) e desktop/web-dist (desktop/build-web.sh).
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
VER=${VER:-$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$ROOT/version.json" | head -1)}
NODE_BIN=${NODE_BIN:-$ROOT/desktop/vendor/node/bin/node}
OUT=$ROOT/desktop/build; APP="$OUT/Deep Music.app"
[ -x "$NODE_BIN" ] || { echo "manca node arm64 in $NODE_BIN"; exit 1; }
rm -rf "$APP" && mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/engine"
swiftc -O -target arm64-apple-macos12.0 "$ROOT/desktop/mac/main.swift" "$ROOT/desktop/mac/Updater.swift" -o "$APP/Contents/MacOS/DeepMusic" -framework Cocoa -framework WebKit
cp "$NODE_BIN" "$APP/Contents/Resources/node"
cp "$ROOT/bridge/dist/bridge.mjs" "$ROOT/desktop/engine-main.mjs" "$ROOT/desktop/ios-fetch.mjs" "$APP/Contents/Resources/engine/"
cp -R "$ROOT/desktop/web-dist" "$APP/Contents/Resources/web"
cp "$ROOT/desktop/mac/AppIcon.icns" "$ROOT/desktop/mini.html" "$APP/Contents/Resources/"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.deep.music.mac</string>
  <key>CFBundleName</key><string>Deep Music</string>
  <key>CFBundleDisplayName</key><string>Deep Music</string>
  <key>CFBundleExecutable</key><string>DeepMusic</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VER</string>
  <key>CFBundleVersion</key><string>$VER</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.music</key>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/><key>NSAllowsArbitraryLoadsInWebContent</key><true/></dict>
  <key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>Deep Music</string><key>CFBundleURLSchemes</key><array><string>deepmusic</string></array></dict></array>
</dict></plist>
PLIST
sed -i '' 's#<key>LSApplicationCategoryType</key><string>public.app-category.music</key>#<key>LSApplicationCategoryType</key><string>public.app-category.music</string>#' "$APP/Contents/Info.plist"
chmod +x "$APP/Contents/Resources/node"
codesign --force --deep --sign - "$APP/Contents/Resources/node" >/dev/null 2>&1
codesign --force --deep --sign - "$APP" >/dev/null 2>&1
echo "app pronta: $(du -sh "$APP" | cut -f1)  (v$VER)"
# .dmg con scorciatoia ad Applicazioni
DMG="$OUT/Deep-Music-$VER-mac-arm64.dmg"
rm -rf "$OUT/dmg" "$DMG" && mkdir -p "$OUT/dmg" && cp -R "$APP" "$OUT/dmg/" && ln -s /Applications "$OUT/dmg/Applications"
hdiutil create -volname "Deep Music" -srcfolder "$OUT/dmg" -ov -format UDZO "$DMG" >/dev/null
echo "dmg: $DMG ($(du -sh "$DMG" | cut -f1))"
