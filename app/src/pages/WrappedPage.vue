<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue-lynx'
import { onPageHide, onPageShow } from '../composables/pageActive'
import { useRouter } from 'vue-router'

import type { ArtistDetail, Palette, Track } from '../../../shared/music'
import Artwork from '../components/Artwork.vue'
import EqBars from '../components/EqBars.vue'
import Icon from '../components/Icon.vue'
import M3Shape from '../components/M3Shape.vue'
import { api } from '../api/client'
import { useCountUp } from '../composables/useCountUp'
import { useResource } from '../composables/useResource'
import { safeAreaBottom, safeAreaTop, screenWidth } from '../config'
import { cachedPalette, fetchPalette } from '../services/palettes'
import { copyText, shareCard } from '../services/share'
import { useLibraryStore } from '../stores/library'
import { playContext, usePlayerStore } from '../stores/player'
import { useStatsStore, type PlayEvent } from '../stores/stats'
import { useUiStore } from '../stores/ui'
import { mix, neutralPalette, rgba } from '../utils/color'
import { artistNames, hiRes, nPlays } from '../utils/format'
import { SHAPE_CYCLE } from '../utils/shapes'
import { iconLabel } from '../utils/a11y'

defineOptions({ name: 'WrappedPage' })

/**
 * Riepilogo annuale a "storie", con colonna sonora: ogni scheda suona il
 * brano che racconta (dal suo punto più intenso) e si colora della sua
 * copertina. Si avanza da soli o toccando a destra, si torna toccando a
 * sinistra, tenendo premuto si mette in pausa. L'ultima scheda è la card da
 * condividere.
 */
const router = useRouter()
const stats = useStatsStore()
const player = usePlayerStore()
const library = useLibraryStore()
const ui = useUiStore()
const top = safeAreaTop()
const bottom = safeAreaBottom()
const W = screenWidth()

const year = new Date().getFullYear()
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

/* ------------------------------------------------------------------ dati */
const sum = computed(() => stats.summary('year'))
const minutes = computed(() => Math.round(sum.value.minutes))
const ranked = computed(() => stats.topTracks('year', 50))
const tracks = computed(() => ranked.value.slice(0, 5))
const artists = computed(() => stats.topArtists('year', 5))
const genres = computed(() => stats.genreBreakdown('year'))
onMounted(() => stats.ensureGenres(stats.topArtists('year', 25)))

const yearPlays = computed<PlayEvent[]>(() => {
  const from = new Date(year, 0, 1).getTime()
  return stats.plays.filter((p) => p.at >= from)
})
const toTrack = (p: PlayEvent): Track => ({
  id: p.id,
  title: p.title,
  artists: p.artists,
  album: p.album ? { id: p.albumId, name: p.album } : undefined,
  artwork: p.artwork,
  duration: p.duration,
})
/** il brano più ascoltato fra quelli che passano il filtro */
function topWhere(keep: (p: PlayEvent) => boolean): Track | undefined {
  const n = new Map<string, { p: PlayEvent; n: number }>()
  for (const p of yearPlays.value) {
    if (!keep(p)) continue
    const e = n.get(p.id) ?? { p, n: 0 }
    e.n++
    n.set(p.id, e)
  }
  const best = [...n.values()].sort((a, b) => b.n - a.n)[0]
  return best ? toTrack(best.p) : undefined
}
const sameArtist = (p: PlayEvent, name?: string) => !!name && p.artists[0]?.name === name

const topArtistId = computed(() => artists.value[0]?.artist.id)
const artistInfo = useResource<ArtistDetail>(
  () => (topArtistId.value ? `artist:${topArtistId.value}` : null),
  () => api.artist(topArtistId.value!),
  { staleMs: 24 * 3600_000 },
)
const artistPhoto = computed(() => hiRes(artistInfo.data.value?.artwork ?? artists.value[0]?.artwork, 720))

const bestMonth = computed(() => {
  const per = new Array(12).fill(0)
  for (const p of yearPlays.value) per[new Date(p.at).getMonth()] += p.ms / 60000
  const m = per.indexOf(Math.max(...per))
  return per[m] > 0 ? { index: m, name: MONTHS[m], minutes: Math.round(per[m]) } : null
})
const monthBars = computed(() => {
  const per = new Array(12).fill(0)
  for (const p of yearPlays.value) per[new Date(p.at).getMonth()] += p.ms / 60000
  const max = Math.max(1, ...per)
  return per.map((m, i) => ({ i, pct: m / max, label: MONTHS[i][0].toUpperCase() }))
})
const hourly = computed(() => stats.hourly('year'))
const peakHour = computed(() => hourly.value.reduce((a, b) => (b.minutes > a.minutes ? b : a), hourly.value[0])?.hour ?? 21)
const hourMax = computed(() => Math.max(1, ...hourly.value.map((h) => h.minutes)))

/** che tipo di ascoltatore sei, dall'ora in cui ascolti di più */
const persona = computed(() => {
  const hr = peakHour.value
  if (hr >= 22 || hr < 4) return { title: 'Animale notturno', text: 'La musica migliore arriva col buio.', shape: 'flower' as const }
  if (hr < 9) return { title: 'Mattiniero', text: 'La tua giornata parte con la colonna sonora giusta.', shape: 'sun' as const }
  if (hr < 14) return { title: 'Energia di mezzogiorno', text: 'Musica per lavorare, muoversi, non fermarsi.', shape: 'cookie9' as const }
  if (hr < 19) return { title: 'Pomeriggio in cuffia', text: 'È il momento in cui ti godi davvero i tuoi brani.', shape: 'clover' as const }
  return { title: 'Serata in musica', text: 'È lì che premi play, quando la giornata rallenta.', shape: 'cookie12' as const }
})

const firstPlay = computed(() => yearPlays.value[0])
const loop = computed(() => stats.loopTrack('year'))
const discoveries = computed(() => stats.discoveries('year'))
const discoveryNames = computed(() => {
  const set = new Set(discoveries.value.map((a) => a.name))
  // le scoperte più ascoltate prima
  return stats
    .topArtists('year', 200)
    .filter((a) => set.has(a.artist.name))
    .map((a) => a.artist.name)
    .slice(0, 8)
})

