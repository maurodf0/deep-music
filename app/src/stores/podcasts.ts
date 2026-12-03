import { defineStore } from 'pinia'
import { ref } from 'vue-lynx'

import type { CollectionDetail, Track } from '../../../shared/music'
import { api } from '../api/client'
import { loadState, saveState } from '../services/storage'
import { useLibraryStore } from './library'
import { useOfflineStore } from './offline'
import { useUiStore } from './ui'

/**
 * Iscrizioni ai podcast: ogni tanto si controllano i programmi seguiti e gli
 * episodi usciti nel frattempo finiscono in Libreria («Nuovi episodi»); per i
 * programmi con il download automatico si scaricano anche.
 */
const CHECK_EVERY_MS = 3 * 3600_000
const MAX_KNOWN = 400
const MAX_NEW = 60
const AUTO_DL_MAX = 3

export const usePodcastsStore = defineStore('podcasts', () => {
  const library = useLibraryStore()
  const checking = ref(false)
  let timer: ReturnType<typeof setInterval> | null = null

  const isSubscribed = (id: string) => library.state.podcasts.some((p) => p.id === id)
  const sub = (id: string) => library.state.podcasts.find((p) => p.id === id)

  /** iscrive al programma: gli episodi già usciti non contano come nuovi */
  function subscribe(show: CollectionDetail) {
    if (isSubscribed(show.id)) return
    library.state.podcasts = [
      {
        id: show.id,
        title: show.title,
        artwork: show.artwork,
        author: show.artists?.[0]?.name,
        known: show.tracks.map((t) => t.id).slice(0, MAX_KNOWN),
        autoDownload: false,
        addedAt: Date.now(),
      },
      ...library.state.podcasts,
    ]
  }

  function unsubscribe(id: string) {
    const s = sub(id)
    library.state.podcasts = library.state.podcasts.filter((p) => p.id !== id)
    if (s) library.state.newEpisodes = library.state.newEpisodes.filter((t) => t.artists[0]?.name !== s.title)
  }

  function setAutoDownload(id: string, on: boolean) {
    library.state.podcasts = library.state.podcasts.map((p) => (p.id === id ? { ...p, autoDownload: on } : p))
  }

  /** l'episodio è stato ascoltato o scartato: esce da «Nuovi episodi» */
  function dismiss(id: string) {
    library.state.newEpisodes = library.state.newEpisodes.filter((t) => t.id !== id)
  }

  async function check(force = false) {
    if (checking.value || !library.state.podcasts.length) return
    const last = (await loadState<number>('podcastCheck')) ?? 0
    if (!force && Date.now() - last < CHECK_EVERY_MS) return
    checking.value = true
    let found: Track[] = []
    try {
      for (const p of [...library.state.podcasts]) {
        let show: CollectionDetail
        try {
          show = await api.playlist(p.id)
        } catch {
          continue
        }
        const known = new Set(p.known)
        // gli episodi arrivano dal più recente
        const fresh = show.tracks.filter((t) => !known.has(t.id))
        if (!fresh.length) continue
        found = [...found, ...fresh]
        library.state.podcasts = library.state.podcasts.map((x) =>
          x.id === p.id ? { ...x, artwork: show.artwork ?? x.artwork, known: [...fresh.map((t) => t.id), ...x.known].slice(0, MAX_KNOWN) } : x,
        )
        if (p.autoDownload) void useOfflineStore().download(fresh.slice(0, AUTO_DL_MAX))
      }
      saveState('podcastCheck', Date.now())
      if (found.length) {
        const have = new Set(found.map((t) => t.id))
        library.state.newEpisodes = [...found, ...library.state.newEpisodes.filter((t) => !have.has(t.id))].slice(0, MAX_NEW)
        useUiStore().showToast(found.length === 1 ? `Nuovo episodio: ${found[0].title}` : `${found.length} nuovi episodi dei tuoi podcast`, { icon: 'note' })
      }
    } finally {
      checking.value = false
    }
  }

  function start() {
    setTimeout(() => void check(), 6000)
    if (!timer) timer = setInterval(() => void check(), CHECK_EVERY_MS)
  }

  return { checking, isSubscribed, sub, subscribe, unsubscribe, setAutoDownload, dismiss, check, start }
})
