<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue-lynx'
import { useRouter } from 'vue-router'

import type { Track } from '../../../shared/music'
import { api } from '../api/client'
import { safeAreaBottom } from '../config'
import { blockSheetDrag } from '../composables/sheetDrag'
import { useLibraryStore } from '../stores/library'
import { playContext, usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useStatsStore } from '../stores/stats'
import { useUiStore } from '../stores/ui'
import { DESCRIBE_EXAMPLES, describe, type Description } from '../utils/describe'
import { artistNames, nTracks } from '../utils/format'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'
import { errorText } from '../utils/errors'
import { iconLabel } from '../utils/a11y'

/**
 * «Playlist da una descrizione»: scrivi cosa vuoi ascoltare, Deep capisce
 * generi, umore, momento ed epoca (vedi utils/describe.ts), cerca su YouTube
 * Music e aggiunge i tuoi brani che ci stanno bene.
 */
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const ui = useUiStore()
const prefs = usePrefsStore()
const library = useLibraryStore()
const stats = useStatsStore()
const player = usePlayerStore()
const router = useRouter()
const bottom = safeAreaBottom()

const SIZE = 40
const text = ref('')
const busy = ref(false)
const error = ref('')
const desc = shallowRef<Description | null>(null)
const tracks = shallowRef<Track[]>([])

watch(
  () => props.open,
  (open) => {
    if (!open) return
    text.value = ''
    error.value = ''
    desc.value = null
    tracks.value = []
  },
)

const understood = computed(() => {
  const d = desc.value
  if (!d) return [] as string[]
  return [...d.found.map((f) => f.label), ...d.artists.map((a) => `Come ${a.replace(/\b[a-z]/g, (c) => c.toUpperCase())}`)]
})

const usable = (t: Track) => !t.podcast && !library.isHidden(t) && (!t.duration || (t.duration > 60 && t.duration < 900))
const keyOf = (t: Track) => `${t.title.toLowerCase().replace(/\s*[([].*?[)\]]/g, '').trim()}|${(t.artists[0]?.name ?? '').toLowerCase()}`

async function songsFor(q: string, withPlaylist: boolean): Promise<Track[][]> {
  const r = await api.search(q)
  const out: Track[][] = [r.songs ?? []]
  const pl = withPlaylist ? r.playlists?.[0] : undefined
  if (pl) out.push(await api.playlist(pl.id).then((d) => d.tracks.slice(0, 40)).catch(() => []))
  return out
}

async function songsLike(artist: string): Promise<Track[][]> {
  const r = await api.search(artist)
  const songs = (r.songs ?? []).slice(0, 6)
  const seed = songs[0]
  const radio = seed ? await api.radio(seed.id).then((x) => x.tracks).catch(() => []) : []
  return [songs, radio]
}

/** i tuoi brani più ascoltati dei generi chiesti */
function mine(d: Description): Track[] {
  if (!d.genres.length) return []
  const g = stats.genres
  return stats
    .topTracks('all', 300)
    .map((r) => r.track)
    .filter((t) => {
      const genre = t.artists[0] ? g[t.artists[0].name] : null
      return !!genre && d.genres.some((re) => re.test(genre))
    })
    .slice(0, 12)
}

/** alterna le fonti e mette prima gli artisti che ascolti già */
function blend(pools: Track[][], own: Track[]): Track[] {
  const fav = new Set(stats.topArtists('all', 40).map((a) => a.artist.name.toLowerCase()))
  const sorted = pools.map((p) => [...p.filter(usable)].sort((a, b) => Number(fav.has((b.artists[0]?.name ?? '').toLowerCase())) - Number(fav.has((a.artists[0]?.name ?? '').toLowerCase()))))
  const seen = new Set<string>()
  const perArtist = new Map<string, number>()
  const out: Track[] = []
  const take = (t: Track) => {
    const k = keyOf(t)
    const a = (t.artists[0]?.name ?? '').toLowerCase()
    if (seen.has(t.id) || seen.has(k) || (perArtist.get(a) ?? 0) >= 3) return
    seen.add(t.id)
    seen.add(k)
    perArtist.set(a, (perArtist.get(a) ?? 0) + 1)
    out.push(t)
  }
  const ownQ = own.filter(usable)
  for (let i = 0; out.length < SIZE && (sorted.some((p) => i < p.length) || i < ownQ.length); i++) {
    for (const p of sorted) if (p[i]) take(p[i])
    // uno dei tuoi ogni giro
    if (ownQ[i]) take(ownQ[i])
  }
  return out.slice(0, SIZE)
}

