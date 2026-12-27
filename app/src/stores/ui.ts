import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import type { IconName } from '../components/icons'
import type { ShareTarget } from '../services/share'
import { measure, type Rect } from '../utils/measure'
import { isDesktop } from '../config'

export type PlayerTransition = 'sheet' | 'zoom' | 'slide'

export interface Toast {
  id: number
  text: string
  icon?: IconName
  action?: { label: string; run: () => void }
}

export type PlayerTab = 'artwork' | 'lyrics' | 'queue'

/** Copertina in volo tra il mini player e il player (vedi CoverFlight.vue). */
export interface Flight {
  id: number
  art?: string
  dir: 'open' | 'close'
  from: Rect & { r: number }
  /** destinazione: arriva quando la schermata di arrivo l'ha misurata */
  to: (Rect & { r: number }) | null
  /**
   * Sfumatura che il player posa sulla copertina a tutto schermo: la copertina
   * in volo la fa comparire (apertura) o sparire (chiusura) mentre si muove,
   * così all'arrivo non c'è il salto da colori pieni a copertina scurita.
   */
  veil?: Record<string, string> | null
  /**
   * Atterrata: la copertina vera è già visibile sotto e quella in volo si
   * dissolve, così barra in alto e titolo (che stavano sotto il volo)
   * compaiono morbidi invece che di colpo.
   */
  landed?: boolean
  /** volo semplice (da una scheda a una pagina album/playlist): senza velo del player */
  plain?: boolean
}

