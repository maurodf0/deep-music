/**
 * Aggiornamenti senza APK (Android).
 *
 * A ogni versione pubblicata su GitHub (vedi .github/workflows/release.yml)
 * la release contiene:
 *  - update.json       manifesto firmato (ed25519): versione, novità, hash dei file
 *  - main.lynx.bundle  interfaccia
 *  - bridge.mjs        motore
 *  - Deep-Music-<v>.apk app completa (serve solo se cambia la parte nativa)
 *
 * Il motore controlla il manifesto, verifica la firma con la chiave pubblica
 * passata dall'avvio nativo (android/node/main.mjs, dentro l'APK e quindi non
 * aggiornabile da qui), scarica i file, ne controlla lo SHA-256 e li mette in
 * <dati>/ota/<versione>/. Al riavvio main.mjs li ricontrolla e li usa.
 * Se la nuova versione richiede codice nativo più recente (`native`), l'app
 * propone di scaricare l'APK.
 */
import { createHash, createPublicKey, verify } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const REPO = process.env.DEEP_REPO ?? 'maurodf0/deep-music'
const MANIFEST_URL = process.env.DEEP_UPDATE_URL ?? `https://github.com/${REPO}/releases/latest/download/update.json`
const OTA_DIR = process.env.DEEP_OTA_DIR ?? ''
const PUBLIC_KEY = process.env.DEEP_OTA_KEY ?? ''
/** versione in esecuzione (APK o ultimo aggiornamento applicato) */
export const VERSION = process.env.DEEP_VERSION ?? '0.0.0'
/** livello del codice nativo dell'APK installato */
const NATIVE = Number(process.env.DEEP_NATIVE ?? 0)

export const updatesEnabled = !!(OTA_DIR && PUBLIC_KEY)

interface FileRef {
  url: string
  sha256: string
  size: number
}
export interface Manifest {
  version: string
  /** livello nativo richiesto: se maggiore di quello dell'APK serve l'APK nuovo */
  native: number
  date: string
  notes: string[]
  /** novità delle versioni precedenti (le più recenti per prime) */
  history?: { version: string; date: string; notes: string[] }[]
  files: { ui: FileRef; engine: FileRef }
  apk?: string
  /** APK con hash e dimensione (dalla 0.17): si installa dall'app */
  apkFile?: FileRef
  /** APK anche per i dispositivi a 32 bit (molte Android TV, dalla 0.23) */
  apkTvFile?: FileRef
}

/** l'APK adatto a questo dispositivo: il motore a 32 bit gira solo su quello per TV */
const apkFor = (m: Manifest) => (process.arch === 'arm' && m.apkTvFile ? m.apkTvFile : m.apkFile)
interface Envelope {
  payload: string
  sig: string
}

export function compareVersions(a: string, b: string) {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return Math.sign(d)
  }
  return 0
}

/** Verifica la firma e restituisce il manifesto (o lancia un errore). */
export function openEnvelope(env: Envelope, publicKey = PUBLIC_KEY): Manifest {
  const payload = Buffer.from(env.payload, 'base64')
  const key = createPublicKey(publicKey)
  if (!verify(null, payload, key, Buffer.from(env.sig, 'base64'))) throw new Error('firma non valida')
  return JSON.parse(payload.toString('utf8')) as Manifest
}

async function fetchWithTimeout(url: string, ms: number) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'Deep-Music-Updater' } })
    if (!r.ok) throw new Error(`HTTP ${r.status} per ${url}`)
    return Buffer.from(await r.arrayBuffer())
  } finally {
    clearTimeout(timer)
  }
}

let last: { at: number; envelope: Envelope; manifest: Manifest } | null = null

async function latest(force = false) {
  if (!force && last && Date.now() - last.at < 10 * 60_000) return last
  const raw = await fetchWithTimeout(MANIFEST_URL, 10_000)
  const envelope = JSON.parse(raw.toString('utf8')) as Envelope
  last = { at: Date.now(), envelope, manifest: openEnvelope(envelope) }
  return last
}

export interface UpdateStatus {
  enabled: boolean
  current: string
  available: boolean
  version?: string
  date?: string
  /** 'ota' = si aggiorna dall'app; 'apk' = serve scaricare l'app nuova */
  kind?: 'ota' | 'apk'
  apk?: string
  /** novità di tutte le versioni dopo quella in uso, la più recente per prima */
  releases?: { version: string; date: string; notes: string[] }[]
  size?: number
  error?: string
}

export async function checkUpdate(force = false): Promise<UpdateStatus> {
  if (!updatesEnabled) return { enabled: false, current: VERSION, available: false }
  try {
    const { manifest: m } = await latest(force)
    const available = compareVersions(m.version, VERSION) > 0
    if (!available) return { enabled: true, current: VERSION, available: false, version: m.version }
    const all = [{ version: m.version, date: m.date, notes: m.notes }, ...(m.history ?? [])]
    const releases = all.filter((r) => compareVersions(r.version, VERSION) > 0).slice(0, 8)
    return {
      enabled: true,
      current: VERSION,
      available: true,
      version: m.version,
      date: m.date,
      kind: m.native > NATIVE ? 'apk' : 'ota',
      apk: m.apk,
      releases,
      size: m.native > NATIVE ? apkFor(m)?.size : m.files.ui.size + m.files.engine.size,
    }
  } catch (err) {
    return { enabled: true, current: VERSION, available: false, error: String((err as Error)?.message ?? err) }
  }
}

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex')

