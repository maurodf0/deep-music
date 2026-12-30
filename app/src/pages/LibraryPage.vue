<script setup lang="ts">
import IconButton from '../components/m3/IconButton.vue'
import { ink, status } from '../utils/tokens'
import { computed, ref } from 'vue-lynx'
import { useRouter } from 'vue-router'

import Artwork from '../components/Artwork.vue'
import TrackRow from '../components/TrackRow.vue'
import type { Track } from '../../../shared/music'
import Icon from '../components/Icon.vue'
import PlaylistCover from '../components/PlaylistCover.vue'
import LargeHeader from '../components/LargeHeader.vue'
import StateView from '../components/StateView.vue'
import { useNav } from '../composables/useNav'
import { useAccountStore } from '../stores/account'
import { useImportAllStore } from '../stores/importall'
import { useLibraryStore, type PlaylistFolder } from '../stores/library'
import BottomSheet from '../components/BottomSheet.vue'
import FolderSheet from '../components/FolderSheet.vue'
import RuleSheet from '../components/RuleSheet.vue'
import { useRulesStore } from '../stores/rules'
import DescribeSheet from '../components/DescribeSheet.vue'
import { safeAreaBottom, screenWidth } from '../config'
import { useOfflineStore } from '../stores/offline'
import { useStatsStore } from '../stores/stats'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { useFriendsStore } from '../stores/friends'
import { playContext, usePlayerStore } from '../stores/player'
import { artistNames, formatTime, nTracks } from '../utils/format'
import { inkOn, tileGradient } from '../utils/color'
import { onPageHide } from '../composables/pageActive'
import { blurInput } from '../utils/blur'
import { iconLabel } from '../utils/a11y'
import { compareFolded, fold } from '../utils/fold'

defineOptions({ name: 'LibraryPage' })

type Filter = 'all' | 'playlist' | 'album' | 'artist'

const router = useRouter()
const nav = useNav()
const library = useLibraryStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const friends = useFriendsStore()
const friendsSub = computed(() => {
  if (!friends.on) return 'Spento · scegli tu con chi'
  const n = prefs.state.friends.length
  const live = friends.list.filter((f) => f.playing).length
  if (!n) return 'Invita un amico con un link'
  return `${n === 1 ? '1 amico' : `${n} amici`}${live ? ` · ${live} in ascolto ora` : ''}`
})
const filter = ref<Filter>('all')
const bottom = safeAreaBottom()

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'Tutto' },
  { key: 'playlist', label: 'Playlist' },
  { key: 'album', label: 'Album' },
  { key: 'artist', label: 'Artisti' },
]

