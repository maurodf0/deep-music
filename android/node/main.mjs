// Avvio del motore Deep dentro l'app (nodejs-mobile).
// argv: [node, main.mjs, dataDir, timeZone, castToken, engineKey, secretKey]
//
// Questo file sta nell'APK e NON viene mai aggiornato da remoto: è lui che
// decide se usare un aggiornamento scaricato (<dati>/ota/<versione>/), dopo
// averne verificato firma e contenuto con la chiave pubblica qui sotto.
const dataDir = process.argv[2]
const timeZone = process.argv[3] || 'Europe/Rome'

// Node di nodejs-mobile è compilato senza ICU: youtubei.js usa solo il fuso orario.
if (typeof globalThis.Intl === 'undefined') {
  const DateTimeFormat = function () {
    return {
      resolvedOptions: () => ({ timeZone, locale: 'it-IT', calendar: 'gregory', numberingSystem: 'latn' }),
      format: (d) => new Date(d ?? Date.now()).toISOString(),
    }
  }
  const NumberFormat = function () {
    return { format: (n) => String(n), resolvedOptions: () => ({ locale: 'it-IT' }) }
  }
  globalThis.Intl = { DateTimeFormat, NumberFormat }
}
process.env.DATA_DIR = `${dataDir}/data`
process.env.YT_CACHE_DIR = `${dataDir}/yt-cache`
process.env.TMPDIR = `${dataDir}/tmp`
// 0.0.0.0 solo per il Chromecast (protetto da token, vedi bridge/src/index.ts)
process.env.CAST_TOKEN = process.argv[4] || ''
process.env.HOST = process.env.CAST_TOKEN ? '0.0.0.0' : '127.0.0.1'
// chiave di sessione (nuova a ogni avvio) e chiave di cifratura dal Keystore
process.env.ENGINE_KEY = process.argv[5] || ''
process.env.SECRET_KEY = process.argv[6] || ''
process.env.PORT = process.env.PORT || '8787'
const fs = await import('node:fs')
const crypto = await import('node:crypto')
const { pathToFileURL } = await import('node:url')
for (const d of [process.env.DATA_DIR, process.env.YT_CACHE_DIR, process.env.TMPDIR]) fs.mkdirSync(d, { recursive: true })
process.on('uncaughtException', (e) => console.error('[deep] uncaught', e))
process.on('unhandledRejection', (e) => console.error('[deep] unhandled', e))

/* ------------------------------------------------------------ aggiornamenti */

/** chiave pubblica degli aggiornamenti (la privata è solo nei segreti di GitHub) */
const OTA_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA46X1n8wMopO9Ogn2NxyBi99Sl6sLIEmXgo75zuD7loQ=
-----END PUBLIC KEY-----`
/** versione e livello nativo di questo APK (scritti da Gradle) */
const BUILD = JSON.parse(fs.readFileSync(new URL('./build.json', import.meta.url), 'utf8'))
const OTA_DIR = `${dataDir}/ota`
const UI_POINTER = `${OTA_DIR}/ui.path`
/** avvii falliti di fila prima di scartare un aggiornamento */
const MAX_BOOTS = 3

function newer(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0)
  return false
}
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

/** Aggiornamento valido da usare, o null (si resta sui file dell'APK). */
function pickUpdate() {
  try {
    const version = fs.readFileSync(`${OTA_DIR}/current`, 'utf8').trim()
    if (!/^\d+\.\d+\.\d+$/.test(version)) return null
    const dir = `${OTA_DIR}/${version}`
    if (fs.existsSync(`${dir}/.bad`)) return null
    const env = JSON.parse(fs.readFileSync(`${dir}/update.json`, 'utf8'))
    const payload = Buffer.from(env.payload, 'base64')
    if (!crypto.verify(null, payload, crypto.createPublicKey(OTA_KEY), Buffer.from(env.sig, 'base64'))) throw new Error('firma')
    const m = JSON.parse(payload.toString('utf8'))
    if (m.version !== version) throw new Error('versione')
    // un APK più nuovo (o uguale) vince sempre sull'aggiornamento scaricato
    if (!newer(m.version, BUILD.version)) return null
    if (m.native > BUILD.native) return null
    const ui = `${dir}/main.lynx.bundle`
    const engine = `${dir}/bridge.mjs`
    if (sha256(ui) !== m.files.ui.sha256 || sha256(engine) !== m.files.engine.sha256) throw new Error('hash')
    // protezione: se questa versione non arriva a girare per 3 avvii di fila, si scarta
    const boots = Number(fs.existsSync(`${dir}/.boots`) ? fs.readFileSync(`${dir}/.boots`, 'utf8') : 0) + 1
    if (boots > MAX_BOOTS) {
      fs.writeFileSync(`${dir}/.bad`, 'avvii falliti')
      return null
    }
    fs.writeFileSync(`${dir}/.boots`, String(boots))
    return { version, ui, engine, dir }
  } catch (e) {
    console.error('[deep] aggiornamento ignorato:', e?.message ?? e)
    return null
  }
}

const update = pickUpdate()
process.env.DEEP_OTA_DIR = OTA_DIR
process.env.DEEP_OTA_KEY = OTA_KEY
process.env.DEEP_NATIVE = String(BUILD.native)
process.env.DEEP_VERSION = update?.version ?? BUILD.version
// l'interfaccia nativa legge qui quale bundle caricare (prima che il motore risponda)
fs.mkdirSync(OTA_DIR, { recursive: true })
if (update) fs.writeFileSync(UI_POINTER, update.ui)
else fs.rmSync(UI_POINTER, { force: true })

if (update) {
  // guard.ts del motore cancella ENGINE_KEY appena caricato: serve di nuovo per l'eventuale riserva
  const engineKey = process.env.ENGINE_KEY
  try {
    console.log('[deep] avvio versione aggiornata', update.version)
    await import(pathToFileURL(update.engine).href)
  } catch (e) {
    console.error('[deep] motore aggiornato non avviabile, torno a quello dell\'APK', e)
    fs.writeFileSync(`${update.dir}/.bad`, String(e?.message ?? e))
    fs.rmSync(UI_POINTER, { force: true })
    process.env.DEEP_VERSION = BUILD.version
    process.env.ENGINE_KEY = engineKey
    await import('./bridge.mjs')
  }
} else {
  await import('./bridge.mjs')
}