async function build() {
  const q = text.value.trim()
  if (!q || busy.value) return
  busy.value = true
  error.value = ''
  tracks.value = []
  try {
    const d = describe(q)
    desc.value = d
    if (!d.queries.length && !d.artists.length) {
      error.value = 'Prova con qualche parola in più: un genere, un momento o un artista'
      return
    }
    const jobs: Promise<Track[][]>[] = []
    d.queries.forEach((x, i) => jobs.push(songsFor(x, i === 0).catch(() => [])))
    for (const a of d.artists) jobs.push(songsLike(a).catch(() => []))
    const pools = (await Promise.all(jobs)).flat().filter((p) => p.length)
    const list = blend(pools, mine(d))
    if (list.length < 5) error.value = 'Ho trovato poco: prova a descriverla in un altro modo'
    else tracks.value = list
  } catch (e) {
    error.value = `Non riesco a creare la playlist: ${errorText(e).toLowerCase()}`
  } finally {
    busy.value = false
  }
}

function useExample(e: string) {
  text.value = e
  void build()
}

function play() {
  if (!tracks.value.length) return
  player.playQueue(tracks.value, 0, { context: playContext('library', desc.value?.name ?? 'Playlist'), shuffle: false })
  emit('close')
  ui.openNowPlaying()
}

function save() {
  const d = desc.value
  if (!d || !tracks.value.length) return
  const pl = library.createPlaylist(d.name)
  const live = library.getPlaylist(pl.id)
  if (live) {
    live.tracks = tracks.value
    live.description = understood.value.length ? `Creata da una descrizione · ${understood.value.join(', ')}` : 'Creata da una descrizione'
    live.updatedAt = Date.now()
  }
  ui.showToast(`Salvata «${pl.name}» in Libreria`, { icon: 'check' })
  emit('close')
  void router.push(`/local/${pl.id}`)
}
</script>

<template>
  <BottomSheet :open="open" :z="86" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="emit('close')">
    <view class="row ds-head">
      <view class="dk-badge ds-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <Icon name="sparkle" :size="26" :color="prefs.onAccent" />
      </view>
      <view class="fill">
        <text class="dk-title ds-title">Playlist da una frase</text>
        <text class="dk-sub ds-sub">Scrivi cosa vuoi ascoltare</text>
      </view>
    </view>

    <view class="row ds-field">
      <view class="fill">
        <input
          class="ds-input"
          :value="text"
          placeholder="Es. rock tranquillo per studiare"
          :maxlength="80"
          confirm-type="go"
          @input="(e: any) => (text = e.detail.value)"
          @confirm="build"
        />
      </view>
      <view class="ds-go" :style="text.trim() ? { backgroundColor: prefs.accent.colors[0] } : undefined" @tap="build" :accessibility-element="true" :accessibility-label="iconLabel('chevronRight')">
        <Icon name="chevronRight" :size="22" :color="text.trim() ? prefs.onAccent : 'rgba(255,255,255,0.4)'" />
      </view>
    </view>

    <!-- esempi -->
    <scroll-view v-if="!desc" class="h-scroll ds-row" scroll-orientation="horizontal" @touchstart="blockSheetDrag">
      <view class="row">
        <view v-for="e in DESCRIBE_EXAMPLES" :key="e" class="ds-chip" @tap="useExample(e)">
          <text class="ds-chip-t">{{ e }}</text>
        </view>
      </view>
    </scroll-view>

    <!-- cosa ha capito -->
    <view v-if="desc && understood.length" class="row ds-tags">
      <text class="ds-tags-k">HO CAPITO</text>
      <view v-for="u in understood" :key="u" class="ds-tag" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <text class="ds-tag-t" :style="{ color: prefs.onAccent }">{{ u }}</text>
      </view>
    </view>

    <text v-if="busy" class="dk-sub ds-wait">Cerco i brani giusti…</text>
    <text v-if="error" class="ds-err">{{ error }}</text>

    <!-- anteprima -->
    <template v-if="tracks.length">
      <text class="ds-count">{{ nTracks(tracks.length) }}</text>
      <scroll-view class="ds-list" scroll-orientation="vertical">
        <view v-for="t in tracks" :key="t.id" class="row ds-track">
          <Artwork :src="t.artwork" :size="44" :seed="t.id" :radius="8" />
          <view class="fill ds-track-text">
            <text class="ds-track-t" text-maxline="1">{{ t.title }}</text>
            <text class="ds-track-a" text-maxline="1">{{ artistNames(t.artists, '') }}</text>
          </view>
        </view>
      </scroll-view>
      <view class="dk-actions">
        <M3Button label="Ascolta" icon="play" variant="tonal" size="md" @tap="play" />
        <view class="dk-gap" />
        <M3Button label="Salva" icon="check" size="md" @tap="save" />
      </view>
    </template>
    <text v-else-if="!busy" class="ds-note">Deep riconosce generi, umore, momenti della giornata, epoche e artisti («come i Coldplay»), e aggiunge i tuoi brani che ci stanno bene.</text>
  </BottomSheet>