let applying: Promise<{ ok: true; version: string }> | null = null

/** Scarica, verifica e prepara l'aggiornamento: diventa attivo al prossimo avvio. */
export function applyUpdate() {
  applying ??= (async () => {
    if (!updatesEnabled) throw new Error('aggiornamenti non disponibili')
    const { envelope, manifest: m } = await latest(true)
    if (compareVersions(m.version, VERSION) <= 0) throw new Error('nessun aggiornamento')
    if (m.native > NATIVE) throw new Error('serve la nuova app (APK)')
    if (!/^\d+\.\d+\.\d+$/.test(m.version)) throw new Error('versione non valida')

    mkdirSync(OTA_DIR, { recursive: true })
    const dest = path.join(OTA_DIR, m.version)
    const tmp = `${dest}.tmp`
    rmSync(tmp, { recursive: true, force: true })
    mkdirSync(tmp, { recursive: true })
    const files: [keyof Manifest['files'], string][] = [
      ['ui', 'main.lynx.bundle'],
      ['engine', 'bridge.mjs'],
    ]
    for (const [k, name] of files) {
      const ref = m.files[k]
      const data = await fetchWithTimeout(ref.url, 120_000)
      if (sha256(data) !== ref.sha256) throw new Error(`file ${name} alterato o incompleto`)
      writeFileSync(path.join(tmp, name), data)
    }
    writeFileSync(path.join(tmp, 'update.json'), JSON.stringify(envelope))
    rmSync(dest, { recursive: true, force: true })
    renameSync(tmp, dest)
    writeFileSync(path.join(OTA_DIR, 'current'), m.version)
    // tiene solo la versione nuova e quella in uso (per tornare indietro)
    for (const entry of readdirSync(OTA_DIR)) {
      if (entry === m.version || entry === VERSION || entry === 'current' || entry === 'ui.path' || entry === 'apk') continue
      rmSync(path.join(OTA_DIR, entry), { recursive: true, force: true })
    }
    return { ok: true as const, version: m.version }
  })().finally(() => {
    applying = null
  })
  return applying
}

/* ------------------------------------------------------------------ APK */

/** avanzamento del download dell'APK (byte), per la barra nell'app */
export const apkProgress = { done: 0, total: 0 }
let downloadingApk: Promise<{ ok: true; version: string; path: string }> | null = null

/**
 * Scarica l'APK della versione nuova e ne controlla lo SHA-256 firmato nel
 * manifesto; l'app lo installa poi con il PackageInstaller (modulo nativo
 * DeepUpdate). Android verifica a sua volta che sia firmato con la stessa
 * chiave dell'app installata.
 */
export function downloadApk() {
  downloadingApk ??= (async () => {
    if (!updatesEnabled) throw new Error('aggiornamenti non disponibili')
    const { manifest: m } = await latest(true)
    if (compareVersions(m.version, VERSION) <= 0) throw new Error('nessun aggiornamento')
    if (!/^\d+\.\d+\.\d+$/.test(m.version)) throw new Error('versione non valida')
    const file = apkFor(m)
    const url = file?.url ?? m.apk
    if (!url) throw new Error('APK non disponibile')
    const dir = path.join(OTA_DIR, 'apk')
    mkdirSync(dir, { recursive: true })
    const dest = path.join(dir, `Deep-Music-${m.version}.apk`)
    // già scaricato e integro: si riusa
    if (existsSync(dest) && file && sha256(readFileSync(dest)) === file.sha256) return { ok: true as const, version: m.version, path: dest }
    for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { force: true })

    apkProgress.done = 0
    apkProgress.total = file?.size ?? 0
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 10 * 60_000)
    try {
      const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'Deep-Music-Updater' } })
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} per l'APK`)
      if (!apkProgress.total) apkProgress.total = Number(res.headers.get('content-length') ?? 0)
      const chunks: Buffer[] = []
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(Buffer.from(value))
        apkProgress.done += value.byteLength
      }
      const data = Buffer.concat(chunks)
      if (file && sha256(data) !== file.sha256) throw new Error('APK alterato o incompleto')
      writeFileSync(`${dest}.tmp`, data)
      renameSync(`${dest}.tmp`, dest)
    } finally {
      clearTimeout(timer)
    }
    return { ok: true as const, version: m.version, path: dest }
  })().finally(() => {
    downloadingApk = null
  })
  return downloadingApk
}

/**
 * Avvio riuscito: main.mjs conta gli avvii di una versione aggiornata e, se
 * il motore non arriva a girare per 20 secondi per 3 volte di fila, la scarta
 * e torna a quella dell'APK.
 */
export function markBootHealthy() {
  if (!OTA_DIR) return
  setTimeout(() => {
    const f = path.join(OTA_DIR, VERSION, '.boots')
    try {
      if (existsSync(f)) unlinkSync(f)
    } catch {
      /* niente da fare */
    }
  }, 20_000).unref()
}
