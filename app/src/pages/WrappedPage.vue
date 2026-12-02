<script setup lang="ts">
import { ink, status } from '../utils/tokens'
import { computed, onMounted, ref } from 'vue-lynx'
import { useRouter } from 'vue-router'

import type { ArtistDetail } from '../../../shared/music'
import { useUiStore } from '../stores/ui'
import { shareCard } from '../services/share'
import { api } from '../api/client'
import Artwork from '../components/Artwork.vue'
import Icon from '../components/Icon.vue'
import { useResource } from '../composables/useResource'
import { safeAreaBottom, safeAreaTop, screenWidth } from '../config'
import { usePlayerStore, playContext } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useStatsStore } from '../stores/stats'
import { mix, rgba } from '../utils/color'
import { artistNames, nPlays } from '../utils/format'

defineOptions({ name: 'WrappedPage' })

/**
 * Riepilogo annuale a "storie": si avanza toccando a destra, si torna
 * toccando a sinistra. L'ultima scheda si condivide come immagine.
 */
const router = useRouter()
const stats = useStatsStore()
const player = usePlayerStore()
const prefs = usePrefsStore()
const top = safeAreaTop()
const bottom = safeAreaBottom()
const W = screenWidth()

const year = new Date().getFullYear()
const ui = useUiStore()
const sum = computed(() => stats.summary('year'))
const tracks = computed(() => stats.topTracks('year', 5))
const artists = computed(() => stats.topArtists('year', 5))
const genres = computed(() => stats.genreBreakdown('year'))
onMounted(() => stats.ensureGenres(stats.topArtists('year', 25)))

const topArtistId = computed(() => artists.value[0]?.artist.id)
const artistInfo = useResource<ArtistDetail>(
  () => (topArtistId.value ? `artist:${topArtistId.value}` : null),
  () => api.artist(topArtistId.value!),
  { staleMs: 24 * 3600_000 },
)
const artistPhoto = computed(() => artistInfo.data.value?.artwork ?? artists.value[0]?.artwork)

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const bestMonth = computed(() => {
  const per = new Array(12).fill(0)
  for (const p of stats.plays) {
    const d = new Date(p.at)
    if (d.getFullYear() === year) per[d.getMonth()] += p.ms / 60000
  }
  const m = per.indexOf(Math.max(...per))
  return per[m] > 0 ? { name: MONTHS[m], minutes: Math.round(per[m]) } : null
})
/** che tipo di ascoltatore sei, dall'ora in cui ascolti di più */
const persona = computed(() => {
  const h = stats.hourly('year')
  const peak = h.reduce((a, b) => (b.minutes > a.minutes ? b : a), h[0])
  const hr = peak?.hour ?? 12
  if (hr >= 22 || hr < 4) return { title: 'Animale notturno', text: `Il tuo picco è alle ${hr}:00. La musica migliore arriva col buio.` }
  if (hr < 9) return { title: 'Mattiniero', text: `Il tuo picco è alle ${hr}:00: la giornata parte con la colonna sonora giusta.` }
  if (hr < 14) return { title: 'Energia di mezzogiorno', text: `Il tuo picco è alle ${hr}:00: musica per lavorare e muoversi.` }
  if (hr < 19) return { title: 'Pomeriggio in cuffia', text: `Il tuo picco è alle ${hr}:00: il momento in cui ti godi i tuoi brani.` }
  return { title: 'Serata in musica', text: `Il tuo picco è alle ${hr}:00: è lì che premi play.` }
})

const minutes = computed(() => Math.round(sum.value.minutes))
const fmt = (n: number) => n.toLocaleString?.('it-IT') ?? String(n)
const big = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/* ------------------------------------------------------------- storie */
const SLIDES = ['intro', 'minutes', 'artist', 'songs', 'genre', 'persona', 'summary'] as const
type Slide = (typeof SLIDES)[number]
const slides = computed<Slide[]>(() =>
  SLIDES.filter((s) => {
    if (s === 'genre') return !!genres.value.items.length
    if (s === 'artist') return !!artists.value.length
    if (s === 'songs') return !!tracks.value.length
    return true
  }),
)
const i = ref(0)
const slide = computed(() => slides.value[i.value])
function tap(e: { detail?: { x?: number }; touches?: Array<{ x: number }> }) {
  const x = e.detail?.x ?? e.touches?.[0]?.x ?? W
  if (x < W * 0.3) i.value = Math.max(0, i.value - 1)
  else if (i.value < slides.value.length - 1) i.value++
}

