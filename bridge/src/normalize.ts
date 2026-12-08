import { fold } from './fold.js'
/**
 * Converte i nodi di youtubei.js (YTNodes di YouTube Music) nel contratto
 * semplice di `shared/music.ts`. YouTube cambia spesso la forma dei nodi, per
 * questo qui si lavora "a duck typing", con fallback multipli per ogni campo.
 */
import type {
  ArtistRef,
  CollectionCard,
  CollectionKind,
  MoodChip,
  Shelf,
  ShelfItem,
  ShelfLayout,
  Track,
} from '../../shared/music.js'

type Node = any

export const text = (v: unknown): string => {
  if (v == null) return ''
  if (typeof v === 'string') return v
  if (typeof (v as Node).toString === 'function') {
    const s = (v as Node).toString()
    return s === '[object Object]' ? '' : s
  }
  return ''
}

export const slug = (s: string) =>
  fold(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'shelf'

/** Porta qualsiasi thumbnail di Google alla risoluzione richiesta (quadrata). */
export function upscale(url: string | undefined, size = 544): string | undefined {
  if (!url) return undefined
  if (url.startsWith('//')) url = 'https:' + url
  if (/googleusercontent\.com|ggpht\.com/.test(url)) {
    if (/=w\d+-h\d+/.test(url)) return url.replace(/=w\d+-h\d+/, `=w${size}-h${size}`)
    if (/=s\d+/.test(url)) return url.replace(/=s\d+/, `=s${size}`)
    if (!url.includes('=')) return `${url}=w${size}-h${size}-l90-rj`
    return url
  }
  // Thumbnail dei video: hq720 è 16:9 senza bande nere (sd/hqdefault sono 4:3
  // "letterbox"). Se manca, l'app ripiega su mqdefault (vedi Artwork.vue).
  if (/i\.ytimg\.com\/vi\//.test(url)) return url.replace(/\/[a-z0-9_]+\.(jpg|webp)(\?.*)?$/i, '/hq720.jpg')
  return url
}

/** Trova la miniatura più grande in qualunque forma youtubei.js la esponga. */
export function artworkOf(node: Node, size = 544): string | undefined {
  if (!node) return undefined
  const candidates: Node[] = []
  const t = node.thumbnail ?? node.thumbnails ?? node.thumbnail_renderer
  if (Array.isArray(t)) candidates.push(...t)
  else if (t?.contents && Array.isArray(t.contents)) candidates.push(...t.contents)
  else if (t?.thumbnail && Array.isArray(t.thumbnail)) candidates.push(...t.thumbnail)
  else if (t?.url) candidates.push(t)
  const best = candidates
    .filter((c) => c?.url)
    .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]
  return upscale(best?.url, size)
}

function artistsOf(node: Node): ArtistRef[] {
  const list: Node[] = node.artists ?? node.authors ?? (node.author ? [node.author] : [])
  const out = list
    .map((a) => ({ id: a?.channel_id || a?.id || undefined, name: text(a?.name ?? a) }))
    // le tracce degli album arrivano spesso con autore "N/A"
    .filter((a) => a.name && a.name !== 'N/A')
  if (out.length) return out
  // Fallback: "Brano • Artista • Album • 3:12" nel subtitle o nella seconda colonna.
  const line = text(node.subtitle) || text(node.flex_columns?.[1]?.title)
  const first = line
    .split(' • ')
    .map((p) => p.trim())
    .find((p) => p && !NOT_ARTIST.test(p))
  return first ? [{ name: first }] : []
}

const NOT_ARTIST =
  /^(brano|song|video|album|singolo|single|ep|playlist|artista|artist|episodio|podcast|n\/a)$|^\d+:\d+$|^\d{4}$|riproduzion|visualizzazion|views|plays|iscritt|subscriber/i

const isExplicit = (node: Node) =>
  Boolean(node.badges?.some?.((b: Node) => /EXPLICIT/.test(b?.icon_type ?? '')) ||
    node.subtitle_badges?.some?.((b: Node) => /EXPLICIT/.test(b?.icon_type ?? '')))

/** "986 Mln riproduzioni" nelle colonne di un brano (pagina artista) → "986 Mln". */
function playsOf(node: Node): string | undefined {
  for (const col of (node.flex_columns ?? []) as Node[]) {
    const t = text(col?.title)
    const m = t.match(/^(.*?)\s*(riproduzion|visualizzazion|plays|views)/i)
    if (m && m[1]) return m[1].trim().replace(/\u00a0/g, ' ')
  }
  return undefined
}

/* ------------------------------------------------------------- podcast */
// YouTube Music: un programma è «MPSP» + id della playlist, un episodio è
// «MPED» + id del video. youtubei.js li etichetta come video: senza questa
// traduzione finivano in riproduzione con un id che non è un video.

/** id del programma (pagina con gli episodi) dato un id qualsiasi */
export const isPodcastShow = (id: unknown): boolean => typeof id === 'string' && id.startsWith('MPSP')
/** «MPEDxxxx» → «xxxx» (id del video dell'episodio); gli altri id restano come sono */
export const episodeVideoId = (id: string) => (id.startsWith('MPED') ? id.slice(4) : id)

/** durata da testi come «3 dic • 1 h 12 min», «45 min», «1 hr 2 min», «38 min 20 s» */
export function parseLooseDuration(s: string): number | undefined {
  const h = s.match(/(\d+)\s*(?:h|hr|hrs|ora|ore|hour|hours)\b/i)
  const m = s.match(/(\d+)\s*(?:min|mins|minuti|minute|minutes)\b/i)
  const sec = s.match(/(\d+)\s*(?:s|sec|secondi|seconds)\b/i)
  const clock = s.match(/\b(?:(\d+):)?(\d{1,2}):(\d{2})\b/)
  if (clock) return (Number(clock[1] ?? 0) * 3600) + Number(clock[2]) * 60 + Number(clock[3])
  const t = (h ? Number(h[1]) * 3600 : 0) + (m ? Number(m[1]) * 60 : 0) + (sec ? Number(sec[1]) : 0)
  return t || undefined
}

/** Episodio (MusicMultiRowListItem nelle pagine dei podcast e in Home) → brano riproducibile. */
export function episodeTrack(node: Node, show?: string, fallbackArtwork?: string): Track | null {
  const raw = node.on_tap?.payload?.videoId ?? node.endpoint?.payload?.videoId ?? node.on_tap?.payload?.browseId
  if (!raw || typeof raw !== 'string' || isPodcastShow(raw)) return null
  const sub = text(node.subtitle)
  const showName = show || text(node.second_title) || undefined
  return {
    id: episodeVideoId(raw),
    title: text(node.title),
    artists: showName ? [{ name: showName }] : [],
    duration: parseLooseDuration(sub),
    artwork: artworkOf(node) ?? fallbackArtwork,
    podcast: true,
  }
}

export function toTrack(node: Node, fallbackArtwork?: string): Track | null {
  if (!node) return null
  if (node.type === 'MusicMultiRowListItem') return episodeTrack(node, undefined, fallbackArtwork)
  let id = node.video_id ?? (node.item_type === 'song' || node.item_type === 'video' || node.item_type === 'non_music_track' || node.type === 'PlaylistPanelVideo' ? node.id : undefined) ?? node.endpoint?.payload?.videoId
  // episodi aperti come pagina («MPED…») invece che come video
  if (!id) {
    const b = node.endpoint?.payload?.browseId ?? node.flex_columns?.[0]?.title?.endpoint?.payload?.browseId
    if (typeof b === 'string' && b.startsWith('MPED')) id = b
  }
  if (!id || typeof id !== 'string' || isPodcastShow(id)) return null
  const podcast = node.item_type === 'non_music_track' || id.startsWith('MPED') || undefined
  id = episodeVideoId(id)
  const album = node.album?.name ? { id: node.album.id || undefined, name: text(node.album.name) } : undefined
  return {
    plays: playsOf(node),
    id,
    title: text(node.title ?? node.name),
    artists: artistsOf(node),
    album,
    duration: node.duration?.seconds || undefined,
    artwork: artworkOf(node) ?? fallbackArtwork,
    explicit: isExplicit(node) || undefined,
    isVideo: (node.item_type === 'video' && !podcast) || undefined,
    podcast,
  }
}

const COLLECTION_TYPES: Record<string, CollectionKind> = {
  album: 'album',
  playlist: 'playlist',
  artist: 'artist',
  library_artist: 'artist',
  podcast_show: 'playlist',
}

export function toCollection(node: Node): CollectionCard | null {
  if (!node) return null
  let kind = COLLECTION_TYPES[node.item_type]
  const browseId: string | undefined = node.id ?? node.endpoint?.payload?.browseId
  if (!kind && browseId) {
    if (browseId.startsWith('MPRE')) kind = 'album'
    else if (browseId.startsWith('UC')) kind = 'artist'
    else if (/^(VL|PL|RD|OLAK|MPSP)/.test(browseId)) kind = 'playlist'
  }
  // programmi podcast etichettati come «video» da youtubei.js
  if (isPodcastShow(browseId)) kind = 'playlist'
  if (!kind || !browseId) return null
  return {
    kind,
    id: browseId,
    title: text(node.title ?? node.name),
    subtitle: text(node.subtitle) || (node.subscribers ? text(node.subscribers) : undefined) || undefined,
    artwork: artworkOf(node),
  }
}

export function toShelfItem(node: Node): ShelfItem | null {
  if (!node) return null
  if (isPodcastShow(node.id ?? node.endpoint?.payload?.browseId)) {
    const collection = toCollection(node)
    return collection ? { type: 'collection', collection } : null
  }
  if (node.item_type === 'song' || node.item_type === 'video' || node.type === 'PlaylistPanelVideo' || node.type === 'MusicMultiRowListItem') {
    const track = toTrack(node)
    return track ? { type: 'track', track } : null
  }
  const collection = toCollection(node)
  if (collection) return { type: 'collection', collection }
  const track = toTrack(node)
  return track ? { type: 'track', track } : null
}

export function toShelf(section: Node): Shelf | null {
  const title = text(section.header?.title ?? section.title)
  const contents: Node[] = section.contents ?? []
  // Deep per ora è solo musica: niente sezioni di video né video musicali
  if (/\bvideo/i.test(title)) return null
  const items = (contents.map(toShelfItem).filter(Boolean) as ShelfItem[]).filter((i) => !(i.type === 'track' && i.track.isVideo))
  if (!title || !items.length) return null

  const firstNode = contents[0]
  let layout: ShelfLayout = 'cards'
  if (items.every((i) => i.type === 'collection' && i.collection.kind === 'artist')) layout = 'artists'
  else if (firstNode?.type === 'MusicResponsiveListItem' && items.every((i) => i.type === 'track')) layout = 'quickpicks'
  else if (items.every((i) => i.type === 'track')) layout = /video/i.test(title) ? 'videos' : 'tracks'

  return {
    id: slug(title),
    title,
    subtitle: text(section.header?.strapline) || undefined,
    layout,
    items,
    source: 'ytmusic',
  }
}

/** Palette deterministica per i chip di mood che non hanno un colore proprio. */
const MOOD_COLORS = ['#ff5f6d', '#7f5af0', '#2cb67d', '#ff8906', '#3da9fc', '#ef4565', '#f25f4c', '#9d4edd', '#06d6a0', '#ffd166']

export function toMood(node: Node, i: number): MoodChip | null {
  const title = text(node.button_text ?? node.title ?? node.text)
  const browse = node.endpoint?.payload
  if (!title) return null
  const color = typeof node.solid_color === 'number'
    ? '#' + (node.solid_color >>> 0).toString(16).padStart(8, '0').slice(2)
    : node.left_stripe_color != null
      ? '#' + (node.left_stripe_color >>> 0).toString(16).padStart(8, '0').slice(2)
      : MOOD_COLORS[i % MOOD_COLORS.length]
  return {
    id: browse?.browseId ?? slug(title),
    title,
    params: browse?.params,
    color,
  }
}
