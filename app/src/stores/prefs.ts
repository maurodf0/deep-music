import { defineStore } from 'pinia'
import { CHRISTMAS_RED, inChristmasSeason, playingChristmas } from '../services/christmas'
import { computed, reactive, ref, watch } from 'vue-lynx'

import { api, setBridgeUrl, type AudioQuality, type FriendTrack } from '../api/client'
import { defaultBridgeUrl, isStandalone } from '../config'
import { restoreState, saveState } from '../services/storage'
import { nowPlayingTint } from '../services/tint'
import { accentPair } from '../utils/color'
import { m3Scheme, m3Vars, type ColorStyle } from '../utils/m3'
import { setInk } from '../utils/tokens'
import { type Intensity, type SurfaceStyle } from '../utils/surface'
import type { PlayerTransition } from './ui'
import type { EqPreset } from '../services/audio'
import { setHapticsEnabled, type AlarmConfig } from '../services/native'

export const ACCENTS = {
  deep: { name: 'Deep', colors: ['#00d8ff', '#7eeaff'] },
  rosa: { name: 'Rosa', colors: ['#fa2d48', '#ff7a93'] },
  corallo: { name: 'Corallo', colors: ['#ff5e57', '#ffa28a'] },
  tramonto: { name: 'Tramonto', colors: ['#ff7a18', '#ffd166'] },
  oro: { name: 'Oro', colors: ['#e8a400', '#ffe08a'] },
  menta: { name: 'Menta', colors: ['#10b981', '#8ef0c6'] },
  acqua: { name: 'Acqua', colors: ['#06b6d4', '#8beeff'] },
  oceano: { name: 'Oceano', colors: ['#2f80ed', '#5ee7df'] },
  indaco: { name: 'Indaco', colors: ['#5b5bf0', '#a5b4ff'] },
  viola: { name: 'Viola', colors: ['#8b5cf6', '#d0a8ff'] },
  magenta: { name: 'Magenta', colors: ['#e11d74', '#ff8ac4'] },
} as const
export type AccentKey = keyof typeof ACCENTS

/** preset · colore personalizzato · colore della copertina in riproduzione */
export type AccentMode = 'preset' | 'custom' | 'artwork'
export type PlayerStyle = 'fullbleed' | 'classic'
export type ArtworkCorners = 'rounded' | 'square'

/** Sezioni "locali" della Home, calcolate dalla cronologia d'ascolto. */
export const LOCAL_SHELVES = {
  'local-recent': 'Ascoltati di recente',
  'local-releases': 'Nuove uscite per te',
  'local-year-ago': 'Un anno fa oggi',
  'local-for-you': 'Consigliati per te',
  'local-top': 'I tuoi più ascoltati',
  'local-liked': 'Brani che ti piacciono',
  'local-mix-now': 'Il mix di adesso',
  'local-mix-morning': 'Mix del mattino',
  'local-mix-afternoon': 'Mix del pomeriggio',
  'local-mix-evening': 'Mix della sera',
  'local-mix-night': 'Mix della notte',
} as const
export type LocalShelfId = keyof typeof LOCAL_SHELVES
/** mix per momento della giornata: nascosti finché non li accendi da «Personalizza Home» */
export const OPTIONAL_SHELVES: LocalShelfId[] = ['local-mix-morning', 'local-mix-afternoon', 'local-mix-evening', 'local-mix-night']

/** animazione del cambio brano */
export type TrackChangeFx = 'fade' | 'wave' | 'aurora'

/** scarico automatico: cosa tenere sul telefono (vedi stores/autodl.ts) */
export interface AutoDownload {
  on: boolean
  liked: boolean
  loop: boolean
  /** playlist tue o con regole, per id */
  lists: string[]
  /** quanti brani al massimo */
  max: number
  /** anche con i dati mobili */
  mobile: boolean
}

