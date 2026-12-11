/**
 * Contratto dati condiviso fra il bridge (Node) e l'app (Vue Lynx).
 * Solo tipi: l'app li importa con `import type`, quindi non finiscono nel bundle.
 */

export interface ArtistRef {
  id?: string
  name: string
}

export interface AlbumRef {
  id?: string
  name: string
}

export interface Track {
  /** videoId di YouTube */
  id: string
  title: string
  artists: ArtistRef[]
  album?: AlbumRef
  /** secondi */
  duration?: number
  /** URL quadrato ad alta risoluzione (≈544px) */
  artwork?: string
  explicit?: boolean
  /** true se è un video musicale e non un brano "audio" */
  isVideo?: boolean
  /** riproduzioni ufficiali, es. "986 Mln" (quando YouTube Music le mostra) */
  plays?: string
  /** episodio di un podcast (niente testi, statistiche a parte) */
  podcast?: boolean
}

/** crediti ufficiali di un brano, quando YouTube Music li pubblica */
export interface TrackCredits {
  distributor?: string
  rights?: string
  released?: string
  roles?: Array<{ role: string; names: string }>
}

export type CollectionKind = 'album' | 'playlist' | 'artist'

export interface CollectionCard {
  kind: CollectionKind
  id: string
  title: string
  subtitle?: string
  artwork?: string
}

export type ShelfItem =
  | { type: 'track'; track: Track }
  | { type: 'collection'; collection: CollectionCard }

/** `videos`: sezioni di video musicali (schede 16:9 con la miniatura del video) */
export type ShelfLayout = 'quickpicks' | 'cards' | 'tracks' | 'artists' | 'videos'

export interface Shelf {
  /** id stabile (slug del titolo) usato per riordinare/nascondere le sezioni */
  id: string
  title: string
  subtitle?: string
  layout: ShelfLayout
  items: ShelfItem[]
  source: 'ytmusic' | 'local'
}

export interface MoodChip {
  id: string
  title: string
  /** params per /api/mood/:id */
  params?: string
  color?: string
}

export interface HomeFeed {
  shelves: Shelf[]
  moods: MoodChip[]
}

export interface Palette {
  /** colore dominante, già scurito quanto basta per fare da sfondo */
  primary: string
  /** secondo colore distinto, più saturo: accenti e glow */
  secondary: string
  /** colore molto scuro per il fondo del gradiente */
  deep: string
  /** true se il colore originale è molto chiaro (testo scuro sui pulsanti) */
  isLight: boolean
  /**
   * Colore del bordo inferiore della copertina, non modificato: è quello su
   * cui la copertina "sfuma" nelle pagine full-bleed in stile Apple Music.
   */
  /** colore in evidenza: il più vistoso della copertina (assente se è in bianco e nero) */
  accent?: string
  edge?: string
  /** true se `edge` è chiaro (servono testi e comandi scuri) */
  edgeIsLight?: boolean
}

export interface CollectionDetail {
  kind: 'album' | 'playlist'
  id: string
  title: string
  subtitle?: string
  description?: string
  artwork?: string
  artists: ArtistRef[]
  year?: string
  meta?: string
  tracks: Track[]
  palette?: Palette
}

export interface ArtistDetail {
  id: string
  name: string
  artwork?: string
  description?: string
  subscribers?: string
  /** ascoltatori mensili, es. "36,2 Mln" */
  monthlyListeners?: string
  topTracks: Track[]
  shelves: Shelf[]
  palette?: Palette
}

export interface SearchResults {
  query: string
  top?: ShelfItem
  songs: Track[]
  videos: Track[]
  albums: CollectionCard[]
  artists: CollectionCard[]
  playlists: CollectionCard[]
}

export interface ExploreFeed {
  newReleases: CollectionCard[]
  moods: MoodChip[]
  trending: Track[]
}

export interface Lyrics {
  text: string
  source?: string
  /** righe con tempo d'inizio in secondi (testo sincronizzato) */
  synced?: { t: number; text: string }[]
  /** fonte usata (lrclib, musixmatch, netease, youtube) */
  provider?: string
  /** fonti che hanno un testo per questo brano */
  providers?: { id: string; name: string; synced: boolean }[]
  /** brano strumentale (niente testo) */
  instrumental?: boolean
}
