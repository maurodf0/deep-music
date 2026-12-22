import { computed, ref, watch } from 'vue-lynx'

import type { ExploreFeed, HomeFeed, MoodChip, Shelf, ShelfItem, Track } from '../../../shared/music'
import { saveState } from '../services/storage'
import { fold } from '../utils/fold'
import { api } from '../api/client'
import { useLibraryStore } from '../stores/library'
import { LOCAL_SHELVES, usePrefsStore, type LocalShelfId } from '../stores/prefs'
import { dayPartOf, useStatsStore, type DayPart } from '../stores/stats'
import { useReleasesStore } from '../stores/releases'
import { artistNames } from '../utils/format'
import { useResource } from './useResource'

/** ora corrente: il «mix di adesso» cambia quando cambia la fascia del giorno */
const clockHour = ref(new Date().getHours())
setInterval(() => {
  const h = new Date().getHours()
  if (h !== clockHour.value) clockHour.value = h
}, 60_000)

const asItems = (tracks: Track[]): ShelfItem[] => tracks.map((track) => ({ type: 'track', track }))

/**
 * Compone la Home: sezioni di YouTube Music + sezioni locali calcolate dalla
 * tua cronologia (recenti, più ascoltati, consigliati), ordinate e filtrate
 * secondo le preferenze dell'utente.
 */
/** generi classici (inizio del nome, senza accenti e spazi) */
const CLASSIC = ['pop', 'rock', 'hiphop', 'rap', 'dance', 'elettronica', 'indie', 'rb', 'soul', 'jazz', 'relax', 'chill', 'classica', 'metal', 'latin', 'reggae', 'country', 'blues', 'funk', 'party', 'allenamento', 'concentrazione', 'romantic', 'anni']

export function useHomeShelves() {
  const prefs = usePrefsStore()
  const stats = useStatsStore()
  const library = useLibraryStore()

  const home = useResource<HomeFeed>(() => 'home', () => api.home(), { staleMs: 10 * 60_000, persist: true })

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
    () => {
      // il motore li usa per la notifica del venerdì, anche ad app chiusa
      saveState('releaseArtists', topArtists.value, 3000)
      return api.releases(topArtists.value)
    },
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
    const past = stats.yearAgo()
    if (past) {
      out.push({
        id: 'local-year-ago',
        title: past.years === 1 ? 'Un anno fa' : `${past.years} anni fa`,
        subtitle: past.exact ? 'Quello che ascoltavi proprio oggi' : 'Quello che ascoltavi in questi giorni',
        layout: 'cards',
        items: asItems(past.tracks),
        source: 'local',
      })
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
    const MIX: Record<DayPart, { id: LocalShelfId; now: string; sub: string }> = {
      morning: { id: 'local-mix-morning', now: 'Il tuo mix del mattino', sub: 'Quello che ascolti di mattina' },
      afternoon: { id: 'local-mix-afternoon', now: 'Il tuo mix del pomeriggio', sub: 'Quello che ascolti di pomeriggio' },
      evening: { id: 'local-mix-evening', now: 'Il tuo mix della sera', sub: 'Quello che ascolti la sera' },
      night: { id: 'local-mix-night', now: 'Il tuo mix della notte', sub: 'Quello che ascolti di notte' },
    }
    const current = dayPartOf(clockHour.value)
    const nowMix = stats.dayMix(current)
    if (nowMix.length) {
      out.push({ id: 'local-mix-now', title: MIX[current].now, subtitle: 'Cambia con l\'ora · nuovo ogni giorno', layout: 'cards', items: asItems(nowMix), source: 'local' })
    }
    for (const part of Object.keys(MIX) as DayPart[]) {
      // i mix fissi si calcolano solo se accesi
      if (prefs.state.homeHidden.includes(MIX[part].id)) continue
      const t = part === current ? nowMix : stats.dayMix(part)
      if (t.length) out.push({ id: MIX[part].id, title: LOCAL_SHELVES[MIX[part].id], subtitle: `${MIX[part].sub} · nuovo ogni giorno`, layout: 'cards', items: asItems(t), source: 'local' })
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

  /**
   * Generi in alto: prima quelli scelti dall'utente, poi quelli che ascolta di più,
   * poi i classici. Niente podcast né chip strane della Home di YouTube.
   */
  const explore = useResource<ExploreFeed>(() => 'explore', () => api.explore(), { staleMs: 30 * 60_000 })
  const moods = computed<MoodChip[]>(() => {
    const norm = (t: string) => fold(t).replace(/[^a-z0-9]/g, '')
    const pool: MoodChip[] = []
    for (const m of [...(explore.data.value?.moods ?? []), ...(home.data.value?.moods ?? [])]) {
      if (m.title.trim() && !/podcast/i.test(m.title) && !pool.some((x) => norm(x.title) === norm(m.title))) pool.push(m)
    }
    const listened = stats.genreBreakdown('all').items.filter((g) => g.genre !== 'Altro').map((g) => norm(g.genre))
    const pinned = prefs.state.pinnedMoods.map(norm)
    const rank = (m: MoodChip) => {
      const n = norm(m.title)
      const p = pinned.indexOf(n)
      if (p >= 0) return p
      const l = listened.findIndex((g) => g.length > 2 && (n.includes(g) || g.includes(n)))
      if (l >= 0) return 100 + l
      const c = CLASSIC.findIndex((k) => n.startsWith(k))
      return c >= 0 ? 200 + c : -1
    }
    return pool
      .map((m) => ({ m, r: rank(m) }))
      .filter((x) => x.r >= 0)
      .sort((a, b) => a.r - b.r)
      .slice(0, 14)
      .map((x) => x.m)
  })

  return { home, seed, forYou, allShelves, visibleShelves, moods }
}
