import { shallowRef } from 'vue-lynx'

import type { CollectionCard } from '../../../shared/music'
import { api } from '../api/client'
import { prefetchResource } from '../composables/useResource'
import { prefetchPalette } from './palettes'
import { hiRes } from '../utils/format'

/** copertine grandi chieste da un tocco: le scarica Preload.vue */
export const touched = shallowRef<string[]>([])

/** ciò che la scheda già sa: la pagina lo mostra mentre arriva il resto */
const previews = new Map<string, CollectionCard>()
export const previewOf = (id: string) => previews.get(id)
export function rememberPreview(c: CollectionCard) {
  previews.set(c.id, c)
  prefetchPalette(c.artwork, true)
}

/**
 * Prepara le prime schede della Home, una alla volta per non rubare banda alla
 * musica: toccandole la pagina è già pronta.
 */
const warmed = new Set<string>()
let warming = Promise.resolve()
export function warmCollections(cards: CollectionCard[]) {
  for (const c of cards) {
    if (warmed.has(c.id) || warmed.size >= 8) continue
    warmed.add(c.id)
    warming = warming.then(() => prefetchCollection(c))
  }
}

/**
 * Dati (e copertina grande) di album, artista o playlist: si chiedono appena
 * il dito si posa sulla scheda, così la pagina li trova pronti o quasi.
 */
export function prefetchCollection(c: CollectionCard): Promise<void> {
  rememberPreview(c)
  const art = hiRes(c.artwork)
  if (art && !touched.value.includes(art)) touched.value = [art, ...touched.value].slice(0, 6)
  if (c.kind === 'artist') return prefetchResource(`artist:${c.id}`, () => api.artist(c.id), 60 * 60_000)
  if (c.kind === 'album') return prefetchResource(`album:${c.id}`, () => api.album(c.id), 30 * 60_000)
  if (c.kind === 'playlist') return prefetchResource(`playlist:${c.id}`, () => api.playlist(c.id), 30 * 60_000)
  return Promise.resolve()
}