interface PrefsState {
  bridgeUrl: string
  displayName: string
  accent: AccentKey
  accentMode: AccentMode
  /** colore personalizzato: tonalità 0–360 e vivacità 0–1 */
  customHue: number
  customSat: number
  /** pagine album/artista e player: colori della copertina (anche chiari) o sempre scuri */
  surfaceStyle: SurfaceStyle
  /** colori dello schema: Material 3 (pastello) o accesi */
  colorStyle: ColorStyle
  playerStyle: PlayerStyle
  gradientIntensity: Intensity
  /** Now Playing: colori animati (macchie della copertina dietro il player e alone sotto la copertina) */
  meshBg: boolean
  artworkCorners: ArtworkCorners
  /** ordine delle sezioni della Home (id), quelle nuove vanno in coda */
  homeOrder: string[]
  homeHidden: string[]
  /** mood/generi fissati in cima alla Home */
  pinnedMoods: string[]
  recentSearches: string[]
  /** testi: mostra la traduzione e in quale lingua */
  lyricsTranslate: boolean
  lyricsLang: string
  /** fonte dei testi preferita ('' = automatica: il primo testo sincronizzato) */
  lyricsSource: string
  /** cosa ascoltano gli amici: attivato da chi lo vuole */
  friendsOn: boolean
  /** codice personale: chi lo ha vede cosa ascolti */
  friendCode: string
  /** amici aggiunti (id = loro codice) */
  friends: { id: string; name: string; at: number }[]
  /** partecipa alla classifica della settimana fra amici */
  friendsWeek: boolean
  /** il tuo brano del giorno (vale solo per quella data) */
  dayPick: { day: string; track: FriendTrack } | null
  /** scarico automatico (resta su questo dispositivo) */
  autoDl: AutoDownload
  /** amici tolti: non si riaggiungono da soli */
  friendsRemoved: string[]
  /** nome mostrato agli altri in «Ascolta insieme» */
  togetherName: string
  /** qualità audio: standard (AAC 131k) · alta (Opus 146k) · massima */
  audioQuality: AudioQuality
  /** secondi di dissolvenza tra i brani (0 = disattivata) */
  crossfade: number
  /** equalizzatore */
  eq: EqPreset
  /** bande dell'equalizzatore personalizzato (dB, 10 valori) */
  eqBands: number[]
  /** audio spaziale per le cuffie compatibili (Android 13+) */
  spatialAudio: boolean
  /** apertura del player sul telefono: si allarga il mini player, vola la copertina o sale dal basso */
  playerTransition: PlayerTransition
  /** animazione al cambio brano, uguale su tutti i dispositivi (vedi components/TrackChange) */
  trackChange: TrackChangeFx
  /** a fine coda la musica continua con brani simili (radio infinita) */
  endlessPlay: boolean
  /** volume uniforme: abbassa i brani registrati più forti (come YouTube) */
  normalize: boolean
  /** movimento ridotto: niente voli, particelle, pulsazioni e sfocature */
  reduceMotion: boolean
  /** comandi del player avvolti da una capsula mentre suona (prova) */
  controlsDrawer: boolean
  /** player essenziale: niente capsule né cerchi, solo icone e testo (prova) */
  playerMinimal: boolean
  /** barra di avanzamento ondulata (Material 3 Expressive), solo con lo stile colori Material 3 */
  wavyProgress: boolean
  /** playlist intelligenti per anno d'ascolto («Il tuo 2026») */
  smartByYear: boolean
  /** vibrazione leggera su play/pausa, Mi piace e cambio brano */
  haptics: boolean
  /** griglia o elenco nella Libreria */
  libraryView: 'list' | 'grid'
  /** barra di avanzamento a forma d'onda del brano (al posto della barra ondulata) */
  waveformBar: boolean
  /** guida iniziale già vista */
  onboarded: boolean
  /** suggerimenti una tantum già chiusi (es. 'devices') */
  tips: string[]
  /** desktop: coda sempre visibile a destra quando la finestra è larga */
  sideQueue: boolean
  /** podcast: velocità per programma (chiave: nome del programma) */
  podcastSpeed: Record<string, number>
  /** podcast: salta le pause silenziose */
  skipSilence: boolean
  /** modalità comodino automatica: telefono in carica e girato in orizzontale */
  bedsideAuto: boolean
  /** riepilogo annuale visibile anche fuori da dicembre (anteprima) */
  recapPreview: boolean
  /** aggiornamenti scaricati e installati da soli (anche l'APK), senza chiedere */
  autoUpdate: boolean
  /** statistiche d'uso anonime per il creatore (cifrate, vedi bridge/src/telemetry.ts) */
  shareUsage: boolean
  /** dimensione dei testi: normale o grande (+2px a tutta la scala) */
  textSize: 'normal' | 'large'
  /** modalità Natale (8 dicembre – 6 gennaio): addobbi e playlist delle feste */
  christmas: boolean
  /** notifica il venerdì con le nuove uscite dei tuoi artisti (Android) */
  notifyReleases: boolean
  /** sveglia con la musica (solo Android, resta su questo dispositivo) */
  alarm: AlarmConfig
  /** versione delle preferenze: serve a migrare i predefiniti nuovi */
  v: number
}

