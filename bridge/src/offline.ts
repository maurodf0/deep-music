/**
 * Musica offline: i brani scaricati vivono nella cartella privata dell'app e
 * lo stream li serve da lì (anche ad Android Auto e senza connessione).
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'

import type { Track } from '../../shared/music.js'
import { downloadAudio } from './stream.js'

const DIR = path.join(process.env.DATA_DIR ?? path.resolve('data'), 'offline')
const INDEX = path.join(DIR, 'index.json')

interface Entry {
  track: Track
  bytes: number
  mime: string
  at: number
  /** per il volume uniforme anche senza rete */
  loudnessDb?: number
  /** ultimo ascolto dal file scaricato (ms epoch) */
  played?: number
}

/* ------------------------------------------------- spazio dei download */
/**
 * Regole dello spazio: tetto massimo (si liberano i brani ascoltati meno di
 * recente) e pulizia dei brani che non ascolti da N giorni. 0 = nessun limite.
 */
export interface OfflineSettings {
  limitMb: number
  cleanDays: number
}
const SETTINGS = path.join(DIR, 'settings.json')
let settings: OfflineSettings | null = null
export function offlineSettings(): OfflineSettings {
  if (settings) return settings
  try {
    settings = { limitMb: 0, cleanDays: 0, ...(existsSync(SETTINGS) ? JSON.parse(readFileSync(SETTINGS, 'utf8')) : {}) }
  } catch {
    settings = { limitMb: 0, cleanDays: 0 }
  }
  return settings!
}
export function setOfflineSettings(next: Partial<OfflineSettings>) {
  const cur = offlineSettings()
  settings = {
    limitMb: Math.max(0, Math.round(Number(next.limitMb ?? cur.limitMb) || 0)),
    cleanDays: Math.max(0, Math.round(Number(next.cleanDays ?? cur.cleanDays) || 0)),
  }
  mkdirSync(DIR, { recursive: true })
  writeFileSync(SETTINGS, JSON.stringify(settings))
  enforceLimits()
}
const lastUse = (e: Entry) => Math.max(e.played ?? 0, e.at)
/** Applica pulizia e tetto; restituisce quanti brani ha tolto. */
export function enforceLimits(keep?: string): number {
  const idx = load()
  const { limitMb, cleanDays } = offlineSettings()
  const out: string[] = []
  if (cleanDays > 0) {
    const old = Date.now() - cleanDays * 86_400_000
    for (const [id, e] of Object.entries(idx)) if (id !== keep && lastUse(e) < old) out.push(id)
  }
  if (limitMb > 0) {
    const cap = limitMb * 1048576
    let total = Object.entries(idx)
      .filter(([id]) => !out.includes(id))
      .reduce((s, [, e]) => s + e.bytes, 0)
    const byAge = Object.entries(idx)
      .filter(([id]) => id !== keep && !out.includes(id))
      .sort((a, b) => lastUse(a[1]) - lastUse(b[1]))
    for (const [id, e] of byAge) {
      if (total <= cap) break
      out.push(id)
      total -= e.bytes
    }
  }
  if (out.length) removeOffline(out)
  return out.length
}
/** spazio libero sul disco dell'app (byte), se il sistema lo dice */
function freeBytes(): number | undefined {
  try {
    const st = statfsSync(DIR)
    return Number(st.bavail) * Number(st.bsize)
  } catch {
    return undefined
  }
}
let playedDirty: ReturnType<typeof setTimeout> | null = null
function markPlayed(id: string) {
  const e = load()[id]
  if (!e) return
  e.played = Date.now()
  if (!playedDirty) playedDirty = setTimeout(() => ((playedDirty = null), save()), 5000)
}

let index: Record<string, Entry> | null = null
const jobs = new Map<string, { done: number; total: number; error?: string }>()
const queue: Array<{ id: string; track: Track }> = []
let running = 0
const MAX_PARALLEL = 2

function load(): Record<string, Entry> {
  if (index) return index
  mkdirSync(DIR, { recursive: true })
  try {
    index = existsSync(INDEX) ? JSON.parse(readFileSync(INDEX, 'utf8')) : {}
  } catch {
    index = {}
  }
  return index!
}
const save = () => writeFileSync(INDEX, JSON.stringify(index))
const fileOf = (id: string) => path.join(DIR, `${id.replace(/[^\w-]/g, '_')}.m4a`)
const lyricsOf = (id: string) => path.join(DIR, `${id.replace(/[^\w-]/g, '_')}.lyrics.json`)

