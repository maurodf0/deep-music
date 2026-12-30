import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { api } from '../api/client'
import { canTv, lanIp } from '../services/native'
import { planAutoDownload } from '../utils/autodl'
import { useLibraryStore } from './library'
import { useOfflineStore } from './offline'
import { usePrefsStore } from './prefs'
import { useRulesStore } from './rules'
import { useStatsStore } from './stats'

/**
 * Scarico automatico: tiene scaricati i Mi piace, «In loop» e le playlist
 * scelte, solo con il Wi-Fi (se non si vuole altro) e mentre Deep è aperta.
 *
 * Tocca solo i brani che ha scaricato da solo: quelli scaricati a mano restano
 * sempre, e quelli tolti a mano o dalle regole dello spazio non tornano per un po'.
 */
const EVERY_MS = 20 * 60_000
const FIRST_MS = 25_000
const AFTER_CHANGE_MS = 15_000

/** Wi-Fi o cavo? Su Android lo sa la parte nativa, altrove il motore. */
async function onWifi(): Promise<boolean> {
  if (canTv()) return !!(await lanIp())
  return (await api.offline.network()).wifi
}

export const useAutoDlStore = defineStore('autodl', () => {
  const prefs = usePrefsStore()
  const library = useLibraryStore()
  const offline = useOfflineStore()
  const stats = useStatsStore()
  const rules = useRulesStore()

  /** perché adesso non scarica ('' = tutto a posto) */
  const waiting = ref<'' | 'wifi' | 'space'>('')
  const count = computed(() => offline.list.tracks.filter((t) => offline.autoIds[t.id] === 1).length)

  /** i brani da tenere, una fonte alla volta così nessuna occupa tutto il posto */
  function wanted(): Track[] {
    const c = prefs.state.autoDl
    const pools: Track[][] = []
    if (c.liked) pools.push(library.state.liked)
    if (c.loop) pools.push(stats.smartPlaylists().find((p) => p.id === 'loop')?.tracks ?? [])
    for (const id of c.lists) {
      const r = rules.get(id)
      // ordine «diverso ogni giorno»: qui serve fisso, o si riscaricherebbe tutto ogni giorno
      if (r) pools.push(r.rule.sort === 'random' ? rules.preview({ ...r.rule, sort: 'recent' }) : rules.tracksOf(id))
      else pools.push(library.getPlaylist(id)?.tracks ?? [])
    }
    const seen = new Set<string>()
    const out: Track[] = []
    for (let i = 0; out.length < c.max && pools.some((p) => i < p.length); i++) {
      for (const p of pools) {
        const t = p[i]
        if (!t || t.podcast || seen.has(t.id) || out.length >= c.max) continue
        seen.add(t.id)
        out.push(t)
      }
    }
    return out
  }

  let running = false
  async function run() {
    // libreria o ascolti non ancora letti: sembrerebbe che non ci sia più niente da tenere
    if (running || !prefs.state.autoDl.on || !prefs.loaded || !library.loaded || !stats.loaded) return
    const c = prefs.state.autoDl
    running = true
    try {
      await offline.load()
      if (!offline.loaded) return
      await offline.loadAuto()
      const l = offline.list
      const plan = planAutoDownload({
        wanted: wanted(),
        downloaded: new Set(l.tracks.map((t) => t.id)),
        pending: new Set(l.pending.filter((p) => !p.error).map((p) => p.id)),
        auto: offline.autoIds,
        skip: offline.autoSkip,
        bytes: l.bytes,
        limitMb: l.settings?.limitMb ?? 0,
        free: l.free,
      })
      offline.setAuto(plan.auto, plan.skip)
      if (plan.remove.length) await offline.removeAuto(plan.remove)
      waiting.value = plan.full ? 'space' : ''
      if (!plan.add.length) return
      if (!c.mobile && !(await onWifi())) {
        waiting.value = 'wifi'
        return
      }
      await offline.download(plan.add, true)
    } catch {
      /* motore occupato: al prossimo giro */
    } finally {
      running = false
    }
  }

  let timer: ReturnType<typeof setTimeout> | null = null
  function soon(ms: number) {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void run(), ms)
  }

  function start() {
    soon(FIRST_MS)
    setInterval(() => prefs.state.autoDl.on && void run(), EVERY_MS)
    watch(
      () => JSON.stringify(prefs.state.autoDl),
      () => soon(1500),
    )
    // un Mi piace nuovo o una playlist cambiata
    watch(
      () => prefs.state.autoDl.on && [library.state.liked.length, ...library.state.playlists.map((p) => p.updatedAt)].join(),
      (now, old) => now && old && soon(AFTER_CHANGE_MS),
    )
  }

  /** toglie tutto quello che ha scaricato da solo */
  async function removeAll() {
    await offline.loadAuto()
    await offline.removeAuto(Object.keys(offline.autoIds))
  }

  return { waiting, count, run, start, removeAll }
})
