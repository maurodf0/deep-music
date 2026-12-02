// Avvio del motore Deep nelle app desktop/iOS.
// argv: [node, engine-main.mjs, dataDir, webDir, timeZone]
const dataDir = process.argv[2]
const timeZone = process.argv[4] || 'Europe/Rome'

// nodejs-mobile (iOS/Android) è compilato senza ICU: youtubei.js usa solo il fuso orario.
if (typeof globalThis.Intl === 'undefined') {
  const DateTimeFormat = function () {
    return { resolvedOptions: () => ({ timeZone, locale: 'it-IT', calendar: 'gregory', numberingSystem: 'latn' }), format: (d) => new Date(d ?? Date.now()).toISOString() }
  }
  const NumberFormat = function () { return { format: (n) => String(n), resolvedOptions: () => ({ locale: 'it-IT' }) } }
  globalThis.Intl = { DateTimeFormat, NumberFormat }
}
// Chiavi dall'app nativa: iPhone le imposta nell'ambiente (stesso processo),
// il Mac le scrive su stdin (non compaiono in `ps`). Vedi bridge/src/guard.ts e secret.ts.
if (process.env.DEEP_SECRETS === 'stdin') {
  const line = await new Promise((resolve) => {
    let buf = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (d) => {
      buf += d
      const i = buf.indexOf('\n')
      if (i >= 0) { process.stdin.pause(); resolve(buf.slice(0, i)) }
    })
    process.stdin.on('end', () => resolve(buf))
  })
  try {
    const s = JSON.parse(line)
    process.env.ENGINE_KEY = s.engineKey || ''
    process.env.SECRET_KEY = s.secretKey || ''
  } catch { console.error('[deep] chiavi non valide su stdin') }
}
delete process.env.DEEP_SECRETS
process.env.DATA_DIR = `${dataDir}/data`
process.env.YT_CACHE_DIR = `${dataDir}/yt-cache`
process.env.TMPDIR = `${dataDir}/tmp`
process.env.WEB_DIR = process.argv[3] || ''
process.env.HOST = '127.0.0.1'
process.env.LOG = '0'
process.env.PORT = process.env.PORT || '8787'
const fs = await import('node:fs')
for (const d of [process.env.DATA_DIR, process.env.YT_CACHE_DIR, process.env.TMPDIR]) fs.mkdirSync(d, { recursive: true })
process.on('uncaughtException', (e) => console.error('[deep] uncaught', e))
process.on('unhandledRejection', (e) => { if (!String(e?.message).includes('WebAssembly')) console.error('[deep] unhandled', e) })
// iPhone: niente WebAssembly → fetch alternativo (vedi ios-fetch.mjs)
if (typeof WebAssembly === 'undefined') await import('./ios-fetch.mjs')
await import('./bridge.mjs')