const DEFAULTS: PrefsState = {
  bridgeUrl: '',
  displayName: '',
  accent: 'deep',
  // colori di accento e superfici seguono la copertina in riproduzione
  accentMode: 'artwork',
  customHue: 330,
  customSat: 0.85,
  surfaceStyle: 'adaptive',
  colorStyle: 'material',
  playerStyle: 'fullbleed',
  gradientIntensity: 'medium',
  meshBg: false,
  artworkCorners: 'rounded',
  homeOrder: ['local-recent', 'local-year-ago', 'local-releases', 'local-mix-now', 'local-for-you'],
  homeHidden: [...OPTIONAL_SHELVES],
  pinnedMoods: [],
  recentSearches: [],
  lyricsTranslate: false,
  lyricsLang: 'it',
  lyricsSource: '',
  togetherName: '',
  friendsOn: false,
  friendCode: '',
  friends: [],
  friendsRemoved: [],
  friendsWeek: false,
  dayPick: null,
  autoDl: { on: false, liked: true, loop: true, lists: [], max: 100, mobile: false },
  audioQuality: 'high',
  crossfade: 0,
  eq: 'flat',
  eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  spatialAudio: false,
  playerTransition: 'zoom',
  trackChange: 'fade',
  endlessPlay: true,
  normalize: true,
  reduceMotion: false,
  controlsDrawer: false,
  playerMinimal: false,
  wavyProgress: true,
  smartByYear: false,
  haptics: true,
  libraryView: 'list',
  waveformBar: false,
  onboarded: false,
  tips: [],
  sideQueue: true,
  bedsideAuto: true,
  podcastSpeed: {},
  skipSilence: false,
  recapPreview: false,
  autoUpdate: true,
  shareUsage: true,
  textSize: 'normal',
  christmas: true,
  notifyReleases: true,
  alarm: { on: false, hour: 7, minute: 0, days: [1, 2, 3, 4, 5], source: 'liked', shuffle: true },
  v: 12,
}

/** scala tipografica con «Dimensione testo: Grande» (vedi styles/tokens.css) */
const LARGE_TEXT: Record<string, string> = Object.fromEntries(
  Object.entries({ display: 45, 'headline-l': 34, 'headline-s': 28, 'title-l': 20, 'title-m': 17, 'body-l': 16, 'body-m': 14, 'body-s': 13, 'label-l': 14, 'label-m': 12, 'label-s': 11 }).map(([k, v]) => [
    `--fs-${k}`,
    `${v + (v >= 28 ? 0 : 2)}px`,
  ]),
)