const importAll = useImportAllStore()
const account = useAccountStore()
const offline = useOfflineStore()
const stats = useStatsStore()
const rules = useRulesStore()
const smart = computed(() => stats.smartPlaylists(prefs.state.smartByYear))
/** salvati qui + quelli dell'account YouTube Music (senza doppioni) */
const saved = computed(() => {
  const r = account.remote
  const all = [...library.state.saved, ...r.playlists, ...r.albums, ...r.artists]
  const seen = new Set<string>()
  return all.filter((c) => {
    if (seen.has(c.id) || (filter.value !== 'all' && c.kind !== filter.value)) return false
    seen.add(c.id)
    return true
  })
})
/* ------------------------------------------- cerca e ordina nella Libreria */
const searchOpen = ref(false)
const query = ref('')
const q = computed(() => fold(query.value.trim()))
function onQuery(e: { detail?: { value?: string } }) {
  query.value = e.detail?.value ?? ''
}
function toggleSearch() {
  searchOpen.value = !searchOpen.value
  if (!searchOpen.value) query.value = ''
}
type Sort = 'recent' | 'az' | 'artist'
const sort = ref<Sort>('recent')
const SORTS: Array<{ key: Sort; label: string }> = [
  { key: 'recent', label: 'Recenti' },
  { key: 'az', label: 'A–Z' },
  { key: 'artist', label: 'Autore' },
]
const byName = compareFolded
/** playlist locali (fuori dalle cartelle) nell'ordine scelto */
const localSorted = computed(() => {
  const list = [...library.inFolder(undefined)]
  if (sort.value !== 'recent') list.sort((a, b) => byName(a.name, b.name))
  return list
})
const savedSorted = computed(() => {
  const list = [...saved.value]
  if (sort.value === 'az') list.sort((a, b) => byName(a.title, b.title))
  else if (sort.value === 'artist') list.sort((a, b) => byName(a.kind === 'artist' ? a.title : a.subtitle?.split(' • ').slice(-1)[0] ?? '', b.kind === 'artist' ? b.title : b.subtitle?.split(' • ').slice(-1)[0] ?? ''))
  return list
})
/** risultati: playlist, raccolte salvate e brani (preferiti, playlist tue, scaricati) */
const results = computed(() => {
  const k = q.value
  if (!k) return null
  const has = (...xs: Array<string | undefined>) => xs.some((x) => x && fold(x).includes(k))
  const playlists = library.state.playlists.filter((p) => has(p.name, p.description))
  const collections = saved.value.filter((c) => has(c.title, c.subtitle))
  const seen = new Set<string>()
  const tracks: Track[] = []
  // anche i brani ascoltati di recente: spesso cerchi quello che hai sentito ieri
  const pool = [...library.state.liked, ...library.state.playlists.flatMap((p) => p.tracks), ...offline.list.tracks, ...stats.recentTracks(300)]
  for (const t of pool) {
    if (seen.has(t.id) || !has(t.title, artistNames(t.artists, ''), t.album?.name)) continue
    seen.add(t.id)
    tracks.push(t)
    if (tracks.length >= 60) break
  }
  return { playlists, collections, tracks }
})
function playResult(i: number) {
  const r = results.value
  if (r) player.playQueue(r.tracks, i, { context: playContext('library', `«${query.value.trim()}» nella Libreria`) })
}
const showLocal = computed(() => filter.value === 'all' || filter.value === 'playlist')
const isEmpty = computed(
  () => !library.state.liked.length && !library.state.playlists.length && !library.state.rules.length && !saved.value.length,
)

/* nuova playlist o cartella */
const newOpen = ref(false)
const folderOpen = ref(false)
const describeOpen = ref(false)
const ruleOpen = ref(false)
const folderEdit = ref<PlaylistFolder | null>(null)
const openFolders = ref<string[]>([])
function toggleFolder(id: string) {
  openFolders.value = openFolders.value.includes(id) ? openFolders.value.filter((x) => x !== id) : [...openFolders.value, id]
}
function editFolder(f: PlaylistFolder) {
  folderEdit.value = f
  folderOpen.value = true
}
function pickNew(what: 'playlist' | 'folder' | 'describe' | 'rule') {
  newOpen.value = false
  setTimeout(() => {
    if (what === 'playlist') newPlaylist()
    else if (what === 'describe') describeOpen.value = true
    else if (what === 'rule') ruleOpen.value = true
    else {
      folderEdit.value = null
      folderOpen.value = true
    }
  }, 250)
}

function newPlaylist() {
  const pl = library.createPlaylist(`Playlist ${library.state.playlists.length + 1}`)
  router.push(`/local/${pl.id}`)
}

/* nuovi episodi dei podcast seguiti */
const player = usePlayerStore()
const newEpisodes = computed(() => library.state.newEpisodes.slice(0, 12))
function playEpisode(i: number) {
  player.playQueue(newEpisodes.value, i, { context: playContext('library', 'Nuovi episodi'), shuffle: false })
}

function removeBookmark(id: string) {
  const undo = library.removeBookmark(id)
  ui.showToast('Segnalibro tolto', { icon: 'trash', action: { label: 'Annulla', run: undo } })
}

