import type { ShapeName } from '../utils/shapes'
import { defineStore } from 'pinia'
import { reactive, ref, watch } from 'vue-lynx'

import type { CollectionCard, Track } from '../../../shared/music'
import { haptic } from '../services/native'
import { restoreState, saveState } from '../services/storage'
import type { PlaylistRule } from '../utils/rules'

export interface LocalPlaylist {
  id: string
  name: string
  description?: string
  /** colore base del gradiente della copertina generata */
  color: string
  tracks: Track[]
  createdAt: number
  updatedAt: number
  /** copertina scelta: assente = automatica (copertine dei brani) */
  cover?: PlaylistCoverStyle
  /** cartella in Libreria */
  folder?: string
  /** playlist con gli amici: chi ha il codice aggiunge e toglie brani (vedi services/sharedLists.ts) */
  shared?: SharedState
}

/** stato di sincronizzazione di una playlist condivisa */
export interface SharedState {
  code: string
  /** per brano: ultima aggiunta (a) e ultima rimozione (r); vince la più recente */
  entries: Record<string, { a: number; r?: number; by?: string }>
  /** ultimo cambio di nome ricevuto o fatto */
  nameAt: number
  /** ultima copia intera pubblicata */
  lastSnap: number
  lastSync: number
  /** nomi di chi ha toccato la playlist */
  members: string[]
}

/** Copertina di una playlist: creata da Deep, di un brano o mosaico di quattro. */
export type PlaylistCoverStyle =
  | { kind: 'design'; shape: ShapeName; color: string }
  | { kind: 'track'; src: string }
  | { kind: 'mosaic' }

/** brani e artisti che non si vogliono sentire in radio, mix e casuale */
export interface HiddenItem {
  id: string
  name: string
  /** per i brani: nome dell'artista, mostrato nelle Impostazioni */
  sub?: string
  artwork?: string
}

/** programma podcast a cui sei iscritto */
export interface PodcastSub {
  id: string
  title: string
  artwork?: string
  author?: string
  /** episodi già visti (per riconoscere i nuovi) */
  known: string[]
  /** scarica da solo i nuovi episodi */
  autoDownload: boolean
  addedAt: number
}

/** cartella di playlist in Libreria */
export interface PlaylistFolder {
  id: string
  name: string
  createdAt: number
}

/** momento salvato di un episodio */
export interface EpisodeBookmark {
  id: string
  track: Track
  /** secondi */
  pos: number
  at: number
}

/** playlist che si riempie da sola secondo una regola (brani in stores/rules.ts) */
export interface RulePlaylist {
  id: string
  name: string
  color: string
  rule: PlaylistRule
  createdAt: number
}

/** ricordo legato a un brano: una nota che torna negli anni dopo */
export interface SongMemory {
  id: string
  track: Track
  text: string
  /** quando è stato scritto (non cambia modificandolo) */
  at: number
}

interface LibraryState {
  rules: RulePlaylist[]
  memories: SongMemory[]
  folders: PlaylistFolder[]
  bookmarks: EpisodeBookmark[]
  liked: Track[]
  saved: CollectionCard[]
  playlists: LocalPlaylist[]
  hiddenTracks: HiddenItem[]
  hiddenArtists: HiddenItem[]
  podcasts: PodcastSub[]
  /** nuovi episodi dei programmi seguiti, dal più recente */
  newEpisodes: Track[]
}

export const PLAYLIST_COLORS = ['#7f5af0', '#fa2d48', '#2cb67d', '#ff8906', '#3da9fc', '#e85d9f', '#00b4d8', '#f4a261']

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

