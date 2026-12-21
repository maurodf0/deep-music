import { shallowRef } from 'vue-lynx'

import type { CollectionCard } from '../../../shared/music'
import { api } from '../api/client'
import { prefetchResource } from '../composables/useResource'
import { hiRes } from '../utils/format'

/** copertine grandi chieste da un tocco: le scarica Preload.vue */
export const touched = shallowRef<string[]>([])

/**
 * Dati (e copertina grande) di album, artista o playlist: si chiedono appena
 * il dito si posa sulla scheda, così la pagina li trova pronti o quasi.
 */
export function prefetchCollection(c: CollectionCard) {
  const art = hiRes(c.artwork)
  if (art && !touched.value.includes(art)) touched.value = [art, ...touched.value].slice(0, 6)
  if (c.kind === 'artist') prefetchResource(`artist:${c.id}`, () => api.artist(c.id), 60 * 60_000)
  else if (c.kind === 'album') prefetchResource(`album:${c.id}`, () => api.album(c.id), 30 * 60_000)
  else if (c.kind === 'playlist') prefetchResource(`playlist:${c.id}`, () => api.playlist(c.id), 30 * 60_000)
}
