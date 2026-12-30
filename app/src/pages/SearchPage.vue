<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed, ref, watch } from 'vue-lynx'
import { useRouter } from 'vue-router'

import type { ExploreFeed, MoodChip, SearchResults, ShelfItem } from '../../../shared/music'
import { api } from '../api/client'
import Artwork from '../components/Artwork.vue'
import Icon from '../components/Icon.vue'
import LargeHeader from '../components/LargeHeader.vue'
import MediaCard from '../components/MediaCard.vue'
import SectionHeader from '../components/SectionHeader.vue'
import M3Shape from '../components/M3Shape.vue'
import { useScheme } from '../composables/useSurface'
import { shapeFor } from '../utils/shapes'
import Skeleton from '../components/Skeleton.vue'
import StateView from '../components/StateView.vue'
import TrackRow from '../components/TrackRow.vue'
import { useNav } from '../composables/useNav'
import { useResource } from '../composables/useResource'
import { usePlayerStore, playContext } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { mix, moodColor } from '../utils/color'
import { artistNames } from '../utils/format'
import { onPageHide } from '../composables/pageActive'
import { blurInput } from '../utils/blur'
import { iconLabel } from '../utils/a11y'
import { hasVoice, listenVoice } from '../services/voice'
import { useUiStore } from '../stores/ui'

defineOptions({ name: 'SearchPage' })

type Filter = 'all' | 'songs' | 'lyrics' | 'albums' | 'artists' | 'playlists'
const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'Tutto' },
  { key: 'songs', label: 'Brani' },
  { key: 'lyrics', label: 'Nei testi' },
  { key: 'albums', label: 'Album' },
  { key: 'artists', label: 'Artisti' },
  { key: 'playlists', label: 'Playlist' },
]

const router = useRouter()
const nav = useNav()
const prefs = usePrefsStore()
const player = usePlayerStore()

const input = ref('')
const submitted = ref('')
const filter = ref<Filter>('all')
const suggestions = ref<{ queries: string[]; items: ShelfItem[] }>({ queries: [], items: [] })

const explore = useResource<ExploreFeed>(() => 'explore', () => api.explore(), { staleMs: 30 * 60_000 })
const results = useResource<SearchResults>(
  () => (submitted.value ? `search:${submitted.value}` : null),
  (k) => api.search(k.slice('search:'.length)),
)

/** frase di almeno 3 parole: si cerca anche nei testi delle canzoni */
const lyricsQuery = computed(() => (submitted.value.split(/\s+/).filter(Boolean).length >= 3 ? submitted.value : ''))
const lyricsHits = useResource(
  () => (lyricsQuery.value ? `lyricsearch:${lyricsQuery.value}` : null),
  (k) => api.searchLyrics(k.slice('lyricsearch:'.length)),
)
const lyricResults = computed(() => lyricsHits.data.value?.results ?? [])
function playLyricHit(i: number) {
  const list = lyricResults.value.map((r) => r.track)
  player.playQueue(list, i, { context: playContext('search', `Nei testi · ${submitted.value}`) })
}

// suggerimenti con debounce mentre si digita
let timer: ReturnType<typeof setTimeout> | null = null
watch(input, (q) => {
  if (timer) clearTimeout(timer)
  if (q.trim() !== submitted.value) submitted.value = ''
  if (!q.trim()) {
    suggestions.value = { queries: [], items: [] }
    return
  }
  timer = setTimeout(async () => {
    try {
      suggestions.value = await api.suggest(q.trim())
    } catch {
      /* suggerimenti facoltativi */
    }
  }, 220)
})

/* lasciando la pagina (o scelta una voce) la tastiera si chiude: altrimenti resta sopra la pagina nuova */
onPageHide(() => blurInput('search-input'))

function submit(q = input.value) {
  blurInput('search-input')
  const v = q.trim()
  if (!v) return
  input.value = v
  submitted.value = v
  filter.value = 'all'
  prefs.addRecentSearch(v)
}

/* ricerca a voce (Android) e «Che brano è?» */
const ui = useUiStore()
const voiceOk = hasVoice()
async function voice() {
  try {
    const text = await listenVoice()
    if (text) submit(text)
  } catch (e) {
    ui.showToast((e as Error).message)
  }
}

function onInput(e: { detail?: { value?: string } }) {
  input.value = e.detail?.value ?? ''
}

function clear() {
  input.value = ''
  submitted.value = ''
}

function openMood(m: MoodChip) {
  router.push({ path: `/mood/${m.id}`, query: { params: m.params, title: m.title } })
}

