import type { IconName } from '../components/icons'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { api, type RemoteNowPlaying, type SyncDevice, type SyncStatus } from '../api/client'
import { onNativeEvent } from '../services/native'
import { useAccountStore } from './account'
import { useLibraryStore } from './library'
import { playContext, usePlayerStore } from './player'
import { usePrefsStore } from './prefs'
import { useStatsStore } from './stats'
import { useUiStore } from './ui'
import { errorText } from '../utils/errors'

/** posizione attuale stimata di un brano remoto */
export function livePos(np: RemoteNowPlaying) {
  const p = np.pos + (np.playing ? (Date.now() - np.at) / 1000 : 0)
  return np.track.duration ? Math.min(p, Math.max(0, np.track.duration - 2)) : p
}

/** icona di ogni piattaforma (nomi di components/icons.ts) */
export const PLATFORM_ICON: Record<string, IconName> = { android: 'phone', iphone: 'phone', mac: 'laptop', windows: 'desktop', web: 'globe' }
export const platformIcon = (p?: string): IconName => PLATFORM_ICON[p ?? ''] ?? 'devices'

/**
 * Sincronizzazione tra dispositivi (vedi bridge/src/sync.ts): ricarica i
 * dati quando arrivano dagli altri dispositivi, manda cosa suona qui ed
 * esegue i comandi «riproduci qui» degli altri, come Spotify Connect.
 */