</template>

<style>
.ds-head {
  align-items: center;
  margin-bottom: 16px;
}
.ds-badge {
  margin-right: 16px;
}
.ds-title {
  margin-top: 0;
  font-size: var(--fs-headline-s);
}
.ds-sub {
  margin-top: 2px;
}
.ds-field {
  align-items: center;
}
.ds-input {
  height: 52px;
  padding: 0 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--md-on-surface);
  background-color: var(--md-surface-container-highest);
}
.ds-go {
  width: 48px;
  height: 48px;
  margin-left: 8px;
  border-radius: 24px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.ds-row {
  margin-top: 12px;
}
.ds-chip {
  height: 36px;
  padding: 0 14px;
  margin-right: 8px;
  border-radius: 18px;
  justify-content: center;
  border-width: 1px;
  border-style: solid;
  border-color: var(--md-outline-variant);
}
.ds-chip-t {
  font-size: var(--fs-body-m);
  font-weight: 500;
  color: var(--md-on-surface);
}
.ds-tags {
  flex-wrap: wrap;
  align-items: center;
  margin-top: 12px;
}
.ds-tags-k {
  margin-right: 8px;
  margin-bottom: 6px;
  font-size: var(--fs-label-s);
  font-weight: 700;
  letter-spacing: 1.5px;
  color: var(--md-on-surface-variant);
}
.ds-tag {
  height: 28px;
  padding: 0 12px;
  margin-right: 6px;
  margin-bottom: 6px;
  border-radius: 14px;
  justify-content: center;
}
.ds-tag-t {
  font-size: var(--fs-body-s);
  font-weight: 600;
}
.ds-wait {
  margin-top: 12px;
}
.ds-err {
  margin-top: 12px;
  font-size: var(--fs-body-m);
  color: var(--md-error);
}
.ds-count {
  margin-top: 12px;
  font-size: var(--fs-label-m);
  font-weight: 700;
  letter-spacing: 1px;
  color: var(--md-on-surface-variant);
}
.ds-list {
  max-height: 260px;
  margin-top: 6px;
}
.ds-track {
  align-items: center;
  padding: 6px 0;
}
.ds-track-text {
  margin-left: 12px;
}
.ds-track-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--md-on-surface);
}
.ds-track-a {
  margin-top: 1px;
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--label-2);
}
.ds-note {
  margin-top: 14px;
  font-size: var(--fs-label-m);
  line-height: 17px;
  color: var(--label-3);
}
</style>
