#!/bin/zsh
# Costruisce l'app iOS: simulatore (verifica) e .ipa non firmato per iPhone.
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd); cd "$ROOT/ios"
rm -rf Resources && mkdir -p Resources/engine
cp "$ROOT/bridge/dist/bridge.mjs" "$ROOT/desktop/engine-main.mjs" "$ROOT/desktop/ios-fetch.mjs" Resources/engine/
cp -R "$ROOT/desktop/web-dist" Resources/web
GEM_HOME=/opt/homebrew/Cellar/cocoapods/1.16.2_2/libexec /opt/homebrew/opt/ruby/bin/ruby gen.rb
xcodebuild -project DeepMusic.xcodeproj -target DeepMusic -sdk iphonesimulator -configuration Release \
  -arch arm64 CODE_SIGNING_ALLOWED=NO SYMROOT="$ROOT/ios/build" build 2>&1 | grep -E "error:|BUILD|warning: .*NodeMobile" | head -10
echo "simulatore: $ROOT/ios/build/Release-iphonesimulator/DeepMusic.app"
if [ "$1" = "device" ]; then
  xcodebuild -project DeepMusic.xcodeproj -target DeepMusic -sdk iphoneos -configuration Release \
    CODE_SIGNING_ALLOWED=NO SYMROOT="$ROOT/ios/build" build 2>&1 | grep -E "error:|BUILD" | head -10
  VER=$(grep -o 'versionName = "[^"]*"' "$ROOT/android/app/build.gradle.kts" | head -1 | cut -d'"' -f2)
  rm -rf build/ipa && mkdir -p build/ipa/Payload && cp -R build/Release-iphoneos/DeepMusic.app build/ipa/Payload/
  (cd build/ipa && zip -qry "../Deep-Music-$VER-ios-unsigned.ipa" Payload)
  echo "ipa: $ROOT/ios/build/Deep-Music-$VER-ios-unsigned.ipa"
fi
