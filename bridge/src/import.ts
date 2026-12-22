/**
 * Importazione di playlist da altri servizi.
 *
 * Spotify: niente chiavi né accesso. Si legge la pagina "embed" pubblica
 * della playlist/album/brano (la stessa che i siti incorporano), che contiene
 * titoli, artisti e durate; se la playlist è più lunga di quanto mostra
 * l'embed si prova a scorrerla con il token anonimo della stessa pagina.
 * Ogni brano viene poi cercato su YouTube Music e scelto confrontando
 * titolo, artista e durata.
 *
 * Elenco di testo: una riga per brano («Artista - Titolo»), per portare
 * playlist da qualsiasi servizio (Apple Music, Tidal, appunti…).
 */
import type { Track } from '../../shared/music.js'
import { fixArtworks } from './artwork.js'
import { cached, HOUR } from './cache.js'
import { fold } from './fold.js'
import { toTrack } from './normalize.js'
import { getYT } from './yt.js'

type Node = any

export interface ForeignTrack {
  title: string
  artist: string
  /** secondi */
  duration?: number
  album?: string
  /** titolo e artista sono certi (file di un servizio): l'artista deve corrispondere */
  sure?: boolean
}

export interface ImportResult {
  source: 'spotify' | 'text'
  kind: 'playlist' | 'album' | 'track' | 'list'
  title: string
  description?: string
  artwork?: string
  total: number
  tracks: Track[]
  /** brani non trovati su YouTube Music ("Artista - Titolo") */
  missing: string[]
}

const MAX_TRACKS = 300
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'

/* ------------------------------------------------------------- Spotify */

export function parseSpotifyUrl(raw: string): { kind: 'playlist' | 'album' | 'track'; id: string } | null {
  const s = raw.trim()
  const uri = s.match(/^spotify:(playlist|album|track):([A-Za-z0-9]{10,40})/)
  if (uri) return { kind: uri[1] as 'playlist', id: uri[2] }
  const url = s.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|track)\/([A-Za-z0-9]{10,40})/i)
  if (url) return { kind: url[1].toLowerCase() as 'playlist', id: url[2] }
  return null
}

/** Primo oggetto (in profondità) che soddisfa il test. */
function find(node: Node, test: (n: Node) => boolean, depth = 0): Node | undefined {
  if (!node || typeof node !== 'object' || depth > 12) return undefined
  if (test(node)) return node
  for (const v of Object.values(node)) {
    const hit = find(v, test, depth + 1)
    if (hit) return hit
  }
  return undefined
}

const artistsOf = (n: Node): string =>
  Array.isArray(n?.artists) ? n.artists.map((a: Node) => a?.name ?? a?.profile?.name).filter(Boolean).join(', ') : String(n?.subtitle ?? '')

const secs = (ms: unknown) => (typeof ms === 'number' && ms > 0 ? Math.round(ms > 10000 ? ms / 1000 : ms) : undefined)

async function spotifyEmbed(kind: string, id: string) {
  const res = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, { headers: { 'User-Agent': UA, 'Accept-Language': 'it-IT,it;q=0.9,en;q=0.8' } })
  if (res.status === 404) throw new Error('Playlist non trovata: è pubblica?')
  if (!res.ok) throw new Error(`Spotify non risponde (${res.status})`)
  const html = await res.text()
  const json = html.match(/<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
  if (!json) throw new Error('Formato della pagina Spotify cambiato')
  const data = JSON.parse(json)
  const entity = find(data, (n) => (Array.isArray(n.trackList) || n.type === 'track' || n.type === 'episode') && typeof (n.name ?? n.title) === 'string')
  if (!entity) throw new Error('Nessun brano nella pagina Spotify')
  const token: string | undefined = find(data, (n) => typeof n.accessToken === 'string')?.accessToken
  const cover: Node[] = entity.coverArt?.sources ?? entity.visualIdentity?.image ?? []
  const artwork = [...cover].sort((a, b) => (b?.width ?? 0) - (a?.width ?? 0))[0]?.url
  const list: ForeignTrack[] = Array.isArray(entity.trackList)
    ? entity.trackList.map((t: Node) => ({ title: String(t.title ?? t.name ?? ''), artist: artistsOf(t), duration: secs(t.duration) }))
    : [{ title: String(entity.name ?? entity.title), artist: artistsOf(entity), duration: secs(entity.duration?.totalMilliseconds ?? entity.duration) }]
  return {
    title: String(entity.name ?? entity.title ?? 'Playlist Spotify'),
    description: typeof entity.description === 'string' ? entity.description.replace(/<[^>]+>/g, '') : undefined,
    subtitle: typeof entity.subtitle === 'string' ? entity.subtitle : undefined,
    artwork,
    token,
    list: list.filter((t) => t.title),
  }
}

