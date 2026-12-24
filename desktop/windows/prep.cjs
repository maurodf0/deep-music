// Copia in res/ quello che finisce nell'installer: motore (bridge.mjs + avvio),
// interfaccia (desktop/web-dist) e icona. Prima: `node scripts/build-mobile.mjs`
// in bridge/ e `bash desktop/build-web.sh`.
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const res = path.join(__dirname, 'res')
const need = (p) => { if (!fs.existsSync(p)) { console.error('manca ' + path.relative(root, p)); process.exit(1) } return p }
fs.rmSync(res, { recursive: true, force: true })
fs.mkdirSync(path.join(res, 'engine'), { recursive: true })
for (const f of ['bridge/dist/bridge.mjs', 'desktop/engine-main.mjs', 'desktop/ios-fetch.mjs'])
  fs.copyFileSync(need(path.join(root, f)), path.join(res, 'engine', path.basename(f)))
fs.cpSync(need(path.join(root, 'desktop/web-dist')), path.join(res, 'web'), { recursive: true })
fs.copyFileSync(need(path.join(root, 'desktop/icon1024.png')), path.join(res, 'icon.png'))
fs.copyFileSync(need(path.join(root, 'desktop/mini.html')), path.join(res, 'mini.html'))
console.log('res/ pronta')