const big = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const dateLabel = (ts: number) => {
  const d = new Date(ts)
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** ricordi scritti quest'anno: i primi tre, dal più vecchio */
const memories = computed(() => library.state.memories.filter((m) => new Date(m.at).getFullYear() === year).slice(-3).reverse())

/* --------------------------------------------------------------- schede */
type Slide = 'intro' | 'minutes' | 'first' | 'memories' | 'artist' | 'songs' | 'genre' | 'loop' | 'discover' | 'persona' | 'summary'
const ORDER: Slide[] = ['intro', 'minutes', 'first', 'artist', 'songs', 'genre', 'loop', 'memories', 'discover', 'persona', 'summary']
const slides = computed<Slide[]>(() =>
  ORDER.filter((s) => {
    if (s === 'first') return !!firstPlay.value && yearPlays.value.length > 20
    if (s === 'artist') return !!artists.value.length
    if (s === 'songs') return !!tracks.value.length
    if (s === 'genre') return !!genres.value.items.length
    if (s === 'loop') return !!loop.value && loop.value.plays >= 3
    if (s === 'memories') return memories.value.length > 0
    if (s === 'discover') return discoveryNames.value.length >= 3 && discoveries.value.length < sum.value.artists
    return true
  }),
)
const i = ref(0)
const slide = computed(() => slides.value[Math.min(i.value, slides.value.length - 1)])

/** il brano che fa da colonna sonora a ogni scheda */
const soundtrackOf = computed<Record<Slide, Track | undefined>>(() => {
  const r = ranked.value.map((x) => x.track)
  const topName = artists.value[0]?.artist.name
  const genre = genres.value.items[0]?.genre
  const peak = peakHour.value
  const disc = discoveryNames.value[0]
  const bm = bestMonth.value?.index
  return {
    intro: r[Math.min(4, r.length - 1)],
    minutes: (bm != null ? topWhere((p) => new Date(p.at).getMonth() === bm) : undefined) ?? r[1] ?? r[0],
    first: firstPlay.value ? toTrack(firstPlay.value) : r[0],
    artist: topWhere((p) => sameArtist(p, topName)) ?? r[0],
    songs: r[0],
    genre: (genre ? topWhere((p) => !!p.artists[0] && stats.genres[p.artists[0].name] === genre) : undefined) ?? r[2] ?? r[0],
    loop: loop.value?.track ?? r[0],
    memories: memories.value[0]?.track ?? r[0],
    discover: topWhere((p) => sameArtist(p, disc)) ?? r[3] ?? r[0],
    persona: topWhere((p) => new Date(p.at).getHours() === peak) ?? r[0],
    summary: r[0],
  }
})
const nowTrack = computed(() => soundtrackOf.value[slide.value])

/* ----------------------------------------------------------- colori */
/** palette della copertina in sottofondo: la scheda si colora con lei */
const palette = ref<Palette>(neutralPalette)
watch(
  () => nowTrack.value?.artwork,
  async (art) => {
    if (!art) return
    const hit = cachedPalette(art)
    if (hit) {
      palette.value = hit
      return
    }
    try {
      const p = await fetchPalette(art)
      if (nowTrack.value?.artwork === art) palette.value = p
    } catch {
      /* resta la tinta precedente */
    }
  },
  { immediate: true },
)
// i colori delle prossime schede arrivano in anticipo: il cambio è immediato
watch(
  slides,
  () => {
    for (const t of Object.values(soundtrackOf.value)) if (t?.artwork) fetchPalette(t.artwork).catch(() => {})
  },
  { immediate: true },
)

const accent = computed(() => palette.value.accent ?? palette.value.secondary)
/** colore dei numeri e delle parole in evidenza: l'accento, schiarito quanto basta sul fondo scuro */
const hi = computed(() => mix(accent.value, '#ffffff', 0.38))
const bgStyle = computed(() => ({ backgroundColor: palette.value.deep }))
const veilStyle = computed(() => ({
  backgroundImage: `linear-gradient(170deg, ${rgba(palette.value.primary, 0.55)} 0%, ${rgba(palette.value.deep, 0.78)} 48%, ${rgba(palette.value.deep, 0.97)} 100%)`,
}))
const blobA = computed(() => ({ backgroundImage: `radial-gradient(circle, ${rgba(accent.value, 0.5)} 0%, ${rgba(accent.value, 0)} 68%)` }))
const blobB = computed(() => ({ backgroundImage: `radial-gradient(circle, ${rgba(palette.value.secondary, 0.38)} 0%, ${rgba(palette.value.secondary, 0)} 70%)` }))
const shapeName = computed(() => (slide.value === 'persona' ? persona.value.shape : SHAPE_CYCLE[i.value % SHAPE_CYCLE.length]))
const pillStyle = computed(() => ({ backgroundColor: hi.value }))
const pillText = computed(() => ({ color: palette.value.deep }))

/* -------------------------------------------------- colonna sonora */
const muted = computed(() => player.soundtrackMuted)
let soundTimer: ReturnType<typeof setTimeout> | null = null
let active = false
/** il brano cambia con la scheda, con un attimo di attesa: chi sfoglia veloce non fa partire dieci brani */
watch(
  () => nowTrack.value?.id,
  () => {
    if (!active) return
    if (soundTimer) clearTimeout(soundTimer)
    soundTimer = setTimeout(() => {
      if (active && nowTrack.value) player.startSoundtrack(nowTrack.value)
    }, 380)
  },
)
function enter() {
  active = true
  if (nowTrack.value) player.startSoundtrack(nowTrack.value)
  startClock()
}
function leave() {
  active = false
  if (soundTimer) clearTimeout(soundTimer)
  stopClock()
  player.stopSoundtrack()
}
onMounted(enter)
onPageShow(() => !active && enter())
onPageHide(() => active && leave())
onBeforeUnmount(() => active && leave())

function toggleMute() {
  player.setSoundtrackMuted(!muted.value)
}

/* ----------------------------------------------- avanzamento automatico */
const DURATION = 9000
const elapsed = ref(0)
const holding = ref(false)
let clock: ReturnType<typeof setInterval> | null = null
let last = 0
function startClock() {
  stopClock()
  last = Date.now()
  clock = setInterval(() => {
    const now = Date.now()
    const dt = now - last
    last = now
    if (holding.value || slide.value === 'summary' || ui.shareTarget) return
    elapsed.value += dt
    if (elapsed.value >= DURATION) go(1)
  }, 80)
}
function stopClock() {
  if (clock) clearInterval(clock)
  clock = null
}
function go(step: number) {
  const n = Math.max(0, Math.min(slides.value.length - 1, i.value + step))
  elapsed.value = 0
  i.value = n
}
function barFill(k: number) {
  if (k < i.value) return '100%'
  if (k > i.value) return '0%'
  if (slide.value === 'summary') return '100%'
  return `${Math.min(100, (elapsed.value / DURATION) * 100).toFixed(1)}%`
}

let pressAt = 0
/** l'ultimo tocco era una pressione lunga (pausa): il rilascio non cambia scheda */
let wasHold = false
function onPress() {
  pressAt = Date.now()
  wasHold = false
  holding.value = true
}
function onRelease() {
  holding.value = false
  wasHold = pressAt > 0 && Date.now() - pressAt > 380
  pressAt = 0
}
function tap(e: { detail?: { x?: number }; touches?: Array<{ x: number }> }) {
  if (wasHold) {
    wasHold = false
    return
  }
  const x = e.detail?.x ?? e.touches?.[0]?.x ?? W
  go(x < W * 0.3 ? -1 : 1)
}

/* ----------------------------------------------------------- numeri */
const shownMinutes = useCountUp(() => (slide.value === 'minutes' ? minutes.value : 0), 1800)
const shownPlays = useCountUp(() => (slide.value === 'intro' ? sum.value.plays : 0), 1400)

/* ----------------------------------------------------------- azioni */
const summaryArt = computed(() => artistPhoto.value ?? tracks.value[0]?.track.artwork)

function share() {
  const top1 = artists.value[0]
  const lines = [
    `${big(minutes.value)} minuti di musica`,
    top1 ? `Artista dell'anno: ${top1.artist.name}` : '',
    tracks.value[0] ? `Brano più ascoltato: ${tracks.value[0].track.title}` : '',
    persona.value.title,
  ].filter(Boolean)
  const ok = shareCard(
    {
      kind: 'recap',
      id: String(year),
      title: `Il mio ${year} su Deep`,
      artwork: summaryArt.value,
      lines,
      story: {
        year,
        minutes: big(minutes.value),
        plays: big(sum.value.plays),
        genre: genres.value.items[0]?.genre,
        persona: persona.value.title,
        artist: top1?.artist.name,
        artists: artists.value.map((a) => a.artist.name),
        songs: tracks.value.map((t) => ({ title: t.track.title, artist: artistNames(t.track.artists, ''), artwork: t.track.artwork })),
        highlight: hi.value,
        primary: palette.value.primary,
      },
    },
    { bg: palette.value.primary, deep: palette.value.deep, accent: hi.value },
  )
  if (!ok) ui.showToast('Condivisione non disponibile qui')
}

function copyList() {
  const text = [
    `Il mio ${year} su Deep Music`,
    `${big(minutes.value)} minuti · ${persona.value.title}`,
    '',
    'Artisti',
    ...artists.value.map((a, k) => `${k + 1}. ${a.artist.name}`),
    '',
    'Brani',
    ...tracks.value.map((t, k) => `${k + 1}. ${t.track.title} — ${artistNames(t.track.artists, '')}`),
  ].join('\n')
  ui.showToast(copyText(text) ? 'Classifica copiata' : 'Copia disponibile nell\'app nativa')
}

function saveTop() {
  const list = ranked.value.map((r) => r.track)
  if (!list.length) return
  const name = `Le mie top del ${year}`
  const existing = library.state.playlists.find((p) => p.name === name)
  const pl = existing ?? library.createPlaylist(name)
  pl.tracks = list
  pl.description = `I ${list.length} brani che hai ascoltato di più nel ${year}`
  pl.updatedAt = Date.now()
  ui.showToast(existing ? `«${name}» aggiornata` : `Creata «${name}»`)
}

function playTop() {
  leave()
  player.playQueue(ranked.value.map((r) => r.track), 0, { context: playContext('stats', `Le tue top del ${year}`), shuffle: false })
  router.back()
}
</script>

<template>
  <view :flatten="false" class="wr" :style="bgStyle">
    <!-- fondo: la copertina in sottofondo, sfocata e in movimento, sotto un velo nella sua tinta -->
    <view class="wr-ambient">
      <image v-if="nowTrack?.artwork" :key="nowTrack.artwork" :src="hiRes(nowTrack.artwork, 540)" mode="aspectFill" class="wr-ambient-img anim-fade" />
    </view>
    <view class="wr-veil" :style="veilStyle" />
    <view class="wr-blob wr-blob--a" :style="blobA" />
    <view class="wr-blob wr-blob--b" :style="blobB" />
    <view class="wr-shape">
      <M3Shape :name="shapeName" :size="Math.round(W * 0.9)" :color="rgba(accent, 0.13)" :spin="40" />
    </view>

    <!-- avanzamento -->
    <view class="row wr-bars" :style="{ marginTop: `${top + 8}px` }">
      <view v-for="(s, k) in slides" :key="s" class="wr-bar">
        <view class="wr-bar-fill" :style="{ width: barFill(k) }" />
      </view>
    </view>
    <view class="row wr-head">
      <view class="row">
        <view class="wr-dot" :style="{ backgroundColor: hi }" />
        <text class="wr-brand">DEEP REWIND · {{ year }}</text>
      </view>
      <view class="wr-close" @tap="router.back()" :accessibility-element="true" :accessibility-label="iconLabel('close')"><Icon name="close" :size="20" color="#ffffff" /></view>
    </view>

    <view class="wr-body" @tap="tap" @touchstart="onPress" @touchend="onRelease" @touchcancel="onRelease">
      <view :key="slide" class="wr-slide">
        <!-- intro -->
        <view v-if="slide === 'intro'" class="wr-center">
          <text class="wr-kicker cascade">IL TUO ANNO IN MUSICA</text>
          <text class="wr-year cascade" :style="{ color: hi, animationDelay: '120ms' }">{{ year }}</text>
          <text class="wr-lead cascade" :style="{ animationDelay: '320ms' }">
            {{ sum.plays ? `${big(shownPlays)} ascolti, ${big(sum.artists)} artisti, ${big(sum.tracks)} brani. Una sola colonna sonora: la tua.` : 'Ascolta un po\' di musica: il riepilogo si riempie da solo.' }}
          </text>
          <text class="wr-hint cascade" :style="{ animationDelay: '700ms' }">Alza il volume · tocca per iniziare</text>
        </view>

        <!-- minuti -->
        <view v-else-if="slide === 'minutes'" class="wr-center">
          <text class="wr-kicker cascade">QUEST'ANNO HAI ASCOLTATO</text>
          <text class="wr-huge cascade" :style="{ color: hi, animationDelay: '100ms' }">{{ big(shownMinutes) }}</text>
          <text class="wr-unit cascade" :style="{ animationDelay: '200ms' }">minuti</text>
          <text class="wr-lead cascade" :style="{ animationDelay: '380ms' }">Sono {{ big(minutes / 60) }} ore, cioè {{ (minutes / 1440).toFixed(1).replace('.', ',') }} giorni di musica senza pause.</text>
          <view v-if="bestMonth" class="wr-months cascade" :style="{ animationDelay: '560ms' }">
            <view class="row wr-months-bars">
              <view v-for="m in monthBars" :key="m.i" class="wr-month">
                <view class="wr-month-bar" :style="{ height: `${Math.max(4, Math.round(m.pct * 64))}px`, backgroundColor: m.i === bestMonth.index ? hi : 'rgba(255,255,255,0.22)', animationDelay: `${600 + m.i * 40}ms` }" />
                <text class="wr-month-l" :style="m.i === bestMonth.index ? { color: hi } : undefined">{{ m.label }}</text>
              </view>
            </view>
            <text class="wr-note">Il mese più intenso: <text :style="{ color: hi }">{{ bestMonth.name }}</text>, {{ big(bestMonth.minutes) }} minuti.</text>
          </view>
        </view>

        <!-- primo brano dell'anno -->
        <view v-else-if="slide === 'first' && firstPlay" class="wr-center">
          <text class="wr-kicker cascade">TUTTO È COMINCIATO COSÌ</text>
          <view class="wr-disc-wrap cascade" :style="{ animationDelay: '120ms' }">
            <view class="wr-disc" :style="{ width: `${Math.round(W * 0.66)}px`, height: `${Math.round(W * 0.66)}px`, borderRadius: `${Math.round(W * 0.33)}px` }">
              <view class="wr-disc-spin">
                <Artwork :src="hiRes(firstPlay.artwork, 720)" :size="Math.round(W * 0.66)" :seed="firstPlay.id" round />
              </view>
              <view class="wr-disc-hole" />
            </view>
          </view>
          <text class="wr-title cascade" text-maxline="2" :style="{ animationDelay: '300ms' }">{{ firstPlay.title }}</text>
          <text class="wr-lead cascade" text-maxline="1" :style="{ animationDelay: '380ms' }">{{ artistNames(firstPlay.artists, '') }}</text>
          <text class="wr-note cascade" :style="{ animationDelay: '520ms' }">Il primo brano del tuo {{ year }}, il <text :style="{ color: hi }">{{ dateLabel(firstPlay.at) }}</text>.</text>
        </view>

        <!-- artista -->
        <view v-else-if="slide === 'artist'" class="wr-center">
          <text class="wr-kicker cascade">IL TUO ARTISTA DELL'ANNO</text>
          <view class="wr-photo cascade" :style="{ animationDelay: '120ms' }">
            <view class="wr-photo-ring" :style="{ borderColor: rgba(hi, 0.7), width: `${Math.round(W * 0.62) + 20}px`, height: `${Math.round(W * 0.62) + 20}px`, borderRadius: `${Math.round(W * 0.31) + 10}px` }">
              <Artwork :src="artistPhoto" :size="Math.round(W * 0.62)" :seed="artists[0].artist.name" round shadow />
            </view>
          </view>
          <text class="wr-name cascade" text-maxline="2" :style="{ animationDelay: '260ms' }">{{ artists[0].artist.name }}</text>
          <text class="wr-lead cascade" :style="{ animationDelay: '360ms' }"><text :style="{ color: hi }">{{ big(artists[0].minutes) }}</text> minuti insieme · {{ nPlays(artists[0].plays) }}</text>
          <view class="wr-ranks">
            <view v-for="(a, k) in artists.slice(1)" :key="a.artist.name" class="row wr-rank cascade" :style="{ animationDelay: `${520 + k * 90}ms` }">
              <text class="wr-rank-n" :style="{ color: hi }">{{ k + 2 }}</text>
              <text class="wr-rank-t" text-maxline="1">{{ a.artist.name }}</text>
              <text class="wr-rank-m">{{ big(a.minutes) }} min</text>
            </view>
          </view>
        </view>

        <!-- brani: conto alla rovescia, il primo in grande -->
        <view v-else-if="slide === 'songs'" class="wr-top">
          <text class="wr-kicker cascade">LE TUE CANZONI DELL'ANNO</text>
          <view class="row wr-crown cascade" :style="{ animationDelay: '900ms' }">
            <Artwork :src="hiRes(tracks[0].track.artwork, 540)" :size="Math.round(W * 0.36)" :seed="tracks[0].track.id" :radius="18" shadow />
            <view class="fill wr-crown-text">
              <text class="wr-crown-n" :style="{ color: hi }">#1</text>
              <text class="wr-crown-t" text-maxline="2">{{ tracks[0].track.title }}</text>
              <text class="wr-crown-s" text-maxline="1">{{ artistNames(tracks[0].track.artists, '') }}</text>
              <text class="wr-crown-p">{{ nPlays(tracks[0].plays) }}</text>
            </view>
          </view>
          <view v-for="(t, k) in tracks.slice(1)" :key="t.track.id" class="row wr-song cascade" :style="{ animationDelay: `${(3 - k) * 140 + 120}ms` }">
            <text class="wr-song-n">{{ k + 2 }}</text>
            <Artwork :src="t.track.artwork" :size="52" :seed="t.track.id" :radius="10" />
            <view class="fill wr-song-text">
              <text class="wr-song-t" text-maxline="1">{{ t.track.title }}</text>
              <text class="wr-song-s" text-maxline="1">{{ artistNames(t.track.artists, '') }} · {{ nPlays(t.plays) }}</text>
            </view>
          </view>
          <view class="wr-pill cascade" :style="{ ...pillStyle, animationDelay: '1100ms' }" @tap.stop="playTop">
            <Icon name="play" :size="16" :color="palette.deep" />
            <text class="wr-pill-text" :style="pillText">Ascolta le tue top del {{ year }}</text>
          </view>
        </view>

        <!-- genere -->
        <view v-else-if="slide === 'genre'" class="wr-top">
          <text class="wr-kicker cascade">IL SUONO DEL TUO ANNO</text>
          <text class="wr-name wr-left cascade" text-maxline="2" :style="{ color: hi, animationDelay: '120ms' }">{{ genres.items[0].genre }}</text>
          <text class="wr-lead wr-left cascade" :style="{ animationDelay: '240ms' }">{{ Math.round(genres.items[0].pct) }}% di tutto quello che hai ascoltato.</text>
          <view class="wr-genres">
            <view v-for="(g, k) in genres.items.slice(0, 6)" :key="g.genre" class="wr-g cascade" :style="{ animationDelay: `${380 + k * 110}ms` }">
              <view class="row wr-g-head">
                <text class="wr-g-name">{{ g.genre }}</text>
                <text class="wr-g-pct">{{ Math.round(g.pct) }}%</text>
              </view>
              <view class="wr-g-track">
                <view class="wr-g-fill" :style="{ width: `${Math.max(4, g.pct)}%`, backgroundColor: k === 0 ? hi : 'rgba(255,255,255,0.85)', animationDelay: `${520 + k * 110}ms` }" />
              </view>
            </view>
          </view>
        </view>

        <!-- in loop -->
        <view v-else-if="slide === 'loop' && loop" class="wr-center">
          <text class="wr-kicker cascade">IL GIORNO IN CUI NON HAI SMESSO</text>
          <text class="wr-huge cascade" :style="{ color: hi, animationDelay: '100ms' }">{{ loop.plays }}×</text>
          <view class="row wr-loop cascade" :style="{ animationDelay: '260ms' }">
            <Artwork :src="loop.track.artwork" :size="72" :seed="loop.track.id" :radius="14" shadow />
            <view class="fill wr-loop-text">
              <text class="wr-song-t" text-maxline="2">{{ loop.track.title }}</text>
              <text class="wr-song-s" text-maxline="1">{{ artistNames(loop.track.artists, '') }}</text>
            </view>
          </view>
          <text class="wr-lead cascade" :style="{ animationDelay: '420ms' }">Il {{ dateLabel(loop.day) }} l'hai ascoltata {{ loop.plays }} volte. Lo sappiamo, è quella giusta.</text>
        </view>

        <!-- ricordi -->
        <view v-else-if="slide === 'memories'" class="wr-top">
          <text class="wr-kicker cascade">I TUOI RICORDI</text>
          <view v-for="(m, k) in memories" :key="m.id" class="wr-mem cascade" :style="{ animationDelay: `${140 + k * 160}ms` }">
            <text class="wr-lead wr-left wr-mem-t" text-maxline="4">{{ m.text }}</text>
            <view class="row wr-song">
              <Artwork :src="m.track.artwork" :size="52" :seed="m.track.id" :radius="10" />
              <view class="fill wr-song-text">
                <text class="wr-song-t" text-maxline="1">{{ m.track.title }}</text>
                <text class="wr-song-s" text-maxline="1" :style="{ color: hi }">{{ dateLabel(m.at) }}</text>
              </view>
            </view>
          </view>
        </view>

        <!-- scoperte -->
        <view v-else-if="slide === 'discover'" class="wr-center">
          <text class="wr-kicker cascade">ORIZZONTI NUOVI</text>
          <text class="wr-huge cascade" :style="{ color: hi, animationDelay: '100ms' }">{{ discoveries.length }}</text>
          <text class="wr-unit cascade" :style="{ animationDelay: '180ms' }">artisti scoperti</text>
          <view class="wr-chips">
            <view v-for="(n, k) in discoveryNames" :key="n" class="wr-chip cascade" :style="{ animationDelay: `${360 + k * 80}ms`, borderColor: k === 0 ? hi : 'rgba(255,255,255,0.3)' }">
              <text class="wr-chip-t" :style="k === 0 ? { color: hi } : undefined">{{ n }}</text>
            </view>
          </view>
          <text class="wr-note cascade" :style="{ animationDelay: '900ms' }">Mai ascoltati prima del {{ year }}. La tua preferita: <text :style="{ color: hi }">{{ discoveryNames[0] }}</text>.</text>
        </view>

        <!-- persona -->
        <view v-else-if="slide === 'persona'" class="wr-center">
          <text class="wr-kicker cascade">CHE ASCOLTATORE SEI</text>
          <view class="wr-persona-shape cascade" :style="{ animationDelay: '80ms' }">
            <M3Shape :name="persona.shape" :size="120" :color="hi" :spin="16" />
          </view>
          <text class="wr-name cascade" :style="{ animationDelay: '200ms' }">{{ persona.title }}</text>
          <text class="wr-lead cascade" :style="{ animationDelay: '320ms' }">Il tuo picco è alle <text :style="{ color: hi }">{{ peakHour }}:00</text>. {{ persona.text }}</text>
          <view class="row wr-clock cascade" :style="{ animationDelay: '460ms' }">
            <view v-for="h in hourly" :key="h.hour" class="wr-clock-bar" :style="{ height: `${Math.max(3, Math.round((h.minutes / hourMax) * 56))}px`, backgroundColor: h.hour === peakHour ? hi : 'rgba(255,255,255,0.25)' }" />
          </view>
          <view class="row wr-clock-l">
            <text class="wr-clock-t">0</text><text class="wr-clock-t">6</text><text class="wr-clock-t">12</text><text class="wr-clock-t">18</text><text class="wr-clock-t">24</text>
          </view>
          <text class="wr-note cascade" :style="{ animationDelay: '620ms' }">Serie record: <text :style="{ color: hi }">{{ stats.bestStreak() }} giorni</text> di fila con la musica.</text>
        </view>

        <!-- riepilogo condivisibile: la stessa card che diventa immagine -->
        <view v-else class="wr-sum">
          <view class="wr-card anim-pop" :style="{ backgroundImage: `linear-gradient(165deg, ${rgba(palette.primary, 0.95)} 0%, ${rgba(palette.deep, 0.98)} 70%)`, borderColor: rgba(hi, 0.35) }">
            <view class="row wr-card-top">
              <text class="wr-card-brand">DEEP REWIND</text>
              <text class="wr-card-year" :style="{ color: hi }">{{ year }}</text>
            </view>
            <view class="row wr-card-hero">
              <Artwork :src="summaryArt" :size="Math.round(W * 0.3)" :seed="'wr'" round shadow />
              <view class="fill wr-card-main">
                <text class="wr-card-k">ARTISTA DELL'ANNO</text>
                <text class="wr-card-artist" text-maxline="2">{{ artists[0]?.artist.name ?? '—' }}</text>
              </view>
            </view>
            <view class="row wr-card-cols">
              <view class="fill">
                <text class="wr-card-k">TOP ARTISTI</text>
                <text v-for="(a, k) in artists.slice(0, 5)" :key="a.artist.name" class="wr-card-li" text-maxline="1"><text :style="{ color: hi }">{{ k + 1 }}</text>  {{ a.artist.name }}</text>
              </view>
              <view class="fill">
                <text class="wr-card-k">TOP BRANI</text>
                <text v-for="(t, k) in tracks.slice(0, 5)" :key="t.track.id" class="wr-card-li" text-maxline="1"><text :style="{ color: hi }">{{ k + 1 }}</text>  {{ t.track.title }}</text>
              </view>
            </view>
            <view class="row wr-card-stats">
              <view class="fill">
                <text class="wr-card-k">MINUTI</text>
                <text class="wr-card-big" :style="{ color: hi }">{{ big(minutes) }}</text>
              </view>
              <view class="fill">
                <text class="wr-card-k">GENERE</text>
                <text class="wr-card-v" text-maxline="1">{{ genres.items[0]?.genre ?? '—' }}</text>
                <text class="wr-card-v wr-card-v--sm" text-maxline="1">{{ persona.title }}</text>
              </view>
            </view>
          </view>
          <view class="row wr-actions">
            <view class="wr-pill wr-pill--main" :style="pillStyle" @tap.stop="share">
              <Icon name="share" :size="17" :color="palette.deep" />
              <text class="wr-pill-text" :style="pillText">Condividi</text>
            </view>
            <view class="wr-round" @tap.stop="saveTop" :accessibility-element="true" :accessibility-label="iconLabel('addList')"><Icon name="addList" :size="20" color="#ffffff" /></view>
            <view class="wr-round" @tap.stop="copyList" :accessibility-element="true" :accessibility-label="iconLabel('link')"><Icon name="link" :size="20" color="#ffffff" /></view>
            <view class="wr-round" @tap.stop="go(-100)" :accessibility-element="true" :accessibility-label="iconLabel('refresh')"><Icon name="refresh" :size="20" color="#ffffff" /></view>
          </view>
        </view>
      </view>
    </view>

    <!-- in sottofondo: il brano della scheda, su un disco che gira -->
    <view v-if="nowTrack" class="row wr-now" :style="{ marginBottom: `${bottom + 14}px` }">
      <view class="wr-vinyl" :class="{ 'wr-vinyl--still': muted || holding }">
        <Artwork :src="nowTrack.artwork" :size="40" :seed="nowTrack.id" round />
        <view class="wr-vinyl-hole" />
      </view>
      <view class="fill wr-now-text">
        <text class="wr-now-k">IN SOTTOFONDO</text>
        <text class="wr-now-t" text-maxline="1">{{ nowTrack.title }} · {{ artistNames(nowTrack.artists, '') }}</text>
      </view>
      <EqBars v-if="!muted" :color="hi" :playing="player.isPlaying && !holding" />
      <view class="wr-mute" @tap.stop="toggleMute" :accessibility-element="true" :accessibility-label="iconLabel(muted ? 'volumeOff' : 'volume')"><Icon :name="muted ? 'volumeOff' : 'volume'" :size="20" color="#ffffff" /></view>
    </view>
  </view>
</template>

<style>
.wr-mem {
  margin-top: 18px;
}
.wr-mem-t {
  margin-bottom: 6px;
}
@keyframes wr-float-a {
  0% { transform: translate(-30%, -20%) scale(1); }
  50% { transform: translate(25%, 30%) scale(1.3); }
  100% { transform: translate(-30%, -20%) scale(1); }
}
@keyframes wr-float-b {
  0% { transform: translate(20%, 10%) scale(1.2); }
  50% { transform: translate(-25%, -20%) scale(0.9); }
  100% { transform: translate(20%, 10%) scale(1.2); }
}
@keyframes wr-drift {
  0% { transform: scale(1.35) translate(0px, 0px); }
  50% { transform: scale(1.55) translate(-18px, 22px); }
  100% { transform: scale(1.35) translate(0px, 0px); }
}
@keyframes wr-spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
@keyframes wr-grow {
  0% { transform: scaleY(0); }
  100% { transform: scaleY(1); }
}
@keyframes wr-fill {
  0% { transform: scaleX(0); }
  100% { transform: scaleX(1); }
}
.wr {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.wr-ambient {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
}
.wr-ambient-img {
  width: 100%;
  height: 100%;
  opacity: 0.75;
  filter: blur(34px);
  animation: wr-drift 22s ease-in-out infinite;
}
.wr-veil {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.wr-blob {
  position: absolute;
  width: 520px;
  height: 520px;
}
.wr-blob--a {
  left: -80px;
  top: -60px;
  animation: wr-float-a 16s ease-in-out infinite;
}
.wr-blob--b {
  right: -160px;
  bottom: -120px;
  animation: wr-float-b 19s ease-in-out infinite;
}
.wr-shape {
  position: absolute;
  right: -35%;
  top: 18%;
}
.wr-bars {
  padding: 0 12px;
}
.wr-bar {
  flex: 1;
  height: 3px;
  margin: 0 2px;
  border-radius: 2px;
  background-color: rgba(255, 255, 255, 0.25);
  overflow: hidden;
}
.wr-bar-fill {
  height: 3px;
  background-color: #ffffff;
}
.wr-head {
  justify-content: space-between;
  padding: 12px 16px 0 20px;
}
.wr-dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-right: 8px;
}
.wr-brand {
  font-size: var(--fs-label-m);
  font-weight: 800;
  letter-spacing: 2.4px;
  color: #ffffff;
}
.wr-close {
  width: 38px;
  height: 38px;
  border-radius: 19px;
  align-items: center;
  justify-content: center;
  background-color: rgba(0, 0, 0, 0.28);
}
.wr-body {
  flex: 1;
  padding: 0 24px;
}
.wr-slide {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.wr-center {
  flex: 1;
  justify-content: center;
}
.wr-top {
  flex: 1;
  padding-top: 28px;
}
.wr-left {
  text-align: left;
}
.wr-kicker {
  font-size: var(--fs-body-s);
  font-weight: 800;
  letter-spacing: 2px;
  color: rgba(255, 255, 255, 0.82);
}
.wr-year {
  margin-top: 4px;
  font-size: 128px;
  line-height: 128px;
  letter-spacing: -4px;
  font-family: 'Deep Display';
}
.wr-huge {
  margin-top: 8px;
  font-size: 92px;
  line-height: 96px;
  letter-spacing: -3px;
  font-family: 'Deep Display';
}
.wr-unit {
  font-size: var(--fs-headline-l);
  color: #ffffff;
  font-family: 'Deep Display';
}
.wr-lead {
  margin-top: 16px;
  font-size: var(--fs-title-l);
  font-weight: 600;
  line-height: 27px;
  color: #ffffff;
}
.wr-note {
  margin-top: 16px;
  font-size: var(--fs-body-l);
  font-weight: 600;
  line-height: 22px;
  color: rgba(255, 255, 255, 0.85);
}
.wr-hint {
  margin-top: 44px;
  font-size: var(--fs-body-m);
  font-weight: 700;
  letter-spacing: 0.4px;
  color: rgba(255, 255, 255, 0.6);
}
.wr-title {
  margin-top: 24px;
  font-size: var(--fs-headline-s);
  line-height: 33px;
  font-weight: 800;
  color: #ffffff;
}
.wr-name {
  margin-top: 20px;
  font-size: var(--fs-display);
  line-height: 50px;
  letter-spacing: -0.5px;
  color: #ffffff;
  font-family: 'Deep Display';
}
/* mesi */
.wr-months {
  margin-top: 28px;
}
.wr-months-bars {
  align-items: flex-end;
  height: 84px;
}
.wr-month {
  flex: 1;
  align-items: center;
  justify-content: flex-end;
  height: 84px;
}
.wr-month-bar {
  width: 14px;
  border-radius: 7px;
  transform-origin: bottom;
  animation: wr-grow 0.7s cubic-bezier(0.32, 0.72, 0, 1) backwards;
}
.wr-month-l {
  margin-top: 6px;
  font-size: var(--fs-label-s);
  font-weight: 800;
  color: rgba(255, 255, 255, 0.6);
}
/* disco */
.wr-disc-wrap {
  margin-top: 24px;
  align-items: center;
}
.wr-disc {
  align-items: center;
  justify-content: center;
  overflow: hidden;
  box-shadow: 0px 24px 60px rgba(0, 0, 0, 0.55);
}
.wr-disc-spin {
  animation: wr-spin 9s linear infinite;
}
.wr-disc-hole {
  position: absolute;
  width: 34px;
  height: 34px;
  border-radius: 17px;
  background-color: rgba(10, 10, 14, 0.92);
  border-width: 6px;
  border-style: solid;
  border-color: rgba(255, 255, 255, 0.3);
}
/* artista */
.wr-photo {
  margin-top: 20px;
  align-items: center;
}
.wr-photo-ring {
  align-items: center;
  justify-content: center;
  border-width: 2px;
  border-style: solid;
}
.wr-ranks {
  margin-top: 16px;
}
.wr-rank {
  height: 32px;
}
.wr-rank-n {
  width: 28px;
  font-size: var(--fs-title-m);
  font-weight: 800;
}
.wr-rank-t {
  flex: 1;
  font-size: var(--fs-title-m);
  font-weight: 700;
  color: #ffffff;
}
.wr-rank-m {
  font-size: var(--fs-body-s);
  font-weight: 700;
  color: rgba(255, 255, 255, 0.6);
}
/* brani */
.wr-crown {
  margin-top: 18px;
  margin-bottom: 8px;
  align-items: flex-start;
}
.wr-crown-text {
  margin-left: 18px;
  min-width: 0;
}
.wr-crown-n {
  font-size: var(--fs-headline-l);
  line-height: 38px;
  font-weight: 800;
}
.wr-crown-t {
  margin-top: 4px;
  font-size: var(--fs-title-l);
  line-height: 26px;
  font-weight: 800;
  color: #ffffff;
}
.wr-crown-s {
  margin-top: 4px;
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: rgba(255, 255, 255, 0.78);
}
.wr-crown-p {
  margin-top: 6px;
  font-size: var(--fs-body-s);
  font-weight: 700;
  color: rgba(255, 255, 255, 0.6);
}
.wr-song {
  margin-top: 12px;
}
.wr-song-n {
  width: 30px;
  font-size: var(--fs-title-l);
  color: #ffffff;
  font-family: 'Deep Display';
}
.wr-song-text {
  margin-left: 14px;
  min-width: 0;
}
.wr-song-t {
  font-size: var(--fs-title-m);
  font-weight: 800;
  color: #ffffff;
}
.wr-song-s {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  color: rgba(255, 255, 255, 0.7);
}
/* generi */
.wr-genres {
  margin-top: 26px;
}
.wr-g {
  margin-bottom: 16px;
}
.wr-g-head {
  justify-content: space-between;
}
.wr-g-name {
  font-size: var(--fs-title-m);
  font-weight: 700;
  color: #ffffff;
}
.wr-g-pct {
  font-size: var(--fs-body-l);
  font-weight: 800;
  color: #ffffff;
}
.wr-g-track {
  margin-top: 8px;
  height: 12px;
  border-radius: 6px;
  background-color: rgba(255, 255, 255, 0.16);
  overflow: hidden;
}
.wr-g-fill {
  height: 12px;
  border-radius: 6px;
  transform-origin: left;
  animation: wr-fill 0.9s cubic-bezier(0.32, 0.72, 0, 1) backwards;
}
/* loop */
.wr-loop {
  margin-top: 20px;
}
.wr-loop-text {
  margin-left: 16px;
  min-width: 0;
}
/* scoperte */
.wr-chips {
  margin-top: 22px;
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
}
.wr-chip {
  height: 36px;
  padding: 0 14px;
  margin: 0 8px 8px 0;
  border-radius: 18px;
  border-width: 1.5px;
  border-style: solid;
  justify-content: center;
  background-color: rgba(0, 0, 0, 0.18);
}
.wr-chip-t {
  font-size: var(--fs-body-l);
  font-weight: 700;
  color: #ffffff;
}
/* persona */
.wr-persona-shape {
  margin-top: 20px;
}
.wr-clock {
  margin-top: 26px;
  height: 60px;
  align-items: flex-end;
  justify-content: space-between;
}
.wr-clock-bar {
  width: 8px;
  border-radius: 4px;
}
.wr-clock-l {
  margin-top: 6px;
  justify-content: space-between;
}
.wr-clock-t {
  font-size: var(--fs-label-s);
  font-weight: 800;
  color: rgba(255, 255, 255, 0.55);
}
/* card finale */
.wr-sum {
  flex: 1;
  justify-content: center;
}
.wr-card {
  padding: 22px;
  border-radius: var(--shape-sheet);
  border-width: 1px;
  border-style: solid;
  box-shadow: 0px 30px 70px rgba(0, 0, 0, 0.5);
}
.wr-card-top {
  justify-content: space-between;
}
.wr-card-brand {
  font-size: var(--fs-label-m);
  font-weight: 800;
  letter-spacing: 2.4px;
  color: #ffffff;
}
.wr-card-year {
  font-size: var(--fs-title-l);
  font-weight: 800;
}
.wr-card-hero {
  margin-top: 18px;
}
.wr-card-main {
  margin-left: 16px;
  min-width: 0;
}
.wr-card-artist {
  margin-top: 4px;
  font-size: var(--fs-headline-s);
  line-height: 28px;
  font-weight: 800;
  color: #ffffff;
}
.wr-card-k {
  font-size: var(--fs-label-s);
  font-weight: 800;
  letter-spacing: 1.4px;
  color: rgba(255, 255, 255, 0.6);
  margin-bottom: 4px;
}
.wr-card-cols {
  margin-top: 20px;
  align-items: flex-start;
}
.wr-card-li {
  margin-top: 3px;
  font-size: var(--fs-body-m);
  font-weight: 700;
  color: #ffffff;
  padding-right: 10px;
}
.wr-card-stats {
  margin-top: 18px;
  padding-top: 14px;
  border-top-width: 1px;
  border-top-style: solid;
  border-top-color: rgba(255, 255, 255, 0.14);
  align-items: flex-start;
}
.wr-card-big {
  font-size: var(--fs-headline-l);
  line-height: 38px;
  font-family: 'Deep Display';
}
.wr-card-v {
  font-size: var(--fs-title-m);
  font-weight: 800;
  color: #ffffff;
}
.wr-card-v--sm {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  font-weight: 700;
  color: rgba(255, 255, 255, 0.7);
}
.wr-actions {
  justify-content: center;
  margin-top: 20px;
}
.wr-round {
  width: 48px;
  height: 48px;
  border-radius: 24px;
  margin-left: 10px;
  align-items: center;
  justify-content: center;
  background-color: rgba(255, 255, 255, 0.14);
}
.wr-pill {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  height: 48px;
  padding: 0 24px;
  margin-top: 20px;
  border-radius: 24px;
  align-self: flex-start;
}
.wr-pill--main {
  margin-top: 0;
  align-self: auto;
}
.wr-pill-text {
  margin-left: 8px;
  font-size: var(--fs-body-l);
  font-weight: 800;
}
/* in sottofondo */
.wr-now {
  margin-left: 16px;
  margin-right: 16px;
  margin-top: 10px;
  padding: 8px 8px 8px 8px;
  border-radius: var(--shape-sheet);
  background-color: rgba(0, 0, 0, 0.32);
  border-width: 1px;
  border-style: solid;
  border-color: rgba(255, 255, 255, 0.1);
}
.wr-vinyl {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
  animation: wr-spin 4s linear infinite;
}
.wr-vinyl--still {
  animation-play-state: paused;
}
.wr-vinyl-hole {
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 4px;
  background-color: rgba(10, 10, 14, 0.9);
}
.wr-now-text {
  margin: 0 10px 0 12px;
  min-width: 0;
}
.wr-now-k {
  font-size: var(--fs-label-s);
  font-weight: 800;
  letter-spacing: 1.6px;
  color: rgba(255, 255, 255, 0.6);
}
.wr-now-t {
  margin-top: 1px;
  font-size: var(--fs-body-s);
  font-weight: 700;
  color: #ffffff;
}
.wr-mute {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  margin-left: 8px;
  align-items: center;
  justify-content: center;
  background-color: rgba(255, 255, 255, 0.12);
}
</style>
