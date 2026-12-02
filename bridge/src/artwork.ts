import { fold } from './fold.js'
/**
 * Copertine "vere" per i brani che YouTube Music restituisce come video
 * musicali (miniatura 16:9 di i.ytimg.com con un fotogramma del video).
 *
 * Per ogni video cerchiamo la versione "brano" (traccia audio ufficiale) e
 * ne prendiamo la copertina quadrata dell'album. Il riscontro deve essere
 * certo: stesso titolo (ripulito da "Official Video", "Visual", …) e almeno
 * un artista in comune. Se non lo è, teniamo la miniatura del video: una
 * copertina sbagliata è peggio di un fotogramma.
 *
 * I risultati finiscono in una cache su disco (data/artwork-cache.json).
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { AlbumRef, ArtistRef, Track } from '../../shared/music.js'
import { cached, HOUR } from './cache.js'
import { artworkOf, toTrack } from './normalize.js'
import { getYT } from './yt.js'

type Node = any
const DAY = 24 * HOUR

export const isVideoThumb = (url?: string) => !!url && /i\.ytimg\.com\//.test(url)

const NOISE =
  /\s*[([][^)\]]*(official|ufficiale|video|videoclip|lyric|lyrics|testo|visual|visualizer|audio|4k|hd|remaster|prod\.?)[^)\]]*[)\]]/gi
export const cleanTitle = (t: string) =>
  t
    .replace(NOISE, '')
    .replace(/\s*\|.*$/, '') // "… | Prod. X", "… | Official Video"
    .replace(/\s+[-–]\s*(official|lyric|video|visual).*$/i, '')
    .trim()

const norm = (s: string) =>
  fold(s)
    .replace(/\b(feat|ft|con|with)\b.*$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

function titleMatch(a: string, b: string): boolean {
  const x = norm(cleanTitle(a))
  const y = norm(cleanTitle(b))
  if (!x || !y) return false
  if (x === y) return true
  const [s, l] = x.length < y.length ? [x, y] : [y, x]
  return l.startsWith(s) && s.length / l.length >= 0.7
}

function sameArtist(a: ArtistRef[], b: ArtistRef[]): boolean {
  const ids = new Set(a.map((x) => x.id).filter(Boolean))
  if (b.some((x) => x.id && ids.has(x.id))) return true
  const names = new Set(a.map((x) => norm(x.name)))
  return b.some((x) => names.has(norm(x.name)))
}

/* ------------------------------------------------------- cache persistente */
const FILE = path.join(process.env.DATA_DIR ?? path.resolve('data'), 'artwork-cache.json')
type Entry = { artwork: string; album?: AlbumRef } | null
let disk: Record<string, Entry> | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null

async function diskCache(): Promise<Record<string, Entry>> {
  if (!disk) {
    try {
      disk = JSON.parse(await readFile(FILE, 'utf8'))
    } catch {
      disk = {}
    }
  }
  return disk!
}
function persist() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(async () => {
    await mkdir(path.dirname(FILE), { recursive: true })
    await writeFile(`${FILE}.tmp`, JSON.stringify(disk))
    await rename(`${FILE}.tmp`, FILE)
  }, 2000)
}

/* ------------------------------------------------------------- risoluzione */
export function albumCover(albumId: string): Promise<string | undefined> {
  return cached(`cover:${albumId}`, 30 * DAY, async () => {
    const yt = await getYT()
    const album: Node = await yt.music.getAlbum(albumId)
    return artworkOf(album.header)
  })
}

async function resolve(track: Track): Promise<Entry> {
  // 1) album noto: la sua copertina è quella giusta per definizione
  if (track.album?.id) {
    const cover = await albumCover(track.album.id).catch(() => undefined)
    if (cover) return { artwork: cover }
  }
  // 2) cerca la versione "brano" e accetta solo un riscontro certo.
  //    Titoli "Artista - Titolo" (caricati da etichette/canali terzi) diventano
  //    un secondo candidato con l'artista estratto dal titolo.
  const candidates: Array<{ title: string; artists: ArtistRef[] }> = [{ title: cleanTitle(track.title), artists: track.artists }]
  const dash = cleanTitle(track.title).match(/^(.+?)\s+[-–]\s+(.+)$/)
  if (dash) candidates.unshift({ title: dash[2], artists: [{ name: dash[1] }, ...track.artists] })

  const yt = await getYT()
  for (const c of candidates) {
    const artist = c.artists[0]?.name ?? ''
    if (!artist) continue
    const res: Node = await yt.music.search(`${c.title} ${artist}`, { type: 'song' })
    const songs = (res.contents ?? []).flatMap((s: Node) => s.contents ?? []).slice(0, 6)
    for (const n of songs) {
      const t = toTrack(n)
      if (!t?.artwork || isVideoThumb(t.artwork)) continue
      if (titleMatch(c.title, t.title) && sameArtist(c.artists, t.artists)) {
        return { artwork: t.artwork, album: t.album }
      }
    }
  }
  return null
}

export async function songArtwork(track: Track): Promise<Entry> {
  const store = await diskCache()
  if (track.id in store) return store[track.id]
  return cached(`songart:${track.id}`, DAY, async () => {
    const r = await resolve(track).catch(() => undefined)
    // su disco solo i riscontri certi: i "non trovato" si ritentano dopo un giorno
    if (r) {
      store[track.id] = r
      persist()
    }
    return r ?? null
  })
}

/**
 * Sostituisce in place le miniature video con le copertine degli album.
 * Concorrenza limitata per non martellare YouTube.
 */
export async function fixArtworks(tracks: Track[], limit = 60): Promise<void> {
  const targets = tracks.filter((t) => isVideoThumb(t.artwork)).slice(0, limit)
  const queue = [...targets]
  const workers = Array.from({ length: 6 }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      const r = await songArtwork(t)
      if (r?.artwork) {
        t.artwork = r.artwork
        if (!t.album && r.album) t.album = r.album
      }
    }
  })
  await Promise.all(workers)
}

/** Nelle risposte "up next" il wrapper contiene anche la versione brano (counterpart). */
export function preferSongCounterpart(n: Node): Node {
  if (n?.type !== 'PlaylistPanelVideoWrapper') return n
  const primary = n.primary
  const cp: Node[] = Array.isArray(n.counterpart) ? n.counterpart : n.counterpart ? [n.counterpart] : []
  const song = cp.map((c) => c?.video ?? c).find((c) => c?.thumbnail && !isVideoThumb(artworkOf(c)))
  if (!song) return primary
  // teniamo l'id del video originale (stessa riproduzione), ma copertina/album del brano
  return { ...primary, thumbnail: song.thumbnail, album: primary.album ?? song.album }
}
