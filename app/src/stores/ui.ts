import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import type { IconName } from '../components/icons'
import type { ShareTarget } from '../services/share'
import { measure, type Rect } from '../utils/measure'
import { isDesktop, screenHeight, screenWidth } from '../config'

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
}

export const useUiStore = defineStore('ui', () => {
  const nowPlayingOpen = ref(false)
  const playerTab = ref<PlayerTab>('artwork')

  /** Brano su cui è aperto il menu azioni (null = chiuso). */
  const sheetTrack = shallowRef<Track | null>(null)
  /** Contesto opzionale: playlist locale da cui rimuovere il brano. */
  const sheetPlaylistId = ref<string | null>(null)
  const sheetMode = ref<'actions' | 'add-to-playlist'>('actions')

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

  const toast = shallowRef<Toast | null>(null)
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  /* ------------------------------------------------ copertina che vola */
  const flight = shallowRef<Flight | null>(null)
  /** 'fly' = il player entra ed esce in dissolvenza mentre la copertina vola */
  const playerMotion = ref<'fly' | 'slide' | 'expand'>('slide')
  /** come si apre il player sul telefono (impostato da prefs) */
  const playerTransition = ref<'expand' | 'fly' | 'slide'>('expand')

  /* ------------------------------------- «Espandi»: il mini player diventa il player */
  type MorphRect = Rect & { r: number }
  const morph = shallowRef<{ id: number; dir: 'open' | 'close'; from: MorphRect; to: MorphRect | null } | null>(null)
  let morphSeq = 0
  const fullRect = (): MorphRect => ({ x: 0, y: 0, w: screenWidth(), h: screenHeight(), r: 0 })
  /** il mini player appena ricomparso dice dove stringersi */
  function landMorph(to: Rect, r: number) {
    const x = morph.value
    if (x && x.dir === 'close' && !x.to) morph.value = { ...x, to: { ...to, r } }
  }
  function endMorph(id: number) {
    if (morph.value?.id === id) morph.value = null
  }
  /** apertura o chiusura con «Espandi»; false se non si applica (si usa l'altra animazione) */
  async function startMorph(dir: 'open' | 'close', boxId: string, r: number): Promise<boolean> {
    if (reduceMotion.value || playerTransition.value !== 'expand' || isDesktop()) return false
    const id = ++morphSeq
    if (dir === 'open') {
      const from = await measure(boxId)
      if (!from) return false
      morph.value = { id, dir, from: { ...from, r }, to: fullRect() }
    } else {
      morph.value = { id, dir, from: fullRect(), to: null }
    }
    // se il mini player non risponde la scheda non resta a metà
    setTimeout(() => {
      if (morph.value?.id === id && !morph.value.to) morph.value = null
    }, 700)
    return true
  }
  /** id dell'elemento copertina visibile nel player ('' = nessuna, es. su Testi) */
  const playerArtId = ref('')
  /** riduci animazioni: impostato da prefs */
  const reduceMotion = ref(false)
  let flightSeq = 0
  let flightTimer: ReturnType<typeof setTimeout> | null = null

  function startFlight(dir: Flight['dir'], from: Rect, r: number, art?: string) {
    const id = ++flightSeq
    // in chiusura si parte dalla copertina del player, già velata
    flight.value = { id, dir, art, from: { ...from, r }, to: null, veil: dir === 'close' ? playerArtVeil.value : null }
    // se la destinazione non arriva (schermata senza copertina) si annulla
    if (flightTimer) clearTimeout(flightTimer)
    flightTimer = setTimeout(() => {
      if (flight.value?.id === id && !flight.value.to) flight.value = null
    }, 600)
  }
  /** La schermata di arrivo comunica dove atterrare. */
  function landFlight(dir: Flight['dir'], to: Rect, r: number) {
    const f = flight.value
    // in apertura il velo è quello della copertina su cui si atterra
    if (f && f.dir === dir && !f.to) flight.value = { ...f, to: { ...to, r }, veil: dir === 'open' ? playerArtVeil.value : f.veil }
  }
  function landedFlight(id: number) {
    const f = flight.value
    if (f?.id === id) flight.value = { ...f, landed: true }
  }
  function endFlight(id: number) {
    if (flight.value?.id === id) flight.value = null
  }

  function openNowPlaying(tab: PlayerTab = 'artwork') {
    playerMotion.value = 'slide'
    playerTab.value = tab
    nowPlayingOpen.value = true
  }
  /** Mac: la schermata del brano si apre sui testi (oppure sull'ultima scheda scelta). */
  const desktopTab = ref<PlayerTab>('lyrics')
  /** Apre il player facendo volare la copertina dall'elemento `srcId`. */
  async function openNowPlayingFrom(srcId: string, radius: number, art?: string, tab?: PlayerTab, boxId?: string, boxRadius?: number) {
    if (nowPlayingOpen.value) return
    if (await startMorph('open', boxId ?? srcId, boxRadius ?? radius)) {
      playerMotion.value = 'expand'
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
    if (await startMorph('close', '', 0)) {
      playerMotion.value = 'expand'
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
    toastTimer = setTimeout(() => (toast.value = null), opts.action ? 4500 : 2400)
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
    morph,
    landMorph,
    endMorph,
    playerArtId,
    playerArtRadius,
    playerArt,
    playerArtVeil,
    reduceMotion,
    landFlight,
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
    friendInvite,
    giveLogin,
  }
})