/** sfondo animato per ogni scheda, a partire dall'accento */
const PALETTES: Record<Slide, [string, string]> = {
  intro: ['#fa2d48', '#7f5af0'],
  minutes: ['#ff7a18', '#fa2d48'],
  artist: ['#06b6d4', '#5b5bf0'],
  songs: [status.success, '#2f80ed'],
  genre: ['#e8a400', '#e11d74'],
  persona: ['#5b5bf0', ink.onLight],
  summary: ['#fa2d48', '#ff7a18'],
}
const bg = computed(() => {
  const [a, b] = slide.value === 'intro' || slide.value === 'summary' ? [prefs.accent.colors[0], PALETTES[slide.value][1]] : PALETTES[slide.value]
  return {
    backgroundImage: `linear-gradient(160deg, ${mix(a, '#000000', 0.15)} 0%, ${mix(b, '#000000', 0.35)} 55%, ${mix(b, '#000000', 0.82)} 100%)`,
  }
})
const blobA = computed(() => ({ backgroundImage: `radial-gradient(circle, ${rgba(ink.primary, 0.22)} 0%, ${rgba(ink.primary, 0)} 65%)` }))

/** Riepilogo come card disegnata dall'app (non più uno screenshot dello schermo). */
function share() {
  const top1 = artists.value[0]
  const lines = [
    `${big(minutes.value)} minuti di musica`,
    top1 ? `Artista dell'anno: ${top1.artist.name}` : '',
    tracks.value[0] ? `Brano più ascoltato: ${tracks.value[0].track.title}` : '',
    persona.value.title,
  ].filter(Boolean)
  const ok = shareCard(
    { kind: 'recap', id: String(year), title: `Il mio ${year} su Deep`, artwork: artistPhoto.value, lines },
    { bg: prefs.accent.colors[0], deep: '#0b0b10', accent: prefs.accent.colors[0] },
  )
  if (!ok) ui.showToast('Condivisione non disponibile qui')
}
function playTop() {
  player.playQueue(stats.topTracks('year', 50).map((r) => r.track), 0, { context: playContext('stats', `Le tue top del ${year}`), shuffle: false })
}
</script>