export const usePrefsStore = defineStore('prefs', () => {
  const state = reactive<PrefsState>({ ...DEFAULTS, bridgeUrl: defaultBridgeUrl() })
  const loaded = ref(false)

  /** @returns false se le preferenze salvate per ora non si leggono (si riprova da soli) */
  const load = (): Promise<boolean> => restoreState<Partial<PrefsState>>('prefs', applySaved)

  function applySaved(saved: Partial<PrefsState> | null) {
    if (saved) {
      Object.assign(state, { ...DEFAULTS, ...saved })
      // v3: accento dalla copertina e cyan di Deep come tavolozza predefinita
      if (!saved.v || saved.v < 3) Object.assign(state, { accentMode: 'artwork', accent: 'deep' })
      // v4: player senza colori animati, solo la copertina sfumata (si riattivano da Impostazioni)
      if (!saved.v || saved.v < 4) state.v = 4
      // v5: comandi e barra del player senza capsula di sfondo (si riattiva da Aspetto)
      if (!saved.v || saved.v < 5) Object.assign(state, { controlsDrawer: false, v: 5 })
      // nuove uscite subito dopo gli ascolti recenti
      if (!saved.v || saved.v < 6) {
        const order = state.homeOrder.filter((id) => id !== 'local-releases')
        const at = order.indexOf('local-recent')
        order.splice(at >= 0 ? at + 1 : 0, 0, 'local-releases')
        Object.assign(state, { homeOrder: order, v: 6 })
      }
      // v7: «Il mix di adesso» dopo le nuove uscite; i mix fissi partono nascosti
      if (!saved.v || saved.v < 7) {
        const order = state.homeOrder.filter((id) => id !== 'local-mix-now')
        const at = order.indexOf('local-releases')
        order.splice(at >= 0 ? at + 1 : 0, 0, 'local-mix-now')
        const hidden = [...state.homeHidden, ...OPTIONAL_SHELVES.filter((id) => !state.homeHidden.includes(id))]
        Object.assign(state, { homeOrder: order, homeHidden: hidden, v: 7 })
      }
      // v8: «Si allarga» e «Copertina» non ci sono più: si passa alla scheda
      if (!saved.v || saved.v < 8) {
        if (!['sheet', 'zoom', 'slide'].includes(state.playerTransition)) state.playerTransition = 'sheet'
        state.v = 8
      }
      // v9: resta solo «Zoom» (il mini player si allarga e la pagina arretra)
      if (!saved.v || saved.v < 9) Object.assign(state, { playerTransition: 'zoom', v: 9 })
      // v10: «Colori animati» e «Ombra colorata» confluiscono in un'unica scelta (meshBg)
      if (!saved.v || saved.v < 10) {
        const old = saved as Record<string, unknown>
        Object.assign(state, { meshBg: state.meshBg || old.animatedPlayer === true || old.coverGlow === true, v: 10 })
      }
      // v11: cambio brano uguale ovunque (Dissolvenza, Onda, Aurora): si parte dalla Dissolvenza
      if (!saved.v || saved.v < 11) Object.assign(state, { trackChange: 'fade', v: 11 })
      // v12: «Un anno fa oggi» subito dopo gli ascolti recenti
      if (!saved.v || saved.v < 12) {
        const order = state.homeOrder.filter((id) => id !== 'local-year-ago')
        order.splice(order.indexOf('local-recent') + 1, 0, 'local-year-ago')
        Object.assign(state, { homeOrder: order, v: 12 })
      }
    }
    // nell'app installata il motore è interno: l'indirizzo non si configura
    if (!state.bridgeUrl || isStandalone()) state.bridgeUrl = defaultBridgeUrl()
    // la traduzione dei testi si attiva a richiesta, mai in automatico
    state.lyricsTranslate = false
    setBridgeUrl(state.bridgeUrl)
    loaded.value = true
  }

  // la qualità vive nel motore (vale anche per Android Auto)
  watch(
    () => [loaded.value, state.audioQuality] as const,
    ([ok, q]) => {
      if (ok) api.quality.set(q).catch(() => {})
    },
  )

  watch(
    () => ({ ...state }),
    (v) => {
      if (loaded.value) saveState('prefs', v)
    },
    { deep: true },
  )

  /**
   * Colore di partenza dello schema Material 3: la copertina in riproduzione
   * (accento "Dalla copertina"), altrimenti il colore scelto a mano.
   */
  const seed = computed<{ name: string; color: string }>(() => {
    // modalità Natale: rosso di Natale finché non suona niente o mentre suona una
    // playlist di Natale; con qualsiasi altra musica vince la copertina
    const xmas = state.accentMode === 'artwork' && state.christmas !== false && inChristmasSeason()
    if (xmas && (!nowPlayingTint.value || playingChristmas.value)) return { name: 'Natale', color: CHRISTMAS_RED }
    if (state.accentMode === 'artwork' && nowPlayingTint.value) return { name: 'Dalla copertina', color: nowPlayingTint.value }
    if (state.accentMode === 'custom') return { name: 'Personalizzato', color: accentPair(state.customHue, state.customSat)[0] }
    const a = ACCENTS[state.accent] ?? ACCENTS.deep
    return { name: a.name, color: a.colors[0] }
  })

  /** Schema Material 3 (scuro) di tutta l'app. */
  const scheme = computed(() => m3Scheme(seed.value.color, state.colorStyle))
  watch(() => state.haptics !== false, setHapticsEnabled, { immediate: true })
  watch(scheme, setInk, { immediate: true })

  /**
   * Accento = ruolo primary dello schema M3; il secondo colore è il
   * primaryContainer (il colore pieno della copertina), per sfumature e dettagli.
   */
  const accent = computed<{ name: string; colors: readonly [string, string] | readonly string[] }>(() => ({
    name: seed.value.name,
    colors: [scheme.value.primary, scheme.value.primaryContainer],
  }))

  /** Colore del testo sopra l'accento (on-primary M3). */
  const onAccent = computed(() => scheme.value.onPrimary)

  /** Raggio degli angoli delle copertine secondo le preferenze. */
  const artRadius = (r: number) => (state.artworkCorners === 'square' ? Math.min(r, 3) : r)

  /** fondo dell'app: surface M3 */
  const appBg = computed(() => scheme.value.surface)

  /** card/mini player/barra: surface container M3, appena più chiaro dello sfondo */
  const cardBg = computed(() => scheme.value.surfaceContainer)
  const cardLine = computed(() => scheme.value.outlineVariant)

  /** Variabili CSS applicate alla radice: ruoli M3 (--md-*) e alias storici. */
  const themeVars = computed<Record<string, string>>(() => {
    const m = scheme.value
    return {
      ...m3Vars(m),
      '--card': m.surfaceContainer,
      '--card-line': m.outlineVariant,
      '--accent': m.primary,
      '--accent-2': m.primaryContainer,
      '--on-accent': m.onPrimary,
      '--app-bg': m.surface,
      '--bg': m.surface,
      '--bg-elevated': m.surfaceContainer,
      '--bg-sheet': m.surfaceContainerHigh,
      '--label': m.onSurface,
      '--label-2': m.onSurfaceVariant,
      '--label-3': m.outline,
      '--label-4': m.outlineVariant,
      '--hairline': m.outlineVariant,
      '--danger': m.error,
      backgroundColor: m.surface,
      ...(state.textSize === 'large' ? LARGE_TEXT : {}),
    }
  })

  const accentGradient = computed(() => ({
    backgroundImage: `linear-gradient(135deg, ${accent.value.colors[1]} 0%, ${accent.value.colors[0]} 100%)`,
  }))

  function setBridge(url: string) {
    state.bridgeUrl = url.trim()
    setBridgeUrl(state.bridgeUrl)
  }

  /** Ordina gli id secondo le preferenze, accodando quelli mai visti. */
  function orderShelves<T extends { id: string }>(shelves: T[]): T[] {
    const pos = new Map(state.homeOrder.map((id, i) => [id, i]))
    return [...shelves].sort((a, b) => (pos.get(a.id) ?? 1000 + shelves.indexOf(a)) - (pos.get(b.id) ?? 1000 + shelves.indexOf(b)))
  }

  function syncOrder(ids: string[]) {
    // fissa l'ordine corrente (dopo un riordino) includendo le sezioni nuove
    const known = new Set(state.homeOrder)
    state.homeOrder = [...state.homeOrder.filter((id) => ids.includes(id) || id.startsWith('local-')), ...ids.filter((id) => !known.has(id))]
  }

  function moveShelf(ids: string[], id: string, dir: -1 | 1) {
    syncOrder(ids)
    const order = [...state.homeOrder]
    const visible = order.filter((x) => ids.includes(x))
    const i = visible.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= visible.length) return
    const a = order.indexOf(visible[i])
    const b = order.indexOf(visible[j])
    ;[order[a], order[b]] = [order[b], order[a]]
    state.homeOrder = order
  }

  function toggleShelf(id: string) {
    state.homeHidden = state.homeHidden.includes(id)
      ? state.homeHidden.filter((x) => x !== id)
      : [...state.homeHidden, id]
  }

  function togglePinnedMood(title: string) {
    state.pinnedMoods = state.pinnedMoods.includes(title)
      ? state.pinnedMoods.filter((x) => x !== title)
      : [...state.pinnedMoods, title]
  }

  function addRecentSearch(q: string) {
    const v = q.trim()
    if (!v) return
    state.recentSearches = [v, ...state.recentSearches.filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 12)
  }

  function clearRecentSearches() {
    state.recentSearches = []
  }

  /** Il riepilogo annuale si sblocca a dicembre (o in anteprima dalle impostazioni). */
  const recapAvailable = computed(() => new Date().getMonth() === 11 || state.recapPreview)

  /** Preferenze come al primo avvio (la guida non si ripropone). */
  function reset() {
    Object.assign(state, { ...DEFAULTS, bridgeUrl: state.bridgeUrl, onboarded: true })
  }

  function resetHome() {
    state.homeOrder = [...DEFAULTS.homeOrder]
    state.homeHidden = [...DEFAULTS.homeHidden]
    state.pinnedMoods = []
  }

  return {
    state,
    loaded,
    load,
    accent,
    scheme,
    onAccent,
    artRadius,
    themeVars,
    appBg,
    cardBg,
    cardLine,
    accentGradient,
    setBridge,
    orderShelves,
    moveShelf,
    toggleShelf,
    togglePinnedMood,
    addRecentSearch,
    clearRecentSearches,
    resetHome,
    reset,
    recapAvailable,
  }
})
