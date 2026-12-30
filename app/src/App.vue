<script setup lang="ts">
import { computed, nextTick, onMounted, watch } from 'vue-lynx'
import { animateById } from './utils/measure'
import { useRouter } from 'vue-router'

import Preload from './components/Preload.vue'
import TrackChange from './components/TrackChange.vue'
import CoverFlight from './components/CoverFlight.vue'
import DesktopBar from './components/DesktopBar.vue'
import DesktopNowPlaying from './components/DesktopNowPlaying.vue'
import SideQueue from './components/SideQueue.vue'
import Sidebar from './components/Sidebar.vue'
import MiniPlayer from './components/MiniPlayer.vue'
import NowPlaying from './components/NowPlaying.vue'
import PageStack from './components/PageStack.vue'
import TabBar from './components/TabBar.vue'
import ShareSheet from './components/ShareSheet.vue'
import ImportSheet from './components/ImportSheet.vue'
import TogetherSheet from './components/TogetherSheet.vue'
import BlendSheet from './components/BlendSheet.vue'
import DedicaSheet from './components/DedicaSheet.vue'
import FriendsSheet from './components/FriendsSheet.vue'
import NewsSheet from './components/NewsSheet.vue'
import MemorySheet from './components/MemorySheet.vue'
import { useAutoDlStore } from './stores/autodl'
import { useNewsStore } from './stores/news'
import { useCircleStore } from './stores/circle'
import { useBlendStore } from './stores/blend'
import { useFriendsStore } from './stores/friends'
import SyncRequestSheet from './components/SyncRequestSheet.vue'
import QrLoginSheet from './components/QrLoginSheet.vue'
import GiveLoginSheet from './components/GiveLoginSheet.vue'
import { useTogetherStore } from './stores/together'
import { useSyncStore } from './stores/sync'
import { useBedsideStore } from './stores/bedside'
import BedsideMode from './components/BedsideMode.vue'
import CarMode from './components/CarMode.vue'
import DevicesSheet from './components/DevicesSheet.vue'
import Onboarding from './components/Onboarding.vue'
import Toast from './components/Toast.vue'
import TrackSheet from './components/TrackSheet.vue'
import UpdateSheet from './components/UpdateSheet.vue'
import ChristmasSheet from './components/ChristmasSheet.vue'
import ImportNewsSheet from './components/ImportNewsSheet.vue'
import EqSheet from './components/EqSheet.vue'
import RecognizeSheet from './components/RecognizeSheet.vue'
import SurveySheet from './components/SurveySheet.vue'
import { christmasSheetOpen, inChristmasSeason } from './services/christmas'
import { startUsage, surveyOpen } from './services/usage'
import { api, bridgeUrl } from './api/client'
import { closeAllSheets, closeTopSheet, openSheets } from './composables/sheetDrag'
import { contentWidth, initialLink, isDesktop, keyboard, layout, platform, safeAreaBottom, safeAreaTop, SIDE_QUEUE_W, SIDEBAR_W, screenHeight, screenWidth, sideQueueFits, viewport } from './config'
import { parseLink } from './services/deeplink'
import { joinShared, startSharedSync } from './services/sharedLists'
import { askNotifications, canTv, lanIp, moveToBackground, onNativeEvent, setAlarm } from './services/native'
import { useAccountStore } from './stores/account'
import { useOfflineStore } from './stores/offline'
import { useLibraryStore } from './stores/library'
import { playContext, usePlayerStore } from './stores/player'
import { usePrefsStore } from './stores/prefs'
import { useImportAllStore } from './stores/importall'
import { canPickFiles } from './services/files'
import { startOutputs } from './services/outputs'
import { useStatsStore } from './stores/stats'
import { usePodcastsStore } from './stores/podcasts'
import { useUiStore } from './stores/ui'
import { useUpdateStore } from './stores/update'
import { rgba } from './utils/color'
import { getAudioEngine } from './services/audio'

const prefs = usePrefsStore()
const library = useLibraryStore()
const stats = useStatsStore()
const player = usePlayerStore()
const ui = useUiStore()
const bedside = useBedsideStore()
const account = useAccountStore()
const offline = useOfflineStore()
const router = useRouter()