/** testi dei brani scaricati: chi li cerca (index.ts) e dove si salvano */
let lyricsFetcher: ((t: Track) => Promise<unknown>) | null = null
export function setLyricsFetcher(fn: (t: Track) => Promise<unknown>) {
  lyricsFetcher = fn
}
/** testo salvato con il brano (anche senza rete), null se non c'è */
export function offlineLyrics<T>(id: string): T | null {
  try {
    return existsSync(lyricsOf(id)) ? (JSON.parse(readFileSync(lyricsOf(id), 'utf8')) as T) : null
  } catch {
    return null
  }
}
async function saveLyrics(t: Track) {
  if (!lyricsFetcher || existsSync(lyricsOf(t.id))) return
  try {
    const all = await lyricsFetcher(t)
    if (Array.isArray(all) && all.length) writeFileSync(lyricsOf(t.id), JSON.stringify(all))
  } catch {
    /* il testo è facoltativo: senza, il brano suona lo stesso */
  }
}

/** volume del brano scaricato: null se non è offline, undefined se non si sa */
export function offlineLoudness(id: string): number | undefined | null {
  const e = load()[id]
  return e && existsSync(fileOf(id)) ? e.loudnessDb : null
}

export const isOffline = (id: string) => !!load()[id] && existsSync(fileOf(id))

export function listOffline() {
  const idx = load()
  const tracks = Object.values(idx)
    .sort((a, b) => b.at - a.at)
    .map((e) => e.track)
  const bytes = Object.values(idx).reduce((s, e) => s + e.bytes, 0)
  const pending = [...jobs.entries()].map(([id, j]) => ({ id, ...j }))
  const items = Object.entries(idx).map(([id, e]) => ({ id, bytes: e.bytes, at: e.at, played: e.played }))
  return { tracks, bytes, pending, items, free: freeBytes(), settings: offlineSettings() }
}

export function enqueue(tracks: Track[]) {
  const idx = load()
  for (const t of tracks) {
    if (idx[t.id] || jobs.has(t.id)) continue
    jobs.set(t.id, { done: 0, total: 0 })
    queue.push({ id: t.id, track: t })
  }
  pump()
}

function pump() {
  while (running < MAX_PARALLEL && queue.length) {
    const job = queue.shift()!
    running++
    run(job).finally(() => {
      running--
      pump()
    })
  }
}

async function run(job: { id: string; track: Track }) {
  // errori temporanei di YouTube: fino a 3 tentativi con pausa crescente
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ok = await runOnce(job, attempt === 3)
    if (ok) return
    await new Promise((r) => setTimeout(r, attempt * 2000))
  }
}

async function runOnce({ id, track }: { id: string; track: Track }, last: boolean): Promise<boolean> {
  const part = fileOf(id) + '.part'
  const fh = await open(part, 'w')
  try {
    const { bytes, mime, loudnessDb } = await downloadAudio(
      id,
      async (chunk) => {
        await fh.write(chunk)
      },
      (done, total) => jobs.set(id, { done, total }),
    )
    await fh.close()
    renameSync(part, fileOf(id))
    load()[id] = { track, bytes, mime, at: Date.now(), loudnessDb }
    save()
    jobs.delete(id)
    void saveLyrics(track)
    enforceLimits(id)
    return true
  } catch (err) {
    await fh.close().catch(() => {})
    rmSync(part, { force: true })
    console.error(`[offline] ${id}:`, (err as Error).message)
    if (!last) return false
    jobs.set(id, { done: 0, total: 0, error: (err as Error).message })
    // l'errore resta visibile per un po', poi si può riprovare
    setTimeout(() => jobs.delete(id), 60_000)
    return false
  }
}

export function removeOffline(ids: string[]) {
  const idx = load()
  for (const id of ids) {
    rmSync(fileOf(id), { force: true })
    rmSync(lyricsOf(id), { force: true })
    delete idx[id]
  }
  save()
}

/** Risposta HTTP dal file locale, con supporto Range. */
/** formato del file scaricato (null se il brano non è scaricato) */
export function offlineMime(id: string): string | null {
  return isOffline(id) ? load()[id].mime || 'audio/mp4' : null
}

export function serveOffline(id: string, range: string | undefined): Response | null {
  if (!isOffline(id)) return null
  // un ascolto per richiesta senza Range o dall'inizio del file
  if (!range || /bytes=0-/.test(range)) markPlayed(id)
  const file = fileOf(id)
  const total = statSync(file).size
  const mime = load()[id].mime || 'audio/mp4'
  const m = range?.match(/bytes=(\d*)-(\d*)/)
  let from = 0
  let to = total - 1
  if (m) {
    if (m[1]) from = Number(m[1])
    if (m[2]) to = Math.min(Number(m[2]), total - 1)
    if (!m[1] && m[2]) {
      from = Math.max(0, total - Number(m[2]))
      to = total - 1
    }
    if (from >= total) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } })
  }
  const body = Readable.toWeb(createReadStream(file, { start: from, end: to })) as unknown as ReadableStream
  const headers = new Headers({
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Content-Length': String(to - from + 1),
  })
  if (m) headers.set('Content-Range', `bytes ${from}-${to}/${total}`)
  return new Response(body, { status: m ? 206 : 200, headers })
}