/** lato della copertina in griglia: due colonne con margini da 20px e 12px di stacco */
const GRID_ART = Math.min(200, Math.floor((screenWidth() - 40 - 12) / 2))
const grid = computed(() => prefs.state.libraryView === 'grid')
const kindLabel = { album: 'Album', playlist: 'Playlist', artist: 'Artista' } as const

onPageHide(() => blurInput('lib-search-input'))
</script>

<template>
  <view :flatten="false" class="fill">
  <scroll-view class="page-scroll" scroll-orientation="vertical">
    <view>
      <LargeHeader title="Libreria" :actions="2">
        <IconButton :icon="searchOpen ? 'close' : 'search'" :label="searchOpen ? 'Chiudi la ricerca' : 'Cerca nella Libreria'" variant="tonal" @tap="toggleSearch" />
        <IconButton class="lib-head-gap" icon="plus" label="Nuova playlist o cartella" variant="tonal" @tap="newOpen = true" />
      </LargeHeader>

      <view v-if="searchOpen" class="lib-search">
        <Icon name="search" :size="20" :color="ink.secondary" />
        <input id="lib-search-input" class="lib-search-input" :value="query" placeholder="Cerca tra brani, playlist e artisti salvati" :focus="true" confirm-type="search" @input="onQuery" />
        <view v-if="query" class="lib-search-x" @tap="query = ''" :accessibility-element="true" :accessibility-label="iconLabel('close')">
          <Icon name="close" :size="18" :color="ink.secondary" />
        </view>
      </view>

      <!-- risultati della ricerca nella Libreria -->
      <view v-if="results" class="lib-list">
        <view v-for="pl in results.playlists" :key="pl.id" class="lib-row" @tap="router.push(`/local/${pl.id}`)">
          <PlaylistCover :pl="pl" :size="52" :radius="8" />
          <view class="lib-text">
            <text class="lib-title" text-maxline="1">{{ pl.name }}</text>
            <text class="t-sub">Playlist · {{ nTracks(pl.tracks.length) }} · tua</text>
          </view>
        </view>
        <view v-for="c in results.collections" :key="c.id" class="lib-row" @tap="nav.openCollection(c)">
          <Artwork :src="c.artwork" :size="52" :seed="c.id" :radius="8" :round="c.kind === 'artist'" />
          <view class="lib-text">
            <text class="lib-title" text-maxline="1">{{ c.title }}</text>
            <text class="t-sub" text-maxline="1">{{ kindLabel[c.kind] }}</text>
          </view>
        </view>
        <text v-if="results.tracks.length" class="lib-res-label">Brani</text>
        <TrackRow v-for="(t, i) in results.tracks" :key="t.id" :track="t" @play="playResult(i)" />
        <text v-if="!results.tracks.length && !results.playlists.length && !results.collections.length" class="lib-res-empty">
          Niente nella tua Libreria. Prova in Cerca per tutto il catalogo.
        </text>
      </view>

      <template v-if="!results">
      <!-- porta la tua musica da Spotify (o da un elenco) -->
      <view class="row lib-import" @tap="ui.openImport()">
        <view class="lib-import-badge">
          <Icon name="spotify" :size="30" color="#1ED760" />
        </view>
        <view class="fill lib-import-text">
          <text class="lib-import-t">{{ importAll.running ? 'Importo la tua libreria' : 'Porta qui la tua musica' }}</text>
          <text class="lib-import-s">{{ importAll.running ? `${importAll.status.done ?? 0} di ${importAll.status.total ?? 0} brani` : 'Tutta la libreria di Spotify, o una playlist' }}</text>
        </view>
        <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
      </view>

      <scroll-view class="h-scroll lib-filters" scroll-orientation="horizontal">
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
          <view class="lib-sort-sep" />
          <view class="filter-chip lib-sort-chip" @tap="prefs.state.libraryView = grid ? 'list' : 'grid'" :accessibility-element="true" :accessibility-label="grid ? 'Vista a elenco' : 'Vista a griglia'">
            <Icon :name="grid ? 'listView' : 'gridView'" :size="18" :color="ink.primary" />
          </view>
          <view class="lib-sort-sep" />
          <view
            v-for="o in SORTS"
            :key="o.key"
            class="filter-chip lib-sort-chip"
            :style="sort === o.key ? { backgroundColor: prefs.scheme.secondaryContainer } : undefined"
            @tap="sort = o.key"
          >
            <Icon v-if="sort === o.key" name="check" :size="14" :color="prefs.scheme.onSecondaryContainer" />
            <text class="filter-text" :style="sort === o.key ? { color: prefs.scheme.onSecondaryContainer, fontWeight: '700' } : undefined">{{ o.label }}</text>
          </view>
        </view>
      </scroll-view>

      <view class="lib-list">
        <!-- creati per te (dai tuoi ascolti) -->
        <scroll-view v-if="filter === 'all' && smart.length" class="h-scroll lib-smart" scroll-orientation="horizontal">
          <view class="h-scroll-inner">
            <view v-for="p in smart" :key="p.id" class="lib-smart-card" @tap="router.push(`/smart/${p.id}`)">
              <view class="lib-smart-cover">
                <Artwork :src="p.tracks[0]?.artwork" :size="64" :seed="p.id" :radius="12" />
                <view class="lib-smart-dot" :style="{ backgroundColor: p.color }" />
                <text class="lib-smart-name" text-maxline="2">{{ p.title }}</text>
              </view>
              <text class="lib-smart-sub" text-maxline="1">{{ nTracks(p.tracks.length) }}</text>
            </view>
          </view>
        </scroll-view>

        <!-- nuovi episodi dei podcast che segui -->
        <template v-if="filter === 'all' && newEpisodes.length">
          <view class="row lib-ep-head">
            <text class="fill lib-ep-title">Nuovi episodi</text>
            <text class="t-sub">{{ library.state.newEpisodes.length }}</text>
          </view>
          <scroll-view class="h-scroll lib-smart" scroll-orientation="horizontal">
            <view class="h-scroll-inner">
              <view v-for="(t, i) in newEpisodes" :key="t.id" class="lib-smart-card" @tap="playEpisode(i)">
                <Artwork :src="t.artwork" :size="136" :seed="t.id" :radius="16" />
                <text class="lib-ep-t" text-maxline="2">{{ t.title }}</text>
                <text class="lib-smart-sub" text-maxline="1">{{ artistNames(t.artists, '') }}</text>
              </view>
            </view>
          </scroll-view>
        </template>

        <!-- segnalibri dei podcast -->
        <template v-if="filter === 'all' && library.state.bookmarks.length">
          <view class="row lib-ep-head">
            <text class="fill lib-ep-title">Segnalibri</text>
            <text class="t-sub">{{ library.state.bookmarks.length }}</text>
          </view>
          <scroll-view class="h-scroll lib-smart" scroll-orientation="horizontal">
            <view class="h-scroll-inner">
              <view v-for="b in library.state.bookmarks.slice(0, 20)" :key="b.id" class="lib-smart-card" @tap="player.playFrom(b.track, b.pos)">
                <view class="lib-bm-art">
                  <Artwork :src="b.track.artwork" :size="136" :seed="b.track.id" :radius="16" />
                  <view class="lib-bm-time"><Icon name="bookmarkFill" :size="12" color="#ffffff" /><text class="lib-bm-time-t">{{ formatTime(b.pos) }}</text></view>
                  <view class="lib-bm-x" @tap.stop="removeBookmark(b.id)" :accessibility-element="true" :accessibility-label="iconLabel('close')"><Icon name="close" :size="14" color="#ffffff" /></view>
                </view>
                <text class="lib-ep-t" text-maxline="2">{{ b.track.title }}</text>
                <text class="lib-smart-sub" text-maxline="1">{{ artistNames(b.track.artists, '') }}</text>
              </view>
            </view>
          </scroll-view>
        </template>

        <!-- scaricati -->
        <view v-if="filter === 'all' && (offline.list.tracks.length || offline.list.pending.length)" class="lib-row" @tap="router.push('/offline')">
          <view class="lib-cover" :style="tileGradient(status.success)">
            <Icon name="download" :size="26" :color="ink.onLight" />
          </view>
          <view class="lib-text">
            <text class="lib-title">Scaricati</text>
            <text class="t-sub">{{ nTracks(offline.list.tracks.length) }} · {{ offline.sizeLabel }}{{ offline.list.pending.length ? ` · ${offline.list.pending.length} in download` : '' }}</text>
          </view>
          <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
        </view>

        <!-- brani preferiti -->
        <view v-if="filter === 'all'" class="lib-row" @tap="router.push('/liked')">
          <view class="lib-cover" :style="prefs.accentGradient">
            <Icon name="heartFill" :size="26" :color="prefs.onAccent" />
          </view>
          <view class="lib-text">
            <text class="lib-title">Brani che ti piacciono</text>
            <text class="t-sub">Playlist · {{ nTracks(library.state.liked.length) }}</text>
          </view>
          <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
        </view>

        <!-- mix con un amico -->
        <view v-if="filter === 'all'" class="lib-row" @tap="ui.blendOpen = true">
          <view class="lib-cover" :style="tileGradient(prefs.accent.colors[1] ?? prefs.accent.colors[0])">
            <Icon name="together" :size="26" :color="inkOn(prefs.accent.colors[1] ?? prefs.accent.colors[0])" />
          </view>
          <view class="lib-text">
            <text class="lib-title">Mix con un amico</text>
            <text class="t-sub">Una playlist con i gusti di tutti e due</text>
          </view>
          <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
        </view>

        <!-- cosa ascoltano gli amici -->
        <view v-if="filter === 'all'" class="lib-row" @tap="ui.friendsOpen = true">
          <view class="lib-cover" :style="tileGradient(prefs.accent.colors[2] ?? prefs.accent.colors[0])">
            <Icon name="user" :size="26" :color="inkOn(prefs.accent.colors[2] ?? prefs.accent.colors[0])" />
          </view>
          <view class="lib-text">
            <text class="lib-title">Cosa ascoltano gli amici</text>
            <text class="t-sub">{{ friendsSub }}</text>
          </view>
          <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
        </view>

        <!-- ricordi sui brani -->
        <view v-if="filter === 'all' && library.state.memories.length" class="lib-row" @tap="router.push('/memories')">
          <view class="lib-cover" :style="tileGradient(prefs.accent.colors[0])">
            <Icon name="edit" :size="26" :color="inkOn(prefs.accent.colors[0])" />
          </view>
          <view class="lib-text">
            <text class="lib-title">I tuoi ricordi</text>
            <text class="t-sub">{{ library.state.memories.length === 1 ? '1 ricordo' : `${library.state.memories.length} ricordi` }} legati ai brani</text>
          </view>
          <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
        </view>

        <!-- cartelle e playlist locali -->
        <template v-if="showLocal">
          <view v-for="r in library.state.rules" :key="r.id" class="lib-row" @tap="router.push(`/smart/${r.id}`)">
            <Artwork v-if="rules.tracksOf(r.id)[0]" :src="rules.tracksOf(r.id)[0].artwork" :size="64" :seed="r.id" :radius="10" />
            <view v-else class="lib-cover" :style="tileGradient(r.color)"><Icon name="sliders" :size="26" :color="inkOn(r.color)" /></view>
            <view class="lib-text">
              <text class="lib-title" text-maxline="1">{{ r.name }}</text>
              <text class="t-sub">Con regole · {{ nTracks(rules.tracksOf(r.id).length) }}</text>
            </view>
            <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
          </view>
          <template v-for="f in library.state.folders" :key="f.id">
            <view class="lib-row" @tap="toggleFolder(f.id)">
              <view class="lib-cover lib-folder" :style="{ backgroundColor: openFolders.includes(f.id) ? prefs.accent.colors[0] : 'rgba(255,255,255,0.08)' }">
                <Icon name="folder" :size="28" :color="openFolders.includes(f.id) ? prefs.onAccent : '#ffffff'" />
              </view>
              <view class="lib-text">
                <text class="lib-title" text-maxline="1">{{ f.name }}</text>
                <text class="t-sub">Cartella · {{ library.inFolder(f.id).length }} playlist</text>
              </view>
              <view class="lib-more" @tap.stop="editFolder(f)" :accessibility-element="true" :accessibility-label="iconLabel('more')">
                <Icon name="more" :size="20" :color="ink.tertiary" />
              </view>
              <Icon :name="openFolders.includes(f.id) ? 'chevronUp' : 'chevronDown'" :size="16" :color="ink.tertiary" />
            </view>
            <template v-if="openFolders.includes(f.id)">
              <view v-for="pl in library.inFolder(f.id)" :key="pl.id" class="lib-row lib-row--in" @tap="router.push(`/local/${pl.id}`)">
                <PlaylistCover :pl="pl" :size="52" :radius="8" />
                <view class="lib-text">
                  <text class="lib-title" text-maxline="1">{{ pl.name }}</text>
                  <text class="t-sub">{{ nTracks(pl.tracks.length) }}</text>
                </view>
                <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
              </view>
              <text v-if="!library.inFolder(f.id).length" class="lib-folder-empty">Vuota: apri una playlist, tocca «Modifica» e scegli questa cartella</text>
            </template>
          </template>
          <view v-for="pl in grid ? [] : localSorted" :key="pl.id" class="lib-row" @tap="router.push(`/local/${pl.id}`)">
            <PlaylistCover :pl="pl" :size="64" :radius="10" />
            <view class="lib-text">
              <text class="lib-title" text-maxline="1">{{ pl.name }}</text>
              <text class="t-sub">Playlist · {{ nTracks(pl.tracks.length) }} · tua</text>
            </view>
            <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
          </view>
        </template>

        <!-- raccolte salvate -->
        <view v-for="c in grid ? [] : savedSorted" :key="c.id" class="lib-row" @tap="nav.openCollection(c)">
          <Artwork :src="c.artwork" :size="64" :seed="c.id" :radius="10" :round="c.kind === 'artist'" />
          <view class="lib-text">
            <text class="lib-title" text-maxline="1">{{ c.title }}</text>
            <text class="t-sub" text-maxline="1">{{ kindLabel[c.kind] }}{{ c.subtitle && c.kind !== 'artist' ? ' · ' + c.subtitle.split(' • ').slice(-1)[0] : '' }}</text>
          </view>
          <Icon name="chevronRight" :size="16" :color="ink.tertiary" />
        </view>

        <!-- vista a griglia: playlist tue e raccolte salvate, due per riga -->
        <view v-if="grid" class="lib-grid">
          <view v-for="pl in showLocal ? localSorted : []" :key="pl.id" class="lib-gcard" :style="{ width: `${GRID_ART}px` }" @tap="router.push(`/local/${pl.id}`)">
            <PlaylistCover :pl="pl" :size="GRID_ART" :radius="14" />
            <text class="lib-gtitle" text-maxline="1">{{ pl.name }}</text>
            <text class="t-sub" text-maxline="1">Playlist · {{ nTracks(pl.tracks.length) }}</text>
          </view>
          <view v-for="c in savedSorted" :key="c.id" class="lib-gcard" :style="{ width: `${GRID_ART}px` }" @tap="nav.openCollection(c)">
            <Artwork :src="c.artwork" :size="GRID_ART" :seed="c.id" :radius="c.kind === 'artist' ? GRID_ART / 2 : 14" :round="c.kind === 'artist'" />
            <text class="lib-gtitle" text-maxline="1">{{ c.title }}</text>
            <text class="t-sub" text-maxline="1">{{ kindLabel[c.kind] }}</text>
          </view>
        </view>
      </view>

      </template>

      <StateView
        v-if="isEmpty && !results"
        kind="empty"
        icon="library"
        title="La tua libreria è vuota"
        message="Metti Mi piace ai brani, salva album e artisti o crea una playlist con il pulsante +"
        action="Cerca musica"
        @action="router.push('/search')"
      />

      <view class="bottom-spacer" />
    </view>
  </scroll-view>
  <BottomSheet :open="newOpen" :z="86" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="newOpen = false">
    <text class="dk-title lib-new-title">Crea</text>
    <view class="row lib-new" @tap="pickNew('playlist')">
      <view class="lib-new-ic" :style="{ backgroundColor: prefs.accent.colors[0] }"><Icon name="note" :size="22" :color="prefs.onAccent" /></view>
      <view class="fill">
        <text class="lib-new-t">Nuova playlist</text>
        <text class="lib-new-s">Aggiungi brani dal menu ⋯ di ogni brano</text>
      </view>
    </view>
    <view class="row lib-new" @tap="pickNew('describe')">
      <view class="lib-new-ic" :style="{ backgroundColor: 'rgba(255,255,255,0.1)' }"><Icon name="sparkle" :size="22" :color="prefs.accent.colors[0]" /></view>
      <view class="fill">
        <text class="lib-new-t">Playlist da una frase</text>
        <text class="lib-new-s">Scrivi cosa vuoi ascoltare e Deep la prepara</text>
      </view>
    </view>
    <view class="row lib-new" @tap="pickNew('rule')">
      <view class="lib-new-ic" :style="{ backgroundColor: 'rgba(255,255,255,0.1)' }"><Icon name="sliders" :size="22" :color="prefs.accent.colors[0]" /></view>
      <view class="fill">
        <text class="lib-new-t">Playlist con regole</text>
        <text class="lib-new-s">Si riempie da sola, es. «Mi piace che non ascolto da 3 mesi»</text>
      </view>
    </view>
    <view class="row lib-new" @tap="pickNew('folder')">
      <view class="lib-new-ic" :style="{ backgroundColor: 'rgba(255,255,255,0.1)' }"><Icon name="folder" :size="22" :color="prefs.accent.colors[0]" /></view>
      <view class="fill">
        <text class="lib-new-t">Nuova cartella</text>
        <text class="lib-new-s">Per raggruppare le tue playlist</text>
      </view>
    </view>
  </BottomSheet>
  <FolderSheet :open="folderOpen" :folder="folderEdit" @close="folderOpen = false" />
  <RuleSheet :open="ruleOpen" @close="ruleOpen = false" />
  <DescribeSheet :open="describeOpen" @close="describeOpen = false" />
  </view>
