/**
 * Lettura dei file con cui un servizio consegna tutta la tua libreria.
 *
 *  - Spotify, «Scarica i tuoi dati»: uno ZIP con Playlist1.json, Playlist2.json…
 *    e YourLibrary.json (brani, album e artisti salvati);
 *  - CSV, anche dentro uno ZIP (un file per playlist), come quelli di Exportify
 *    e TuneMyMusic: valgono per qualsiasi servizio.
 *
 * Nessuna dipendenza: lo ZIP si legge con zlib.
 */
import { inflateRawSync } from 'node:zlib'

import type { ForeignTrack } from './import.js'

export interface ForeignLibrary {
  playlists: { name: string; tracks: ForeignTrack[] }[]
  liked: ForeignTrack[]
  albums: { artist: string; album: string }[]
  artists: string[]
}

/** oltre, non è una libreria: si evita di riempire la memoria */
const MAX_FILE = 100 * 1024 * 1024
const MAX_TOTAL = 300 * 1024 * 1024

/** File dentro uno ZIP (solo json e csv). */
export function readZip(buf: Buffer): { name: string; text: string }[] {
  // indice in fondo al file: firma PK\5\6, prima di un commento di al massimo 64 KB
  let end = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end < 0) throw new Error('Il file ZIP è incompleto: riprova a scaricarlo')
  const files = buf.readUInt16LE(end + 10)
  let at = buf.readUInt32LE(end + 16)
  let total = 0
  const out: { name: string; text: string }[] = []
  for (let n = 0; n < files && at + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) break
    const method = buf.readUInt16LE(at + 10)
    const packed = buf.readUInt32LE(at + 20)
    const nameLen = buf.readUInt16LE(at + 28)
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen)
    const local = buf.readUInt32LE(at + 42)
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32)
    if (!/\.(json|csv)$/i.test(name) || name.startsWith('__MACOSX/')) continue
    // la cronologia d'ascolto è enorme e non serve
    if (/streaming_?history/i.test(name)) continue
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) continue
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const raw = buf.subarray(start, start + packed)
    const data = method === 0 ? raw : method === 8 ? inflateRawSync(raw, { maxOutputLength: MAX_FILE }) : null
    if (!data) continue
    total += data.length
    if (total > MAX_TOTAL) throw new Error('File troppo grande')
    out.push({ name, text: data.toString('utf8') })
  }
  return out
}

/** Righe di un CSV: virgolette, a capo dentro i campi, virgola o punto e virgola. */
export function readCsv(text: string): string[][] {
  const src = text.replace(/^\ufeff/, '')
  const head = src.slice(0, src.indexOf('\n') < 0 ? undefined : src.indexOf('\n'))
  const sep = head.split(';').length > head.split(',').length ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (src[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (ch === '"') quoted = true
    else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell.replace(/\r$/, ''))
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) rows.push([...row, cell.replace(/\r$/, '')])
  return rows.filter((r) => r.some((c) => c.trim()))
}

const LIKED = /^(liked[ _]?songs?|brani (preferiti|che ti piacciono)|your music|favorites?|preferiti)$/i

function fromCsv(name: string, text: string, lib: ForeignLibrary) {
  const [head, ...rows] = readCsv(text)
  if (!head) return
  const keys = head.map((h) => h.trim().toLowerCase())
  const col = (...names: string[]) => names.map((n) => keys.indexOf(n)).find((i) => i >= 0) ?? -1
  const title = col('track name', 'title', 'titolo', 'track', 'song', 'name')
  const artist = col('artist name(s)', 'artist name', 'artist', 'artista', 'artists')
  const album = col('album name', 'album')
  const ms = col('duration (ms)', 'track duration (ms)', 'duration_ms')
  const list = col('playlist name', 'playlist')
  if (title < 0 || artist < 0) return
  const file = name.replace(/^.*\//, '').replace(/\.csv$/i, '').replace(/_/g, ' ').trim()
  const groups = new Map<string, ForeignTrack[]>()
  for (const r of rows) {
    if (!r[title]?.trim() || !r[artist]?.trim()) continue
    const key = (list >= 0 && r[list]?.trim()) || file || 'Playlist importata'
    const dur = ms >= 0 ? Number(r[ms]) : 0
    const t: ForeignTrack = {
      title: r[title].trim(),
      // Exportify separa gli artisti con «;», gli altri con la virgola
      artist: r[artist].split(';').map((x) => x.trim()).filter(Boolean).join(', '),
      album: album >= 0 ? r[album]?.trim() || undefined : undefined,
      duration: dur > 0 ? Math.round(dur / 1000) : undefined,
      sure: true,
    }
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  for (const [key, tracks] of groups) {
    if (LIKED.test(key)) lib.liked.push(...tracks)
    else lib.playlists.push({ name: key, tracks })
  }
}

type Row = Record<string, any>
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

function fromJson(text: string, lib: ForeignLibrary) {
  let data: Row
  try {
    data = JSON.parse(text) as Row
  } catch {
    return
  }
  if (!data || typeof data !== 'object') return
  for (const p of Array.isArray(data.playlists) ? (data.playlists as Row[]) : []) {
    const tracks: ForeignTrack[] = []
    for (const it of Array.isArray(p?.items) ? (p.items as Row[]) : []) {
      const t = it?.track as Row | null
      if (str(t?.trackName) && str(t?.artistName)) tracks.push({ title: str(t!.trackName), artist: str(t!.artistName), album: str(t!.albumName) || undefined, sure: true })
    }
    if (tracks.length) lib.playlists.push({ name: str(p.name) || 'Playlist', tracks })
  }
  // YourLibrary.json
  for (const t of Array.isArray(data.tracks) ? (data.tracks as Row[]) : []) {
    if (str(t?.track) && str(t?.artist)) lib.liked.push({ title: str(t.track), artist: str(t.artist), album: str(t.album) || undefined, sure: true })
  }
  for (const a of Array.isArray(data.albums) ? (data.albums as Row[]) : []) if (str(a?.album)) lib.albums.push({ artist: str(a.artist), album: str(a.album) })
  for (const a of Array.isArray(data.artists) ? (data.artists as Row[]) : []) if (str(a?.name)) lib.artists.push(str(a.name))
}

export function parseLibrary(name: string, buf: Buffer): ForeignLibrary {
  const lib: ForeignLibrary = { playlists: [], liked: [], albums: [], artists: [] }
  const zip = buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50
  const files = zip ? readZip(buf) : [{ name, text: buf.toString('utf8') }]
  for (const f of files) {
    if (/^\s*[[{]/.test(f.text.slice(0, 200).replace(/^\ufeff/, ''))) fromJson(f.text.replace(/^\ufeff/, ''), lib)
    else fromCsv(f.name, f.text, lib)
  }
  if (!lib.playlists.length && !lib.liked.length && !lib.albums.length && !lib.artists.length) {
    throw new Error('In questo file non ci sono playlist né brani: scegli lo ZIP che ti ha mandato Spotify, o un CSV')
  }
  return lib
}
