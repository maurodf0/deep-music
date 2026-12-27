import { defineStore } from 'pinia'
import { computed } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { applyRule, type PlaylistRule, type PlayStat, type RuleData } from '../utils/rules'
import { useLibraryStore, type RulePlaylist } from './library'
import { useStatsStore } from './stats'

/** Playlist con regole: i brani si ricalcolano dagli ascolti, si salva solo la regola. */
export const useRulesStore = defineStore('rules', () => {
  const library = useLibraryStore()
  const stats = useStatsStore()

  const plays = computed(() => {
    const m = new Map<string, PlayStat>()
    for (const p of stats.plays) {
      const e = m.get(p.id)
      if (e) {
        e.n++
        e.last = Math.max(e.last, p.at)
      } else {
        m.set(p.id, {
          n: 1,
          last: p.at,
          track: { id: p.id, title: p.title, artists: p.artists, album: p.album ? { id: p.albumId, name: p.album } : undefined, artwork: p.artwork, duration: p.duration },
        })
      }
    }
    return m
  })
  const data = computed<RuleData>(() => ({
    liked: library.state.liked,
    playlists: library.state.playlists.flatMap((p) => p.tracks),
    plays: plays.value,
    genres: stats.genres,
    hidden: library.isHidden,
  }))

  const preview = (rule: PlaylistRule): Track[] => applyRule(rule, data.value)
  const lists = computed(() => new Map(library.state.rules.map((r) => [r.id, preview(r.rule)])))
  const tracksOf = (id: string) => lists.value.get(id) ?? []
  const get = (id: string): RulePlaylist | undefined => library.state.rules.find((r) => r.id === id)

  return { preview, tracksOf, get }
})
