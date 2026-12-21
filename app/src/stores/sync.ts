import type { IconName } from '../components/icons'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { api, type RemoteNowPlaying, type SyncAction, type SyncDevice, type SyncStatus } from '../api/client'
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
      // confermato solo se riletto davvero: altrimenti il prossimo salvataggio
      // cancellerebbe ciò che è arrivato dagli altri
      if (await reload(s.changed ?? [])) void api.sync.ack(s.rev ?? 0).catch(() => undefined)
      else seenRev = -1
    }
    if (s.commands?.length) runCommands(s.commands)
    reconcile()
  }

  /* --------------------------------------- telecomando (come Spotify Connect) */
  /** un dispositivo che suona ha battuto da poco (altrimenti è spento o senza rete) */
  const PLAYING_STALE_MS = 75_000
  const PAUSED_STALE_MS = 150_000
  /** dispositivo che il telecomando sta controllando adesso */
  const controlled = computed(() => (player.remote ? devices.value.find((d) => d.id === player.remote!.id) ?? null : null))
  /** dopo un comando: cosa ci si aspetta di vedere (finché non arriva si tiene lo stato ottimistico) */
  let expect: { trackId?: string; playing?: boolean; pos?: number; until: number } | null = null

  const isFreshPlaying = (d: SyncDevice) => d.online && !!d.np?.playing && (d.age ?? Infinity) < PLAYING_STALE_MS && Date.now() - d.seen < 3 * 60_000

  function reconcile() {
    if (!configured.value) {
      if (player.remote) player.leaveRemote()
      return
    }
    const remote = player.remote
    if (remote) {
      const d = devices.value.find((x) => x.id === remote.id)
      const waiting = !!expect && Date.now() < expect.until
      if (!waiting) expect = null
      const gone = !d || !d.online || (d.age ?? 0) > (d.np?.playing ? PLAYING_STALE_MS : PAUSED_STALE_MS)
      if (!waiting && (gone || !d?.np)) {
        // il dispositivo che suonava si è spento o non ha più niente: si può riprendere qui
        const name = remote.name
        const hadSong = !!player.current
        player.leaveRemote(gone && hadSong)
        ui.showToast(gone ? `${name} non risponde: tocca play per continuare qui` : `${name} ha smesso di suonare`)
        return
      }
      if (!d?.np) return
      let np = d.np
      let pos = livePos(np)
      if (waiting && expect) {
        // il dispositivo non ha ancora risposto al comando
        const seen = expect.trackId == null || np.track.id === expect.trackId
        if (!seen) return
        if (expect.playing != null && np.playing !== expect.playing && Date.now() < expect.until) np = { ...np, playing: expect.playing }
        if (expect.pos != null && Math.abs(pos - expect.pos) > 4 && Date.now() < expect.until) pos = expect.pos
        else if (expect.playing == null || np.playing === expect.playing) expect = null
      }
      player.mirror({ track: np.track, pos, playing: np.playing, queue: np.queue })
      return
    }
    // niente suona qui: se un altro dispositivo sta suonando, questo ne diventa il telecomando
    if (player.isPlaying || player.isLoading) return
    const playing = online.value.filter(isFreshPlaying).sort((a, b) => (b.np!.at ?? 0) - (a.np!.at ?? 0))[0]
    if (playing?.np) {
      player.enterRemote({ id: playing.id, name: playing.name, platform: playing.platform })
      player.mirror({ track: playing.np.track, pos: livePos(playing.np), playing: true, queue: playing.np.queue })
    }
  }

  /** Comandi del player quando questo dispositivo è un telecomando: vanno a chi suona. */
  player.setRemoteHandler((a) => {
    const r = player.remote
    if (!r) return
    const wait = (e: Omit<NonNullable<typeof expect>, 'until'>) => (expect = { ...e, until: Date.now() + 6000 })
    const send = (action: SyncAction, np?: Parameters<typeof api.sync.command>[2], value?: number) =>
      void api.sync
        .command(r.id, action, np, value)
        .then((res) => {
          if (!res.ok) ui.showToast(res.error || 'Comando non riuscito')
        })
        .catch(() => ui.showToast('Comando non riuscito: sei online?'))
    const pos = player.position
    switch (a.kind) {
      case 'play':
        wait({ playing: true, pos })
        player.mirror({ track: player.current!, pos, playing: true, queue: player.upNext })
        send('resume')
        break
      case 'pause':
        wait({ playing: false, pos })
        player.mirror({ track: player.current!, pos, playing: false, queue: player.upNext })
        send('pause')
        break
      case 'next': {
        const t = player.upNext[0]
        wait({ trackId: t?.id, playing: true })
        send('next')
        break
      }
      case 'prev':
        send('prev')
        break
      case 'seek':
        wait({ pos: a.pos })
        send('seek', undefined, a.pos)
        break
      case 'load': {
        const t = a.tracks[a.start] ?? a.tracks[0]
        wait({ trackId: t.id, playing: true })
        player.mirror({ track: t, pos: 0, playing: true, queue: a.tracks.slice(a.start + 1, a.start + 7) })
        send('load', { track: t, pos: 0, playing: true, queue: a.tracks.slice(a.start + 1, a.start + 21) })
        break
      }
      case 'enqueue':
      case 'enqueueNext':
        send(a.kind, { track: a.track, pos: 0, playing: true, queue: [] })
        ui.showToast(a.kind === 'enqueue' ? `Aggiunto alla coda di ${r.name}` : `Suonerà dopo su ${r.name}`)
        break
    }
  })

  async function reload(keys: string[]): Promise<boolean> {
    const jobs: Promise<boolean>[] = []
    if (keys.includes('library')) jobs.push(useLibraryStore().load())
    if (keys.includes('history') || keys.includes('genres')) jobs.push(useStatsStore().load())
    if (keys.includes('prefs')) jobs.push(usePrefsStore().load())
    if (keys.includes('account')) void useAccountStore().load() // riprova da solo
    return (await Promise.all(jobs)).every(Boolean)
  }

  /* ---------------------------------------------------- comandi */
  // un solo dispositivo alla volta: chi parte per ultimo ferma gli altri
  watch(
    () => player.isPlaying && !player.remote,
    (on) => {
      if (!on || !configured.value) return
      for (const d of online.value) if (isFreshPlaying(d)) void api.sync.command(d.id, 'pause').catch(() => undefined)
    },
  )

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
        // la musica passa qui: si smette di essere telecomando
        player.leaveRemote()
        expect = null
        playHere(c.np, c.fromName)
        ui.showToast(`Musica passata da ${c.fromName}`)
        continue
      }
      // gli altri comandi valgono solo se qui è il player attivo
      if (player.remote) continue
      switch (c.action) {
        case 'pause':
          if (player.isPlaying) player.pause()
          if (c.value === 1) ui.showToast(`Ora suona su ${c.fromName}`)
          break
        case 'resume':
          player.play()
          break
        case 'next':
          player.next()
          break
        case 'prev':
          player.previous()
          break
        case 'seek':
          if (typeof c.value === 'number') player.seek(c.value)
          break
        case 'volume':
          if (typeof c.value === 'number') player.setMasterVolume(c.value)
          break
        case 'load':
          if (c.np) player.playQueue([c.np.track, ...(c.np.queue ?? []).filter((t) => t.id !== c.np!.track.id)], 0, { context: playContext('single', `Da ${c.fromName}`, c.np.track.id) })
          break
        case 'enqueue':
          if (c.np) player.addToQueue(c.np.track)
          break
        case 'enqueueNext':
          if (c.np) player.playNext(c.np.track)
          break
      }
    }
    if (done.length) void api.sync.commandsDone(done).catch(() => undefined)
  }

  /** stato del player di qui, nel formato da mandare (niente se qui si fa solo da telecomando) */
  function myNp(): { track: Track; pos: number; playing: boolean; queue: Track[]; vol: number } | null {
    const t = player.current
    if (!t || player.remote) return null
    return { track: t, pos: player.position, playing: player.isPlaying || player.isLoading, queue: player.upNext.slice(0, 6), vol: player.masterVolume }
  }

  /** Passa la musica (di qui, o quella che si sta controllando) a un altro dispositivo, che diventa il player. */
  async function sendTo(d: SyncDevice) {
    const t = player.current
    if (!t) return
    const np = { track: t, pos: player.position, playing: true, queue: player.upNext.slice(0, 20) }
    const previous = player.remote
    const r = await api.sync.command(d.id, 'play', np).catch(() => ({ ok: false, error: 'Comando non riuscito' }))
    if (!r.ok) {
      ui.showToast(r.error || 'Comando non riuscito')
      return
    }
    // chi suonava prima smette, e qui si resta telecomando del nuovo
    if (previous && previous.id !== d.id) void api.sync.command(previous.id, 'pause', undefined, 1).catch(() => undefined)
    else if (!previous) player.pause()
    player.enterRemote({ id: d.id, name: d.name, platform: d.platform })
    expect = { trackId: t.id, playing: true, until: Date.now() + 10_000 }
    player.mirror({ track: t, pos: np.pos, playing: true, queue: np.queue.slice(0, 6) })
    ui.showToast(`Ora suona su ${d.name}`)
  }

  /** «Ascolta qui»: la riproduzione passa a questo dispositivo, alla stessa posizione. */
  async function takeFrom(d: SyncDevice) {
    const live = player.remote?.id === d.id
    const src = d.np
    if (!src && !live) return
    // meglio lo stato che si sta vedendo (già aggiornato) di quello di un secondo fa
    const np: RemoteNowPlaying | null = live && player.current ? { track: player.current, pos: player.position, playing: true, queue: player.upNext.slice(0, 20), at: Date.now() } : src ? { ...src, playing: true } : null
    if (!np) return
    if (d.online && (live || d.np?.playing)) void api.sync.command(d.id, 'pause', undefined, 1).catch(() => undefined)
    player.leaveRemote()
    expect = null
    playHere(np, d.name)
  }

  /** Volume del dispositivo che suona (se è un altro) o di questo. */
  function setVolume(v: number) {
    const r = player.remote
    if (!r) {
      player.setMasterVolume(v)
      return
    }
    void api.sync.command(r.id, 'volume', undefined, v).catch(() => undefined)
  }
  const volume = computed(() => (player.remote ? controlled.value?.np?.vol ?? 1 : player.masterVolume))

  /* --------------------------------------- cosa suona qui → altri */
  let npTimer: ReturnType<typeof setInterval> | null = null
  let tick = 0
  function start() {
    if (npTimer) return
    void refresh()
    npTimer = setInterval(() => {
      tick++
      // in attesa di un consenso (collegamento con l'account Google): più spesso
      // spesso: i comandi dei telecomandi e lo stato di chi suona devono arrivare in fretta
      if (configured.value || tick % 3 === 0 || status.value.join?.state === 'waiting') void refresh()
      if (configured.value) void api.sync.np(myNp()).catch(() => undefined)
    }, 1000)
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
    controlled,
    volume,
    setVolume,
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
