#!/bin/zsh
# Assembla la shell web (Mac / iOS): shell + web-core di Lynx + bundle dell'app.
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT=$ROOT/desktop/web-dist
CORE=$(ls -d $ROOT/app/node_modules/.pnpm/@lynx-js+web-core@*/node_modules/@lynx-js/web-core | head -1)
rm -rf "$OUT" && mkdir -p "$OUT"
cp -R "$CORE/dist/client_prod/static" "$OUT/static"
cp $ROOT/desktop/web/*.html $ROOT/desktop/web/*.js "$OUT/"
cp $ROOT/app/dist/main.web.bundle "$OUT/main.web.bundle"
mkdir -p "$OUT/fonts" && cp $ROOT/shared/fonts/*.ttf "$OUT/fonts/"
echo "web-dist pronta: $(du -sh "$OUT" | cut -f1)"