export const useLibraryStore = defineStore('library', () => {
  const state = reactive<LibraryState>({ rules: [], memories: [], folders: [], bookmarks: [], liked: [], saved: [], playlists: [], hiddenTracks: [], hiddenArtists: [], podcasts: [], newEpisodes: [] })
  const loaded = ref(false)

  /** @returns false se la libreria salvata per ora non si legge (si riprova da soli) */
  function load(): Promise<boolean> {
    return restoreState<LibraryState>('library', (saved, late) => {
      if (saved) {
        // letta in ritardo: si aggiunge ciò che è stato creato o salvato intanto
        const join = <T extends { id: string }>(old: T[] | undefined, now: T[]): T[] => {
          if (!old) return late ? now : []
          if (!late) return old
          const have = new Set(old.map((x) => x.id))
          return [...now.filter((x) => !have.has(x.id)), ...old]
        }
        state.liked = join(saved.liked, state.liked)
        state.saved = join(saved.saved, state.saved)
        state.playlists = join(saved.playlists, state.playlists)
        state.folders = join(saved.folders, state.folders)
        state.rules = join(saved.rules, state.rules)
        state.memories = join(saved.memories, state.memories)
        state.bookmarks = join(saved.bookmarks, state.bookmarks)
        state.hiddenTracks = join(saved.hiddenTracks, state.hiddenTracks)
        state.hiddenArtists = join(saved.hiddenArtists, state.hiddenArtists)
        state.podcasts = join(saved.podcasts, state.podcasts)
        state.newEpisodes = join(saved.newEpisodes, state.newEpisodes)
      }
      loaded.value = true
      if (late) saveState('library', state)
    })
  }

  watch(
    state,
    (v) => {
      if (loaded.value) saveState('library', v)
    },
    { deep: true },
  )

  /* ---------------------------------------------------------------- like */
  const isLiked = (id: string) => state.liked.some((t) => t.id === id)

  /** callback per sincronizzare il Mi piace con l'account (impostata da App) */
  let onLike: ((id: string, like: boolean) => void) | null = null
  const setLikeSync = (fn: typeof onLike) => (onLike = fn)

  function toggleLike(track: Track): boolean {
    if (isLiked(track.id)) {
      state.liked = state.liked.filter((t) => t.id !== track.id)
      onLike?.(track.id, false)
      haptic('off')
      return false
    }
    state.liked = [track, ...state.liked]
    onLike?.(track.id, true)
    haptic('like')
    return true
  }

  /** Aggiunge i Mi piace dell'account YouTube Music (senza duplicati). */
  function mergeLiked(tracks: Track[]) {
    const have = new Set(state.liked.map((t) => t.id))
    const extra = tracks.filter((t) => !have.has(t.id))
    if (extra.length) state.liked = [...state.liked, ...extra]
  }

  /* ------------------------------------------------------------- nascosti */
  /** chiave di un artista: l'id se c'è, altrimenti il nome in minuscolo */
  const artistKey = (a: { id?: string; name: string }) => a.id || `n:${a.name.trim().toLowerCase()}`

  function isHidden(t: Track): boolean {
    if (state.hiddenTracks.some((h) => h.id === t.id)) return true
    if (!state.hiddenArtists.length) return false
    const keys = new Set(state.hiddenArtists.map((h) => h.id))
    return t.artists.some((a) => keys.has(artistKey(a)))
  }
  const isTrackHidden = (id: string) => state.hiddenTracks.some((h) => h.id === id)
  const isArtistHidden = (a: { id?: string; name: string }) => state.hiddenArtists.some((h) => h.id === artistKey(a))

  /** nasconde il brano; restituisce la funzione che annulla */
  function hideTrack(t: Track): () => void {
    if (!isTrackHidden(t.id)) state.hiddenTracks = [{ id: t.id, name: t.title, sub: t.artists.map((a) => a.name).join(', '), artwork: t.artwork }, ...state.hiddenTracks]
    return () => unhideTrack(t.id)
  }
  function unhideTrack(id: string) {
    state.hiddenTracks = state.hiddenTracks.filter((h) => h.id !== id)
  }
  function hideArtist(a: { id?: string; name: string }): () => void {
    const id = artistKey(a)
    if (!isArtistHidden(a)) state.hiddenArtists = [{ id, name: a.name }, ...state.hiddenArtists]
    return () => unhideArtist(id)
  }
  function unhideArtist(id: string) {
    state.hiddenArtists = state.hiddenArtists.filter((h) => h.id !== id)
  }

  /* -------------------------------------------------------------- raccolte */
  const isSaved = (id: string) => state.saved.some((c) => c.id === id)

  function toggleSave(card: CollectionCard): boolean {
    if (isSaved(card.id)) {
      state.saved = state.saved.filter((c) => c.id !== card.id)
      return false
    }
    state.saved = [card, ...state.saved]
    return true
  }

  /* ------------------------------------------------------------- playlist */
  function createPlaylist(name: string, firstTrack?: Track): LocalPlaylist {
    const now = Date.now()
    const pl: LocalPlaylist = {
      id: `local-${uid()}`,
      name: name.trim() || 'Nuova playlist',
      color: PLAYLIST_COLORS[state.playlists.length % PLAYLIST_COLORS.length],
      tracks: firstTrack ? [firstTrack] : [],
      createdAt: now,
      updatedAt: now,
    }
    state.playlists = [pl, ...state.playlists]
    return pl
  }

  const getPlaylist = (id: string) => state.playlists.find((p) => p.id === id)

  function renamePlaylist(id: string, name: string) {
    const pl = getPlaylist(id)
    if (pl && name.trim()) {
      pl.name = name.trim()
      pl.updatedAt = Date.now()
      // playlist con gli amici: il nome nuovo vale per tutti (alla prossima sincronizzazione)
      if (pl.shared) pl.shared.nameAt = pl.updatedAt
    }
  }

  /* -------------------------------------------------- segnalibri podcast */
  function addBookmark(track: Track, pos: number): () => void {
    const b: EpisodeBookmark = { id: `bm-${uid()}`, track, pos: Math.max(0, Math.floor(pos)), at: Date.now() }
    state.bookmarks = [b, ...state.bookmarks].slice(0, 200)
    return () => removeBookmark(b.id)
  }
  function removeBookmark(id: string): () => void {
    const at = state.bookmarks.findIndex((b) => b.id === id)
    const b = state.bookmarks[at]
    state.bookmarks = state.bookmarks.filter((x) => x.id !== id)
    return () => {
      if (!b || state.bookmarks.some((x) => x.id === id)) return
      const next = [...state.bookmarks]
      next.splice(Math.min(at, next.length), 0, b)
      state.bookmarks = next
    }
  }

  /* ------------------------------------------------- playlist con regole */
  /** crea (senza `id`) o modifica; @returns l'id */
  function saveRule(name: string, rule: PlaylistRule, id?: string): string {
    const old = id ? state.rules.find((r) => r.id === id) : undefined
    if (old) {
      state.rules = state.rules.map((r) => (r.id === id ? { ...r, name: name.trim() || r.name, rule } : r))
      return old.id
    }
    const r: RulePlaylist = {
      id: `rule-${uid()}`,
      name: name.trim() || 'Playlist automatica',
      color: PLAYLIST_COLORS[state.rules.length % PLAYLIST_COLORS.length],
      rule,
      createdAt: Date.now(),
    }
    state.rules = [r, ...state.rules]
    return r.id
  }
  function deleteRule(id: string): () => void {
    const r = state.rules.find((x) => x.id === id)
    state.rules = state.rules.filter((x) => x.id !== id)
    return () => {
      if (r && !state.rules.some((x) => x.id === id)) state.rules = [r, ...state.rules]
    }
  }

  /* ------------------------------------------------------------- ricordi */
  function saveMemory(track: Track, text: string, id?: string) {
    const clean = text.trim()
    if (!clean) return
    if (id && state.memories.some((m) => m.id === id)) state.memories = state.memories.map((m) => (m.id === id ? { ...m, text: clean } : m))
    else state.memories = [{ id: `mem-${uid()}`, track, text: clean, at: Date.now() }, ...state.memories]
  }
  function deleteMemory(id: string): () => void {
    const m = state.memories.find((x) => x.id === id)
    state.memories = state.memories.filter((x) => x.id !== id)
    return () => {
      if (m && !state.memories.some((x) => x.id === id)) state.memories = [...state.memories, m].sort((a, b) => b.at - a.at)
    }
  }
  const memoriesOf = (trackId: string) => state.memories.filter((m) => m.track.id === trackId)

  /* ------------------------------------------------------------ cartelle */
  function createFolder(name: string): PlaylistFolder {
    const f: PlaylistFolder = { id: `folder-${uid()}`, name: name.trim() || `Cartella ${state.folders.length + 1}`, createdAt: Date.now() }
    state.folders = [...state.folders, f]
    return f
  }
  function renameFolder(id: string, name: string) {
    if (!name.trim()) return
    state.folders = state.folders.map((f) => (f.id === id ? { ...f, name: name.trim() } : f))
  }
  /** Le playlist dentro tornano fuori. @returns «Annulla» */
  function deleteFolder(id: string): () => void {
    const at = state.folders.findIndex((f) => f.id === id)
    const folder = state.folders[at]
    const inside = state.playlists.filter((p) => p.folder === id).map((p) => p.id)
    state.folders = state.folders.filter((f) => f.id !== id)
    for (const p of state.playlists) if (p.folder === id) p.folder = undefined
    return () => {
      if (!folder || state.folders.some((f) => f.id === id)) return
      const next = [...state.folders]
      next.splice(Math.min(at, next.length), 0, folder)
      state.folders = next
      for (const p of state.playlists) if (inside.includes(p.id)) p.folder = id
    }
  }
  function movePlaylist(id: string, folder: string | undefined) {
    const pl = getPlaylist(id)
    if (!pl || pl.folder === folder) return
    pl.folder = folder
    pl.updatedAt = Date.now()
  }
  const inFolder = (folder: string | undefined) => state.playlists.filter((p) => (folder ? p.folder === folder : !p.folder || !state.folders.some((f) => f.id === p.folder)))

  function setPlaylistCover(id: string, cover: PlaylistCoverStyle | undefined) {
    const pl = getPlaylist(id)
    if (!pl) return
    pl.cover = cover
    pl.updatedAt = Date.now()
  }

  /** @returns la funzione che la rimette dov'era (per «Annulla») */
  function deletePlaylist(id: string): () => void {
    const at = state.playlists.findIndex((p) => p.id === id)
    const pl = state.playlists[at]
    state.playlists = state.playlists.filter((p) => p.id !== id)
    return () => {
      if (!pl || getPlaylist(id)) return
      const next = [...state.playlists]
      next.splice(Math.min(at, next.length), 0, pl)
      state.playlists = next
    }
  }

  /** @returns false se il brano era già presente */
  function addToPlaylist(id: string, track: Track): boolean {
    const pl = getPlaylist(id)
    if (!pl || pl.tracks.some((t) => t.id === track.id)) return false
    pl.tracks = [...pl.tracks, track]
    pl.updatedAt = Date.now()
    return true
  }

  /** @returns la funzione che rimette il brano al suo posto (per «Annulla») */
  function removeFromPlaylist(id: string, trackId: string): () => void {
    const pl = getPlaylist(id)
    if (!pl) return () => {}
    const at = pl.tracks.findIndex((t) => t.id === trackId)
    const track = pl.tracks[at]
    pl.tracks = pl.tracks.filter((t) => t.id !== trackId)
    pl.updatedAt = Date.now()
    return () => {
      const p = getPlaylist(id)
      if (!p || !track || p.tracks.some((t) => t.id === trackId)) return
      const next = [...p.tracks]
      next.splice(Math.min(at, next.length), 0, track)
      p.tracks = next
      p.updatedAt = Date.now()
    }
  }

  return {
    state,
    setLikeSync,
    mergeLiked,
    loaded,
    load,
    isLiked,
    toggleLike,
    isSaved,
    toggleSave,
    createPlaylist,
    getPlaylist,
    renamePlaylist,
    setPlaylistCover,
    addBookmark,
    removeBookmark,
    saveRule,
    deleteRule,
    saveMemory,
    deleteMemory,
    memoriesOf,
    createFolder,
    renameFolder,
    deleteFolder,
    movePlaylist,
    inFolder,
    deletePlaylist,
    addToPlaylist,
    removeFromPlaylist,
    isHidden,
    isTrackHidden,
    isArtistHidden,
    hideTrack,
    unhideTrack,
    hideArtist,
    unhideArtist,
  }
})