function openSuggestion(item: ShelfItem) {
  if (item.type === 'track') player.playTrack(item.track)
  else nav.openCollection(item.collection)
}

const r = computed(() => results.data.value)
const typing = computed(() => !!input.value.trim() && !submitted.value)
const showFilter = (f: Filter) => filter.value === 'all' || filter.value === f
const scheme = useScheme()
</script>

<template>
  <scroll-view class="page-scroll" scroll-orientation="vertical">
    <view>
      <LargeHeader title="Cerca" />

      <view class="search-box">
        <Icon name="search" :size="22" :color="ink.secondary" />
        <input
          id="search-input"
          class="search-input"
          :value="input"
          placeholder="Artisti, brani, album, playlist"
          confirm-type="search"
          @input="onInput"
          @confirm="submit()"
        />
        <view v-if="input" class="search-clear" @tap="clear" :accessibility-element="true" :accessibility-label="iconLabel('close')">
          <Icon name="close" :size="20" :color="ink.secondary" />
        </view>
        <view v-else-if="voiceOk" class="search-clear" @tap="voice" :accessibility-element="true" accessibility-label="Cerca a voce">
          <Icon name="mic" :size="22" :color="ink.secondary" />
        </view>
      </view>

      <!-- suggerimenti mentre si digita -->
      <view v-if="typing" class="suggest">
        <view v-for="q in suggestions.queries" :key="q" class="suggest-row" @tap="submit(q)">
          <view class="suggest-ic"><Icon name="search" :size="20" :color="ink.secondary" /></view>
          <text class="suggest-text" text-maxline="1">{{ q }}</text>
        </view>
        <view
          v-for="item in suggestions.items"
          :key="item.type === 'track' ? item.track.id : item.collection.id"
          class="suggest-row"
          @tap="openSuggestion(item)"
        >
          <Artwork
            :src="item.type === 'track' ? item.track.artwork : item.collection.artwork"
            :size="40"
            :round="item.type === 'collection' && item.collection.kind === 'artist'"
            :radius="6"
          />
          <view class="suggest-item-text">
            <text class="suggest-title" text-maxline="1">{{ item.type === 'track' ? item.track.title : item.collection.title }}</text>
            <text class="t-sub" text-maxline="1">{{ item.type === 'track' ? `Brano · ${artistNames(item.track.artists, '')}` : (item.collection.subtitle ?? '').replace(/ • /g, ' · ') }}</text>
          </view>
        </view>
      </view>

      <!-- risultati -->
      <view v-else-if="submitted">
        <scroll-view class="h-scroll filters" scroll-orientation="horizontal">
          <view class="h-scroll-inner">
            <view
              v-for="f in FILTERS"
              :key="f.key"
              class="filter-chip"
              :style="filter === f.key ? { backgroundColor: prefs.accent.colors[0] } : undefined"
              @tap="filter = f.key"
            >
              <text class="filter-text" :style="filter === f.key ? { color: prefs.onAccent, fontWeight: '700' } : undefined">{{ f.label }}</text>
            </view>
          </view>
        </scroll-view>

        <Skeleton v-if="results.loading.value" variant="list" />
        <StateView v-else-if="results.error.value" kind="error" retry-label="Cerca di nuovo" :message="results.error.value" @retry="results.reload()" />
        <template v-else-if="r">
          <!-- risultato principale -->
          <view v-if="filter === 'all' && r.top" class="top-result" :style="{ backgroundColor: scheme.secondaryContainer }" @tap="openSuggestion(r.top)">
            <Artwork
              :src="r.top.type === 'track' ? r.top.track.artwork : r.top.collection.artwork"
              :size="96"
              :round="r.top.type === 'collection' && r.top.collection.kind === 'artist'"
              :radius="20"
            />
            <view class="top-text">
              <text class="top-title" text-maxline="2" :style="{ color: scheme.onSecondaryContainer }">{{ r.top.type === 'track' ? r.top.track.title : r.top.collection.title }}</text>
              <text class="top-sub" text-maxline="2" :style="{ color: scheme.onSecondaryContainer }">{{ r.top.type === 'track' ? artistNames(r.top.track.artists) : (r.top.collection.subtitle ?? '').replace(/ • /g, ' · ') }}</text>
            </view>
            <view class="top-go m3s-md-round" :style="{ backgroundColor: scheme.primary }">
              <Icon :name="r.top.type === 'track' ? 'play' : 'chevronRight'" :size="22" :color="scheme.onPrimary" />
            </view>
          </view>

          <view v-if="showFilter('songs') && r.songs.length" class="section">
            <SectionHeader v-if="filter === 'all'" title="Brani" action="Tutti" @action="filter = 'songs'" />
            <TrackRow
              v-for="(t, i) in filter === 'all' ? r.songs.slice(0, 5) : r.songs"
              :key="t.id"
              :track="t"
              @play="player.playQueue(r.songs, i, { context: playContext('search', `Ricerca · ${r.query}`) })"
            />
          </view>

          <!-- canzoni che contengono la frase -->
          <view v-if="(filter === 'all' || filter === 'lyrics') && lyricResults.length" class="section">
            <SectionHeader title="Nei testi" :action="filter === 'all' && lyricResults.length > 3 ? 'Tutti' : undefined" @action="filter = 'lyrics'" />
            <view v-for="(h, i) in filter === 'all' ? lyricResults.slice(0, 3) : lyricResults" :key="h.track.id" class="row lyr-hit pressable" @tap="playLyricHit(i)">
              <Artwork :src="h.track.artwork" :size="52" :seed="h.track.id" :radius="10" />
              <view class="fill lyr-hit-text">
                <text class="lyr-hit-line" text-maxline="2">«{{ h.line }}»</text>
                <text class="lyr-hit-sub" text-maxline="1">{{ h.track.title }} · {{ artistNames(h.track.artists, '') }}</text>
              </view>
            </view>
          </view>
          <view v-if="filter === 'lyrics' && !lyricResults.length" class="section">
            <StateView v-if="!lyricsHits.loading.value" kind="empty" title="Nessun testo trovato" :message="lyricsQuery ? 'Prova con un\'altra frase della canzone' : 'Scrivi almeno tre parole del testo'" />
            <Skeleton v-else variant="list" />
          </view>

          <template v-for="kind in (['albums', 'artists', 'playlists'] as const)" :key="kind">
            <view v-if="showFilter(kind) && r[kind].length" class="section">
              <SectionHeader :title="kind === 'albums' ? 'Album' : kind === 'artists' ? 'Artisti' : 'Playlist'" />
              <scroll-view v-if="filter === 'all'" class="h-scroll" scroll-orientation="horizontal">
                <view class="h-scroll-inner">
                  <MediaCard v-for="c in r[kind]" :key="c.id" :collection="c" :size="kind === 'artists' ? 112 : 140" @open="nav.openCollection(c)" />
                </view>
              </scroll-view>
              <view v-else class="grid">
                <view v-for="c in r[kind]" :key="c.id" class="grid-cell">
                  <MediaCard :collection="c" :size="160" @open="nav.openCollection(c)" />
                </view>
              </view>
            </view>
          </template>

        </template>
      </view>

      <!-- stato iniziale: recenti + sfoglia -->
      <view v-else>
        <view v-if="voiceOk" class="row search-hear" :style="{ backgroundColor: scheme.primaryContainer }" @tap="ui.recognizeOpen = true">
          <view class="search-hear-ic" :style="{ backgroundColor: scheme.primary }">
            <Icon name="ear" :size="24" :color="scheme.onPrimary" />
          </view>
          <view class="fill">
            <text class="search-hear-t" :style="{ color: scheme.onPrimaryContainer }">Che brano è?</text>
            <text class="search-hear-s" :style="{ color: scheme.onPrimaryContainer }">Fai ascoltare a Deep la musica intorno a te</text>
          </view>
          <Icon name="chevronRight" :size="18" :color="scheme.onPrimaryContainer" />
        </view>
        <view v-if="prefs.state.recentSearches.length" class="section">
          <SectionHeader title="Ricerche recenti" action="Cancella" @action="prefs.clearRecentSearches()" />
          <scroll-view class="h-scroll" scroll-orientation="horizontal">
            <view class="h-scroll-inner">
              <view v-for="q in prefs.state.recentSearches" :key="q" class="recent-chip" @tap="submit(q)">
                <Icon name="clock" :size="14" :color="ink.secondary" />
                <text class="recent-text">{{ q }}</text>
              </view>
            </view>
          </scroll-view>
        </view>

        <view class="section">
          <SectionHeader title="Sfoglia" subtitle="Mood e generi" />
          <Skeleton v-if="explore.loading.value && !explore.data.value" variant="grid" :rows="8" />
          <StateView v-else-if="explore.error.value && !explore.data.value" kind="error" retry-label="Ricarica i generi" :message="explore.error.value" @retry="explore.reload()" />
          <view v-else class="browse-grid">
            <view v-for="m in explore.data.value?.moods ?? []" :key="m.title + m.params" class="browse-cell">
              <view class="browse-tile" :style="{ backgroundColor: mix(moodColor(m.title), '#0b0b10', 0.66) }" @tap="openMood(m)">
                <view class="browse-shape">
                  <M3Shape :name="shapeFor(m.title)" :size="96" :color="moodColor(m.title)" />
                </view>
                <text class="browse-title" text-maxline="2">{{ m.title }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <view class="bottom-spacer" />
    </view>
  </scroll-view>
</template>

<style>
.search-box {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 56px;
  margin: 12px 20px 0 20px;
  padding: 0 12px 0 20px;
  border-radius: 28px;
  background-color: var(--md-surface-container-high);
}
.search-input {
  flex: 1;
  height: 56px;
  margin-left: 8px;
  font-size: var(--fs-body-l);
  color: var(--label);
  caret-color: var(--accent);
}
.search-input::placeholder {
  color: var(--md-on-surface-variant);
}
.search-hear {
  align-items: center;
  margin: 16px 20px 0 20px;
  padding: 14px 16px;
  border-radius: var(--shape-card);
}
.search-hear-ic {
  width: 48px;
  height: 48px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
  margin-right: 14px;
}
.search-hear-t {
  font-size: var(--fs-title-m);
  font-weight: 700;
}
.search-hear-s {
  font-size: var(--fs-body-s);
  margin-top: 2px;
  opacity: 0.85;
}
.search-clear {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
}
.suggest {
  margin-top: 12px;
}
.suggest-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  min-height: 48px;
  padding: 8px 20px;
}
.suggest-ic {
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
}
.suggest-text {
  flex: 1;
  margin-left: 12px;
  font-size: var(--fs-body-l);
}
.suggest-item-text {
  flex: 1;
  margin-left: 12px;
}
.suggest-title {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.filters {
  margin-top: 16px;
}
.filter-chip {
  height: 32px;
  padding: 0 16px;
  margin-right: 8px;
  border-radius: 16px;
  background-color: var(--surface-2);
  justify-content: center;
}
.filter-text {
  font-size: var(--fs-body-l);
  font-weight: 600;
}
.top-result {
  display: flex;
  flex-direction: row;
  align-items: center;
  margin: 20px 20px 0 20px;
  padding: 12px 16px 12px 12px;
  border-radius: var(--shape-sheet);
  transition: transform 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.top-result:active {
  transform: scale(0.98);
}
.top-go {
  width: 52px;
  height: 52px;
  margin-left: 12px;
  align-items: center;
  justify-content: center;
}
.top-sub {
  font-size: var(--fs-body-m);
  line-height: 19px;
  opacity: 0.8;
}
.top-text {
  flex: 1;
  margin-left: 16px;
}
.top-title {
  margin-bottom: 4px;
  font-size: var(--fs-headline-s);
  line-height: 29px;
  font-family: 'Deep Display';
}
.grid {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  padding: 0 8px 0 20px;
}
.grid-cell {
  width: 50%;
  margin-bottom: 20px;
}
.recent-chip {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 34px;
  padding: 0 16px 0 12px;
  margin-right: 8px;
  border-radius: 17px;
  background-color: var(--surface-1);
  border-width: 0.5px;
  border-style: solid;
  border-color: var(--hairline);
}
.recent-text {
  margin-left: 8px;
  font-size: var(--fs-body-l);
}
.browse-grid {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  /* bordi a 20px come titolo e campo di ricerca, 12px tra le tessere */
  padding: 0 14px;
}
.browse-cell {
  width: 50%;
  padding: 0 6px 12px 6px;
}
.browse-tile {
  position: relative;
  height: 100px;
  border-radius: var(--shape-card);
  padding: 16px 16px;
  overflow: hidden;
  justify-content: flex-start;
  transition: transform 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.browse-shape {
  position: absolute;
  right: -16px;
  bottom: -26px;
  transform: rotate(-14deg);
}
.browse-tile:active {
  transform: scale(0.96);
}
.browse-title {
  font-size: var(--fs-body-l);
  font-weight: 700;
  padding-right: 0px;
  color: var(--label);
}
.lyr-hit {
  align-items: center;
  padding: 8px 20px;
}
.lyr-hit-text {
  margin-left: 14px;
}
.lyr-hit-line {
  font-size: var(--fs-body-l);
  line-height: 20px;
  font-weight: 500;
  color: var(--label);
}
.lyr-hit-sub {
  margin-top: 3px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
</style>