const update = useUpdateStore()
/** pagine a tutto schermo (riepilogo annuale): niente tab bar e mini player */
const fullscreen = computed(() => router.currentRoute.value.path === '/wrapped')

library.setLikeSync((id, like) => account.pushLike(id, like))

/* cuore di notifica e Android Auto: tocco → Mi piace del brano in corso, e il cuore segue lo stato */
const audio = getAudioEngine()
audio.subscribe((e) => {
  if (e.type === 'remote' && e.command === 'like' && player.current && !player.current.podcast) library.toggleLike(player.current)
})
watch(
  () => [player.current?.id, player.current ? library.isLiked(player.current.id) : false] as const,
  ([id, liked]) => id && audio.setLiked?.(id, liked),
  { immediate: true },
)

// chi ha già visto la guida riceve subito la richiesta delle notifiche; gli altri a guida finita
watch(
  () => prefs.loaded,
  (ok) => ok && prefs.state.onboarded && askNotifications(),
  { immediate: true },
)

/* ----------------------------------------------------------- link condivisi */
let handledLink = ''

/** scorciatoie dell'icona di Deep (pressione lunga su Android) */
function runShortcut(id: string) {
  if (id === 'search') return void router.push('/search')
  if (id === 'liked') return void router.push('/liked')
  if (id === 'resume') {
    if (player.current) {
      player.play()
      return ui.openNowPlaying()
    }
    const recent = stats.recentTracks(30)
    if (!recent.length) return ui.showToast('Non hai ancora ascoltato niente: cerca un brano')
    player.playQueue(recent, 0, { context: playContext('library', 'Ascoltati di recente'), shuffle: false })
    return ui.openNowPlaying()
  }
  if (id === 'mix') {
    let top = stats.topTracks('30d', 40).map((r) => r.track)
    if (top.length < 8) top = stats.topTracks('all', 40).map((r) => r.track)
    if (!top.length) return ui.showToast('Ascolta ancora un po\' di musica: il mix si basa sui tuoi brani preferiti')
    player.playQueue(top, 0, { context: playContext('library', 'Mix per te'), shuffle: true })
    return ui.openNowPlaying()
  }
}
async function openLink(raw: string) {
  const target = parseLink(raw)
  if (!target || raw === handledLink) return
  handledLink = raw
  // chi apre un link condiviso non vuole la guida iniziale: la si rivede da Impostazioni → Aiuto
  prefs.state.onboarded = true
  ui.onboardingOpen = false
  ui.closeShare()
  ui.closeSheet()
  ui.closeNowPlaying()
  if (target.type === 'track') {
    const slow = setTimeout(() => (ui.linkOpening = true), 300)
    try {
      const info = await api.track(target.id)
      player.playTrack(info.track, 'Link condiviso')
      ui.openNowPlaying()
    } catch {
      ui.showToast('Non riesco ad aprire il brano')
    } finally {
      clearTimeout(slow)
      ui.linkOpening = false
    }
  } else if (target.type === 'together') {
    ui.togetherCode = target.id
    ui.togetherOpen = true
  } else if (target.type === 'action') {
    runShortcut(target.id)
  } else if (target.type === 'dedica') {
    ui.dedica = { mode: 'open', id: target.id, msg: target.msg, from: target.from, title: target.title, artist: target.artist }
  } else if (target.type === 'friend') {
    ui.friendInvite = { code: target.id, name: target.name }
    ui.friendsOpen = true
  } else if (target.type === 'lista') {
    // playlist con gli amici: entri e la trovi in Libreria
    ui.showToast('Entro nella playlist…', { icon: 'together' })
    joinShared(target.id, target.name)
      .then((id) => {
        router.push(`/local/${id}`)
        ui.showToast('Sei dentro: aggiungi i tuoi brani dal menu ⋯', { icon: 'together' })
      })
      .catch((e) => ui.showToast((e as Error).message))
  } else if (target.type === 'blend') {
    ui.blendCode = target.id
    ui.blendOpen = true
  } else if (target.type === 'login') {
    // QR di accesso di un computer inquadrato con la fotocamera
    ui.giveLogin = { code: target.id, pk: target.pk, name: target.name }
  } else if (target.type === 'spotify') {
    // playlist condivisa dall'app Spotify: si importa subito
    ui.openImport(target.id)
  } else if (target.type === 'route') {
    router.push(`/${target.id}`)
  } else {
    router.push(`/${target.type}/${target.id}`)
  }
  // lo stesso link potrà essere riaperto più tardi
  setTimeout(() => (handledLink = ''), 3000)
}
onNativeEvent('deepLink', (p) => typeof p === 'string' && openLink(p))