export const useUiStore = defineStore('ui', () => {
  const nowPlayingOpen = ref(false)
  const playerTab = ref<PlayerTab>('artwork')

  /** Brano su cui è aperto il menu azioni (null = chiuso). */
  const sheetTrack = shallowRef<Track | null>(null)
  /** Contesto opzionale: playlist locale da cui rimuovere il brano. */
  const sheetPlaylistId = ref<string | null>(null)
  const sheetMode = ref<'actions' | 'add-to-playlist' | 'credits'>('actions')

  /**
   * Tinta della pagina corrente (pagine full-bleed colorate): la tab bar la
   * usa per la propria sfumatura. `owner` evita che una pagina che esce
   * cancelli la tinta di quella appena entrata.
   */
  const tint = shallowRef<{ owner: number; bg: string; light: boolean } | null>(null)
  function setTint(owner: number, bg: string, light: boolean) {
    tint.value = { owner, bg, light }
  }
  function clearTint(owner: number) {
    if (tint.value?.owner === owner) tint.value = null
  }

  /** foglio «Ricordo»: il brano e, se si modifica, il ricordo */
  const memory = shallowRef<{ track: Track; id?: string } | null>(null)
  /** contenuto aperto nel foglio di condivisione (null = chiuso) */
  const shareTarget = shallowRef<ShareTarget | null>(null)
  function openShare(t: ShareTarget) {
    sheetTrack.value = null
    shareTarget.value = t
  }
  function closeShare() {
    shareTarget.value = null
  }

  /** foglio «Importa playlist» (Spotify o elenco); `importLink` lo avvia già compilato */
  const importOpen = ref(false)
  const importLink = ref('')
  function openImport(link = '') {
    sheetTrack.value = null
    shareTarget.value = null
    importLink.value = link
    importOpen.value = true
  }
  function closeImport() {
    importOpen.value = false
    importLink.value = ''
  }

  /** guida iniziale (primo avvio o da Aiuto) */
  const onboardingOpen = ref(false)
  function openOnboarding() {
    nowPlayingOpen.value = false
    onboardingOpen.value = true
  }

  /** un link si sta aprendo: linea sottile in alto finché il brano non parte */
  const linkOpening = ref(false)
  const toast = shallowRef<Toast | null>(null)
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  /* ------------------------------------------------ copertina che vola */
  const flight = shallowRef<Flight | null>(null)
  /**
   * Come entra il player: 'fly' = dissolvenza mentre vola la copertina (computer),
   * 'sheet' = scheda che sale e la pagina dietro arretra, 'zoom' = il player
   * emerge dal mini player, 'slide' = sale dal basso.
   */
  const playerMotion = ref<'fly' | PlayerTransition>('slide')
  /** come si apre il player sul telefono (impostato da prefs) */
  const playerTransition = ref<PlayerTransition>('sheet')

  /** id dell'elemento copertina visibile nel player ('' = nessuna, es. su Testi) */
  const playerArtId = ref('')
  /** riduci animazioni: impostato da prefs */
  const reduceMotion = ref(false)
  let flightSeq = 0
  let flightTimer: ReturnType<typeof setTimeout> | null = null

  function startFlight(dir: Flight['dir'], from: Rect, r: number, art?: string, plain = false) {
    const id = ++flightSeq
    // in chiusura si parte dalla copertina del player, già velata
    flight.value = { id, dir, art, plain, from: { ...from, r }, to: null, veil: dir === 'close' && !plain ? playerArtVeil.value : null }
    // se la destinazione non arriva (schermata senza copertina) si annulla
    if (flightTimer) clearTimeout(flightTimer)
    flightTimer = setTimeout(() => {
      if (flight.value?.id === id && !flight.value.to) flight.value = null
    }, plain ? 1800 : 600)
  }
  /** La schermata di arrivo comunica dove atterrare. */
  function landFlight(dir: Flight['dir'], to: Rect, r: number) {
    const f = flight.value
    // in apertura il velo è quello della copertina su cui si atterra
    if (f && f.dir === dir && !f.to) flight.value = { ...f, to: { ...to, r }, veil: dir === 'open' && !f.plain ? playerArtVeil.value : f.veil }
  }
  function landedFlight(id: number) {
    const f = flight.value
    if (f?.id === id) flight.value = { ...f, landed: true }
  }
  function endFlight(id: number) {
    if (flight.value?.id === id) flight.value = null
  }

  /**
   * Transizione condivisa: la copertina di una scheda (album, playlist) si
   * allarga fino a diventare quella in cima alla pagina che si apre.
   * Ritorna true se il volo è partito.
   */
  async function flyCover(srcId: string, radius: number, art?: string): Promise<boolean> {
    if (reduceMotion.value || isDesktop() || !art) return false
    const from = await measure(srcId)
    if (!from) return false
    startFlight('open', from, radius, art, true)
    return true
  }

  function openNowPlaying(tab: PlayerTab = 'artwork') {
    playerMotion.value = 'slide'
    playerTab.value = tab
    nowPlayingOpen.value = true
  }
  /** Mac: la schermata del brano si apre sui testi (oppure sull'ultima scheda scelta). */
  const desktopTab = ref<PlayerTab>('lyrics')
  /** Apre il player facendo volare la copertina dall'elemento `srcId`. */
  async function openNowPlayingFrom(srcId: string, radius: number, art?: string, tab?: PlayerTab) {
    if (nowPlayingOpen.value) return
    // telefono: transizione scelta in Aspetto (niente copertina in volo)
    if (!isDesktop()) {
      playerMotion.value = reduceMotion.value ? 'slide' : playerTransition.value
      // zoom: la copertina del mini player è la stessa che diventa quella grande
      if (playerMotion.value === 'zoom') {
        const from = await measure(srcId)
        if (from) startFlight('open', from, radius, art)
      }
      playerTab.value = tab ?? 'artwork'
      nowPlayingOpen.value = true
      return
    }
    const from = reduceMotion.value ? null : await measure(srcId)
    if (from) startFlight('open', from, radius, art)
    playerMotion.value = from ? 'fly' : 'slide'
    playerTab.value = tab ?? (isDesktop() ? desktopTab.value : 'artwork')
    nowPlayingOpen.value = true
  }
  async function closeNowPlaying() {
    if (!nowPlayingOpen.value) return
    if (!isDesktop()) {
      playerMotion.value = reduceMotion.value ? 'slide' : playerTransition.value
      if (playerMotion.value === 'zoom' && playerArtId.value) {
        const from = await measure(playerArtId.value)
        if (from) startFlight('close', from, playerArtRadius.value, playerArt.value)
      }
      nowPlayingOpen.value = false
      return
    }
    const from = reduceMotion.value || !playerArtId.value ? null : await measure(playerArtId.value)
    if (from) startFlight('close', from, playerArtRadius.value, playerArt.value)
    playerMotion.value = from ? 'fly' : 'slide'
    nowPlayingOpen.value = false
  }
  /** angoli e immagine della copertina del player (per il volo di ritorno) */
  const playerArtRadius = ref(14)
  const playerArt = ref<string | undefined>()
  /** sfumatura sopra la copertina del player (null = copertina senza velo) */
  const playerArtVeil = shallowRef<Record<string, string> | null>(null)

  function openTrackSheet(track: Track, playlistId: string | null = null) {
    sheetTrack.value = track
    sheetPlaylistId.value = playlistId
    sheetMode.value = 'actions'
  }
  function closeSheet() {
    sheetTrack.value = null
    sheetPlaylistId.value = null
  }

  const togetherOpen = ref(false)
  /** codice da un link d'invito, da proporre nel foglio */
  const togetherCode = ref('')
  /** foglio «Mix con un amico» (con il codice ricevuto da un link) */
  const blendOpen = ref(false)
  const blendCode = ref('')
  /** foglio «Cosa ascoltano gli amici», con l'invito ricevuto da un link */
  const friendsOpen = ref(false)
  /** modalità auto: tasti enormi per usare Deep mentre guidi */
  const carOpen = ref(false)
  /** «Che brano è?»: riconoscimento del brano che suona intorno */
  const recognizeOpen = ref(false)
  const friendInvite = ref<{ code: string; name: string } | null>(null)
  /** dedica: da scrivere per un brano, oppure ricevuta da un link */
  const dedica = shallowRef<{ mode: 'send'; track: Track } | { mode: 'open'; id: string; msg: string; from: string; title: string; artist: string } | null>(null)
  /** QR di accesso inquadrato: un altro dispositivo chiede l'accesso di questo */
  const giveLogin = ref<{ code: string; pk: string; name: string } | null>(null)

  /** dispositivi collegati: un solo foglio, aperto da mini player, player, Home */
  const devicesOpen = ref(false)

  /**
   * Avviso in basso. `action` aggiunge un pulsante (es. «Annulla»): l'avviso
   * resta qualche secondo in più per dare il tempo di toccarlo.
   */
  function showToast(text: string, opts: { icon?: IconName; action?: { label: string; run: () => void } } = {}) {
    toast.value = { id: Date.now(), text, ...opts }
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.value = null), opts.action ? 5000 : 3000)
  }
  function hideToast() {
    if (toastTimer) clearTimeout(toastTimer)
    toast.value = null
  }

  return {
    nowPlayingOpen,
    playerTab,
    sheetTrack,
    sheetPlaylistId,
    sheetMode,
    toast,
    linkOpening,
    memory,
    tint,
    setTint,
    shareTarget,
    openShare,
    closeShare,
    importOpen,
    importLink,
    openImport,
    closeImport,
    clearTint,
    openNowPlaying,
    openNowPlayingFrom,
    desktopTab,
    closeNowPlaying,
    flight,
    playerMotion,
    playerTransition,
    playerArtId,
    playerArtRadius,
    playerArt,
    playerArtVeil,
    reduceMotion,
    landFlight,
    flyCover,
    endFlight,
    landedFlight,
    openTrackSheet,
    closeSheet,
    onboardingOpen,
    openOnboarding,
    showToast,
    hideToast,
    devicesOpen,
    togetherOpen,
    togetherCode,
    blendOpen,
    blendCode,
    dedica,
    friendsOpen,
    carOpen,
    recognizeOpen,
    friendInvite,
    giveLogin,
  }
})