</template>

<style>
/* tra i due pulsanti dell'intestazione lo stesso spazio della Home (12px) */
.lib-head-gap {
  margin-left: 12px;
}
.lib-search {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 52px;
  margin: 4px 20px 8px 20px;
  padding: 0 8px 0 18px;
  border-radius: 26px;
  background-color: var(--md-surface-container-high);
}
.lib-search-input {
  flex: 1;
  height: 52px;
  margin-left: 8px;
  font-size: var(--fs-body-l);
  color: var(--label);
  caret-color: var(--accent);
}
.lib-search-input::placeholder {
  color: var(--md-on-surface-variant);
}
.lib-search-x {
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
}
.lib-res-label {
  font-size: var(--fs-title-m);
  font-weight: 600;
  color: var(--label);
  margin: 20px 20px 8px 20px;
}
.lib-res-empty {
  font-size: var(--fs-body-m);
  color: var(--label-2);
  margin: 24px 20px;
}
.lib-sort-chip {
  flex-direction: row;
  align-items: center;
}
.lib-sort-chip .filter-text {
  margin-left: 4px;
}
.lib-grid {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: space-between;
  padding: 8px 20px 0 20px;
}
.lib-gcard {
  margin-bottom: 16px;
}
.lib-gtitle {
  margin-top: 8px;
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.lib-sort-sep {
  width: 1px;
  height: 24px;
  margin: 0 6px;
  background-color: rgba(255, 255, 255, 0.16);
}

.lib-import {
  margin: 6px 20px 4px 20px;
  padding: 14px 14px 14px 14px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container);
  border-width: 1px;
  border-style: solid;
  border-color: var(--md-outline-variant);
}
.lib-import-badge {
  width: 46px;
  height: 46px;
  border-radius: 23px;
  background-color: #000000;
  align-items: center;
  justify-content: center;
}
.lib-import-text {
  margin: 0 10px 0 14px;
}
.lib-import-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--label);
}
.lib-import-s {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.lib-filters {
  margin-top: 12px;
}
.lib-list {
  margin-top: 12px;
}
.lib-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 8px 20px;
}
.lib-bm-art {
  position: relative;
}
.lib-bm-time {
  position: absolute;
  left: 8px;
  bottom: 8px;
  height: 24px;
  padding: 0 8px;
  border-radius: 12px;
  flex-direction: row;
  align-items: center;
  background-color: rgba(0, 0, 0, 0.7);
}
.lib-bm-time-t {
  margin-left: 4px;
  font-size: var(--fs-label-m);
  font-weight: 600;
  color: var(--md-on-surface);
}
.lib-bm-x {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 28px;
  height: 28px;
  border-radius: 14px;
  align-items: center;
  justify-content: center;
  background-color: rgba(0, 0, 0, 0.6);
}
.lib-row--in {
  padding-left: 40px;
}
.lib-folder-empty {
  margin: 0 20px 8px 40px;
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--label-3);
}
.lib-more {
  width: 36px;
  height: 36px;
  margin-right: 4px;
  align-items: center;
  justify-content: center;
}
.lib-new-title {
  margin-top: 0;
  margin-bottom: 8px;
}
.lib-new {
  align-items: center;
  height: 68px;
}
.lib-new-ic {
  width: 48px;
  height: 48px;
  border-radius: var(--shape-l);
  margin-right: 14px;
  align-items: center;
  justify-content: center;
}
.lib-new-t {
  font-size: var(--fs-title-m);
  font-weight: 600;
  color: var(--md-on-surface);
}
.lib-new-s {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--label-2);
}
.lib-cover {
  width: 64px;
  height: 64px;
  border-radius: var(--shape-s);
  overflow: hidden;
  align-items: center;
  justify-content: center;
}
.lib-text {
  flex: 1;
  margin: 0 12px 0 16px;
}
.lib-title {
  font-size: var(--fs-title-m);
  font-weight: 600;
  margin-bottom: 4px;
}
.lib-ep-head {
  align-items: center;
  padding: 4px 20px 10px 20px;
}
.lib-ep-title {
  font-size: var(--fs-title-l);
  font-weight: 500;
  color: var(--label);
}
.lib-ep-t {
  margin-top: 8px;
  font-size: var(--fs-body-m);
  font-weight: 500;
  color: var(--label);
}
.lib-smart {
  margin-bottom: 12px;
}
.lib-smart-card {
  width: 136px;
  margin-right: 12px;
}
.lib-smart-cover {
  width: 136px;
  height: 136px;
  border-radius: var(--shape-card);
  padding: 12px;
  justify-content: space-between;
  background-color: var(--card);
  border-width: 0.5px;
  border-style: solid;
  border-color: var(--card-line);
}
.lib-smart-dot {
  position: absolute;
  right: 12px;
  top: 12px;
  width: 10px;
  height: 10px;
  border-radius: 5px;
}
.lib-smart-name {
  font-size: var(--fs-title-m);
  font-weight: 900;
  color: var(--label);
  letter-spacing: -0.3px;
}
.lib-smart-sub {
  margin-top: 8px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
</style>