/** Tasto indietro di Android: chiude fogli e player, poi naviga indietro. */
onNativeEvent('deepBack', () => {
  if (update.open) return update.close()
  if (closeTopSheet()) return
  if (ui.shareTarget) return ui.closeShare()
  if (ui.importOpen) return ui.closeImport()
  if (ui.togetherOpen) return (ui.togetherOpen = false)
  if (ui.dedica) return (ui.dedica = null)
  if (ui.friendsOpen) return (ui.friendsOpen = false)
  if (ui.recognizeOpen) return (ui.recognizeOpen = false)
  if (ui.carOpen) return (ui.carOpen = false)
  if (bedside.open) return bedside.close()
  if (ui.giveLogin) return (ui.giveLogin = null)
  if (ui.sheetTrack) return ui.closeSheet()
  if (ui.nowPlayingOpen) return ui.closeNowPlaying()
  const history = router.options.history as { state?: { back?: unknown } }
  if (history.state?.back) return router.back()
  const path = router.currentRoute.value.path
  if (path !== '/home') return router.push('/home')
  moveToBackground()
})

// cambio pagina: i fogli rimasti aperti si chiudono
watch(
  () => router.currentRoute.value.fullPath,
  () => closeAllSheets(700),
)

/* --------------------------------------------------- layout (telefono / desktop) */
// la finestra cambia: il layout (misure in px) si ricostruisce, con un piccolo ritardo
onNativeEvent('deepKeyboard', (p) => {
  try {
    keyboard.h = Math.max(0, Number((JSON.parse(String(p)) as { h: number }).h) || 0)
  } catch {
    /* evento non valido */
  }
})
onNativeEvent('deepViewport', (p) => {
  try {
    const v = JSON.parse(String(p)) as { w: number; h: number }
    viewport.w = v.w
    viewport.h = v.h
  } catch {
    /* evento non valido */
  }
})
const desktop = computed(() => isDesktop())
/** cambia quando serve ricostruire le misure (modalità o larghezza/altezza di ~24px) */
const layoutKey = computed(() => `${desktop.value ? 'd' : 'm'}-${Math.round(contentWidth() / 24)}-${Math.round(viewport.h / 24)}`)
/** coda fissa a destra: finestra larga e brano in corso (la schermata del brano le passa sopra) */
const sideQueue = computed(() => desktop.value && prefs.state.sideQueue && !!player.current && !fullscreen.value && sideQueueFits())
watch(sideQueue, (v) => (layout.sideQueue = v), { immediate: true })

/* traguardo appena raggiunto: un avviso con il link alle statistiche */
watch(
  () => stats.newBadge,
  (b) => {
    if (!b) return
    ui.showToast(`Traguardo: ${b.title}`, { icon: 'sparkle', action: { label: 'Vedi', run: () => void router.push('/stats/badges') } })
    stats.newBadge = null
  },
)
/** la pagina sotto il player: arretra (scheda) o si allontana (zoom) */
const behindClass = computed(() => {
  if (desktop.value || !ui.nowPlayingOpen) return ''
  return ui.playerMotion === 'sheet' ? 'behind-sheet' : ui.playerMotion === 'zoom' ? 'behind-zoom' : ''
})
const stageStyle = computed(() => {
  if (!desktop.value) return {}
  const cw = contentWidth()
  const free = viewport.w - SIDEBAR_W - (sideQueue.value ? SIDE_QUEUE_W : 0)
  const left = SIDEBAR_W + Math.max(0, Math.floor((free - cw) / 2))
  return { left: `${left}px`, width: `${cw}px`, right: 'auto' }
})

