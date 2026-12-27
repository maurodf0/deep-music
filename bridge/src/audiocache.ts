/**
 * Memoria degli ultimi ascolti.
 *
 * Mentre un brano suona, i pezzi che passano dal proxy restano su disco: chi
 * lo riascolta lo sente subito, anche senza rete e senza consumare dati. Non è
 * un download: oltre lo spazio scelto escono i brani ascoltati meno di recente.
 *
 * Un file per brano, a blocchi fissi: saltando avanti e indietro si salvano
 * comunque solo i blocchi interi, e il file è completo quando ci sono tutti.
 */
import { constants, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statfsSync, writeFileSync } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'

export const BLOCK = 256 * 1024
/** podcast ed esibizioni lunghe: troppo spazio per una memoria di passaggio */
const MAX_TRACK = 30 * 1024 * 1024
const DEFAULT_MB = 500
/** sotto questo spazio libero non si scrive più niente */
const MIN_FREE = 500 * 1024 * 1024

const DIR = path.join(process.env.DATA_DIR ?? path.resolve('data'), 'recent')
const INDEX = path.join(DIR, 'index.json')

export interface Kept {
  itag: number
  total: number
  mime: string
  loudnessDb?: number
  /** qualità scelta quando è stato salvato: se cambia, si riscarica */
  quality: string
  /** un carattere per blocco: 1 = c'è */
  have: string
  /** ultimo ascolto */
  at: number
}

interface Index {
  limitMb: number
  tracks: Record<string, Kept>
}

let index: Index | null = null
function load(): Index {
  if (index) return index
  try {
    const saved = existsSync(INDEX) ? (JSON.parse(readFileSync(INDEX, 'utf8')) as Partial<Index>) : {}
    index = { limitMb: saved.limitMb ?? DEFAULT_MB, tracks: saved.tracks ?? {} }
  } catch {
    index = { limitMb: DEFAULT_MB, tracks: {} }
  }
  return index
}
let dirty: ReturnType<typeof setTimeout> | null = null
function save(now = false) {
  if (dirty && !now) return
  if (dirty) clearTimeout(dirty)
  const write = () => {
    dirty = null
    try {
      mkdirSync(DIR, { recursive: true })
      writeFileSync(`${INDEX}.tmp`, JSON.stringify(load()))
      renameSync(`${INDEX}.tmp`, INDEX)
    } catch {
      /* disco pieno: la memoria vale solo per questa sessione */
    }
  }
  if (now) write()
  else {
    dirty = setTimeout(write, 2000)
    dirty.unref?.()
  }
}

const fileOf = (id: string) => path.join(DIR, `${id.replace(/[^\w-]/g, '_')}.audio`)
const blocksOf = (total: number) => Math.ceil(total / BLOCK)
const count = (k: Kept) => k.have.split('1').length - 1
const bytesOf = (k: Kept) => Math.min(k.total, count(k) * BLOCK)

/** Brano in memoria (anche a metà) nella qualità di adesso. */
export function kept(id: string, quality: string): Kept | null {
  try {
    const k = load().tracks[id]
    return k && k.quality === quality && existsSync(fileOf(id)) ? k : null
  } catch {
    return null
  }
}
export const isWhole = (k: Kept | null): k is Kept => !!k && !k.have.includes('0')

export function forget(id: string) {
  delete load().tracks[id]
  try {
    rmSync(fileOf(id), { force: true })
  } catch {
    /* Windows: file ancora aperto o bloccato; resta un file orfano, la musica non si ferma */
  }
  save()
}

/** Il brano sta per suonare: prepara (o ritrova) il suo posto. null = non si tiene. */
export function keep(id: string, s: Omit<Kept, 'have' | 'at'>): Kept | null {
  // la memoria è un di più: un errore qui non deve mai fermare la musica
  try {
    return keepTrack(id, s)
  } catch (e) {
    console.error('[audiocache] keep', e)
    return null
  }
}