<template>
  <view class="wr" :style="bg">
    <view class="wr-blob" :style="blobA" />

    <!-- avanzamento -->
    <view class="row wr-bars" :style="{ marginTop: `${top + 8}px` }">
      <view v-for="(s, k) in slides" :key="s" class="wr-bar">
        <view class="wr-bar-fill" :style="{ width: k <= i ? '100%' : '0%' }" />
      </view>
    </view>
    <view class="row wr-head">
      <text class="wr-brand">DEEP · {{ year }}</text>
      <view class="wr-close" @tap="router.back()"><Icon name="close" :size="20" /></view>
    </view>

    <view :key="slide" class="wr-body anim-rise" @tap="tap">
      <!-- intro -->
      <view v-if="slide === 'intro'" class="wr-center">
        <text class="wr-kicker">IL TUO ANNO IN MUSICA</text>
        <text class="wr-huge">{{ year }}</text>
        <text class="wr-sub">{{ sum.plays ? `${big(sum.plays)} ascolti, ${big(sum.artists)} artisti, una sola colonna sonora: la tua.` : 'Ascolta un po\' di musica: il riepilogo si riempie da solo.' }}</text>
        <text class="wr-hint">Tocca per continuare</text>
      </view>

      <!-- minuti -->
      <view v-else-if="slide === 'minutes'" class="wr-center">
        <text class="wr-kicker">QUEST'ANNO HAI ASCOLTATO</text>
        <text class="wr-huge">{{ big(minutes) }}</text>
        <text class="wr-unit">minuti</text>
        <text class="wr-sub">Sono {{ (minutes / 60).toFixed(0) }} ore, cioè {{ (minutes / 1440).toFixed(1) }} giorni di musica.{{ bestMonth ? ` Il mese più intenso: ${bestMonth.name}.` : '' }}</text>
      </view>

      <!-- artista -->
      <view v-else-if="slide === 'artist'" class="wr-center">
        <text class="wr-kicker">IL TUO ARTISTA DELL'ANNO</text>
        <view class="wr-photo">
          <Artwork :src="artistPhoto" :size="Math.round(W * 0.62)" :seed="artists[0].artist.name" round shadow />
        </view>
        <text class="wr-name" text-maxline="1">{{ artists[0].artist.name }}</text>
        <text class="wr-sub">{{ big(Math.round(artists[0].minutes)) }} minuti · {{ nPlays(artists[0].plays) }}</text>
        <view class="wr-list">
          <view v-for="(a, k) in artists.slice(1)" :key="a.artist.name" class="row wr-li">
            <text class="wr-li-n">{{ k + 2 }}</text>
            <text class="wr-li-t" text-maxline="1">{{ a.artist.name }}</text>
          </view>
        </view>
      </view>

      <!-- brani -->
      <view v-else-if="slide === 'songs'" class="wr-top">
        <text class="wr-kicker">LE TUE CANZONI DELL'ANNO</text>
        <view v-for="(t, k) in tracks" :key="t.track.id" class="row wr-song">
          <text class="wr-song-n">{{ k + 1 }}</text>
          <Artwork :src="t.track.artwork" :size="k === 0 ? 84 : 58" :seed="t.track.id" :radius="10" shadow />
          <view class="fill wr-song-text">
            <text class="wr-song-t" :class="{ 'wr-song-t--big': k === 0 }" text-maxline="1">{{ t.track.title }}</text>
            <text class="wr-song-s" text-maxline="1">{{ artistNames(t.track.artists, '') }} · {{ nPlays(t.plays) }}</text>
          </view>
        </view>
        <view class="wr-pill" @tap.stop="playTop">
          <Icon name="play" :size="16" color="#0b0b10" />
          <text class="wr-pill-text">Ascolta le tue top del {{ year }}</text>
        </view>
      </view>

      <!-- genere -->
      <view v-else-if="slide === 'genre'" class="wr-top">
        <text class="wr-kicker">IL TUO GENERE</text>
        <text class="wr-name wr-name--left">{{ genres.items[0].genre }}</text>
        <text class="wr-sub wr-sub--left">{{ Math.round(genres.items[0].pct) }}% del tuo ascolto</text>
        <view class="wr-genres">
          <view v-for="g in genres.items.slice(0, 5)" :key="g.genre" class="wr-g">
            <view class="row wr-g-head">
              <text class="wr-g-name">{{ g.genre }}</text>
              <text class="wr-g-pct">{{ Math.round(g.pct) }}%</text>
            </view>
            <view class="wr-g-track"><view class="wr-g-fill" :style="{ width: `${Math.max(4, g.pct)}%` }" /></view>
          </view>
        </view>
      </view>

      <!-- persona -->
      <view v-else-if="slide === 'persona'" class="wr-center">
        <text class="wr-kicker">CHE ASCOLTATORE SEI</text>
        <text class="wr-name">{{ persona.title }}</text>
        <text class="wr-sub">{{ persona.text }}</text>
        <text class="wr-sub">Serie record: {{ stats.bestStreak() }} giorni di fila con la musica.</text>
      </view>

      <!-- riepilogo condivisibile -->
      <view v-else class="wr-card">
        <text class="wr-card-title">Il mio {{ year }} su Deep</text>
        <view class="row wr-card-row">
          <Artwork :src="artistPhoto ?? tracks[0]?.track.artwork" :size="112" :seed="'wr'" :radius="16" shadow />
          <view class="fill wr-card-main">
            <text class="wr-card-k">MINUTI</text>
            <text class="wr-card-big">{{ big(minutes) }}</text>
            <text class="wr-card-k">GENERE</text>
            <text class="wr-card-v" text-maxline="1">{{ genres.items[0]?.genre ?? '—' }}</text>
          </view>
        </view>
        <view class="row wr-card-cols">
          <view class="fill">
            <text class="wr-card-k">ARTISTI</text>
            <text v-for="(a, k) in artists.slice(0, 5)" :key="a.artist.name" class="wr-card-li" text-maxline="1">{{ k + 1 }}. {{ a.artist.name }}</text>
          </view>
          <view class="fill">
            <text class="wr-card-k">BRANI</text>
            <text v-for="(t, k) in tracks.slice(0, 5)" :key="t.track.id" class="wr-card-li" text-maxline="1">{{ k + 1 }}. {{ t.track.title }}</text>
          </view>
        </view>
      </view>
    </view>

    <view v-if="slide === 'summary'" class="row wr-actions" :style="{ paddingBottom: `${bottom + 18}px` }">
      <view class="wr-pill wr-pill--main" @tap="share">
        <Icon name="share" :size="17" color="#0b0b10" />
        <text class="wr-pill-text">Condividi</text>
      </view>
      <view class="wr-pill wr-pill--ghost" @tap="i = 0">
        <text class="wr-pill-text wr-pill-text--light">Rivedi</text>
      </view>
    </view>
  </view>
</template>

