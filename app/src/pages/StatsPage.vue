<script setup lang="ts">
/** «1 giorno» / «3 giorni» */
const days = (n: number) => (n === 1 ? '1 giorno' : `${n} giorni`)
import { ink } from '../utils/tokens'
import { artistNames, nPlays } from '../utils/format'
import { computed, ref, watch } from 'vue-lynx'
import { useRouter } from 'vue-router'

import type { ArtistDetail } from '../../../shared/music'
import { api } from '../api/client'
import Artwork from '../components/Artwork.vue'
import BarChart from '../components/BarChart.vue'
import CoverWall from '../components/CoverWall.vue'
import Icon from '../components/Icon.vue'
import LargeHeader from '../components/LargeHeader.vue'
import Segmented from '../components/Segmented.vue'
import SectionHeader from '../components/SectionHeader.vue'
import StateView from '../components/StateView.vue'
import TrackRow from '../components/TrackRow.vue'
import { useNav } from '../composables/useNav'
import { useResource } from '../composables/useResource'
import { useCountUp } from '../composables/useCountUp'
import { screenWidth } from '../config'
import { usePlayerStore, playContext } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useStatsStore, type StatsRange } from '../stores/stats'
import { mix, rgba } from '../utils/color'
import { surfaceFrom } from '../utils/surface'
import M3Button from '../components/m3/M3Button.vue'
import { shareCard } from '../services/share'
import { useUiStore } from '../stores/ui'

defineOptions({ name: 'StatsPage' })

const stats = useStatsStore()
const prefs = usePrefsStore()
const player = usePlayerStore()
const nav = useNav()
const router = useRouter()

const range = ref<StatsRange>('30d')
const RANGES: Array<{ key: StatsRange; label: string }> = [
  { key: '7d', label: '7 giorni' },
  { key: '30d', label: '30 giorni' },
  { key: 'year', label: 'Anno' },
  { key: 'all', label: 'Sempre' },
]
const PERIOD = { '7d': 'ai 7 giorni precedenti', '30d': 'ai 30 giorni precedenti', year: "all'anno scorso", all: '' }

/* ------------------------------------------------------------ formattazione */
const dec = (n: number, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',').replace(/,0+$/, '')
const big = (n: number) => (n >= 10000 ? `${dec(n / 1000, 1)}K` : String(Math.round(n)))
function duration(min: number): { value: string; unit: string } {
  if (min < 60) return { value: String(Math.round(min)), unit: Math.round(min) === 1 ? 'minuto' : 'minuti' }
  const h = min / 60
  return { value: h >= 100 ? String(Math.round(h)) : dec(h), unit: 'ore' }
}
const durText = (min: number) => {
  const d = duration(min)
  return `${d.value} ${d.unit === 'minuti' || d.unit === 'minuto' ? 'min' : 'h'}`
}

/* ------------------------------------------------------------------- dati */
// I metodi dello store leggono `plays`/`genres`: questi computed si aggiornano da soli.
const summary = computed(() => stats.summary(range.value))
/** il totale conta fino al valore a ogni apertura e cambio di periodo */
const countedMinutes = useCountUp(() => summary.value.minutes)
const time = computed(() => duration(Math.round(countedMinutes.value)))
const artists = computed(() => stats.topArtists(range.value, 25))
const tracks = computed(() => stats.topTracks(range.value, 10))
/** copertine dei brani dell'anno per l'invito al riepilogo */
const recapCovers = computed(() => stats.topTracks('year', 24).map((r) => r.track.artwork).filter((a): a is string => !!a))
const recapVeil = computed(() => {
  const c = prefs.accent.colors[0]
  return { backgroundImage: `linear-gradient(200deg, ${rgba(c, 0.25)} 0%, ${rgba('#08080c', 0.72)} 45%, ${rgba('#08080c', 0.96)} 100%)` }
})
const albums = computed(() => stats.topAlbums(range.value, 10))
const genres = computed(() => stats.genreBreakdown(range.value))
const hours = computed(() => stats.hourly(range.value))
const week = computed(() => stats.weekdays(range.value))
const discoveries = computed(() => stats.discoveries(range.value))
const loop = computed(() => stats.loopTrack(range.value))
const allTime = computed(() => stats.summary('all'))