function keepTrack(id: string, s: Omit<Kept, 'have' | 'at'>): Kept | null {
  const idx = load()
  if (idx.limitMb <= 0 || s.total > MAX_TRACK || freeBytes() < MIN_FREE) return null
  const old = idx.tracks[id]
  if (old && old.itag === s.itag && old.total === s.total && old.quality === s.quality && existsSync(fileOf(id))) {
    old.at = Date.now()
    save()
    return old
  }
  if (old) forget(id)
  const fresh: Kept = { ...s, have: '0'.repeat(blocksOf(s.total)), at: Date.now() }
  idx.tracks[id] = fresh
  return fresh
}

export function touch(k: Kept) {
  k.at = Date.now()
  save()
}

/** I byte da `a` a `b` compresi, se ci sono tutti. */
export async function readKept(id: string, k: Kept, a: number, b: number): Promise<Uint8Array | null> {
  if (k.have.slice(Math.floor(a / BLOCK), Math.floor(b / BLOCK) + 1).includes('0')) return null
  try {
    const f = await open(fileOf(id), 'r')
    try {
      const buf = new Uint8Array(b - a + 1)
      let done = 0
      while (done < buf.length) {
        const { bytesRead } = await f.read(buf, done, buf.length - done, a + done)
        if (!bytesRead) return null
        done += bytesRead
      }
      return buf
    } finally {
      await f.close()
    }
  } catch {
    return null
  }
}

/** Salva i blocchi interi contenuti nel pezzo che comincia a `a`. */
export async function storeKept(id: string, k: Kept, a: number, buf: Uint8Array): Promise<void> {
  // nel frattempo sostituito o tolto
  if (load().tracks[id] !== k) return
  const end = a + buf.length
  const first = Math.ceil(a / BLOCK)
  const last = end >= k.total ? blocksOf(k.total) : Math.floor(end / BLOCK)
  if (last <= first) return
  if (!k.have.slice(first, last).includes('0')) return
  const from = first * BLOCK
  const part = buf.subarray(from - a, Math.min(last * BLOCK, k.total) - a)
  try {
    mkdirSync(DIR, { recursive: true })
    // si crea se manca, senza mai troncare: due pezzi possono arrivare insieme
    const f = await open(fileOf(id), constants.O_RDWR | constants.O_CREAT)
    try {
      await f.write(part, 0, part.length, from)
    } finally {
      await f.close()
    }
    if (load().tracks[id] !== k) return
    k.have = k.have.slice(0, first) + '1'.repeat(last - first) + k.have.slice(last)
    trim(id)
    save()
  } catch {
    /* non salvato: il brano suona lo stesso */
  }
}

/** Oltre lo spazio scelto escono i meno recenti (mai quello che sta suonando). */
function trim(playing?: string) {
  const idx = load()
  const cap = idx.limitMb * 1048576
  let used = Object.values(idx.tracks).reduce((s, k) => s + bytesOf(k), 0)
  const old = Object.entries(idx.tracks)
    .filter(([id]) => id !== playing)
    .sort((x, y) => x[1].at - y[1].at)
  for (const [id, k] of old) {
    if (used <= cap) return
    used -= bytesOf(k)
    forget(id)
  }
}

function freeBytes(): number {
  try {
    const st = statfsSync(existsSync(DIR) ? DIR : path.dirname(path.dirname(DIR)))
    return Number(st.bavail) * Number(st.bsize)
  } catch {
    return Infinity
  }
}

export function recentInfo() {
  const idx = load()
  const all = Object.values(idx.tracks)
  return { limitMb: idx.limitMb, bytes: all.reduce((s, k) => s + bytesOf(k), 0), tracks: all.filter((k) => isWhole(k)).length }
}
export function setRecentLimit(mb: number) {
  load().limitMb = Math.max(0, Math.min(20_480, Math.round(Number(mb) || 0)))
  trim()
  save(true)
  return recentInfo()
}
export function clearRecent() {
  for (const id of Object.keys(load().tracks)) forget(id)
  save(true)
  return recentInfo()
}
