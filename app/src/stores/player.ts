import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue-lynx'

import type { Palette, Track } from '../../../shared/music'
import { api, streamUrl } from '../api/client'
import { eqGains, getAudioEngine, legacyPreset, type AudioState } from '../services/audio'
import { NEUTRAL_TINT, nowPlayingTint } from '../services/tint'
import { christmasPalette, inChristmasSeason, isChristmasCollection, playingChristmas } from '../services/christmas'
import { fetchPalette, cachedPalette, prefetchPalette, restorePalettes } from '../services/palettes'
import { neutralPalette } from '../utils/color'
import { artistNames, hiRes } from '../utils/format'
import { onArtFailed } from '../services/artRepair'
import { haptic } from '../services/native'
import { loadState, saveState } from '../services/storage'
import { usePrefsStore } from './prefs'
import { useStatsStore } from './stats'
import { useLibraryStore } from './library'
import { useUiStore } from './ui'

export type RepeatMode = 'off' | 'all' | 'one'

/**
 * Da dove è partita la riproduzione. La regola: la riproduzione non esce mai
 * dalla raccolta scelta. Casuale mescola solo questa lista, a fine lista ci si
 * ferma (o si ricomincia con "ripeti tutti"), e brani esterni si aggiungono
 * solo se il contesto è una radio esplicita.
 */
export type PlayContextKind =
  | 'album'
  | 'playlist'
  | 'artist'
  | 'mood'
  | 'library'
  | 'search'
  | 'stats'
  | 'recent'
  | 'shelf'
  | 'radio'
  | 'single'

export interface PlayContext {
  kind: PlayContextKind
  /** titolo mostrato ("Da: …") */
  label: string
  /** id della raccolta (album, playlist, artista, mood) o del brano seme della radio */
  id?: string
}

/** ultima sessione di ascolto, per «Riprendi da dove eri» */
export interface LastSession {
  queue: Track[]
  pos: number
  ctx: PlayContext
  at: number
}

export const playContext = (kind: PlayContextKind, label: string, id?: string): PlayContext => ({ kind, label, id })

/** contesti in cui la scelta dei brani non è dell'utente: lì si saltano quelli nascosti */
const AUTO_KINDS: PlayContextKind[] = ['radio', 'shelf', 'mood']