export const useSyncStore = defineStore('sync', () => {
  const player = usePlayerStore()
  const ui = useUiStore()

  const status = shallowRef<SyncStatus>({ configured: false })
  const configured = computed(() => status.value.configured)
  /** primo stato arrivato dal motore (prima non si sa se è attiva) */
  const loaded = ref(false)
  const devices = computed<SyncDevice[]>(() => status.value.devices ?? [])
  const online = computed(() => devices.value.filter((d) => d.online))
  /** un altro dispositivo che sta suonando adesso */
  const playingElsewhere = computed(() => online.value.find((d) => d.np?.playing))
  /** l'ultima cosa ascoltata altrove (per «Riprendi da qui»), nelle ultime 48 ore */
  const resumeFrom = computed(() => {
    const list = devices.value.filter((d) => d.np && Date.now() - d.np.at < 48 * 3600_000)
    return list.sort((a, b) => (b.np!.at ?? 0) - (a.np!.at ?? 0))[0] ?? null
  })

  let seenRev = -1
  async function refresh() {
    let s: SyncStatus
    try {
      s = await api.sync.status()
    } catch {
      return
    }
    status.value = s
    loaded.value = true
    if (!s.configured) return
    // dati arrivati dagli altri dispositivi: si ricaricano
    if ((s.changed?.length ?? 0) > 0 && s.rev !== seenRev) {
      seenRev = s.rev ?? 0
      await reload(s.changed ?? [])
      void api.sync.ack(seenRev).catch(() => undefined)
    }
    if (s.commands?.length) runCommands(s.commands)
  }

  async function reload(keys: string[]) {
    const jobs: Promise<unknown>[] = []
    if (keys.includes('library')) jobs.push(useLibraryStore().load())
    if (keys.includes('history') || keys.includes('genres')) jobs.push(useStatsStore().load())
    if (keys.includes('prefs')) jobs.push(usePrefsStore().load())
    if (keys.includes('account')) jobs.push(useAccountStore().load())
    await Promise.all(jobs).catch(() => undefined)
  }

  /* ---------------------------------------------------- comandi */
  /** brano da far partire qui: si salta alla posizione appena è caricato */
  let pendingSeek: { id: string; pos: number } | null = null
  watch(
    () => [player.current?.id, player.duration, player.isLoading] as const,
    ([id, d, loading]) => {
      if (pendingSeek && id === pendingSeek.id && d > 0 && !loading) {
        const pos = pendingSeek.pos
        pendingSeek = null
        if (pos > 3) player.seek(pos)
      }
    },
  )

  function playHere(np: RemoteNowPlaying, label: string) {
    const tracks = [np.track, ...(np.queue ?? []).filter((t) => t.id !== np.track.id)]
    pendingSeek = { id: np.track.id, pos: livePos(np) }
    player.playQueue(tracks, 0, { context: playContext('single', label) })
    if (!np.playing) setTimeout(() => player.pause(), 1200)
  }

  const handled = new Set<string>()
  function runCommands(list: NonNullable<SyncStatus['commands']>) {
    const done: string[] = []
    for (const c of list) {
      done.push(c.id)
      if (handled.has(c.id)) continue
      handled.add(c.id)
      if (c.action === 'play' && c.np) {
        playHere(c.np, c.fromName)
        ui.showToast(`Musica passata da ${c.fromName}`)
      } else if (c.action === 'pause') {
        if (player.isPlaying) player.pause()
        ui.showToast(`Ora suona su ${c.fromName}`)
      } else if (c.action === 'resume') player.play()
    }
    if (done.length) void api.sync.commandsDone(done).catch(() => undefined)
  }

  /** stato del player di qui, nel formato da mandare */
  function myNp(): { track: Track; pos: number; playing: boolean; queue: Track[] } | null {
    const t = player.current
    if (!t) return null
    return { track: t, pos: player.position, playing: player.isPlaying || player.isLoading, queue: player.upNext.slice(0, 6) }
  }

  /** Passa la musica di qui a un altro dispositivo. */
  async function sendTo(d: SyncDevice) {
    const np = myNp()
    if (!np) return
    const r = await api.sync.command(d.id, 'play', { ...np, playing: true }).catch(() => ({ ok: false, error: 'Comando non riuscito' }))
    if (r.ok) {
      player.pause()
      ui.showToast(`Ora suona su ${d.name}`)
    } else ui.showToast(r.error || 'Comando non riuscito')
  }

  /** Prende qui quello che suona su un altro dispositivo (e lo mette in pausa là). */
  async function takeFrom(d: SyncDevice) {
    if (!d.np) return
    if (d.online && d.np.playing) void api.sync.command(d.id, 'pause').catch(() => undefined)
    playHere({ ...d.np, playing: true }, d.name)
  }

  /* --------------------------------------- cosa suona qui → altri */
  let npTimer: ReturnType<typeof setInterval> | null = null
  let tick = 0
  function start() {
    if (npTimer) return
    void refresh()
    npTimer = setInterval(() => {
      tick++
      // in attesa di un consenso (collegamento con l'account Google): più spesso
      if (tick % 3 === 0 || status.value.join?.state === 'waiting') void refresh()
      if (configured.value) void api.sync.np(myNp()).catch(() => undefined)
    }, 3000)
  }
  onNativeEvent('deepResume', () => void refresh())

  /* ---------------------------------------------- impostazioni */
  const busy = ref(false)
  const error = ref('')
  const pairCode = ref('')
  const pairUntil = ref(0)

  async function run<T>(fn: () => Promise<T>): Promise<T | null> {
    busy.value = true
    error.value = ''
    try {
      return await fn()
    } catch (e) {
      error.value = errorText(e)
      return null
    } finally {
      busy.value = false
    }
  }

  async function setup(token: string, name: string, force = false) {
    const r = await run(() => api.sync.setup(token, name, force))
    if (r && !r.ok) error.value = r.error || 'Attivazione non riuscita'
    await refresh()
    return r
  }
  async function join(code: string, name: string) {
    const r = await run(() => api.sync.join(code, name))
    if (r && !r.ok) error.value = r.error || 'Collegamento non riuscito'
    await refresh()
    return r?.ok ?? false
  }
  /** Collegamento con lo stesso account Google: chiede il consenso agli altri dispositivi. */
  async function joinWithAccount(name: string) {
    const r = await run(() => api.sync.account(name))
    if (r && !r.ok) error.value = r.error || 'Collegamento non riuscito'
    await refresh()
  }
  async function cancelAccountJoin() {
    await run(() => api.sync.accountCancel())
    await refresh()
  }
  /** Consenti / rifiuta la richiesta di un nuovo dispositivo. */
  async function answer(rid: string, allow: boolean) {
    const r = await run(() => api.sync.answer(rid, allow))
    if (r && !r.ok) ui.showToast(r.error || 'Non riuscito')
    else if (allow) ui.showToast('Dispositivo collegato')
    await refresh()
  }
  async function pair() {
    const r = await run(() => api.sync.pair())
    pairCode.value = r?.code ?? ''
    pairUntil.value = r?.expires ?? 0
  }
  async function syncNow() {
    const r = await run(() => api.sync.now())
    if (r) status.value = r
    await refresh()
  }
  async function rename(name: string) {
    await run(() => api.sync.update({ deviceName: name }))
    await refresh()
  }
  async function setAccount(on: boolean) {
    await run(() => api.sync.update({ account: on }))
    await refresh()
  }
  async function leave() {
    await run(() => api.sync.leave())
    pairCode.value = ''
    await refresh()
  }

  return {
    status,
    configured,
    devices,
    loaded,
    online,
    playingElsewhere,
    resumeFrom,
    busy,
    error,
    pairCode,
    pairUntil,
    start,
    joinWithAccount,
    cancelAccountJoin,
    answer,
    refresh,
    sendTo,
    takeFrom,
    setup,
    join,
    pair,
    syncNow,
    rename,
    setAccount,
    leave,
  }
})