// mini player appoggiato sopra la tab bar (64px + safe area + margine); nel desktop sta nella barra laterale
const TAB_H = 64
const miniBottom = computed(() => ({ bottom: `${safeAreaBottom() + TAB_H}px` }))

/* ------------------------------------------- apertura «Zoom» */
const ZOOM_OPEN = 440
const ZOOM_CLOSE = 360
const MINI_H = 68
/** rettangolo del mini player: da qui il player si allarga, qui torna */
function miniRect() {
  return { x: 0, y: screenHeight() - safeAreaBottom() - TAB_H - MINI_H, w: screenWidth(), h: MINI_H }
}
const fullBox = () => ({ left: '0px', top: '0px', width: `${screenWidth()}px`, height: `${screenHeight()}px`, borderRadius: '0px' })
const shellStyle = computed(() => (ui.playerMotion === 'zoom' ? { ...fullBox(), backgroundColor: prefs.scheme.surfaceContainerHigh } : {}))
const shellInStyle = computed(() => (ui.playerMotion === 'zoom' ? { width: `${screenWidth()}px`, height: `${screenHeight()}px` } : {}))
watch(
  () => ui.nowPlayingOpen,
  async (open) => {
    if (desktop.value || ui.playerMotion !== 'zoom') return
    await nextTick()
    const r = miniRect()
    const mini = { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, borderRadius: '20px' }
    const ms = open ? ZOOM_OPEN : ZOOM_CLOSE
    const easing = open ? 'cubic-bezier(0.32, 0.72, 0, 1)' : 'cubic-bezier(0.4, 0, 0.2, 1)'
    const [a, b] = open ? [mini, fullBox()] : [fullBox(), mini]
    animateById('np-shell', [a, b], { duration: ms, easing, fill: 'forwards' })
    const inA = { left: `${-r.x}px`, top: `${-r.y}px` }
    const inB = { left: '0px', top: '0px' }
    animateById('np-shell-in', open ? [inA, inB] : [inB, inA], { duration: ms, easing, fill: 'forwards' })
    // il contenuto del player compare a metà salita e sparisce subito in chiusura
    animateById('np-root', open ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], {
      duration: open ? 260 : 160,
      delay: open ? 150 : 0,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
      fill: 'both',
    })
  },
)

/**
 * Velo in fondo allo schermo, dietro mini player e tab bar: il contenuto che
 * scorre sotto sfuma nel fondo della pagina invece di spuntare a pezzi tra le
 * capsule. Prende la tinta della pagina aperta (artista, album…) se c'è.
 * Non riceve tocchi: liste e pulsanti sotto restano usabili.
 */
/** protezione della barra di stato (edge-to-edge): il contenuto che scorre non finisce sotto l'orologio.
 *  Non sulle pagine con copertina a tutto schermo o con una barra propria. */
const topScrim = computed(() => {
  const p = router.currentRoute.value.path
  if (/^\/(home$|album|playlist|local|liked|offline|smart|artist|mood|wrapped)/.test(p)) return null
  const bg = ui.tint?.bg ?? prefs.appBg
  const h = safeAreaTop() + 20
  return { height: `${h}px`, backgroundImage: `linear-gradient(180deg, ${rgba(bg, 1)} 0%, ${rgba(bg, 1)} ${Math.round((safeAreaTop() / h) * 100)}%, ${rgba(bg, 0)} 100%)` }
})
const scrimStyle = computed(() => {
  const bg = ui.tint?.bg ?? prefs.appBg
  // sfuma sopra il mini player; dietro e sotto le capsule il fondo è pieno
  const lead = 48
  const capsule = player.current ? 68 : 0
  const h = safeAreaBottom() + TAB_H + capsule + lead
  const pct = (px: number) => `${Math.round((px / h) * 100)}%`
  return {
    height: `${h}px`,
    // già pieno dove comincia la capsula: nessuna riga tagliata a metà dal suo bordo
    backgroundImage: `linear-gradient(180deg, ${rgba(bg, 0)} 0%, ${rgba(bg, 0.55)} ${pct(lead * 0.4)}, ${rgba(bg, 0.9)} ${pct(lead * 0.72)}, ${rgba(bg, 1)} ${pct(lead)}, ${rgba(bg, 1)} 100%)`,
  }
})