watch(artists, (list) => stats.ensureGenres(list), { immediate: true })

const trend = computed(() => {
  if (range.value === '7d') return { data: stats.daily(7).map((d) => ({ label: d.label, value: d.minutes })), every: 1, title: 'Ultimi 7 giorni' }
  if (range.value === '30d') return { data: stats.daily(30).map((d) => ({ label: d.label, value: d.minutes })), every: 5, title: 'Ultimi 30 giorni' }
  return { data: stats.monthly().map((d) => ({ label: d.label, value: d.minutes })), every: 1, title: 'Ultimi 12 mesi' }
})

const peakHour = computed(() => {
  const h = [...hours.value].sort((a, b) => b.minutes - a.minutes)[0]
  return h?.minutes ? `${String(h.hour).padStart(2, '0')}:00–${String((h.hour + 1) % 24).padStart(2, '0')}:00` : null
})
const favDay = computed(() => {
  const d = [...week.value].sort((a, b) => b.minutes - a.minutes)[0]
  return d?.minutes ? d.label : null
})

/* --------------------------------------------------------- artista del periodo */
const topArtist = computed(() => artists.value[0])
const artistDetail = useResource<ArtistDetail>(
  () => (topArtist.value?.artist.id ? `artist:${topArtist.value.artist.id}` : null),
  (k) => api.artist(k.slice('artist:'.length)),
  { staleMs: 60 * 60_000 },
)
const spotW = screenWidth() - 40
const spotSurface = computed(() => {
  const p = artistDetail.data.value?.palette
  return p ? surfaceFrom(p, 'adaptive', prefs.state.gradientIntensity, undefined, prefs.state.colorStyle) : null
})
const spotFade = computed(() => {
  const bg = spotSurface.value?.bg ?? '#141418'
  return { backgroundImage: `linear-gradient(180deg, ${rgba(bg, 0)} 0%, ${rgba(bg, 0)} 35%, ${rgba(bg, 0.85)} 75%, ${bg} 100%)` }
})
const share = (min: number) => (summary.value.minutes ? Math.round((min / summary.value.minutes) * 100) : 0)

/* ---------------------------------------------------------------- generi */
// palette categoriale validata per il fondo scuro (ordine fisso); "Altro" è neutro
const GENRE_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181']
/** il colore segue il genere (ordine "di sempre"), non la posizione nel periodo */
const genreColor = computed(() => {
  const order = stats.genreBreakdown('all').items.map((g) => g.genre).filter((g) => g !== 'Altro')
  return (g: string) => (g === 'Altro' ? '#5f5e5a' : GENRE_COLORS[order.indexOf(g)] ?? '#8a8984')
})
const genresPending = computed(() => artists.value.some((a) => !(a.artist.name in stats.genres)))

/* ------------------------------------------------------------------ stile */
const accent = computed(() => prefs.accent.colors[0])
/** card opaca nei neri dello sfondo (nessun colore primario) */
const hero = computed(() => ({ backgroundColor: prefs.scheme.surfaceContainerHigh }))
const firstDate = computed(() => {
  const t = stats.plays[0]?.at
  if (!t) return ''
  const d = new Date(t)
  const M = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
  return `${d.getDate()} ${M[d.getMonth()]} ${d.getFullYear()}`
})

/* ------------------------------------------------------- la tua settimana */
const ui = useUiStore()
const weekRecap = computed(() => stats.week())
const weekTime = computed(() => duration(Math.round(weekRecap.value.minutes)))
const weekLines = computed(() => {
  const w = weekRecap.value
  return [
    w.topArtist ? { k: 'Artista', v: w.topArtist.name, art: w.topArtistArt } : null,
    w.topTrack ? { k: 'Brano', v: `${w.topTrack.title} · ${artistNames(w.topTrack.artists, '')}`, art: w.topTrack.artwork } : null,
    w.bestDay ? { k: 'Giorno con più musica', v: w.bestDay } : null,
    w.newArtists ? { k: 'Scoperte', v: w.newArtists === 1 ? '1 artista nuovo' : `${w.newArtists} artisti nuovi` } : null,
  ].filter(Boolean) as { k: string; v: string; art?: string; round?: boolean }[]
})
const weekCard = computed(() => {
  const [a, b] = prefs.accent.colors
  return { backgroundImage: `linear-gradient(135deg, ${rgba(a, 0.38)} 0%, ${rgba(b ?? a, 0.14)} 55%, ${rgba(b ?? a, 0.06)} 100%)`, backgroundColor: prefs.scheme.surfaceContainerHigh }
})
function shareWeek() {
  const w = weekRecap.value
  const t = weekTime.value
  const ok = shareCard(
    {
      kind: 'week',
      id: 'week',
      title: `${t.value} ${t.unit} di musica`,
      subtitle: undefined,
      artwork: w.topArtistArt ?? w.covers[0],
      lines: weekLines.value.map((l) => `${l.k}: ${l.v}`),
    },
    { bg: mix(accent.value, '#000000', 0.55), deep: mix(accent.value, '#000000', 0.85), accent: accent.value },
  )
  if (!ok) ui.showToast('Condivisione non disponibile qui')
}

