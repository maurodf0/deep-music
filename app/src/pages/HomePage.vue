<script lang="ts">
/** la cascata d'entrata della Home è già stata mostrata in questa sessione */
let homeEntered = false
</script>

<script setup lang="ts">
import { ink, surface } from '../utils/tokens'
import { isDesktop, platform, safeAreaTop, screenWidth } from '../config'
import { computed, onUnmounted, ref, watch, watchEffect } from 'vue-lynx'
import { nowPlayingTint } from '../services/tint'
import { useRouter } from 'vue-router'

import type { CollectionCard, MoodChip, Shelf, Track } from '../../../shared/music'
import { api } from '../api/client'
import TrackChange from '../components/TrackChange.vue'
import { warmCollections } from '../services/prefetch'
import Garland from '../components/Garland.vue'
import Snowfall from '../components/Snowfall.vue'
import { CHRISTMAS_GREEN, CHRISTMAS_RED, christmasCountdown, christmasPlaylistIds, festiveGreeting, playingChristmas, useChristmas } from '../services/christmas'
import Artwork from '../components/Artwork.vue'
import Icon from '../components/Icon.vue'
import IconButton from '../components/m3/IconButton.vue'
import LargeHeader from '../components/LargeHeader.vue'
import ShelfSection from '../components/ShelfSection.vue'
import Skeleton from '../components/Skeleton.vue'
import StateView from '../components/StateView.vue'
import { useHomeShelves } from '../composables/useHomeShelves'
import { useResource } from '../composables/useResource'
import { prefetchPalette } from '../services/palettes'
import { usePlayerStore, playContext } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { mix, rgba, moodColor } from '../utils/color'
import { artistNames, fitFont, formatTime, greeting, hiRes, longDate } from '../utils/format'
import type { IconName } from '../components/icons'
import { useStatsStore } from '../stores/stats'
import { useUiStore } from '../stores/ui'
import { useCircleStore } from '../stores/circle'
import { useLibraryStore } from '../stores/library'
import { useFriendsStore } from '../stores/friends'
import type { FriendStatus } from '../api/client'
import { useAccountStore } from '../stores/account'
import { livePos, platformIcon, useSyncStore } from '../stores/sync'
import M3Shape from '../components/M3Shape.vue'
import M3Button from '../components/m3/M3Button.vue'
import { useScheme } from '../composables/useSurface'
import { shapeFor } from '../utils/shapes'
import { iconLabel } from '../utils/a11y'

defineOptions({ name: 'HomePage' })

const router = useRouter()
const prefs = usePrefsStore()
const moodsEdge = computed(() => ({ backgroundImage: `linear-gradient(90deg, ${rgba(prefs.appBg, 0)} 0%, ${rgba(prefs.appBg, 1)} 100%)` }))
const player = usePlayerStore()
const { home, seed, visibleShelves, moods } = useHomeShelves()