watch(
  () => prefs.state.reduceMotion,
  (v) => (ui.reduceMotion = !!v),
  { immediate: true },
)
watch(
  () => prefs.state.playerTransition,
  (v) => (ui.playerTransition = v ?? 'zoom'),
  { immediate: true },
)

/** Carattere dei titoli: servito dal motore, registrato una volta all'avvio. */
function loadFonts() {
  // Android lo registra dal lato nativo (DeepApp.registerFonts)
  if (platform !== 'web') return
  try {
    lynx.addFont({ 'font-family': 'Deep Display', src: `url(${bridgeUrl()}/fonts/deep-display-800.ttf)` })
  } catch {
    /* runtime senza addFont: restano i caratteri di sistema */
  }
}

/** novità dell'aggiornamento: si può importare tutta la libreria (una volta sola) */
function maybeImportNews() {
  const all = useImportAllStore()
  if (!canPickFiles() || !prefs.state.onboarded || prefs.state.tips.includes('news-import') || all.running) return
  if (ui.nowPlayingOpen || openSheets.value || update.open) return void setTimeout(maybeImportNews, 30_000)
  all.newsOpen = true
}

/** modalità Natale: l'avviso compare una volta per stagione, poco dopo l'apertura */
function maybeChristmas() {
  if (!inChristmasSeason() || !prefs.state.onboarded || prefs.state.christmas === false) return
  const now = new Date()
  const tag = `christmas-${now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()}`
  if (prefs.state.tips.includes(tag)) return
  if (ui.nowPlayingOpen || ui.sheetTrack || ui.shareTarget || update.open || surveyOpen.value || openSheets.value) return void setTimeout(maybeChristmas, 60_000)
  christmasSheetOpen.value = true
}

/** il sondaggio si propone da solo una volta: dopo almeno 7 giorni e 20 ascolti */
function maybeAskSurvey() {
  if (!prefs.state.onboarded || prefs.state.tips.includes('survey') || surveyOpen.value || christmasSheetOpen.value) return
  const first = stats.plays[0]?.at
  if (!first || Date.now() - first < 7 * 86400_000 || stats.plays.length < 20) return
  // non sopra il player o un altro foglio: si riprova più tardi
  if (ui.nowPlayingOpen || ui.sheetTrack || ui.shareTarget || update.open) return void setTimeout(maybeAskSurvey, 5 * 60_000)
  surveyOpen.value = true
}

const together = useTogetherStore()
onMounted(async () => {
  // prima le preferenze (contengono l'URL del bridge), poi il resto in parallelo
  await prefs.load()
  loadFonts()
  await Promise.all([library.load(), stats.load()])
  account.load()
  offline.load()
  // statistiche d'uso anonime (spegnibili) e sondaggio proposto una volta, dopo una settimana d'uso
  startUsage(router)
  startSharedSync()
  // TV abbinate: ritrovano il telefono anche se il suo indirizzo è cambiato
  if (canTv()) void lanIp().then((ip) => api.tv.announce(ip)).catch(() => {})
  // sveglia: la parte nativa la programma (e la riprogramma dopo un riavvio)
  watch(
    () => prefs.loaded && JSON.stringify(prefs.state.alarm),
    // preferenze non ancora lette: non si tocca la sveglia già programmata
    (ok) => ok && setAlarm(prefs.state.alarm),
    { immediate: true },
  )
  // prima le novità dell'aggiornamento; gli altri avvisi aspettano che si chiudano
  setTimeout(() => void useNewsStore().checkOnLaunch(), 1200)
  setTimeout(maybeImportNews, 2000)
  setTimeout(maybeChristmas, 2500)
  setTimeout(maybeAskSurvey, 90_000)
  const link = initialLink()
  if (link) openLink(link)
  // nuova versione pubblicata? (solo app Android: il motore risponde enabled=false altrove)
  // mai sopra la guida del primo avvio: se ne riparla alla prossima apertura
  setTimeout(() => prefs.state.onboarded && !ui.onboardingOpen && update.checkOnLaunch(), link ? 8000 : 2500)
  // sessione di «Ascolta insieme» ancora aperta nel motore (app riaperta)
  setTimeout(() => void together.resume(), 1500)
  // sincronizzazione tra dispositivi (libreria, statistiche, «riprendi qui»)
  useSyncStore().start()
  // modalità comodino: carica e inclinazione del telefono
  bedside.start()
  // podcast seguiti: nuovi episodi in Libreria
  usePodcastsStore().start()
  // mix con un amico in attesa di risposta
  void useBlendStore().load()
  // cosa ascoltano gli amici (solo se attivato)
  useFriendsStore().start()
  // brano del giorno e classifica fra amici
  void useCircleStore().start()
  // scarico automatico (se acceso)
  useAutoDlStore().start()
  // importazione di una libreria lasciata a metà
  useImportAllStore().resume()
  // suono diverso per cuffie, auto e altoparlante
  void startOutputs()
})
</script>