<style>
@keyframes wr-float {
  0% { transform: translate(-20%, -10%) scale(1); }
  50% { transform: translate(20%, 25%) scale(1.25); }
  100% { transform: translate(-20%, -10%) scale(1); }
}
.wr {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
}
.wr-blob {
  position: absolute;
  left: 0;
  top: 0;
  width: 520px;
  height: 520px;
  animation: wr-float 14s ease-in-out infinite;
}
.wr-bars {
  padding: 0 12px;
}
.wr-bar {
  flex: 1;
  height: 3px;
  margin: 0 2px;
  border-radius: 2px;
  background-color: var(--label-4);
  overflow: hidden;
}
.wr-bar-fill {
  height: 3px;
  background-color: var(--label);
  transition: width 0.3s ease;
}
.wr-head {
  justify-content: space-between;
  padding: 12px 16px 0 20px;
}
.wr-brand {
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 2px;
  color: var(--label);
}
.wr-close {
  width: 38px;
  height: 38px;
  border-radius: 19px;
  align-items: center;
  justify-content: center;
  background-color: rgba(0, 0, 0, 0.25);
}
.wr-body {
  flex: 1;
  padding: 0 24px;
}
.wr-center {
  flex: 1;
  justify-content: center;
}
.wr-top {
  flex: 1;
  padding-top: 40px;
}
.wr-kicker {
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 1.6px;
  color: var(--label);
}
.wr-huge {
  margin-top: 8px;
  font-size: 96px;
  font-weight: normal;
  letter-spacing: -2px;
  color: var(--label);
  font-family: 'Deep Display';
}
.wr-unit {
  margin-top: -8px;
  font-size: 34px;
  font-weight: normal;
  color: var(--label);
  font-family: 'Deep Display';
}
.wr-sub {
  margin-top: 16px;
  font-size: 20px;
  font-weight: 600;
  line-height: 26px;
  color: var(--label);
}
.wr-sub--left,
.wr-name--left {
  text-align: left;
}
.wr-hint {
  margin-top: 40px;
  font-size: 15px;
  color: var(--label-2);
}
.wr-photo {
  margin-top: 20px;
  align-items: center;
}
.wr-name {
  margin-top: 20px;
  font-size: 42px;
  font-weight: normal;
  letter-spacing: -0.3px;
  color: var(--label);
  font-family: 'Deep Display';
}
.wr-list {
  margin-top: 16px;
}
.wr-li {
  height: 30px;
}
.wr-li-n {
  width: 26px;
  font-size: 17px;
  font-weight: 800;
  color: var(--label-2);
}
.wr-li-t {
  flex: 1;
  font-size: 17px;
  font-weight: 700;
  color: var(--label);
}
.wr-song {
  margin-top: 16px;
}
.wr-song-n {
  width: 28px;
  font-size: 24px;
  font-weight: normal;
  color: var(--label);
  font-family: 'Deep Display';
}
.wr-song-text {
  margin-left: 16px;
  min-width: 0;
}
.wr-song-t {
  font-size: 17px;
  font-weight: 800;
  color: var(--label);
}
.wr-song-t--big {
  font-size: 24px;
}
.wr-song-s {
  margin-top: 2px;
  font-size: 15px;
  color: var(--label-2);
}
.wr-genres {
  margin-top: 24px;
}
.wr-g {
  margin-bottom: 16px;
}
.wr-g-head {
  justify-content: space-between;
}
.wr-g-name {
  font-size: 17px;
  font-weight: 700;
  color: var(--label);
}
.wr-g-pct {
  font-size: 15px;
  font-weight: 700;
  color: var(--label);
}
.wr-g-track {
  margin-top: 8px;
  height: 12px;
  border-radius: 6px;
  background-color: var(--label-4);
  overflow: hidden;
}
.wr-g-fill {
  height: 12px;
  border-radius: 6px;
  background-color: var(--label);
}
.wr-card {
  margin-top: 32px;
  padding: 24px;
  border-radius: 28px;
  background-color: rgba(0, 0, 0, 0.28);
  background-image: linear-gradient(160deg, var(--label-4) 0%, var(--surface-1) 60%);
  border-width: 1px;
  border-style: solid;
  border-color: var(--label-4);
}
.wr-card-title {
  font-size: 22px;
  font-weight: 700;
  color: var(--label);
}
.wr-card-row {
  margin-top: 20px;
  align-items: flex-start;
}
.wr-card-main {
  margin-left: 16px;
}
.wr-card-k {
  margin-top: 2px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1.3px;
  color: var(--label-2);
}
.wr-card-big {
  font-size: 34px;
  font-weight: normal;
  color: var(--label);
  margin-bottom: 8px;
  font-family: 'Deep Display';
}
.wr-card-v {
  font-size: 17px;
  font-weight: 800;
  color: var(--label);
}
.wr-card-cols {
  margin-top: 20px;
  align-items: flex-start;
}
.wr-card-li {
  margin-top: 4px;
  font-size: 15px;
  font-weight: 600;
  color: var(--label);
  padding-right: 8px;
}
.wr-actions {
  justify-content: center;
  padding-top: 12px;
}
.wr-pill {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  height: 48px;
  padding: 0 24px;
  margin-top: 24px;
  border-radius: 24px;
  background-color: var(--label);
  align-self: flex-start;
}
.wr-pill--main {
  margin: 0 8px;
}
.wr-pill--ghost {
  margin: 0 8px;
  background-color: var(--label-4);
}
.wr-pill-text {
  margin-left: 8px;
  font-size: 15px;
  font-weight: 800;
  color: var(--on-light);
}
.wr-pill-text--light {
  margin-left: 0;
  color: var(--label);
}
</style>