/* -------------------------------------------------------------- traguardi */
const badgeList = computed(() => {
  const list = stats.badges()
  // prima quelli raggiunti, poi i più vicini
  return [...list].sort((a, b) => Number(b.progress >= 1) - Number(a.progress >= 1) || b.progress - a.progress)
})
const badgesDone = computed(() => badgeList.value.filter((b) => b.progress >= 1).length)

function playTop() {
  const list = tracks.value.map((r) => r.track)
  if (list.length) player.playQueue(list, 0, { context: playContext('stats', 'I tuoi più ascoltati') })
}
</script>

<template>
  <scroll-view class="page-scroll" scroll-orientation="vertical">
    <view>
      <LargeHeader title="Statistiche" />

      <view class="st-range">
        <Segmented v-model="range" :options="RANGES" />
      </view>

      <StateView
        v-if="!stats.plays.length"
        kind="empty"
        icon="stats"
        title="Ancora nessun ascolto"
        message="Le statistiche si riempiono mentre ascolti: un brano conta dopo 30 secondi."
        action="Inizia ad ascoltare"
        @action="router.push('/home')"
      />

      <template v-else>
        <!-- riepilogo annuale -->
        <view v-if="prefs.recapAvailable" class="st-wrapped" @tap="router.push('/wrapped')">
          <CoverWall :covers="recapCovers" />
          <view class="st-wrapped-veil" :style="recapVeil" />
          <view class="st-wrapped-body">
            <view class="row">
              <view class="st-wrapped-dot" :style="{ backgroundColor: prefs.accent.colors[0] }" />
              <text class="st-wrapped-k">Deep Rewind · {{ new Date().getFullYear() }}</text>
            </view>
            <text class="st-wrapped-t">Il tuo anno in musica</text>
            <view class="row st-wrapped-foot">
              <text class="fill st-wrapped-s">Dieci storie, con la colonna sonora dei tuoi brani</text>
              <view class="st-wrapped-go" :style="{ backgroundColor: prefs.accent.colors[0] }"><Icon name="play" :size="20" :color="prefs.onAccent" /></view>
            </view>
          </view>
        </view>

        <!-- la tua settimana -->
        <view v-if="weekRecap.plays" class="st-week" :style="weekCard">
          <view class="row">
            <view class="fill">
              <text class="st-cap">La tua settimana</text>
              <view class="row st-hero-num-row">
                <text class="st-week-num">{{ weekTime.value }}</text>
                <text class="st-hero-unit">{{ weekTime.unit }}</text>
              </view>
              <text v-if="weekRecap.delta != null" class="st-week-delta">{{ Math.round(weekRecap.delta) === 0 ? 'Come la settimana prima' : `${weekRecap.delta > 0 ? '+' : '−'}${Math.abs(Math.round(weekRecap.delta))}% rispetto alla settimana prima` }}</text>
            </view>
          </view>
          <view v-for="l in weekLines" :key="l.k" class="row st-week-line">
            <Artwork v-if="l.art" :src="l.art" :size="44" :seed="l.art" :radius="l.round ? 22 : 10" />
            <view class="fill" :class="{ 'st-week-txt': !!l.art }">
              <text class="st-week-k">{{ l.k }}</text>
              <text class="st-week-v" text-maxline="1">{{ l.v }}</text>
            </view>
          </view>
          <view class="row st-week-foot">
            <M3Button label="Condividi" icon="share" variant="tonal" size="sm" @tap="shareWeek" />
          </view>
        </view>

        <!-- tempo di ascolto -->
        <view class="st-hero" :style="hero">
          <text class="st-cap">Tempo di ascolto</text>
          <view class="row st-hero-num-row">
            <text class="st-hero-num">{{ time.value }}</text>
            <text class="st-hero-unit">{{ time.unit }}</text>
          </view>
          <view v-if="summary.delta != null" class="st-delta">
            <Icon :name="summary.delta >= 0 ? 'arrowUp' : 'arrowDown'" :size="13" :color="ink.primary" />
            <text class="st-delta-text">{{ Math.abs(Math.round(summary.delta)) }}% rispetto {{ PERIOD[range] }}</text>
          </view>
          <view class="st-kpis">
            <view class="st-kpi">
              <text class="st-kpi-num">{{ big(summary.plays) }}</text>
              <text class="st-kpi-label">ascolti</text>
            </view>
            <view class="st-kpi">
              <text class="st-kpi-num">{{ big(summary.tracks) }}</text>
              <text class="st-kpi-label">brani</text>
            </view>
            <view class="st-kpi">
              <text class="st-kpi-num">{{ big(summary.artists) }}</text>
              <text class="st-kpi-label">artisti</text>
            </view>
          </view>
        </view>

        <!-- tessere -->
        <view class="st-tiles">
          <view class="st-tile">
            <text class="st-tile-cap">Giorni attivi</text>
            <view class="row st-tile-frac">
              <text class="st-tile-num">{{ summary.activeDays }}</text>
              <text class="st-tile-of">/ {{ summary.spanDays }}</text>
            </view>
          </view>
          <view class="st-tile">
            <text class="st-tile-cap">Media al giorno</text>
            <text class="st-tile-num">{{ durText(summary.avgPerActiveDay) }}</text>
          </view>
          <view class="st-tile">
            <text class="st-tile-cap">Serie attuale</text>
            <view class="row">
              <Icon name="flame" :size="18" :color="accent" />
              <text class="st-tile-num st-tile-num--icon">{{ days(stats.streak()) }}</text>
            </view>
          </view>
          <view class="st-tile">
            <text class="st-tile-cap">Record</text>
            <text class="st-tile-num">{{ days(stats.bestStreak()) }}</text>
          </view>
        </view>

        <!-- artista del periodo -->
        <view v-if="topArtist" class="section">
          <SectionHeader title="Il tuo artista" />
          <view class="st-spot" :style="{ backgroundColor: spotSurface?.bg ?? '#141418' }" @tap="nav.openArtist(topArtist.artist)">
            <view class="st-spot-art" :style="{ height: `${Math.round(spotW * 0.62)}px` }">
              <image
                v-if="artistDetail.data.value?.artwork ?? topArtist.artwork"
                :src="artistDetail.data.value?.artwork ?? topArtist.artwork"
                mode="aspectFill"
                class="st-spot-img"
                :style="{ width: `${spotW}px`, height: `${Math.round(spotW * 0.62)}px` }"
              />
              <view class="st-spot-fade" :style="spotFade" />
              <view class="st-spot-meta">
                <text class="st-spot-rank">N° 1 DEL PERIODO</text>
                <text class="st-spot-name" text-maxline="1">{{ topArtist.artist.name }}</text>
              </view>
            </view>
            <view class="st-spot-stats">
              <view class="st-spot-stat">
                <text class="st-spot-num">{{ durText(topArtist.minutes) }}</text>
                <text class="st-spot-label">di ascolto</text>
              </view>
              <view class="st-spot-stat">
                <text class="st-spot-num">{{ topArtist.plays }}</text>
                <text class="st-spot-label">{{ topArtist.plays === 1 ? 'ascolto' : 'ascolti' }}</text>
              </view>
              <view class="st-spot-stat">
                <text class="st-spot-num">{{ share(topArtist.minutes) }}%</text>
                <text class="st-spot-label">del totale</text>
              </view>
            </view>
          </view>

          <view v-for="(a, i) in artists.slice(1, 5)" :key="a.artist.id ?? a.artist.name" class="st-rank" @tap="nav.openArtist(a.artist)">
            <text class="st-rank-n">{{ i + 2 }}</text>
            <Artwork :src="a.artwork" :size="44" round :seed="a.artist.name" />
            <view class="st-rank-text">
              <text class="st-rank-name" text-maxline="1">{{ a.artist.name }}</text>
              <view class="st-rank-track">
                <view class="st-rank-fill" :style="{ width: `${Math.max(3, (a.minutes / topArtist.minutes) * 100)}%`, backgroundColor: accent }" />
              </view>
            </view>
            <text class="st-rank-val">{{ durText(a.minutes) }}</text>
          </view>
        </view>

        <!-- brano del periodo -->
        <view v-if="tracks[0]" class="section">
          <SectionHeader title="Il tuo brano" />
          <view class="st-song" @tap="player.playQueue(tracks.map((t) => t.track), 0, { context: playContext('stats', 'I tuoi più ascoltati') })">
            <Artwork :src="tracks[0].track.artwork" :size="96" :seed="tracks[0].track.id" :radius="10" shadow />
            <view class="st-song-text">
              <text class="st-song-title" text-maxline="2">{{ tracks[0].track.title }}</text>
              <text class="st-song-artist" text-maxline="1">{{ tracks[0].track.artists.map((a) => a.name).join(', ') }}</text>
              <text class="st-song-meta">{{ nPlays(tracks[0].plays) }} · {{ durText(tracks[0].minutes) }}</text>
            </view>
            <view class="st-song-play" :style="{ backgroundColor: accent }">
              <Icon name="play" :size="18" :color="prefs.onAccent" />
            </view>
          </view>
        </view>

        <!-- generi -->
        <view class="section">
          <SectionHeader title="Generi" :subtitle="genres.items[0] && genres.items[0].genre !== 'Altro' ? 'Il più ascoltato' : undefined" />
          <view class="st-card">
            <template v-if="genres.items.length">
              <text class="st-genre-top">{{ genres.items[0].genre }}</text>
              <text class="st-genre-sub">{{ Math.round(genres.items[0].pct) }}% del tempo di ascolto classificato</text>
              <view class="st-stack">
                <view
                  v-for="(g, i) in genres.items"
                  :key="g.genre"
                  class="st-stack-seg"
                  :style="{
                    flex: Math.max(g.pct, 1.5),
                    backgroundColor: genreColor(g.genre),
                    marginLeft: i === 0 ? '0px' : '2px',
                  }"
                />
              </view>
              <view v-for="g in genres.items" :key="g.genre + '-l'" class="st-legend">
                <view class="st-legend-dot" :style="{ backgroundColor: genreColor(g.genre) }" />
                <text class="st-legend-name">{{ g.genre }}</text>
                <text class="st-legend-val">{{ Math.round(g.pct) }}%</text>
                <text class="st-legend-min">{{ durText(g.minutes) }}</text>
              </view>
            </template>
            <text v-else-if="genresPending" class="st-muted">Riconosco i generi dei tuoi artisti…</text>
            <text v-else class="st-muted">Nessun genere riconosciuto per questi artisti.</text>
          </view>
        </view>

        <!-- andamento -->
        <view class="section">
          <SectionHeader :title="trend.title" subtitle="Minuti di ascolto" />
          <view class="st-card">
            <BarChart :data="trend.data" :color="accent" :label-every="trend.every" />
          </view>
        </view>

        <!-- quando -->
        <view class="section">
          <SectionHeader title="Quando ascolti" :subtitle="peakHour ? `Ora di punta ${peakHour}` : undefined" />
          <view class="st-card">
            <BarChart
              :data="hours.map((h) => ({ label: String(h.hour), value: h.minutes }))"
              :color="accent"
              :height="100"
              :label-every="6"
            />
            <view class="st-sep" />
            <text class="st-card-cap">{{ favDay ? `Giorno preferito: ${favDay}` : 'Per giorno della settimana' }}</text>
            <BarChart :data="week.map((d) => ({ label: d.short, value: d.minutes }))" :color="accent" :height="90" />
          </view>
        </view>

        <!-- top brani -->
        <view v-if="tracks.length" class="section">
          <SectionHeader title="Brani più ascoltati" action="Riproduci" @action="playTop" />
          <TrackRow
            v-for="(r, i) in tracks"
            :key="r.track.id"
            :track="r.track"
            :meta="`${r.track.artists[0]?.name ?? ''} · ${r.plays} ${r.plays === 1 ? 'ascolto' : 'ascolti'}`"
            @play="player.playQueue(tracks.map((x) => x.track), i, { context: playContext('stats', 'I tuoi più ascoltati') })"
          />
        </view>

        <!-- top album -->
        <view v-if="albums.length" class="section">
          <SectionHeader title="Album più ascoltati" />
          <scroll-view class="h-scroll" scroll-orientation="horizontal">
            <view class="h-scroll-inner">
              <view v-for="al in albums" :key="al.name + al.artist" class="st-album" @tap="al.id && router.push(`/album/${al.id}`)">
                <Artwork :src="al.artwork" :size="132" :seed="al.name" :radius="10" />
                <text class="st-album-name" text-maxline="1">{{ al.name }}</text>
                <text class="st-album-sub" text-maxline="1">{{ al.artist }} · {{ durText(al.minutes) }}</text>
              </view>
            </view>
          </scroll-view>
        </view>

        <!-- traguardi: pagina a parte -->
        <view class="section">
          <view class="row st-badges-link" :style="{ backgroundColor: prefs.scheme.surfaceContainer }" @tap="router.push('/stats/badges')">
            <view class="row st-badges-icons">
              <view v-for="(b, i) in badgeList.slice(0, 3)" :key="b.key" class="st-badge-icon st-badges-ic" :style="{ backgroundColor: b.progress >= 1 ? accent : prefs.scheme.surfaceContainerHighest, marginLeft: i ? '-10px' : '0px' }">
                <Icon :name="b.icon" :size="18" :color="b.progress >= 1 ? prefs.onAccent : ink.secondary" />
              </view>
            </view>
            <view class="fill">
              <text class="st-badges-t">Traguardi</text>
              <text class="st-tile-sub">{{ badgesDone }} su {{ badgeList.length }} raggiunti</text>
            </view>
            <Icon name="chevronRight" :size="20" :color="prefs.scheme.onSurfaceVariant" />
          </view>
        </view>

        <!-- curiosità -->
        <view class="section">
          <SectionHeader title="Curiosità" />
          <view class="st-tiles st-tiles--flush">
            <view class="st-tile">
              <text class="st-tile-cap">Scoperte</text>
              <text class="st-tile-num">{{ range === 'all' ? summary.artists : discoveries.length }}</text>
              <text class="st-tile-sub" text-maxline="2">
                {{ range === 'all' ? 'artisti ascoltati in tutto' : discoveries.length ? discoveries.slice(0, 3).map((a) => a.name).join(', ') : 'nessun artista nuovo' }}
              </text>
            </view>
            <view class="st-tile">
              <text class="st-tile-cap">In loop</text>
              <text class="st-tile-num">{{ loop ? `${loop.plays}×` : '—' }}</text>
              <text class="st-tile-sub" text-maxline="2">{{ loop ? `${loop.track.title} in un giorno` : 'nessun brano ripetuto' }}</text>
            </view>
            <view class="st-tile">
              <text class="st-tile-cap">Da sempre</text>
              <text class="st-tile-num">{{ durText(allTime.minutes) }}</text>
              <text class="st-tile-sub">{{ big(allTime.plays) }} {{ allTime.plays === 1 ? 'ascolto' : 'ascolti' }}</text>
            </view>
            <view class="st-tile">
              <text class="st-tile-cap">Primo ascolto</text>
              <text class="st-tile-num st-tile-num--sm">{{ firstDate }}</text>
              <text class="st-tile-sub">da quando usi Deep</text>
            </view>
          </view>
        </view>
      </template>

      <view class="bottom-spacer" />
    </view>
  </scroll-view>
