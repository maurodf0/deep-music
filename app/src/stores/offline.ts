import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { api, type OfflineList } from '../api/client'
import { loadState, saveState } from '../services/storage'
import type { AutoIds } from '../utils/autodl'

/** Brani scaricati sul telefono (ascolto senza rete, anche in Android Auto). */
export const useOfflineStore = defineStore('offline', () => {
  const list = shallowRef<OfflineList>({ tracks: [], bytes: 0, pending: [] })
  const ids = computed(() => new Set(list.value.tracks.map((t) => t.id)))
  const pendingIds = computed(() => new Set(list.value.pending.filter((p) => !p.error).map((p) => p.id)))
  const loaded = ref(false)
  let timer: ReturnType<typeof setTimeout> | null = null

  function apply(l: OfflineList) {
    list.value = l
    loaded.value = true
    // mentre scarica, aggiorna l'avanzamento
    if (timer) clearTimeout(timer)
    if (l.pending.some((p) => !p.error)) timer = setTimeout(load, 1500)
  }

  async function load() {
    try {
      apply(await api.offline.list())
    } catch {
      /* motore non pronto */
    }
  }

  const isDownloaded = (id: string) => ids.value.has(id)
  const isPending = (id: string) => pendingIds.value.has(id)
  /** 0–1 per i brani in download */
  function progressOf(id: string) {
    const p = list.value.pending.find((x) => x.id === id)
    return p && p.total ? p.done / p.total : 0
  }

  /* ------------------------------------- scarico automatico (stores/autodl.ts) */
  /** brani scaricati da Deep da sola: gli altri li ha voluti l'utente e non si toccano */
  const autoIds = shallowRef<AutoIds>({})
  /** brani tolti dall'utente o per spazio: fino a quando non riprenderli da soli */
  const autoSkip = shallowRef<Record<string, number>>({})
  let autoLoading: Promise<void> | null = null
  function loadAuto() {
    autoLoading ??= loadState<{ ids: AutoIds; skip: Record<string, number> }>('autoOffline').then((v) => {
      autoIds.value = { ...v?.ids, ...autoIds.value }
      autoSkip.value = { ...v?.skip, ...autoSkip.value }
    })
    return autoLoading
  }
  function setAuto(idsNow: AutoIds, skip = autoSkip.value) {
    autoIds.value = idsNow
    autoSkip.value = skip
    saveState('autoOffline', { ids: idsNow, skip })
  }

  async function download(tracks: Track[], auto = false) {
    const todo = tracks.filter((t) => !isDownloaded(t.id) && !isPending(t.id))
    await loadAuto()
    const next = { ...autoIds.value }
    if (auto) for (const t of todo) next[t.id] = 0
    // scelto a mano: da ora è dell'utente, anche se era già arrivato da solo
    else for (const t of tracks) delete next[t.id]
    setAuto(next)
    if (todo.length) apply(await api.offline.add(todo))
    return todo.length
  }

  async function remove(trackIds: string[]) {
    apply(await api.offline.remove(trackIds))
  }

  /** toglie i brani scaricati da soli che non servono più */
  async function removeAuto(trackIds: string[]) {
    const next = { ...autoIds.value }
    for (const id of trackIds) delete next[id]
    setAuto(next)
    await remove(trackIds)
  }

  /** stato di una raccolta: tutti scaricati / in corso / no */
  function stateOf(tracks: Track[]): 'done' | 'pending' | 'none' {
    if (!tracks.length) return 'none'
    if (tracks.every((t) => isDownloaded(t.id))) return 'done'
    if (tracks.some((t) => isPending(t.id))) return 'pending'
    return 'none'
  }

  const sizeLabel = computed(() => {
    const mb = list.value.bytes / 1048576
    return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`
  })

  return { list, loaded, load, isDownloaded, isPending, progressOf, download, remove, autoIds, autoSkip, loadAuto, setAuto, removeAuto, stateOf, sizeLabel }
})