/** L'embed mostra al massimo ~100 brani: il resto (se si può) dall'API con il token anonimo della pagina. */
async function spotifyRest(id: string, token: string, from: number): Promise<ForeignTrack[]> {
  const out: ForeignTrack[] = []
  for (let offset = from; offset < MAX_TRACKS; offset += 100) {
    const res = await fetch(
      `https://api.spotify.com/v1/playlists/${id}/tracks?offset=${offset}&limit=100&fields=items(track(name,duration_ms,artists(name))),next`,
      { headers: { Authorization: `Bearer ${token}`, 'User-Agent': UA } },
    )
    if (!res.ok) break
    const page = (await res.json()) as { items?: Node[]; next?: string | null }
    for (const it of page.items ?? []) {
      const t = it?.track
      if (t?.name) out.push({ title: t.name, artist: artistsOf(t), duration: secs(t.duration_ms) })
    }
    if (!page.next) break
  }
  return out
}

/* ------------------------------------------------------------- abbinamento */

const clean = (s: string) =>
  fold(s)
    .replace(/\((feat|ft|con|with)[^)]*\)|\[[^\]]*\]|\s-\s*(remaster|live|radio edit|mono|stereo).*$/gi, '')
    // lettere latine, cifre e gli altri alfabeti (niente \p{…}: il Node del telefono non ha ICU)
    .replace(/[^a-z0-9\u0370-\uffff]+/g, ' ')
    .trim()

/** somiglianza tra due testi: quota di parole in comune (0–1) */
export function overlap(a: string, b: string): number {
  const A = new Set(clean(a).split(' ').filter(Boolean))
  const B = new Set(clean(b).split(' ').filter(Boolean))
  if (!A.size || !B.size) return 0
  let n = 0
  for (const w of A) if (B.has(w)) n++
  return n / Math.min(A.size, B.size)
}

/** versioni diverse dello stesso titolo: chi cercava l'originale non vuole il karaoke */
const VERSION = /\b(live|remix|karaoke|instrumental|strumentale|cover|acoustic|acustic[ao]|sped up|slowed|nightcore|8d)\b/i

export function score(f: ForeignTrack, t: Track): number {
  if (f.sure) {
    if (!overlap(f.artist, t.artists.map((a) => a.name).join(' ')) || !overlap(f.title, t.title)) return 0
    const same = VERSION.test(f.title) === VERSION.test(t.title)
    return scoreOne(f, t) + (f.album && t.album?.name ? overlap(f.album, t.album.name) * 0.5 : 0) - (same ? 0 : 1)
  }
  // negli elenchi scritti a mano l'ordine artista/titolo non è sicuro: si provano entrambi
  if (!f.duration && f.artist) return Math.max(scoreOne(f, t), scoreOne({ title: f.artist, artist: f.title }, t))
  return scoreOne(f, t)
}

function scoreOne(f: ForeignTrack, t: Track): number {
  let s = overlap(f.title, t.title) * 2 + overlap(f.artist, t.artists.map((a) => a.name).join(' ')) * 1.5
  if (f.duration && t.duration) {
    const d = Math.abs(f.duration - t.duration)
    s += d <= 3 ? 1 : d <= 10 ? 0.5 : d > 40 ? -1 : 0
  }
  if (t.isVideo) s -= 0.3
  return s
}

