import { defineStore } from 'pinia'
import { reactive, ref, watch } from 'vue-lynx'

import type { CollectionCard, Track } from '../../../shared/music'
import { loadState, saveState } from '../services/storage'

export interface LocalPlaylist {
  id: string
  name: string
  description?: string
  /** colore base del gradiente della copertina generata */
  color: string
  tracks: Track[]
  createdAt: number
  updatedAt: number
}

interface LibraryState {
  liked: Track[]
  saved: CollectionCard[]
  playlists: LocalPlaylist[]
}

const PLAYLIST_COLORS = ['#7f5af0', '#fa2d48', '#2cb67d', '#ff8906', '#3da9fc', '#e85d9f', '#00b4d8', '#f4a261']

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

export const useLibraryStore = defineStore('library', () => {
  const state = reactive<LibraryState>({ liked: [], saved: [], playlists: [] })
  const loaded = ref(false)

  async function load() {
    const saved = await loadState<LibraryState>('library')
    if (saved) {
      state.liked = saved.liked ?? []
      state.saved = saved.saved ?? []
      state.playlists = saved.playlists ?? []
    }
    loaded.value = true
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
      return false
    }
    state.liked = [track, ...state.liked]
    onLike?.(track.id, true)
    return true
  }

  /** Aggiunge i Mi piace dell'account YouTube Music (senza duplicati). */
  function mergeLiked(tracks: Track[]) {
    const have = new Set(state.liked.map((t) => t.id))
    const extra = tracks.filter((t) => !have.has(t.id))
    if (extra.length) state.liked = [...state.liked, ...extra]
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
    }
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
    deletePlaylist,
    addToPlaylist,
    removeFromPlaylist,
  }
})