</template>

<style>
.st-week {
  margin: 20px 20px 0 20px;
  padding: 20px;
  border-radius: var(--shape-sheet);
}
.st-week-num {
  font-size: var(--fs-display);
  font-weight: normal;
  letter-spacing: -1px;
  color: var(--label);
  font-family: 'Deep Display';
}
.st-week-delta {
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--label-2);
}
.st-week-txt {
  margin-left: 12px;
}
.st-week-line {
  margin-top: 12px;
  align-items: center;
}
.st-week-k {
  font-size: var(--fs-label-m);
  font-weight: 500;
  color: var(--label-2);
}
.st-week-v {
  margin-top: 1px;
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--label);
}
.st-week-foot {
  margin-top: 16px;
}
.st-badges-link {
  margin: 0 20px;
  padding: 14px 16px;
  border-radius: var(--shape-card);
  align-items: center;
}
.st-badges-icons {
  margin-right: 14px;
}
.st-badges-ic {
  margin-bottom: 0px;
  border-width: 2px;
  border-style: solid;
  border-color: var(--md-surface-container);
}
.st-badges-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--label);
}
.st-badge-icon {
  width: 40px;
  height: 40px;
  border-radius: var(--shape-m);
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
}
.st-badge--off .st-badge-t {
  color: var(--label-2);
}
.st-badge-t {
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--label);
}
.st-badge-bar {
  height: 4px;
  border-radius: 2px;
  margin-top: 10px;
  background-color: var(--md-surface-container-highest);
  overflow: hidden;
}
.st-badge-fill {
  height: 4px;
  border-radius: 2px;
}
.st-badge-l {
  margin-top: 6px;
  font-size: var(--fs-label-m);
  font-weight: 500;
  color: var(--label-2);
}
.st-range {
  padding: 16px 20px 0 20px;
}
.st-hero {
  margin: 20px 20px 0 20px;
  padding: 20px;
  border-radius: var(--shape-sheet);
}
.st-cap {
  font-size: var(--fs-label-m);
  font-weight: 600;
  letter-spacing: 0px;
  color: var(--label-2);
}
.st-hero-num-row {
  align-items: flex-end;
  margin-top: 2px;
}
.st-hero-num {
  font-size: 60px;
  font-weight: normal;
  letter-spacing: -1px;
  color: var(--label);
  font-family: 'Deep Display';
}
.st-hero-unit {
  margin: 0 0 12px 8px;
  font-size: var(--fs-title-l);
  font-weight: normal;
  color: var(--label);
  font-family: 'Deep Display';
}
.st-delta {
  display: flex;
  flex-direction: row;
  align-items: center;
  align-self: flex-start;
  height: 26px;
  padding: 0 12px 0 8px;
  border-radius: 13px;
  background-color: rgba(0, 0, 0, 0.22);
}
.st-delta-text {
  margin-left: 4px;
  font-size: var(--fs-body-s);
  font-weight: 600;
  color: var(--label);
}
.st-kpis {
  display: flex;
  flex-direction: row;
  margin-top: 16px;
}
.st-kpi {
  flex: 1;
}
.st-kpi-num {
  font-size: var(--fs-headline-s);
  font-weight: 800;
  color: var(--label);
}
.st-kpi-label {
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.st-tiles {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  padding: 12px 14px 0 14px;
}
.st-tiles--flush {
  padding-top: 0;
}
.st-tile {
  width: calc(50% - 12px);
  margin: 0 6px 12px 6px;
  padding: 16px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container);
  border-width: 0.5px;
  border-style: solid;
  border-color: var(--hairline);
}
.st-tile-cap {
  font-size: var(--fs-body-s);
  font-weight: 600;
  color: var(--label-3);
  margin-bottom: 8px;
}
.st-tile-num {
  font-size: var(--fs-headline-s);
  font-weight: normal;
  font-family: 'Deep Display';
}
.st-tile-num--icon {
  margin-left: 4px;
}
.st-tile-num--sm {
  font-size: var(--fs-title-m);
}
.st-tile-frac {
  align-items: flex-end;
}
.st-tile-of {
  margin-left: 4px;
  margin-bottom: 3px;
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--label-3);
}
.st-tile-sub {
  margin-top: 4px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.st-spot {
  margin: 0 20px;
  border-radius: var(--shape-card);
  overflow: hidden;
}
.st-spot-art {
  position: relative;
  justify-content: flex-end;
}
.st-spot-img {
  position: absolute;
  left: 0;
  top: 0;
}
.st-spot-fade {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.st-spot-meta {
  padding: 0 20px 8px 20px;
}
.st-spot-rank {
  font-size: var(--fs-label-s);
  font-weight: 800;
  letter-spacing: 1px;
  color: var(--label-2);
}
.st-spot-name {
  font-size: var(--fs-headline-l);
  font-weight: normal;
  letter-spacing: 0px;
  color: var(--label);
  font-family: 'Deep Display';
}
.st-spot-stats {
  display: flex;
  flex-direction: row;
  padding: 12px 20px 16px 20px;
}
.st-spot-stat {
  flex: 1;
}
.st-spot-num {
  font-size: var(--fs-title-m);
  font-weight: 800;
  color: var(--label);
}
.st-spot-label {
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.st-rank {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 8px 20px;
}
.st-rank-n {
  width: 22px;
  font-size: var(--fs-body-l);
  font-weight: 700;
  color: var(--label-3);
}
.st-rank-text {
  flex: 1;
  margin: 0 12px;
}
.st-rank-name {
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.st-rank-track {
  height: 4px;
  margin-top: 8px;
  border-radius: 2px;
  background-color: var(--surface-2);
}
.st-rank-fill {
  height: 4px;
  border-radius: 2px;
}
.st-rank-val {
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.st-song {
  display: flex;
  flex-direction: row;
  align-items: center;
  margin: 0 20px;
  padding: 16px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container);
}
.st-song-text {
  flex: 1;
  margin: 0 12px 0 16px;
}
.st-song-title {
  font-size: var(--fs-title-m);
  font-weight: 800;
}
.st-song-artist {
  margin-top: 2px;
  font-size: var(--fs-body-l);
  color: var(--label-2);
}
.st-song-meta {
  margin-top: 8px;
  font-size: var(--fs-body-s);
  font-weight: 600;
  color: var(--label-3);
}
.st-song-play {
  width: 44px;
  height: 44px;
  border-radius: 22px;
  align-items: center;
  justify-content: center;
}
.st-card {
  margin: 0 20px;
  padding: 16px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container);
}
.st-card-cap {
  margin-bottom: 8px;
  font-size: var(--fs-body-s);
  font-weight: 600;
  color: var(--label-2);
}
.st-sep {
  height: 0.5px;
  margin: 16px 0;
  background-color: var(--surface-2);
}
.st-genre-top {
  font-size: var(--fs-headline-s);
  font-weight: normal;
  font-family: 'Deep Display';
}
.st-genre-sub {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.st-stack {
  display: flex;
  flex-direction: row;
  height: 14px;
  margin: 16px 0 12px 0;
  border-radius: var(--shape-xs);
  overflow: hidden;
}
.st-stack-seg {
  height: 14px;
}
.st-legend {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 30px;
}
.st-legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  margin-right: 12px;
}
.st-legend-name {
  flex: 1;
  font-size: var(--fs-body-l);
}
.st-legend-val {
  width: 48px;
  text-align: right;
  font-size: var(--fs-body-l);
  font-weight: 700;
}
.st-legend-min {
  width: 64px;
  text-align: right;
  font-size: var(--fs-body-s);
  color: var(--label-3);
}
.st-muted {
  font-size: var(--fs-body-l);
  color: var(--label-2);
}
.st-album {
  width: 132px;
  margin-right: 16px;
}
.st-album-name {
  margin-top: 8px;
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.st-album-sub {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.st-wrapped {
  height: 230px;
  margin: 16px 20px 16px 20px;
  border-radius: var(--shape-sheet);
  overflow: hidden;
  background-color: #0c0c10;
}
.st-wrapped-veil {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.st-wrapped-body {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  padding: 20px 20px 18px 22px;
  justify-content: space-between;
}
.st-wrapped-dot {
  width: 8px;
  height: 8px;
  border-radius: 4px;
  margin-right: 8px;
}
.st-wrapped-k {
  font-size: var(--fs-label-m);
  font-weight: 600;
  letter-spacing: 0px;
  color: #ffffff;
}
.st-wrapped-t {
  font-size: var(--fs-headline-s);
  line-height: 29px;
  font-weight: 800;
  color: #ffffff;
}
.st-wrapped-foot {
  align-items: flex-end;
}
.st-wrapped-s {
  margin-right: 16px;
  font-size: var(--fs-body-m);
  font-weight: 600;
  line-height: 19px;
  color: rgba(255, 255, 255, 0.8);
}
.st-wrapped-go {
  width: 52px;
  height: 52px;
  border-radius: 26px;
  align-items: center;
  justify-content: center;
}
</style>
