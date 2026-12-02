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

export function toTrack(node: Node, fallbackArtwork?: string): Track | null {
  if (!node) return null
  const id = node.video_id ?? (node.item_type === 'song' || node.item_type === 'video' || node.type === 'PlaylistPanelVideo' ? node.id : undefined) ?? node.endpoint?.payload?.videoId
  if (!id || typeof id !== 'string') return null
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
    isVideo: node.item_type === 'video' || undefined,
  }
}

const COLLECTION_TYPES: Record<string, CollectionKind> = {
  album: 'album',
  playlist: 'playlist',
  artist: 'artist',
  library_artist: 'artist',
}

export function toCollection(node: Node): CollectionCard | null {
  if (!node) return null
  let kind = COLLECTION_TYPES[node.item_type]
  const browseId: string | undefined = node.id ?? node.endpoint?.payload?.browseId
  if (!kind && browseId) {
    if (browseId.startsWith('MPRE')) kind = 'album'
    else if (browseId.startsWith('UC')) kind = 'artist'
    else if (/^(VL|PL|RD|OLAK)/.test(browseId)) kind = 'playlist'
  }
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
  if (node.item_type === 'song' || node.item_type === 'video' || node.type === 'PlaylistPanelVideo') {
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
  const items = contents.map(toShelfItem).filter(Boolean) as ShelfItem[]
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