/** Il brano di YouTube Music che corrisponde meglio (o null). */
export function matchTrack(f: ForeignTrack): Promise<Track | null> {
  const key = `match:${clean(f.artist)}|${clean(f.title)}|${f.duration ?? ''}`
  return cached(key, 24 * HOUR, async () => {
    const yt = await getYT()
    const q = `${f.title} ${f.artist.split(',')[0]}`.trim()
    const res: Node = await yt.music.search(q, { type: 'song' })
    const found: Track[] = []
    for (const sec of (res?.contents ?? []) as Node[]) {
      for (const n of (sec.contents ?? []) as Node[]) {
        const t = toTrack(n)
        if (t) found.push(t)
        if (found.length >= 5) break
      }
    }
    const best = found.map((t) => ({ t, s: score(f, t) })).sort((a, b) => b.s - a.s)[0]
    return best && best.s >= 1.2 ? best.t : null
  })
}

/** Cerca tutti i brani, pochi alla volta, mantenendo l'ordine. */
async function matchAll(list: ForeignTrack[]): Promise<{ tracks: Track[]; missing: string[] }> {
  const results: (Track | null)[] = new Array(list.length).fill(null)
  let next = 0
  const worker = async () => {
    while (next < list.length) {
      const k = next++
      try {
        results[k] = await matchTrack(list[k])
      } catch {
        results[k] = null
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, list.length) }, worker))
  const seen = new Set<string>()
  const tracks: Track[] = []
  const missing: string[] = []
  results.forEach((t, k) => {
    if (!t) missing.push(`${list[k].artist} - ${list[k].title}`)
    else if (!seen.has(t.id)) {
      seen.add(t.id)
      tracks.push(t)
    }
  })
  await fixArtworks(tracks, 120)
  return { tracks, missing }
}

export async function importSpotify(raw: string): Promise<ImportResult> {
  const ref = parseSpotifyUrl(raw)
  if (!ref) throw new Error('Link Spotify non valido')
  return cached(`import:spotify:${ref.kind}:${ref.id}`, HOUR, async () => {
    const page = await spotifyEmbed(ref.kind, ref.id)
    let list = page.list
    if (ref.kind === 'playlist' && page.token && list.length >= 100) {
      const rest = await spotifyRest(ref.id, page.token, list.length).catch(() => [])
      list = [...list, ...rest]
    }
    list = list.slice(0, MAX_TRACKS)
    const { tracks, missing } = await matchAll(list)
    return {
      source: 'spotify',
      kind: ref.kind,
      title: page.title,
      description: page.description || (ref.kind === 'album' && page.subtitle ? `Album di ${page.subtitle}` : undefined),
      artwork: page.artwork,
      total: list.length,
      tracks,
      missing,
    }
  })
}

/** «Artista - Titolo», «Titolo — Artista», «Titolo by Artista», o solo il titolo. */
export function parseTextList(text: string): ForeignTrack[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(\d+[.)]\s*|[-*•]\s+)/, '').trim())
    .filter((l) => l && !/^https?:\/\//.test(l))
    .slice(0, MAX_TRACKS)
    .map((l) => {
      const by = l.match(/^(.+?)\s+by\s+(.+)$/i)
      if (by) return { title: by[1], artist: by[2] }
      const parts = l.split(/\s+[-–—]\s+/)
      if (parts.length >= 2) return { artist: parts[0], title: parts.slice(1).join(' - ') }
      return { title: l, artist: '' }
    })
}

export async function importText(text: string, title?: string): Promise<ImportResult> {
  const list = parseTextList(text)
  if (!list.length) throw new Error('Nessun brano nell\'elenco')
  const { tracks, missing } = await matchAll(list)
  return { source: 'text', kind: 'list', title: title?.trim() || 'Playlist importata', total: list.length, tracks, missing }
}