<template>
  <page class="app" :style="prefs.themeVars">
    <Sidebar v-if="desktop && !fullscreen" />
    <view :key="layoutKey" class="stage" :style="stageStyle">
    <TrackChange :tint="prefs.accent.colors[0]" :color="prefs.accent.colors[0]" />
    <view class="route-shell" :class="behindClass" :flatten="false">
      <!-- pagine: ognuna creata una volta nel suo contenitore e mai spostata; cambiare
           pagina vuol dire mostrarne una e nasconderne un'altra (vedi PageStack) -->
      <Preload />
      <PageStack />
    </view>

    <view v-if="topScrim && !fullscreen && !desktop" class="top-scrim" :style="topScrim" :user-interaction-enabled="false" />
    <view v-if="ui.linkOpening" class="link-load" :style="{ top: `${safeAreaTop()}px` }" :user-interaction-enabled="false">
      <view class="link-load-bar" :style="{ backgroundColor: prefs.scheme.primary }" />
    </view>
    <view v-if="!ui.nowPlayingOpen && !fullscreen && !desktop && !openSheets" class="bottom-scrim" :style="scrimStyle" :user-interaction-enabled="false" />
    <!-- con un foglio aperto mini player e barra si fanno da parte: i fogli delle pagine stanno sotto di loro -->
    <MiniPlayer v-if="player.current && !ui.nowPlayingOpen && !fullscreen && !desktop && !openSheets" :class="{ 'anim-rise': ui.playerMotion !== 'fly' && ui.playerMotion !== 'zoom' }" :style="miniBottom" />
    <TabBar v-if="!ui.nowPlayingOpen && !fullscreen && !desktop && !openSheets" />

    <Transition name="np-dim" :duration="420">
      <view v-if="ui.nowPlayingOpen && !desktop && (ui.playerMotion === 'sheet' || ui.playerMotion === 'zoom')" class="np-dim" :class="{ 'np-dim--zoom': ui.playerMotion === 'zoom' }" :user-interaction-enabled="false" />
    </Transition>
    <Transition :name="`np-${ui.playerMotion === 'fly' ? 'fade' : ui.playerMotion}`" :duration="ui.playerMotion === 'zoom' ? { enter: ZOOM_OPEN, leave: ZOOM_CLOSE } : { enter: 520, leave: 420 }">
      <!-- zoom: il guscio parte dal rettangolo del mini player e si allarga a tutto schermo;
           dentro, il player ha già la sua misura e viene solo scoperto (niente relayout) -->
      <view v-if="ui.nowPlayingOpen && !desktop" id="np-shell" class="np-shell" :style="shellStyle">
        <view id="np-shell-in" class="np-shell-in" :style="shellInStyle">
          <NowPlaying />
        </view>
      </view>
    </Transition>

    <TrackSheet />
    <ShareSheet />
    <ImportSheet />
    <TogetherSheet />
    <BlendSheet />
    <DedicaSheet />
    <FriendsSheet />
    <MemorySheet />
    <NewsSheet />
    <SyncRequestSheet />
    <DevicesSheet />
    <QrLoginSheet />
    <GiveLoginSheet />
    <UpdateSheet />
    <SurveySheet />
    <ChristmasSheet />
    <ImportNewsSheet />
    <EqSheet />
    <RecognizeSheet />
    <Toast />

    <Transition name="fade" :duration="270">
      <BedsideMode v-if="bedside.open && player.current" />
      <CarMode v-else-if="ui.carOpen" />
    </Transition>

    <Transition name="fade" :duration="270">
      <Onboarding v-if="prefs.loaded && (!prefs.state.onboarded || ui.onboardingOpen)" />
    </Transition>
    </view>
    <!-- Mac: schermata del brano a tutta finestra e barra del player fissa in basso -->
    <Transition name="np-fade" :duration="{ enter: 420, leave: 270 }">
      <DesktopNowPlaying v-if="desktop && ui.nowPlayingOpen && player.current" />
    </Transition>
    <Transition name="fade" :duration="270">
      <SideQueue v-if="sideQueue" />
    </Transition>
    <DesktopBar v-if="desktop && !fullscreen && player.current" />
    <!-- copertina in volo e mini player che si allarga: sopra tutto, coordinate della finestra -->
    <CoverFlight />
  </page>
