import { computed, watch } from 'vue-lynx'

import type { HomeFeed, Shelf, ShelfItem, Track } from '../../../shared/music'
import { api } from '../api/client'
import { useLibraryStore } from '../stores/library'
import { LOCAL_SHELVES, usePrefsStore } from '../stores/prefs'
import { useStatsStore } from '../stores/stats'
import { useReleasesStore } from '../stores/releases'
import { artistNames } from '../utils/format'
import { useResource } from './useResource'

const asItems = (tracks: Track[]): ShelfItem[] => tracks.map((track) => ({ type: 'track', track }))

/**
 * Compone la Home: sezioni di YouTube Music + sezioni locali calcolate dalla
 * tua cronologia (recenti, più ascoltati, consigliati), ordinate e filtrate
 * secondo le preferenze dell'utente.
 */
export function useHomeShelves() {
  const prefs = usePrefsStore()
  const stats = useStatsStore()
  const library = useLibraryStore()

  const home = useResource<HomeFeed>(() => 'home', () => api.home(), { staleMs: 10 * 60_000 })

  /** Brano "seme" per i consigli: il più ascoltato del mese, o l'ultimo ascoltato. */
  const seed = computed<Track | undefined>(() => stats.topTracks('30d', 1)[0]?.track ?? stats.recentTracks(1)[0])

  const forYou = useResource(
    () => (seed.value ? `related:${seed.value.id}` : null),
    (k) => api.related(k.slice('related:'.length)),
    { staleMs: 30 * 60_000 },
  )

  /** artisti più ascoltati (con id): servono per le nuove uscite */
  const topArtists = computed(() => {
    let list = stats.topArtists('30d', 12)
    if (list.length < 5) list = stats.topArtists('all', 12)
    return list.filter((a) => a.artist.id?.startsWith('UC')).map((a) => ({ id: a.artist.id!, name: a.artist.name }))
  })
  const releases = useResource(
    () => (topArtists.value.length ? `releases:${topArtists.value.map((a) => a.id).join(',')}` : null),
    () => api.releases(topArtists.value),
    { staleMs: 3 * 3600_000 },
  )
  watch(
    () => releases.data.value?.items,
    (items) => items && void useReleasesStore().check(items),
  )

  const localShelves = computed<Shelf[]>(() => {
    const out: Shelf[] = []
    const recent = stats.recentTracks(14)
    if (recent.length) {
      out.push({ id: 'local-recent', title: LOCAL_SHELVES['local-recent'], layout: 'cards', items: asItems(recent), source: 'local' })
    }
    const fresh = releases.data.value?.items ?? []
    if (fresh.length) {
      out.push({
        id: 'local-releases',
        title: LOCAL_SHELVES['local-releases'],
        subtitle: 'Dagli artisti che ascolti di più',
        layout: 'cards',
        items: fresh.map((collection) => ({ type: 'collection', collection })),
        source: 'local',
      })
    }
    const related = forYou.data.value?.shelves ?? []
    const picks = related.find((s) => s.layout === 'quickpicks') ?? related[0]
    if (picks && seed.value) {
      out.push({
        id: 'local-for-you',
        title: LOCAL_SHELVES['local-for-you'],
        subtitle: `Perché ascolti ${artistNames(seed.value.artists, seed.value.title)}`,
        layout: picks.layout,
        items: picks.items,
        source: 'local',
      })
    }
    const top = stats.topTracks('30d', 16).map((r) => r.track)
    if (top.length >= 4) {
      out.push({ id: 'local-top', title: LOCAL_SHELVES['local-top'], subtitle: 'Ultimi 30 giorni', layout: 'quickpicks', items: asItems(top), source: 'local' })
    }
    if (library.state.liked.length) {
      out.push({ id: 'local-liked', title: LOCAL_SHELVES['local-liked'], layout: 'cards', items: asItems(library.state.liked.slice(0, 16)), source: 'local' })
    }
    return out
  })

  /** Tutte le sezioni disponibili, nell'ordine scelto (incluse quelle nascoste). */
  const allShelves = computed<Shelf[]>(() => prefs.orderShelves([...localShelves.value, ...(home.data.value?.shelves ?? [])]))

  const visibleShelves = computed(() => allShelves.value.filter((s) => !prefs.state.homeHidden.includes(s.id)))

  const moods = computed(() => {
    const list = home.data.value?.moods ?? []
    const pinned = prefs.state.pinnedMoods
    return [...list].sort((a, b) => Number(pinned.includes(b.title)) - Number(pinned.includes(a.title)))
  })

  return { home, seed, forYou, allShelves, visibleShelves, moods }
}