function shuffled<T>(list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const usePlayerStore = defineStore('player', () => {
  const engine = getAudioEngine()
  const stats = useStatsStore()
  const prefs = usePrefsStore()

  const queue = shallowRef<Track[]>([])
  const index = ref(-1)
  /** ordine originale, per ripristinarlo quando si disattiva lo shuffle */
  const originalQueue = shallowRef<Track[] | null>(null)
  const shuffle = ref(false)
  const repeat = ref<RepeatMode>('off')
  const state = ref<AudioState>('idle')
  const position = ref(0)
  const duration = ref(0)
  const context = shallowRef<PlayContext | null>(null)
  /** etichetta del contesto (compatibilità con l'interfaccia esistente) */
  const source = computed(() => context.value?.label ?? '')
  /** sempre la palette di una copertina vera (o quella neutra): mai un colore provvisorio */
  const coverPalette = ref<Palette>(neutralPalette)
  /** colori del player: quelli della copertina, rosso di Natale per le canzoni di Natale */
  const palette = computed<Palette>(() =>
    playingChristmas.value && prefs.state.christmas !== false && inChristmasSeason() ? christmasPalette(coverPalette.value) : coverPalette.value,
  )
  const lastError = ref('')

  const current = computed<Track | undefined>(() => queue.value[index.value])

  /* ------------------------------------------- copertine da riparare */
  // la copertina del brano in corso non si carica (o manca): se ne chiede una
  // aggiornata al bridge e la si mette in tutta la coda, una volta per brano
  const artTried = new Set<string>()
  async function repairArtwork(t: Track) {
    if (artTried.has(t.id)) return
    artTried.add(t.id)
    try {
      const fresh = (await api.track(t.id)).track.artwork
      if (!fresh || fresh === t.artwork) return
      queue.value = queue.value.map((x) => (x.id === t.id ? { ...x, artwork: fresh } : x))
      if (originalQueue.value) originalQueue.value = originalQueue.value.map((x) => (x.id === t.id ? { ...x, artwork: fresh } : x))
    } catch {
      /* resta il segnaposto */
    }
  }
  onArtFailed((src) => {
    const t = current.value
    if (t?.artwork && (src === t.artwork || src === hiRes(t.artwork))) void repairArtwork(t)
  })
  watch(
    () => current.value?.id,
    () => {
      const t = current.value
      if (t && !t.artwork && !t.podcast) void repairArtwork(t)
    },
  )
  // senza brano l'app torna all'accento predefinito; con un brano l'accento lo
  // imposta applyPalette, solo quando il colore della copertina è noto
  watch(
    () => !!current.value,
    (playing) => {
      if (!playing) nowPlayingTint.value = null
    },
  )
  // modalità Natale: da una playlist di Natale l'app resta rossa (vedi prefs.seed)
  watch(
    () => {
      const c = context.value
      // qualsiasi origine: playlist o album, sezione della Home, ricerca…
      return !!current.value && !!c && isChristmasCollection(c.id, c.label)
    },
    (v) => (playingChristmas.value = v),
    { immediate: true },
  )
  const isPlaying = computed(() => state.value === 'playing')
  const isLoading = computed(() => state.value === 'loading')
  const upNext = computed(() => queue.value.slice(index.value + 1))
  const progress = computed(() => (duration.value > 0 ? Math.min(1, position.value / duration.value) : 0))
  const engineKind = engine.kind

  /* ---------------------------------------------- sessione di ascolto (stats) */
  let session: { track: Track; startedAt: number; listenedMs: number } | null = null

  function closeSession() {
    if (session) {
      stats.record(session.track, session.listenedMs, session.startedAt)
      scrobble(session.track, session.listenedMs, session.startedAt)
    }
    session = null
  }

  /* ----------------------------------------------------------- last.fm */
  const lastfmUser = ref<string | undefined>()
  const artistOf = (t: Track) => t.artists[0]?.name ?? ''
  /** regola Last.fm: brano > 30 s, ascoltato per metà o 4 minuti */
  function scrobble(t: Track, ms: number, startedAt: number) {
    if (!lastfmUser.value || !artistOf(t)) return
    const dur = (t.duration ?? 0) * 1000
    if (dur && dur < 30000) return
    if (ms < Math.min(240000, dur ? dur / 2 : 120000)) return
    api.lastfm
      .scrobble({ artist: artistOf(t), track: t.title, album: t.album?.name, duration: t.duration, timestamp: Math.floor(startedAt / 1000) })
      .catch(() => {})
  }

  /* ---------------------------------------------------- timer di spegnimento */
  /** timestamp di fine, oppure 'track' = a fine brano */
  const sleepAt = ref<number | 'track' | null>(null)
  function setSleep(minutes: number | 'track' | null) {
    sleepAt.value = minutes === null || minutes === 'track' ? minutes : Date.now() + minutes * 60000
  }
  /** true se il timer è scattato a fine brano (niente brano successivo) */
  function sleepOnTrackEnd(): boolean {
    if (sleepAt.value !== 'track') return false
    sleepAt.value = null
    closeSession()
    engine.pause()
    return true
  }

  /* --------------------------------------------------- impostazioni audio */
  watch(
    () => [prefs.loaded, prefs.state.crossfade, prefs.state.eq, (prefs.state.eqBands ?? []).join(',')] as const,
    ([loaded, cf, eq]) => {
      if (!loaded) return
      engine.setCrossfade(cf)
      // 10 bande dove il motore le supporta, altrimenti il preset più vicino
      if (!engine.setEqBands?.(eqGains(eq, prefs.state.eqBands))) engine.setEq(legacyPreset(eq))
    },
    { immediate: true },
  )
  watch(
    () => [prefs.loaded, prefs.state.spatialAudio] as const,
    ([loaded, on]) => loaded && engine.setSpatial?.(on),
    { immediate: true },
  )

  /* ------------------------------------------- podcast: riprendi dall'ultimo punto */
  // id episodio → secondi ascoltati (solo su questo dispositivo, ultimi 200 episodi)
  let episodePos: Record<string, number> = {}
  void loadState<Record<string, number>>('episodes').then((v) => (episodePos = { ...(v ?? {}), ...episodePos }))
  let episodeSavedAt = 0
  function rememberEpisode(t: Track, pos: number, dur: number, force = false) {
    if (!t.podcast || (!force && Date.now() - episodeSavedAt < 10_000)) return
    episodeSavedAt = Date.now()
    // all'inizio o quasi finito: si ricomincia da capo la prossima volta
    if (pos < 30 || (dur > 0 && pos > dur - 45)) delete episodePos[t.id]
    else episodePos[t.id] = Math.floor(pos)
    const ids = Object.keys(episodePos)
    if (ids.length > 200) for (const id of ids.slice(0, ids.length - 200)) delete episodePos[id]
    saveState('episodes', episodePos, 1500)
  }
  /* ------------------------------- «Riprendi da dove eri»: l'ultima sessione, anche dopo un riavvio */
  const lastSession = shallowRef<LastSession | null>(null)
  void loadState<LastSession>('lastSession').then((v) => {
    if (v?.queue?.length && !lastSession.value) lastSession.value = v
  })
  let lastSavedAt = 0
  function rememberSession(force = false) {
    const t = current.value
    if (!t || position.value < 3 || soundtrack.value) return
    const now = Date.now()
    if (!force && now - lastSavedAt < 5000) return
    lastSavedAt = now
    const s: LastSession = {
      queue: queue.value.slice(Math.max(0, index.value), Math.max(0, index.value) + 30),
      pos: Math.floor(position.value),
      ctx: context.value ?? playContext('single', t.title, t.id),
      at: now,
    }
    lastSession.value = s
    saveState('lastSession', s, 1000)
  }
  /** Riparte dall'ultimo brano, al punto esatto. */
  function resumeLast() {
    const s = lastSession.value
    if (!s?.queue.length) return
    pendingStart = { id: s.queue[0].id, pos: s.pos }
    playQueue(s.queue, 0, { context: s.ctx, shuffle: false })
  }

  /** Errore audio: se è YouTube che rifiuta questa rete (VPN, rete aziendale) lo si dice, invece di restare muti. */
  function explainError() {
    const id = current.value?.id
    if (!id || remote.value) return
    void api
      .checkStream(id)
      .then((r) => {
        if (current.value?.id !== id || r.result !== 'refused') return
        lastError.value = 'YouTube rifiuta l\u2019audio da questa rete. Se usi una VPN, spegnila o escludi Deep Music.'
        useUiStore().showToast(lastError.value)
      })
      .catch(() => {})
  }

  /** punto di partenza scelto (segnalibro) per il prossimo brano caricato */
  let pendingStart: { id: string; pos: number } | null = null
  /** Riproduce un episodio da un punto preciso (segnalibri). */
  function playFrom(t: Track, seconds: number) {
    if (current.value?.id === t.id) {
      seek(seconds)
      play()
      return
    }
    pendingStart = { id: t.id, pos: seconds }
    playQueue([t], 0, { context: playContext('single', t.title, t.id), shuffle: false })
  }
  /** punto da cui riprendere un episodio (0 se nuovo o finito) */
  const episodeResume = (t: Track) => (t.podcast ? (episodePos[t.id] ?? 0) : 0)

  /* ------------------------------------------------ telecomando (Connect) */
  /**
   * Se un altro dei tuoi dispositivi sta suonando, questo diventa il suo
   * telecomando: il player qui non riproduce, mostra lo stato dell'altro e
   * play, pausa, avanti, indietro, posizione e scelta del brano vanno a lui
   * (vedi stores/sync.ts, che fa da ponte).
   */
  type RemoteAction =
    | { kind: 'play' | 'pause' | 'next' | 'prev' }
    | { kind: 'seek'; pos: number }
    | { kind: 'load'; tracks: Track[]; start: number }
    | { kind: 'enqueue' | 'enqueueNext'; track: Track }
  const remote = shallowRef<{ id: string; name: string; platform: string } | null>(null)
  let remoteHandler: ((a: RemoteAction) => void) | null = null
  function setRemoteHandler(fn: ((a: RemoteAction) => void) | null) {
    remoteHandler = fn
  }
  /** vero se il comando è andato al dispositivo che suona (e quindi non si fa niente qui) */
  const viaRemote = (a: RemoteAction) => {
    if (!remote.value || !remoteHandler) return false
    remoteHandler(a)
    return true
  }
  /** Rispecchia qui lo stato del dispositivo che suona, senza riprodurre. */
  function mirror(np: { track: Track; pos: number; playing: boolean; queue?: Track[] }) {
    if (!remote.value) return
    const q = [np.track, ...(np.queue ?? []).filter((t) => t.id !== np.track.id)]
    const same = queue.value.length === q.length && queue.value.every((t, i) => t.id === q[i].id)
    if (!same || index.value !== 0) {
      queue.value = q
      index.value = 0
      originalQueue.value = null
      if (current.value && context.value?.kind !== 'single') context.value = playContext('single', remote.value.name, np.track.id)
      ensurePalette()
    }
    duration.value = np.track.duration ?? duration.value
    position.value = np.pos
    state.value = np.playing ? 'playing' : 'paused'
  }
  function enterRemote(d: { id: string; name: string; platform: string }) {
    if (!remote.value) engine.pause()
    closeSession()
    dropSoundtrack()
    remote.value = d
  }
  /** Esce dalla modalità telecomando. `keep`: il dispositivo è sparito, il brano resta pronto da riprendere qui. */
  function leaveRemote(keep = false) {
    if (!remote.value) return
    remote.value = null
    if (keep && current.value) {
      pendingStart = { id: current.value.id, pos: position.value }
      state.value = 'idle'
    }
  }

  /* -------------------------------------------------------- eventi del motore */
  engine.subscribe((e) => {
    if (remote.value && e.type !== 'remote') return
    if (e.type === 'progress' || e.type === 'state') ensurePalette()
    if (e.type === 'progress') {
      const delta = e.position - position.value
      // conta solo l'avanzamento "naturale" (non i salti di seek)
      if (session && state.value === 'playing' && delta > 0 && delta < 3) session.listenedMs += delta * 1000
      position.value = e.position
      if (e.duration && e.duration > 0) duration.value = e.duration
      if (current.value?.podcast) rememberEpisode(current.value, e.position, duration.value)
      rememberSession()
      // timer: negli ultimi 12 secondi il volume scende dolcemente
      if (typeof sleepAt.value === 'number' && Date.now() >= sleepAt.value - 12000) {
        sleepAt.value = null
        engine.fadeOutAndPause(12)
      }
    } else if (e.type === 'state') {
      // il motore nativo può segnalare "ended" due volte per la stessa fine
      // (cambio di stato + stop della riproduzione): si avanza una volta sola
      const wasEnded = state.value === 'ended'
      state.value = e.state
      if (e.state === 'paused') rememberSession(true)
      if (e.state === 'paused' && current.value?.podcast) rememberEpisode(current.value, position.value, duration.value, true)
      if (e.state === 'error') {
        lastError.value = e.error ?? 'Riproduzione non riuscita'
        explainError()
      }
      if (e.state === 'ended' && !wasEnded) onEnded()
    } else if (e.type === 'advanced') {
      onAdvanced(e.id)
    } else if (e.type === 'external') {
      // la coda la gestisce il player nativo (es. Android Auto): mostriamo il brano
      closeSession()
      const t: Track = {
        id: e.track.id,
        title: e.track.title,
        artists: e.track.artist ? e.track.artist.split(', ').map((name) => ({ name })) : [],
        artwork: e.track.artwork || undefined,
      }
      queue.value = [t]
      index.value = 0
      originalQueue.value = null
      position.value = 0
      session = { track: t, startedAt: Date.now(), listenedMs: 0 }
    } else if (e.type === 'remote') {
      // durante la colonna sonora del riepilogo avanti/indietro non hanno senso
      if (soundtrack.value && (e.command === 'next' || e.command === 'previous')) return
      if (e.command === 'play') play()
      else if (e.command === 'pause') pause()
      else if (e.command === 'toggle') toggle()
      else if (e.command === 'next') {
        // dissolvenza richiesta dal player: si rispetta "ripeti brano" e il timer
        if (e.crossfade && (repeat.value === 'one' || sleepAt.value === 'track')) return
        next()
      }
      else if (e.command === 'previous') previous()
      else if (e.command === 'seek' && e.position != null) seek(e.position)
    }
  })

  /* ------------------------------------------------------------- caricamento */
  /**
   * Palette del brano corrente. In background (app sospesa, schermo spento,
   * Android Auto) la richiesta al motore può fallire o restare congelata: in
   * quel caso il tema resterebbe quello del brano precedente. Per questo si
   * ricorda per quale copertina è stata applicata e, finché non coincide con
   * il brano in riproduzione, si riprova a ogni evento del player.
   */
  let paletteKey = ''
  let paletteLoading = ''
  let paletteTriedAt = 0

  /** Applica la palette al player e l'accento a tutta l'app, insieme. */
  function applyPalette(key: string, p: Palette) {
    paletteKey = key
    coverPalette.value = p
    nowPlayingTint.value = p.accent ?? NEUTRAL_TINT
  }

  const metaOf = (t: Track) => ({
    id: t.id,
    title: t.title,
    artist: artistNames(t.artists, ''),
    album: t.album?.name,
    artwork: t.artwork,
    duration: t.duration,
  })
  /**
   * Il brano che parte da solo alla fine di questo, se si sa già qual è. Non
   * con «Ripeti brano», col timer a fine brano, con la dissolvenza (entra
   * dall'altro player) né con gli episodi, che riprendono da dove eri.
   */
  function autoNext(): { track: Track; at: number } | null {
    const t = current.value
    if (!t || remote.value || soundtrack.value || t.podcast) return null
    if (repeat.value === 'one' || sleepAt.value === 'track' || prefs.state.crossfade > 0) return null
    const last = index.value >= queue.value.length - 1
    if (last && (repeat.value !== 'all' || queue.value.length < 2)) return null
    const at = last ? 0 : index.value + 1
    const track = queue.value[at]
    return track && !track.podcast ? { track, at } : null
  }
  /** Il player è già passato al brano dopo: qui si aggiorna solo lo stato. */
  function onAdvanced(id: string) {
    const n = autoNext()
    if (!n || n.track.id !== id) {
      // coda cambiata proprio in quell'istante: vale la coda
      if (current.value?.id !== id) next()
      return
    }
    index.value = n.at
    startCurrent(true, true)
  }

  /** Scarica in anticipo i colori dei prossimi brani: l'avanti automatico è già colorato. */
  function prefetchUpcoming() {
    for (const t of queue.value.slice(index.value + 1, index.value + 4)) prefetchPalette(t.artwork)
  }

  /**
   * Finché il colore vero non è noto resta quello di prima (nessun colore
   * provvisorio): di solito però è già in cache e il cambio è immediato.
   */
  async function updatePalette(track: Track) {
    const key = track.artwork ?? track.id
    if (!track.artwork) {
      applyPalette(key, neutralPalette)
      prefetchUpcoming()
      return
    }
    const cached = cachedPalette(track.artwork)
    if (cached) {
      applyPalette(key, cached)
      prefetchUpcoming()
      return
    }
    paletteLoading = key
    paletteTriedAt = Date.now()
    try {
      const p = await fetchPalette(track.artwork)
      if (current.value && (current.value.artwork ?? current.value.id) === key) applyPalette(key, p)
    } catch {
      /* resta il colore attuale; ensurePalette riproverà */
    } finally {
      if (paletteLoading === key) paletteLoading = ''
    }
    prefetchUpcoming()
  }

  /** Riallinea il tema al brano corrente se in background non si è aggiornato. */
  function ensurePalette() {
    const t = current.value
    if (!t) return
    const key = t.artwork ?? t.id
    if (key === paletteKey || key === paletteLoading || Date.now() - paletteTriedAt < 4000) return
    updatePalette(t)
  }

  // qualunque cosa cambi il brano (avanti automatico, comandi remoti, coda) aggiorna il tema
  watch(
    () => current.value && `${current.value.id}|${current.value.artwork ?? ''}`,
    () => {
      const t = current.value
      if (t) updatePalette(t)
    },
    { immediate: true },
  )
  // la cache salvata arriva in modo asincrono: se c'è il colore del brano ripristinato, si usa subito
  restorePalettes().then(() => {
    const t = current.value
    if (t && (t.artwork ?? t.id) !== paletteKey && cachedPalette(t.artwork)) updatePalette(t)
  })

  /** `running`: il player lo sta già suonando (passaggio senza pause) */
  function startCurrent(autoplay = true, running = false) {
    closeSession()
    const t = current.value
    if (!t) return
    position.value = 0
    duration.value = t.duration ?? 0
    lastError.value = ''
    session = { track: t, startedAt: Date.now(), listenedMs: 0 }
    applyPlayback(t)
    if (t.podcast) {
      const lib = useLibraryStore()
      if (lib.state.newEpisodes.some((x) => x.id === t.id)) lib.state.newEpisodes = lib.state.newEpisodes.filter((x) => x.id !== t.id)
    }
    if (!running) engine.load(streamUrl(t.id), metaOf(t), autoplay)
    // dopo il caricamento: con la dissolvenza il guadagno vale per il brano che entra
    applyGain(t)
    // episodio già iniziato (o segnalibro): riparte da dove ti eri fermato
    const resumeAt = pendingStart?.id === t.id ? pendingStart.pos : episodeResume(t)
    pendingStart = null
    if (resumeAt > 0) {
      position.value = resumeAt
      engine.seek(resumeAt)
    }
    extendRadio()
    if (lastfmUser.value && artistOf(t)) {
      api.lastfm.nowPlaying({ artist: artistOf(t), track: t.title, album: t.album?.name, duration: t.duration }).catch(() => {})
    }
  }

  /* -------------------------------------------- velocità dei podcast */
  /** i podcast ricordano la velocità per programma; la musica va sempre a 1× */
  const showKey = (t: Track) => t.artists[0]?.name?.trim().toLowerCase() || t.album?.id || ''
  const speed = computed(() => {
    const t = current.value
    return t?.podcast ? prefs.state.podcastSpeed[showKey(t)] ?? 1 : 1
  })
  /* ------------------------------------------------------ volume uniforme */
  /**
   * YouTube indica di quanti dB un brano è più forte del suo riferimento
   * (circa -14 LUFS). Come fa YouTube, si abbassano solo quelli più forti:
   * mai alzare, per non distorcere.
   */
  /** volume di questo dispositivo regolato dai telecomandi (0–1) */
  const masterVolume = ref(1)
  function setMasterVolume(v: number) {
    masterVolume.value = Math.max(0, Math.min(1, v))
    applyGain()
  }
  const loudness = new Map<string, number | null>()
  const gainOf = (db: number | null | undefined) => (db != null && db > 0 ? Math.pow(10, -Math.min(db, 20) / 20) : 1)
  function applyGain(t: Track | null | undefined = current.value) {
    if (!engine.setGain) return
    if (!t || !prefs.state.normalize) {
      engine.setGain(masterVolume.value)
      return
    }
    const known = loudness.get(t.id)
    if (known !== undefined) {
      engine.setGain(gainOf(known) * masterVolume.value)
      return
    }
    const id = t.id
    void learnLoudness(id)
      .then((db) => {
        if (current.value?.id === id && prefs.state.normalize) engine.setGain!(gainOf(db) * masterVolume.value)
      })
      .catch(() => {})
  }
  async function learnLoudness(id: string): Promise<number | null> {
    const known = loudness.get(id)
    if (known !== undefined) return known
    const r = await api.loudness(id)
    const db = typeof r.loudnessDb === 'number' && Number.isFinite(r.loudnessDb) ? r.loudnessDb : null
    if (loudness.size > 300) loudness.clear()
    loudness.set(id, db)
    return db
  }
  watch(
    () => prefs.state.normalize,
    () => applyGain(),
  )

  function applyPlayback(t: Track | null | undefined = current.value) {
    const rate = t?.podcast ? prefs.state.podcastSpeed[showKey(t)] ?? 1 : 1
    engine.setPlayback?.(rate, !!t?.podcast && prefs.state.skipSilence)
  }
  function setSpeed(rate: number) {
    const t = current.value
    if (!t?.podcast) return
    const key = showKey(t)
    const map = { ...prefs.state.podcastSpeed }
    if (rate === 1) delete map[key]
    else map[key] = rate
    prefs.state.podcastSpeed = map
    applyPlayback(t)
  }
  watch(() => prefs.state.skipSilence, () => applyPlayback())

  /** toglie i brani nascosti; `keep` resta comunque. Se resterebbe vuoto, non toglie nulla. */
  function withoutHidden(list: Track[], keep?: Track): Track[] {
    const lib = useLibraryStore()
    if (!lib.state.hiddenTracks.length && !lib.state.hiddenArtists.length) return list
    const out = list.filter((t) => t === keep || !lib.isHidden(t))
    return out.length ? out : list
  }

  /* ------------------------------------------------------------------ radio */
  let radioSeed = ''
  /**
   * Radio infinita: finita la coda (senza ripetizione) Deep continua con
   * brani simili all'ultimo. Da quel momento la coda cresce come in una radio.
   */
  const endless = ref(false)
  /** radio esplicita o infinita: la coda cresce da sola e si può votare */
  const radioActive = computed(() => context.value?.kind === 'radio' || endless.value)
  /** «Meno così»: artisti da non riproporre per il resto della sessione di radio */
  const lessArtists = new Set<string>()
  const artistKey = (a: { id?: string; name: string }) => a.id || a.name.toLowerCase()
  const disliked = (t: Track) => t.artists.some((a) => lessArtists.has(artistKey(a)))
  /** brani aggiunti dalla radio (si possono sostituire dopo un voto) */
  const radioAdded = new Set<string>()
  /**
   * Solo nelle radio esplicite: quando restano pochi brani se ne aggiungono
   * altri simili all'attuale. In ogni altro contesto la coda non cresce da sola.
   */
  async function extendRadio(force = false): Promise<boolean> {
    const t = current.value
    if (!t || !radioActive.value) return false
    if (!force && upNext.value.length > 2) return false
    if (radioSeed === t.id) return false
    radioSeed = t.id
    const ctx = context.value
    try {
      const { tracks } = await api.radio(t.id)
      if (context.value !== ctx) return false // nel frattempo è partito altro
      const have = new Set(queue.value.map((x) => x.id))
      const extra = withoutHidden(tracks.filter((x) => !have.has(x.id) && !disliked(x)))
      if (!extra.length) return false
      for (const x of extra) radioAdded.add(x.id)
      queue.value = [...queue.value, ...extra]
      if (originalQueue.value) originalQueue.value = [...originalQueue.value, ...extra]
      return true
    } catch {
      radioSeed = ''
      return false
    }
  }

  /**
   * Voti nella radio. «Più così»: i prossimi brani arrivano da questo (si
   * sostituiscono quelli aggiunti dalla radio e non ancora ascoltati).
   * «Meno così»: niente più questo artista per la sessione e si passa oltre.
   */
  const lastVote = ref<{ id: string; v: 'more' | 'less' } | null>(null)
  async function vote(v: 'more' | 'less') {
    const t = current.value
    if (!t || !radioActive.value) return
    lastVote.value = { id: t.id, v }
    const ctx = context.value
    if (v === 'less') {
      for (const a of t.artists) lessArtists.add(artistKey(a))
      // via dalla coda i brani in arrivo dello stesso artista (solo quelli della radio)
      const keep = queue.value.filter((x, i) => i <= index.value || !radioAdded.has(x.id) || !disliked(x))
      queue.value = keep
      if (index.value < queue.value.length - 1) next()
      else {
        radioSeed = ''
        await extendRadio(true)
        next()
      }
      return
    }
    try {
      const { tracks } = await api.radio(t.id)
      if (context.value !== ctx || current.value?.id !== t.id) return
      const head = queue.value.slice(0, index.value + 1)
      // restano i brani scelti da te (non aggiunti dalla radio)
      const mine = queue.value.slice(index.value + 1).filter((x) => !radioAdded.has(x.id))
      const have = new Set([...head, ...mine].map((x) => x.id))
      const extra = withoutHidden(tracks.filter((x) => !have.has(x.id) && !disliked(x)))
      for (const x of extra) radioAdded.add(x.id)
      queue.value = [...head, ...mine, ...extra]
      if (originalQueue.value) originalQueue.value = null
      radioSeed = t.id
    } catch {
      /* resta la coda di prima */
    }
  }

  /* ------------------------------------------- coda per il player nativo */
  /**
   * Il player nativo (Android) riceve i brani che seguono, già risolti con la
   * ripetizione: se il sistema chiude l'interfaccia, prosegue con questi.
   */
  let upcomingTimer: ReturnType<typeof setTimeout> | null = null
  watch([queue, index, repeat, context], () => {
    if (!engine.setUpcoming || remote.value) return
    if (upcomingTimer) clearTimeout(upcomingTimer)
    upcomingTimer = setTimeout(() => {
      const q = queue.value
      const i = index.value
      let next: Track[]
      if (repeat.value === 'one' && q[i]) next = [q[i]]
      else if (repeat.value === 'all') next = [...q.slice(i + 1), ...q.slice(0, i + 1)]
      else next = q.slice(i + 1)
      engine.setUpcoming!(next.slice(0, 100), radioActive.value)
    }, 300)
  })

  /* ----------------------------------------------------------------- azioni */
  /**
   * Unico punto di avvio: ogni tocco su un brano, "Riproduci", "Casuale" e
   * "Radio" passa da qui con il suo contesto.
   */
  function playQueue(tracks: Track[], start = 0, opts: { context: PlayContext; shuffle?: boolean }) {
    if (!tracks.length) return
    if (viaRemote({ kind: 'load', tracks, start })) return
    dropSoundtrack()
    const startTrack = tracks[Math.max(0, Math.min(start, tracks.length - 1))]
    // radio, mix e casuale saltano brani e artisti nascosti (non quello toccato)
    if (AUTO_KINDS.includes(opts.context.kind) || (opts.shuffle ?? shuffle.value)) tracks = withoutHidden(tracks, opts.shuffle && start === 0 ? undefined : startTrack)
    context.value = opts.context
    radioSeed = ''
    endless.value = false
    lessArtists.clear()
    radioAdded.clear()
    lastVote.value = null
    const doShuffle = opts.shuffle ?? shuffle.value
    shuffle.value = doShuffle
    if (doShuffle) {
      originalQueue.value = tracks
      const rest = shuffled(tracks.filter((t) => t !== startTrack))
      // "Casuale" dall'inizio: anche il primo brano è a caso
      queue.value = opts.shuffle && start === 0 ? shuffled(tracks) : [startTrack, ...rest]
      index.value = 0
    } else {
      originalQueue.value = null
      queue.value = tracks
      index.value = tracks.indexOf(startTrack)
    }
    startCurrent(true)
  }

  /** Radio esplicita di un brano: l'unico contesto che aggiunge brani da fuori. */
  function startRadio(track: Track) {
    playQueue([track], 0, { context: playContext('radio', `Radio · ${track.title}`, track.id), shuffle: false })
    extendRadio(true)
  }

  /** Un brano da solo (link condiviso, "Riproduci dopo" a coda vuota): a fine brano si ferma. */
  function playTrack(track: Track, label = track.title) {
    playQueue([track], 0, { context: playContext('single', label, track.id), shuffle: false })
  }

  function play() {
    if (viaRemote({ kind: 'play' })) return
    if (!current.value) return
    if (state.value === 'idle' || state.value === 'ended' || state.value === 'error') startCurrent(true)
    else engine.play()
  }
  function pause() {
    if (viaRemote({ kind: 'pause' })) return
    engine.pause()
  }
  function toggle() {
    haptic('tap')
    if (isPlaying.value || isLoading.value) pause()
    else play()
  }

  function next() {
    if (viaRemote({ kind: 'next' })) return
    if (index.value < queue.value.length - 1) {
      index.value++
      startCurrent(true)
    } else if (repeat.value === 'all' && queue.value.length) {
      index.value = 0
      startCurrent(true)
    } else if (radioActive.value || (usePrefsStore().state.endlessPlay !== false && current.value && !current.value.podcast && context.value?.kind !== 'single')) {
      // radio (anche infinita a fine coda): si aggiungono brani simili e si prosegue
      endless.value = context.value?.kind !== 'radio'
      extendRadio(true).then((added) => {
        if (added && index.value < queue.value.length - 1) {
          index.value++
          startCurrent(true)
        } else stopAtEnd()
      })
    } else stopAtEnd()
  }

  /** Fine della raccolta con ripetizione spenta: ci si ferma sul primo brano. */
  function stopAtEnd() {
    closeSession()
    engine.pause()
    if (queue.value.length) {
      index.value = 0
      startCurrent(false)
    }
  }

  function previous() {
    if (viaRemote({ kind: 'prev' })) return
    if (position.value > 3 || index.value <= 0) {
      seek(0)
      return
    }
    index.value--
    startCurrent(true)
  }

  function onEnded() {
    // la colonna sonora del riepilogo ricomincia dal suo punto più intenso
    if (soundtrack.value) {
      engine.seek(soundtrackFrom)
      engine.play()
      return
    }
    if (sleepOnTrackEnd()) return
    if (repeat.value === 'one') {
      closeSession()
      session = current.value ? { track: current.value, startedAt: Date.now(), listenedMs: 0 } : null
      engine.seek(0)
      engine.play()
      return
    }
    next()
  }

  function seek(seconds: number) {
    if (viaRemote({ kind: 'seek', pos: seconds })) {
      position.value = seconds
      return
    }
    position.value = seconds
    engine.seek(seconds)
  }

  function jumpTo(i: number) {
    if (i < 0 || i >= queue.value.length) return
    if (remote.value) {
      // sul dispositivo che suona si riparte dall'elenco da quel brano in poi
      void viaRemote({ kind: 'load', tracks: queue.value.slice(i), start: 0 })
      return
    }
    index.value = i
    startCurrent(true)
  }

  function playNext(track: Track) {
    if (viaRemote({ kind: 'enqueueNext', track })) return
    if (!current.value) return playTrack(track)
    const q = [...queue.value]
    q.splice(index.value + 1, 0, track)
    queue.value = q
    // anche nell'ordine originale, così togliendo "Casuale" il brano resta subito dopo
    if (originalQueue.value) {
      const o = [...originalQueue.value]
      const at = o.findIndex((t) => t.id === current.value?.id)
      o.splice(at + 1, 0, track)
      originalQueue.value = o
    }
  }

  function addToQueue(track: Track) {
    if (viaRemote({ kind: 'enqueue', track })) return
    if (!current.value) return playTrack(track)
    queue.value = [...queue.value, track]
    if (originalQueue.value) originalQueue.value = [...originalQueue.value, track]
  }

  function removeFromQueue(i: number) {
    if (i <= index.value || i >= queue.value.length) return
    const removed = queue.value[i]
    const q = [...queue.value]
    q.splice(i, 1)
    queue.value = q
    if (originalQueue.value) {
      const o = [...originalQueue.value]
      const at = o.indexOf(removed)
      if (at >= 0) o.splice(at, 1)
      originalQueue.value = o
    }
  }

  /**
   * Sposta un brano tra i prossimi (indici assoluti nella coda, entrambi dopo
   * il brano in corso): la riproduzione non si interrompe.
   */
  function moveInQueue(from: number, to: number) {
    const q = queue.value
    if (from <= index.value || to <= index.value || from >= q.length || to >= q.length || from === to) return
    const next = [...q]
    const [t] = next.splice(from, 1)
    next.splice(to, 0, t)
    queue.value = next
    // l'ordine scelto a mano vale anche togliendo "Casuale"
    originalQueue.value = null
  }

  /**
   * Fotografia dei prossimi brani: la funzione restituita li rimette com'erano
   * (per «Annulla»), solo se nel frattempo il brano in corso non è cambiato.
   */
  function snapshotUpNext(): () => void {
    const id = current.value?.id
    const next = upNext.value
    const orig = originalQueue.value
    return () => {
      if (current.value?.id !== id || index.value < 0) return
      queue.value = [...queue.value.slice(0, index.value + 1), ...next]
      originalQueue.value = orig
    }
  }

  /** Svuota i prossimi brani: resta solo quello in corso. */
  function clearUpNext() {
    if (index.value < 0) return
    queue.value = queue.value.slice(0, index.value + 1)
    originalQueue.value = null
  }

  function toggleShuffle() {
    const cur = current.value
    if (!shuffle.value) {
      shuffle.value = true
      originalQueue.value = queue.value
      const rest = shuffled(withoutHidden(queue.value.filter((_, i) => i !== index.value)))
      queue.value = cur ? [cur, ...rest] : rest
      index.value = cur ? 0 : -1
    } else {
      shuffle.value = false
      const orig = originalQueue.value ?? queue.value
      originalQueue.value = null
      queue.value = orig
      index.value = cur ? Math.max(0, orig.findIndex((t) => t.id === cur.id)) : -1
    }
  }

  function cycleRepeat() {
    repeat.value = repeat.value === 'off' ? 'all' : repeat.value === 'all' ? 'one' : 'off'
  }

  /* ------------------------------------------------ colonna sonora (riepilogo) */
  /**
   * Il riepilogo annuale suona il brano di ogni scheda, dal punto più intenso
   * (circa a un terzo, dove di solito parte il ritornello), con dissolvenze.
   * Non è un ascolto: niente statistiche né scrobbling. Uscendo si ritrova
   * quello che si stava ascoltando, dallo stesso punto.
   */
  interface Saved {
    queue: Track[]
    index: number
    original: Track[] | null
    shuffle: boolean
    context: PlayContext | null
    position: number
    wasPlaying: boolean
  }
  const soundtrack = shallowRef<Track | null>(null)
  const soundtrackMuted = ref(false)

  /**
   * Il prossimo brano è già pronto nel motore (flusso trovato, inizio scaricato
   * e volume noto) e in fila nel player: «avanti» parte subito e a fine brano si
   * passa senza pause. Si aspetta un attimo, per lasciare la rete al brano
   * appena partito e non inseguire chi salta dieci brani di fila.
   */
  let readyTimer: ReturnType<typeof setTimeout> | null = null
  watch(
    () => [current.value?.id, queue.value[index.value + 1]?.id, autoNext()?.track.id, prefs.state.normalize].join('|'),
    () => {
      if (readyTimer) clearTimeout(readyTimer)
      engine.setNext?.('', null)
      const now = current.value?.id
      const next = autoNext()?.track ?? queue.value[index.value + 1]
      if (!now || !next || remote.value) return
      readyTimer = setTimeout(async () => {
        if (next.id !== now) await api.prepareStream(next.id).catch(() => {})
        const db = await learnLoudness(next.id).catch(() => null)
        // nel frattempo la coda può essere cambiata
        if (current.value?.id !== now || autoNext()?.track.id !== next.id) return
        engine.setNext?.(streamUrl(next.id), { ...metaOf(next), gain: prefs.state.normalize ? gainOf(db) * masterVolume.value : masterVolume.value })
      }, 2500)
    },
  )
  let saved: Saved | null = null
  let soundtrackFrom = 0
  let fadeTimers: ReturnType<typeof setTimeout>[] = []

  function clearFades() {
    for (const t of fadeTimers) clearTimeout(t)
    fadeTimers = []
  }
  /** Rampa di volume in `ms` (solo motore nativo; quello simulato non ha volume). */
  function ramp(from: number, to: number, ms: number, done?: () => void) {
    clearFades()
    if (!engine.setVolume) {
      done?.()
      return
    }
    const steps = Math.max(1, Math.round(ms / 60))
    for (let i = 0; i <= steps; i++) {
      fadeTimers.push(
        setTimeout(() => {
          engine.setVolume!(from + ((to - from) * i) / steps)
          if (i === steps) done?.()
        }, (ms * i) / steps),
      )
    }
  }

  /** Punto di partenza: il "cuore" del brano, lasciando almeno 40 s di musica. */
  function highlightOf(t: Track): number {
    const d = t.duration ?? 0
    if (d < 70) return 0
    return Math.round(Math.min(d * 0.34, d - 45))
  }

  function startSoundtrack(t: Track) {
    if (soundtrack.value?.id === t.id) return
    if (!saved) {
      saved = {
        queue: queue.value,
        index: index.value,
        original: originalQueue.value,
        shuffle: shuffle.value,
        context: context.value,
        position: position.value,
        wasPlaying: isPlaying.value || isLoading.value,
      }
      closeSession()
    }
    soundtrack.value = t
    const go = () => {
      session = null
      queue.value = [t]
      index.value = 0
      originalQueue.value = null
      context.value = playContext('single', 'Il tuo anno in musica', t.id)
      soundtrackFrom = highlightOf(t)
      position.value = soundtrackFrom
      duration.value = t.duration ?? 0
      engine.load(
        streamUrl(t.id),
        { id: t.id, title: t.title, artist: artistNames(t.artists, ''), album: t.album?.name, artwork: t.artwork, duration: t.duration },
        true,
      )
      engine.setVolume?.(0)
      if (soundtrackFrom) engine.seek(soundtrackFrom)
      if (!soundtrackMuted.value) ramp(0, 1, 1400)
    }
    // il brano precedente sfuma prima di lasciare il posto al nuovo
    if (engine.setVolume && !soundtrackMuted.value && (isPlaying.value || isLoading.value) && queue.value.length) ramp(1, 0, 320, go)
    else go()
  }

  /** Ferma la colonna sonora e rimette la coda di prima, dallo stesso punto. */
  function stopSoundtrack() {
    if (!saved) return
    const s = saved
    saved = null
    soundtrack.value = null
    const restore = () => {
      clearFades()
      engine.setVolume?.(1)
      queue.value = s.queue
      index.value = s.index
      originalQueue.value = s.original
      shuffle.value = s.shuffle
      context.value = s.context
      if (!s.queue[s.index]) {
        engine.stop()
        position.value = 0
        return
      }
      // si riprende da dove si era rimasti (in pausa se era in pausa)
      startCurrent(s.wasPlaying)
      if (s.position > 1) seek(s.position)
    }
    if (engine.setVolume && isPlaying.value && !soundtrackMuted.value) ramp(1, 0, 450, restore)
    else restore()
  }

  /** Si sceglie altro da ascoltare durante il riepilogo: la coda di prima non torna. */
  function dropSoundtrack() {
    if (!saved && !soundtrack.value) return
    saved = null
    soundtrack.value = null
    clearFades()
    engine.setVolume?.(1)
  }

  /** Muto/voce della colonna sonora senza fermare il brano. */
  function setSoundtrackMuted(muted: boolean) {
    soundtrackMuted.value = muted
    if (!soundtrack.value) return
    if (engine.setVolume) ramp(muted ? 1 : 0, muted ? 0 : 1, 300)
    else if (muted) engine.pause()
    else engine.play()
  }

  return {
    lastSession,
    resumeLast,
    playFrom,
    speed,
    setSpeed,
    soundtrack,
    soundtrackMuted,
    startSoundtrack,
    stopSoundtrack,
    setSoundtrackMuted,
    sleepAt,
    setSleep,
    lastfmUser,
    // telecomando
    remote,
    setRemoteHandler,
    mirror,
    enterRemote,
    leaveRemote,
    masterVolume,
    setMasterVolume,
    // stato
    queue,
    index,
    shuffle,
    repeat,
    state,
    position,
    duration,
    source,
    context,
    palette,
    lastError,
    engineKind,
    // derivati
    current,
    isPlaying,
    isLoading,
    upNext,
    progress,
    // azioni
    playQueue,
    playTrack,
    startRadio,
    radioActive,
    endless,
    vote,
    lastVote,
    play,
    pause,
    toggle,
    next,
    previous,
    seek,
    jumpTo,
    playNext,
    addToQueue,
    removeFromQueue,
    snapshotUpNext,
    moveInQueue,
    clearUpNext,
    toggleShuffle,
    cycleRepeat,
  }
})