</template>

<style>
.app {
  width: 100%;
  height: 100%;
  font-family: -apple-system, 'SF Pro Text', 'Helvetica Neue', Roboto, sans-serif;
}
/* al cambio brano il fondo sfuma da un colore all'altro */
.app {
  transition: background-color 1.2s cubic-bezier(0.4, 0, 0.2, 1);
}
.stage {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.top-scrim {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
}
.link-load {
  position: absolute;
  left: 20px;
  right: 20px;
  height: 4px;
  border-radius: 2px;
  overflow: hidden;
  z-index: 95;
  background-color: var(--md-surface-container-highest);
}
.link-load-bar {
  width: 40%;
  height: 4px;
  border-radius: 2px;
  animation: link-load 1.2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}
@keyframes link-load {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(250%);
  }
}
.bottom-scrim {
  pointer-events: none;
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
}
.route-shell {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.np-slide-enter-active,
.np-slide-leave-active {
  transition: transform 0.5s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.4s cubic-bezier(0.2, 0, 0, 1);
}
.np-slide-enter-from,
.np-slide-leave-to {
  transform: translateY(100%);
  opacity: 0.85;
}
/*
 * «Scheda»: il player sale come una carta e la pagina dietro arretra
 * (si rimpicciolisce, si arrotonda e si scurisce); in chiusura il contrario.
 */
.route-shell {
  transition: transform 0.5s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.4s cubic-bezier(0.2, 0, 0, 1), border-radius 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}
.behind-sheet {
  transform: scale(0.92);
  border-radius: var(--shape-sheet);
  overflow: hidden;
}
.np-dim {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.5);
}
.np-dim-enter-active,
.np-dim-leave-active {
  transition: opacity 0.4s cubic-bezier(0.32, 0.72, 0, 1);
}
.np-dim-enter-from,
.np-dim-leave-to {
  opacity: 0;
}
.np-sheet-enter-active {
  transition: transform 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}
.np-sheet-leave-active {
  transition: transform 0.4s cubic-bezier(0.32, 0.72, 0, 1);
}
.np-sheet-enter-from,
.np-sheet-leave-to {
  transform: translateY(100%);
}
/*
 * «Zoom»: il mini player sale e si allarga fino a coprire lo schermo (vedi
 * np-shell); la pagina dietro arretra e si scurisce per fargli posto.
 */
.behind-zoom {
  transform: scale(0.92) translateY(-8px);
  border-radius: var(--shape-sheet);
  overflow: hidden;
}
.np-dim--zoom {
  background-color: rgba(0, 0, 0, 0.42);
}
.np-shell {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
  overflow: hidden;
}
.np-shell-in {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
/* con la copertina in volo il player entra ed esce in dissolvenza */
.np-fade-enter-active {
  transition: opacity 0.4s cubic-bezier(0.32, 0.72, 0, 1);
}
.np-fade-leave-active {
  transition: opacity 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.np-fade-enter-from,
.np-fade-leave-to {
  opacity: 0;
}
</style>