const account = useAccountStore()
const stats = useStatsStore()
const ui = useUiStore()
const friends = useFriendsStore()
const circle = useCircleStore()
const library = useLibraryStore()
const artOf = (t: { id: string; artwork?: string }) => t.artwork ?? `https://i.ytimg.com/vi/${t.id}/hqdefault.jpg`
/** brani del giorno: i miei amici e, se l'ho scelto, il mio */
const dayPicks = computed(() => [
  ...circle.days.map((d) => ({ key: d.code, name: d.name, track: d.track, art: artOf(d.track) })),
  ...(circle.mine ? [{ key: 'me', name: circle.myHearts.length ? `Il tuo · piace a ${circle.myHearts.length}` : 'Il tuo', track: circle.mine, art: artOf(circle.mine) }] : []),
])
/** un ricordo scritto in questi giorni (tre prima o dopo), in un anno passato */
const memory = computed(() => {
  const now = new Date()
  return library.state.memories.find((m) => {
    const y = now.getFullYear() - new Date(m.at).getFullYear()
    if (y < 1) return false
    // anche a cavallo di Capodanno
    return [y - 1, y, y + 1].some((k) => {
      if (k < 1) return false
      const d = new Date(m.at)
      d.setFullYear(d.getFullYear() + k)
      return Math.abs(d.getTime() - now.getTime()) < 3.5 * 86400_000
    })
  })
})
const friendArt = (f: FriendStatus) => f.track?.artwork ?? (f.track ? `https://i.ytimg.com/vi/${f.track.id}/hqdefault.jpg` : undefined)
/* modalità Natale (8 dicembre – 6 gennaio): saluti, neve, luci e playlist delle feste */
const christmas = useChristmas()
// salvate sul telefono: alla riapertura lo scaffale di Natale c'è già, non spunta dopo spingendo giù la Home
const xmas = useResource(() => (christmas.value ? 'christmas' : null), () => api.christmas(), { staleMs: 6 * 3600_000, persist: true })
const xmasPlaylists = computed<CollectionCard[]>(() => xmas.data.value?.playlists ?? [])
watch(xmasPlaylists, (list) => (christmasPlaylistIds.value = new Set(list.map((p) => p.id))), { immediate: true })
const xmasShelf = computed<Shelf | null>(() =>
  christmas.value && xmasPlaylists.value.length
    ? {
        id: 'christmas',
        title: 'Natale su Deep',
        subtitle: 'Playlist per le feste',
        layout: 'cards',
        source: 'ytmusic',
        items: xmasPlaylists.value.map((collection) => ({ type: 'collection' as const, collection })),
      }
    : null,
)
const title = computed(() => (christmas.value && festiveGreeting()) || greeting())
/** sotto il saluto: quanta musica oggi, o un invito se non è ancora partito niente */
const todayLine = computed(() => {
  const xmas = christmas.value ? christmasCountdown() : null
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const min = Math.round(stats.plays.filter((p) => p.at >= start.getTime()).reduce((a, p) => a + p.ms, 0) / 60000)
  const pre = xmas ? `${xmas} · ` : ''
  if (min >= 60) return `${pre}${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min ` : ''}di musica oggi`
  if (min > 0) return `${pre}${min} min di musica oggi`
  if (xmas) return xmas
  return stats.plays.length ? 'Cosa ascoltiamo oggi?' : 'Cerca un brano per iniziare'
})

/* «Continua l'ascolto» dall'ultimo dispositivo (sincronizzazione attiva) */
const sync = useSyncStore()
const resumeHidden = ref('')
const resume = computed(() => {
  const d = sync.resumeFrom
  if (!d?.np) return null
  const key = `${d.id}:${d.np.at}`
  if (resumeHidden.value === key || player.current?.id === d.np.track.id) return null
  // qui c'è già un brano: i dispositivi stanno nel mini player (icona con il puntino)
  if (player.current) return null
  return { d, np: d.np, key }
})
const scheme = useScheme()

/* suggerimento una tantum (anche per chi aveva già l'app): collega gli altri dispositivi */
const devicesTip = computed(() => sync.loaded && !sync.configured && prefs.state.onboarded && !prefs.state.tips.includes('devices'))
const tipTitle = platform === 'web' ? 'Porta Deep anche sul telefono' : 'Usa Deep anche sul computer'
function closeTip() {
  prefs.state.tips = [...prefs.state.tips, 'devices']
}
function openTip() {
  closeTip()
  void router.push('/settings/devices')
}

/* ------------------------------------------- movimento */
/* la cascata solo alla prima apertura dell'app: quando la Home si ridisegna
   (tema cambiato) i blocchi compaiono subito, senza ripartire da invisibili */
const homeUi = useUiStore()
const calm = computed(() => homeUi.reduceMotion)
/**
 * i blocchi entrano uno dopo l'altro (solo alla prima apertura: la pagina resta
 * viva). Finita l'entrata la classe si toglie: un'animazione interrotta (app in
 * background, cambio pagina) su alcuni telefoni lasciava i blocchi invisibili.
 */
const entered = ref(homeEntered)
homeEntered = true
const enterTimer = setTimeout(() => (entered.value = true), 1400)
onUnmounted(() => clearTimeout(enterTimer))
const cascading = computed(() => !calm.value && !entered.value)
const cascade = (i: number) => (cascading.value ? { animationDelay: `${i * 60}ms` } : undefined)
/** scorrendo, il titolo grande sale e sfuma; in alto compare la barra compatta */
const scrollY = ref(0)
function onScroll(e: { detail?: { scrollTop?: number } }) {
  scrollY.value = Math.max(0, e.detail?.scrollTop ?? 0)
}
const headStyle = computed(() => {
  if (calm.value) return undefined
  const y = scrollY.value
  const k = Math.min(1, y / 110)
  return { transform: `translateY(${(y * 0.35).toFixed(1)}px) scale(${(1 - k * 0.1).toFixed(3)})`, opacity: (1 - k).toFixed(2) }
})
const compactStyle = computed(() => ({
  paddingTop: `${safeAreaTop()}px`,
  height: `${safeAreaTop() + 64}px`,
  opacity: Math.max(0, Math.min(1, (scrollY.value - 70) / 40)).toFixed(2),
  // barra M3 "on scroll": superficie tonale piena, il contenuto non traspare
  backgroundColor: scheme.value.surfaceContainer,
}))
// con l'account la Home diventa personalizzata: si ricarica
watch(
  () => account.loggedIn,
  (v, old) => v !== old && home.reload(),
)

/**
 * Colori del momento della giornata: alba, mattino, pomeriggio, tramonto,
 * sera e notte. Con il colore dalla copertina attivo e un brano in corso
 * vince la copertina.
 */
const SKY: { from: number; colors: [string, string] }[] = [
  { from: 0, colors: ['#3b4cca', '#1b2a6b'] }, // notte
  { from: 5, colors: ['#ff8a80', '#ffb74d'] }, // alba
  { from: 8, colors: ['#ffc94d', '#4fc3f7'] }, // mattino
  { from: 12, colors: ['#29b6f6', '#26c6a6'] }, // pomeriggio
  { from: 17, colors: ['#ff7043', '#ec407a'] }, // tramonto
  { from: 20, colors: ['#7e57c2', '#3f51b5'] }, // sera
  { from: 23, colors: ['#3b4cca', '#1b2a6b'] }, // notte
]
const hour = ref(new Date().getHours())
const hourTimer = setInterval(() => (hour.value = new Date().getHours()), 5 * 60_000)
onUnmounted(() => clearInterval(hourTimer))
const skyColors = computed(() => [...SKY].reverse().find((s) => hour.value >= s.from)!.colors)

const desk = computed(() => isDesktop())

/** Alone colorato in cima alla Home: copertina in corso, altrimenti l'ora del giorno (o l'accento scelto). */
const topGlow = computed(() => {
  const fromCover = prefs.state.accentMode === 'artwork' && !!nowPlayingTint.value && !(christmas.value && playingChristmas.value)
  const timed = prefs.state.accentMode === 'artwork' && !fromCover
  // Natale: rosso e verde al posto dei colori dell'ora (la copertina in corso vince sempre)
  const [a, b] = timed ? (christmas.value ? [CHRISTMAS_RED, CHRISTMAS_GREEN] : skyColors.value) : prefs.accent.colors
  const k = timed ? 1.4 : 1
  // sul computer la pagina è larga: raggi in px, così l'alone si spegne prima del fondo (niente bordo netto)
  const [big, small, mid, end] = desk.value ? ['circle 400px', 'circle 360px', '50%', '100%'] : ['circle', 'circle', '35%', '62%']
  return {
    backgroundImage: `radial-gradient(${big} at 15% 0%, ${rgba(a, 0.16 * k)} 0%, ${rgba(a, 0.05 * k)} ${mid}, ${rgba(a, 0)} ${end}), radial-gradient(${small} at 95% 10%, ${rgba(b, 0.08 * k)} 0%, ${rgba(b, 0)} ${desk.value ? '100%' : '50%'})`,
  }
})

/** Card "hero": il tuo mix (se hai una cronologia) oppure le tendenze. */
const trending = computed<Track[]>(() => {
  const qp = home.data.value?.shelves.find((s) => s.layout === 'quickpicks')
  return (qp?.items ?? []).flatMap((i) => (i.type === 'track' ? [i.track] : []))
})
/** Accesso rapido: fino a 6 brani ascoltati di recente, in righe da 2. */
const quick = computed(() => stats.recentTracks(6))
watchEffect(() => quick.value.forEach((t) => prefetchPalette(t.artwork)))
const quickRows = computed(() => {
  const out: Track[][] = []
  for (let i = 0; i < quick.value.length; i += 2) out.push(quick.value.slice(i, i + 2))
  return out
})
const qaW = Math.floor((screenWidth() - 40 - 8) / 2)
const heroW = screenWidth() - 40
function playQuick(t: Track) {
  const list = stats.recentTracks(30)
  player.playQueue(list, Math.max(0, list.findIndex((x) => x.id === t.id)), { context: playContext('recent', 'Ascoltati di recente'), shuffle: false })
}

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

/**
 * Card in evidenza, personale prima di tutto:
 * 1. brano in pausa da riprendere (o in riproduzione)
 * 2. ultimo ascolto se recente
 * 3. il più ascoltato del mese
 * 4. il tuo mix
 * 5. tendenze
 */
const hero = computed(() => {
  const cur = player.current
  if (cur) {
    const paused = !player.isPlaying && !player.isLoading
    const at = player.position > 5 ? ` · fermo a ${formatTime(player.position)}` : ''
    return {
      caption: paused ? 'Riprendi l\'ascolto' : 'In riproduzione',
      title: cur.title,
      subtitle: `${artistNames(cur.artists, '')}${paused ? at : ''}`,
      artwork: cur.artwork,
      seedId: cur.id,
      button: paused ? 'Riprendi' : 'Apri il player',
      icon: (paused ? 'play' : 'chevronUp') as IconName,
      play: () => (paused ? player.play() : ui.openNowPlaying()),
    }
  }
  const ls = player.lastSession
  if (ls?.queue.length && Date.now() - ls.at < 7 * 86400_000) {
    const t = ls.queue[0]
    const more = ls.queue.length > 1 ? ` · e altri ${ls.queue.length - 1}` : ''
    return {
      caption: 'Riprendi da dove eri',
      title: t.title,
      subtitle: `${artistNames(t.artists, '')} · da ${formatTime(ls.pos)}${more}`,
      artwork: t.artwork,
      seedId: t.id,
      button: 'Riprendi',
      icon: 'play' as IconName,
      play: () => player.resumeLast(),
    }
  }
  const last = stats.plays[stats.plays.length - 1]
  if (last && Date.now() - last.at < 12 * 3600_000) {
    const t = stats.recentTracks(1)[0]
    return {
      caption: 'Riprendi da dove eri',
      title: t.title,
      subtitle: `${artistNames(t.artists, '')} · e gli altri ascoltati di recente`,
      artwork: t.artwork,
      seedId: t.id,
      button: 'Riproduci',
      icon: 'play' as IconName,
      play: () => player.playQueue(stats.recentTracks(30), 0, { context: playContext('recent', 'Ascoltati di recente'), shuffle: false }),
    }
  }
  const top = stats.topTracks('30d', 25)
  if (top[0] && top[0].plays >= 3) {
    return {
      caption: `La tua più ascoltata di ${MONTHS[new Date().getMonth()].toLowerCase()}`,
      title: top[0].track.title,
      subtitle: `${artistNames(top[0].track.artists, '')} · ${top[0].plays} ascolti questo mese`,
      artwork: top[0].track.artwork,
      seedId: top[0].track.id,
      button: 'Le tue top del mese',
      icon: 'play' as IconName,
      play: () => player.playQueue(top.map((r) => r.track), 0, { context: playContext('stats', 'Le tue top del mese'), shuffle: false }),
    }
  }
  if (seed.value) {
    return {
      caption: 'Il tuo mix',
      title: `Mix di ${artistNames(seed.value.artists, seed.value.title)}`,
      subtitle: 'Una radio infinita costruita sui tuoi ascolti',
      artwork: seed.value.artwork,
      seedId: seed.value.id,
      button: 'Riproduci',
      icon: 'play' as IconName,
      play: () => player.startRadio(seed.value!),
    }
  }
  const first = trending.value[0]
  if (!first) return null
  return {
    caption: 'In tendenza',
    title: 'Le più ascoltate del momento',
    subtitle: trending.value.slice(0, 3).map((t) => artistNames(t.artists, '')).filter(Boolean).join(', '),
    artwork: first.artwork,
    seedId: first.id,
    button: 'Riproduci',
    icon: 'play' as IconName,
    play: () => player.playQueue(trending.value, 0, { context: playContext('shelf', 'Tendenze') }),
  }
})
/**
 * Card opaca, nei neri dello sfondo come barra e mini player: nessun colore
 * primario, solo il pulsante prende l'accento.
 */
/** Tocco sulla card: parte la musica e la copertina vola nel player. */
function openHero() {
  const h = hero.value
  if (!h) return
  if (!(player.current && player.isPlaying)) h.play()
  ui.openNowPlayingFrom('home-hero', 24, h.artwork)
}

/* ------------------------------------------- 4-5 blocchi */
/**
 * Home in blocchi chiari: saluto e mood, la card in evidenza, "Ascolta subito",
 * le prime tre sezioni e, a richiesta, tutte le altre.
 */
const MAIN_SHELVES = 3
const showAll = ref(false)
const mainShelves = computed(() => visibleShelves.value.slice(0, MAIN_SHELVES))

/* le prime playlist e album in vista si preparano da sole, dopo che la Home è arrivata */
watch(
  () => [xmasShelf.value, ...mainShelves.value.slice(0, 3)],
  (shelves) => {
    const cards = shelves.flatMap((s) => (s?.items ?? []).flatMap((i) => (i.type === 'collection' ? [i.collection] : [])).slice(0, 3))
    if (cards.length) setTimeout(() => warmCollections(cards), 2500)
  },
  { immediate: true },
)
const moreShelves = computed(() => visibleShelves.value.slice(MAIN_SHELVES))

function openMood(m: MoodChip) {
  router.push({ path: `/mood/${m.id}`, query: { params: m.params, title: m.title } })
}
</script>

<template>
  <view :flatten="false" class="home-root">
  <scroll-view class="page-scroll" scroll-orientation="vertical" @scroll="onScroll">
    <view class="home">
      <view class="home-glow">
        <TrackChange base mode="fade" :look="topGlow" :tint="topGlow.backgroundImage" />
      </view>
      <Snowfall v-if="christmas" :height="260" />

      <LargeHeader :class="{ cascade: cascading }" :style="{ ...cascade(0), ...headStyle }" :title="title" :subtitle="todayLine" :actions="2">
        <IconButton icon="sliders" label="Personalizza la Home" variant="tonal" @tap="router.push('/home/edit')" />
        <view class="home-avatar" :accessibility-element="true" accessibility-label="Impostazioni" :style="account.loggedIn && !account.info.photo ? prefs.accentGradient : undefined" @tap="router.push('/settings')">
          <Artwork v-if="account.info.photo" :src="account.info.photo" :size="40" round />
          <text v-else-if="account.loggedIn" class="home-avatar-text">{{ account.initial }}</text>
          <Icon v-else name="user" :size="20" :color="ink.primary" />
        </view>
      </LargeHeader>
      <Garland v-if="christmas" />
      <!-- Natale: le playlist delle feste prima di tutto il resto -->
      <view v-if="xmasShelf" class="xm-shelf">
        <ShelfSection :shelf="xmasShelf" />
      </view>

      <!-- continua l'ascolto da un altro dispositivo -->
      <view v-if="resume" class="row resume pressable" :style="{ backgroundColor: scheme.secondaryContainer }" @tap="sync.takeFrom(resume.d)">
        <Artwork :src="resume.np.track.artwork" :size="52" :seed="resume.np.track.id" :radius="10" />
        <view class="fill resume-text">
          <view class="row resume-cap-row">
            <Icon :name="platformIcon(resume.d.platform)" :size="14" :color="scheme.onSecondaryContainer" />
            <text class="resume-cap" :style="{ color: scheme.onSecondaryContainer }">{{ resume.np.playing ? 'In riproduzione su' : 'Continua da' }} {{ resume.d.name }}</text>
          </view>
          <text class="resume-title" :style="{ color: scheme.onSecondaryContainer }" text-maxline="1">{{ resume.np.track.title }}</text>
          <text class="resume-sub" :style="{ color: scheme.onSecondaryContainer }" text-maxline="1">{{ artistNames(resume.np.track.artists, '') }} · {{ formatTime(livePos(resume.np)) }}</text>
        </view>
        <view class="resume-play" :style="{ backgroundColor: scheme.primary }"><Icon name="play" :size="20" :color="scheme.onPrimary" /></view>
        <view class="resume-x" @tap.stop="resumeHidden = resume.key" :accessibility-element="true" :accessibility-label="iconLabel('close')"><Icon name="close" :size="16" :color="scheme.onSecondaryContainer" /></view>
      </view>

      <!-- suggerimento: collega gli altri dispositivi (una volta sola) -->
      <view v-if="devicesTip && !resume" class="tip" :style="{ backgroundColor: scheme.surfaceContainerHigh }">
        <view class="row tip-head">
          <view class="tip-icon" :style="{ backgroundColor: scheme.primaryContainer }"><Icon name="devices" :size="22" :color="scheme.onPrimaryContainer" /></view>
          <view class="fill">
            <text class="tip-title">{{ tipTitle }}</text>
            <text class="tip-sub">Stessa libreria e playlist ovunque, e riprendi il brano dal punto in cui eri</text>
          </view>
        </view>
        <view class="row tip-actions">
          <M3Button label="Non ora" variant="text" size="sm" @tap="closeTip" />
          <view class="tip-gap" />
          <M3Button label="Collega" icon="devices" size="sm" @tap="openTip" />
        </view>
      </view>

      <!-- mood & generi -->
      <view v-if="moods.length" class="moods-wrap" :class="{ cascade: cascading }" :style="cascade(1)">
      <scroll-view class="h-scroll moods" scroll-orientation="horizontal">
        <view class="h-scroll-inner">
          <view
            v-for="m in moods"
            :key="m.title"
            class="mood-chip"
            :class="{ 'mood-chip--pinned': prefs.state.pinnedMoods.includes(m.title) }"
            @tap="openMood(m)"
          >
            <M3Shape class="mood-shape" :name="shapeFor(m.title)" :size="22" :color="moodColor(m.title)" />
            <text class="mood-text">{{ m.title }}</text>
          </view>
        </view>
      </scroll-view>
        <!-- sfumatura sul bordo destro: fa capire che la riga continua -->
        <view class="moods-edge" :style="moodsEdge" :user-interaction-enabled="false" />
      </view>

      <!-- in evidenza: copertina grande, tocco = riproduci e apri il player -->
      <view v-if="hero" id="home-hero" class="hero2" :class="{ cascade: cascading }" :style="cascade(1)" @tap="openHero">
        <Artwork :src="hiRes(hero.artwork)" :size="heroW" :seed="hero.seedId" :radius="0" />
        <view class="hero2-shade" />
        <view class="hero2-text">
          <view class="hero2-badge" :style="{ backgroundColor: scheme.primaryContainer }">
            <text class="hero2-cap" :style="{ color: scheme.onPrimaryContainer }">{{ hero.caption }}</text>
          </view>
          <text class="hero2-title" text-maxline="2">{{ hero.title }}</text>
          <text class="hero2-sub" text-maxline="1">{{ hero.subtitle }}</text>
        </view>
        <IconButton class="hero2-play" :icon="hero.icon" variant="filled" size="md" width="wide" shape="square" @tap="hero.play()" />
      </view>

      <!-- accesso rapido: gli ultimi ascolti, riquadri opachi -->
      <view v-if="quick.length" class="qa-head" :class="{ cascade: cascading }" :style="cascade(2)">
        <text class="t-title">Ascolta subito</text>
      </view>
      <view v-if="quick.length" class="qa" :class="{ cascade: cascading }" :style="cascade(2)">
        <view v-for="(row, r) in quickRows" :key="r" class="row qa-row">
          <view v-for="t in row" :key="t.id" class="row qa-tile pressable" :style="{ width: `${qaW}px` }" @tap="playQuick(t)">
            <Artwork :src="t.artwork" :size="48" :seed="t.id" :radius="8" />
            <text class="qa-title" text-maxline="2">{{ t.title }}</text>
          </view>
        </view>
      </view>

      <!-- un ricordo di questi giorni -->
      <view v-if="memory" class="row resume mem pressable" :style="{ backgroundColor: scheme.surfaceContainerHigh }" @tap="player.playTrack(memory.track, 'I tuoi ricordi')">
        <Artwork :src="memory.track.artwork" :size="64" :seed="memory.track.id" :radius="12" />
        <view class="fill resume-text">
          <text class="mem-cap" :style="{ color: scheme.primary }">Ricordo del {{ longDate(memory.at) }}</text>
          <text class="mem-text" text-maxline="3" :style="{ color: scheme.onSurface }">{{ memory.text }}</text>
          <text class="resume-sub" text-maxline="1" :style="{ color: scheme.onSurfaceVariant }">{{ memory.track.title }} · {{ artistNames(memory.track.artists, '') }}</text>
        </view>
      </view>

      <!-- brani del giorno (solo se attivato) -->
      <template v-if="friends.on && dayPicks.length">
        <view class="row qa-head fh-head" @tap="router.push('/circle')">
          <text class="t-title fill">Brano del giorno</text>
          <Icon name="chevronRight" :size="18" :color="ink.secondary" />
        </view>
        <scroll-view class="h-scroll" scroll-orientation="horizontal">
          <view class="h-scroll-inner">
            <view v-for="d in dayPicks" :key="d.key" class="fh-card pressable" @tap="router.push('/circle')">
              <Artwork :src="d.art" :size="112" :seed="d.track.id" :radius="16" />
              <view class="row fh-name-row"><text class="fh-name" text-maxline="1">{{ d.name }}</text></view>
              <text class="fh-track" text-maxline="1">{{ d.track.title }}</text>
            </view>
          </view>
        </scroll-view>
      </template>

      <!-- cosa ascoltano gli amici (solo se attivato) -->
      <template v-if="friends.on && friends.active.length">
        <view class="row qa-head fh-head" :class="{ cascade: cascading }" :style="cascade(2)" @tap="ui.friendsOpen = true">
          <text class="t-title fill">I tuoi amici</text>
          <Icon name="chevronRight" :size="18" :color="ink.secondary" />
        </view>
        <scroll-view class="h-scroll" scroll-orientation="horizontal" :class="{ cascade: cascading }" :style="cascade(2)">
          <view class="h-scroll-inner">
            <view v-for="f in friends.active" :key="f.code" class="fh-card pressable" @tap="ui.friendsOpen = true">
              <Artwork :src="friendArt(f)" :size="112" :seed="f.code" :radius="16" />
              <view class="row fh-name-row">
                <view v-if="f.playing" class="fh-dot" :style="{ backgroundColor: prefs.accent.colors[0] }" />
                <text class="fh-name" text-maxline="1">{{ f.name }}</text>
              </view>
              <text class="fh-track" text-maxline="1">{{ f.track?.title }}</text>
            </view>
          </view>
        </scroll-view>
      </template>

      <Skeleton v-if="home.loading.value && !home.data.value" variant="home" :hero="false" />
      <StateView
        v-else-if="home.error.value && !home.data.value"
        kind="error"
        title="Home non disponibile"
        retry-label="Ricarica la Home"
        :message="home.error.value"
        @retry="home.reload()"
      />

      <ShelfSection v-for="(s, i) in mainShelves" :key="s.id" :shelf="s" :class="{ cascade: cascading }" :style="cascade(3 + i)" />

      <!-- il resto della Home, a richiesta -->
      <template v-if="moreShelves.length">
        <ShelfSection v-for="s in showAll ? moreShelves : []" :key="s.id" :shelf="s" :class="{ cascade: !calm }" />
        <view v-if="!showAll" class="home-more" @tap="showAll = true">
          <text class="home-more-text">Altro da esplorare · {{ moreShelves.length }} sezioni</text>
          <Icon name="chevronDown" :size="16" :color="ink.secondary" />
        </view>
      </template>

      <view v-if="home.data.value" class="home-edit-hint" @tap="router.push('/home/edit')">
        <Icon name="sliders" :size="16" :color="ink.secondary" />
        <text class="home-edit-text">Personalizza la Home</text>
      </view>

      <view class="bottom-spacer" />
    </view>
  </scroll-view>
  <!-- barra compatta: compare quando il titolo grande è uscito -->
  <view v-if="scrollY > 60" class="home-compact" :style="compactStyle">
    <text class="home-compact-title">{{ title }}</text>
  </view>
  </view>
</template>

<style>
.mem-cap {
  font-size: var(--fs-label-m);
  font-weight: 600;
}
.mem-text {
  margin: 3px 0;
  font-size: var(--fs-body-l);
  line-height: 22px;
}
.home-root {
  position: relative;
  width: 100%;
  height: 100%;
}
.home-compact {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  justify-content: center;
  padding-left: 20px;
}
.home-compact-title {
  font-size: var(--fs-title-l);
  line-height: 28px;
  font-weight: 500;
}
.home {
  position: relative;
}
.home-glow {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  height: 420px;
}
.home-avatar {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  overflow: hidden;
  background-color: var(--surface-3);
  margin-left: 12px;
  align-items: center;
  justify-content: center;
}
.home-avatar-text {
  font-size: var(--fs-body-l);
  font-weight: 800;
  color: var(--label);
}
.moods-wrap {
  position: relative;
  height: 44px;
  margin-top: 16px;
  margin-bottom: 4px;
}
.moods {
  height: 44px;
}
.moods-edge {
  pointer-events: none;
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 36px;
}
.mood-chip {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 44px;
  padding: 0 18px 0 10px;
  margin-right: 8px;
  border-radius: 22px;
  background-color: rgba(255, 255, 255, 0.1);
  border-width: 1px;
  border-style: solid;
  border-color: var(--md-outline-variant);
}
.mood-chip--pinned {
  background-color: rgba(255, 255, 255, 0.16);
  border-color: var(--md-outline-variant);
}
.mood-shape {
  margin-right: 8px;
}
.mood-text {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--md-on-surface);
}
.hero2 {
  position: relative;
  margin: 16px 20px 0 20px;
  height: 300px;
  border-radius: var(--shape-card);
  overflow: hidden;
}
.hero2-shade {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  /* curva morbida: la copertina resta nitida in alto, il testo in basso si legge sempre */
  background-image: linear-gradient(180deg, rgba(4, 5, 8, 0) 34%, rgba(4, 5, 8, 0.22) 50%, rgba(4, 5, 8, 0.55) 66%, rgba(4, 5, 8, 0.82) 82%, rgba(4, 5, 8, 0.94) 100%);
}
.hero2-text {
  position: absolute;
  left: 20px;
  right: 108px;
  bottom: 20px;
}
.hero2-badge {
  align-self: flex-start;
  height: 28px;
  padding: 0 12px;
  border-radius: 14px;
  justify-content: center;
  margin-bottom: 6px;
}
.hero2-cap {
  font-size: var(--fs-body-s);
  font-weight: 600;
}
.hero2-title {
  margin-top: 4px;
  font-family: 'Deep Display';
  font-size: var(--fs-headline-l);
  line-height: 34px;
  color: var(--label);
}
.hero2-sub {
  margin-top: 4px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.hero2-play {
  position: absolute;
  right: 20px;
  bottom: 20px;
}
.qa-head {
  padding: 32px 20px 12px 20px;
}
.home-more {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  margin: 24px 20px 0 20px;
  height: 48px;
  border-radius: 24px;
  background-color: var(--surface-2);
}
.home-more-text {
  margin-right: 8px;
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--label);
}
.home-edit-hint {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  margin-top: 40px;
  padding: 12px;
}
.home-edit-text {
  margin-left: 8px;
  font-size: var(--fs-body-l);
  color: var(--label-2);
}
.qa {
  /* il titolo ha già 12px sotto: il blocco gli sta attaccato come le altre sezioni */
  padding: 0 20px;
}
.qa-row {
  justify-content: space-between;
  margin-bottom: 12px;
}
.qa-tile {
  height: 56px;
  padding-left: 4px;
  padding-right: 12px;
  border-radius: var(--shape-m);
  background-color: var(--card);
  border-width: 0.5px;
  border-style: solid;
  border-color: var(--card-line);
}
.qa-title {
  flex: 1;
  margin-left: 12px;
  font-size: var(--fs-body-s);
  font-weight: 700;
  line-height: 17px;
}
/* le playlist di Natale stanno sopra a suggerimenti e mood: serve aria sotto */
.xm-shelf {
  margin-bottom: 16px;
}
.resume {
  margin: 4px 20px 16px 20px;
  padding: 10px;
  border-radius: var(--shape-card);
  align-items: center;
}
.resume-text {
  margin: 0 12px;
}
.resume-cap-row {
  align-items: center;
}
.resume-cap {
  margin-left: 6px;
  font-size: var(--fs-label-m);
  font-weight: 500;
  opacity: 0.8;
}
.resume-title {
  margin-top: 2px;
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.resume-sub {
  font-size: var(--fs-body-s);
  opacity: 0.75;
}
.resume-play {
  width: 44px;
  height: 44px;
  border-radius: 22px;
  align-items: center;
  justify-content: center;
}
.tip {
  margin: 4px 20px 16px 20px;
  padding: 16px 16px 12px 16px;
  border-radius: var(--shape-card);
}
.tip-head {
  align-items: center;
}
.tip-icon {
  width: 44px;
  height: 44px;
  border-radius: 22px;
  margin-right: 14px;
  align-items: center;
  justify-content: center;
}
.tip-title {
  font-family: 'Deep Display';
  font-weight: normal;
  font-size: var(--fs-title-l);
  color: var(--label);
}
.tip-sub {
  margin-top: 3px;
  font-size: var(--fs-body-m);
  line-height: 19px;
  color: var(--label-2);
}
.tip-actions {
  margin-top: 10px;
  justify-content: flex-end;
}
.tip-gap {
  width: 8px;
}
.resume-x {
  width: 32px;
  height: 44px;
  align-items: center;
  justify-content: center;
}
.fh-head {
  align-items: center;
}
.fh-card {
  width: 112px;
  margin-right: 12px;
}
.fh-name-row {
  align-items: center;
  margin-top: 8px;
}
.fh-dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-right: 6px;
}
.fh-name {
  flex: 1;
  font-size: var(--fs-body-m);
  font-weight: 600;
  color: var(--md-on-surface);
}
.fh-track {
  margin-top: 1px;
  font-size: var(--fs-label-m);
  font-weight: 500;
  color: var(--label-2);
}
</style>
