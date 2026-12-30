<script setup lang="ts">
import { ink, status } from '../utils/tokens'
import { computed, onMounted, ref, watch } from 'vue-lynx'
import { useRouter } from 'vue-router'

import type { CollectionCard, CollectionDetail, Palette, Track } from '../../../shared/music'
import { api } from '../api/client'
import FloatingBar from '../components/FloatingBar.vue'
import IconButton from '../components/m3/IconButton.vue'
import M3Button from '../components/m3/M3Button.vue'
import HeroArtwork from '../components/HeroArtwork.vue'
import SurfaceBody from '../components/SurfaceBody.vue'
import Icon from '../components/Icon.vue'
import Skeleton from '../components/Skeleton.vue'
import StateView from '../components/StateView.vue'
import TrackRow from '../components/TrackRow.vue'
import VirtualRows from '../components/VirtualRows.vue'
import PlaylistEditSheet from '../components/PlaylistEditSheet.vue'
import { useNav } from '../composables/useNav'
import { useResource } from '../composables/useResource'
import { useSurface } from '../composables/useSurface'
import { safeAreaTop, screenHeight, screenWidth } from '../config'
import { useLibraryStore } from '../stores/library'
import { useOfflineStore } from '../stores/offline'
import { useStatsStore } from '../stores/stats'
import { usePlayerStore, playContext } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { copyText, shareRawText } from '../services/share'
import { sharePlaylist, syncShared } from '../services/sharedLists'
import { useUiStore } from '../stores/ui'
import RuleSheet from '../components/RuleSheet.vue'
import { useRulesStore } from '../stores/rules'
import { ruleText } from '../utils/rules'
import { usePodcastsStore } from '../stores/podcasts'
import { mix, neutralPalette, seedPalette } from '../utils/color'
import { CHRISTMAS_RED, christmasPalette, isChristmasCollection, useChristmas } from '../services/christmas'
import { cachedPalette, fetchPalette, prefetchPalette, rememberPalette } from '../services/palettes'
import { previewOf } from '../services/prefetch'
import { artistNames, formatDuration, formatTime, fitFont, hiRes, nTracks } from '../utils/format'
import { iconLabel } from '../utils/a11y'

defineOptions({ name: 'CollectionPage' })

const props = defineProps<{ kind: 'album' | 'playlist' | 'local' | 'liked' | 'offline' | 'smart'; id: string }>()
const christmasOn = useChristmas()
const xmasPage = computed(() => christmasOn.value && (props.kind === 'album' || props.kind === 'playlist') && isChristmasCollection(props.id, remote.data.value?.title))

const router = useRouter()
const nav = useNav()
const player = usePlayerStore()
const library = useLibraryStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const offline = useOfflineStore()
const stats = useStatsStore()
const top = safeAreaTop()

const remote = useResource<CollectionDetail>(
  () => (props.kind === 'album' || props.kind === 'playlist' ? `${props.kind}:${props.id}` : null),
  () => (props.kind === 'album' ? api.album(props.id) : api.playlist(props.id)),
  { staleMs: 30 * 60_000 },
)

const localPlaylist = computed(() => (props.kind === 'local' ? library.getPlaylist(props.id) : undefined))

/** Copertine dei brani di una playlist locale (per il mosaico 2×2). */
const localArtworks = computed(() => {
  const seen = new Set<string>()
  for (const t of localPlaylist.value?.tracks ?? []) if (t.artwork) seen.add(t.artwork)
  return [...seen].slice(0, 4)
})
const localPalette = useResource<Palette>(
  () => (localArtworks.value[0] ? `palette:${localArtworks.value[0]}` : null),
  () => fetchPalette(localArtworks.value[0]),
  { staleMs: 24 * 3600_000 },
)

const rules = useRulesStore()
/** playlist con regole: stessa pagina delle playlist intelligenti */
const ruleList = computed(() => (props.kind === 'smart' ? rules.get(props.id) : undefined))
const ruleOpen = ref(false)
const smart = computed(() => {
  const r = ruleList.value
  if (r) return { id: r.id, title: r.name, description: ruleText(r.rule), color: r.color, tracks: rules.tracksOf(r.id) }
  return props.kind === 'smart' ? stats.smartPlaylists(prefs.state.smartByYear).find((p) => p.id === props.id) : undefined
})
const smartArtworks = computed(() => {
  const seen = new Set<string>()
  for (const t of (props.kind === 'offline' ? offline.list.tracks : smart.value?.tracks) ?? []) if (t.artwork) seen.add(t.artwork)
  return [...seen].slice(0, 4)
})

/** Vista unificata per raccolte remote e locali. */
const view = computed(() => {
  if (props.kind === 'smart' || props.kind === 'offline') {
    const isOff = props.kind === 'offline'
    const sp = smart.value
    if (!isOff && !sp) return null
    const tracks = isOff ? offline.list.tracks : sp!.tracks
    const color = isOff ? status.success : sp!.color
    const secs = tracks.reduce((s, t) => s + (t.duration ?? 0), 0)
    const imgs = smartArtworks.value
    return {
      title: isOff ? 'Scaricati' : sp!.title,
      kicker: isOff ? `Sul telefono · ${offline.sizeLabel}` : ruleList.value ? 'Playlist con regole · Tua' : 'Creata per te da Deep',
      footer: `${nTracks(tracks.length)}${secs ? ' · ' + formatDuration(secs) : ''}`,
      images: imgs.length >= 4 ? imgs : imgs.slice(0, 1),
      fallbackColor: color,
      tracks,
      palette: { primary: color, secondary: mix(color, ink.primary, 0.3), deep: mix(color, '#000000', 0.82), isLight: false, edge: mix(color, '#000000', 0.45), edgeIsLight: false } as Palette,
      artists: [],
      description: isOff ? 'Ascoltabili senza connessione, anche in Android Auto.' : sp!.description,
    }
  }
  if (props.kind === 'liked') {
    const tracks = library.state.liked
    const [a, b] = prefs.accent.colors
    const secs = tracks.reduce((s, t) => s + (t.duration ?? 0), 0)
    return {
      title: 'Brani che ti piacciono',
      kicker: 'Playlist · Tua',
      footer: `${nTracks(tracks.length)}${secs ? ' · ' + formatDuration(secs) : ''}`,
      images: [] as string[],
      fallbackColor: a,
      tracks,
      palette: { primary: a, secondary: b, deep: mix(a, '#000000', 0.8), isLight: false, edge: mix(a, '#000000', 0.45), edgeIsLight: false } as Palette,
      artists: [],
      description: undefined as string | undefined,
    }
  }
  if (props.kind === 'local') {
    const pl = localPlaylist.value
    if (!pl) return null
    const secs = pl.tracks.reduce((s, t) => s + (t.duration ?? 0), 0)
    const auto = localArtworks.value
    const c = pl.cover
    const imgs = c?.kind === 'design' ? [] : c?.kind === 'track' ? [c.src] : c?.kind === 'mosaic' && auto.length >= 4 ? auto : auto.length >= 4 && !c ? auto : auto.slice(0, 1)
    return {
      title: pl.name,
      kicker: 'Playlist · Tua',
      footer: `${nTracks(pl.tracks.length)}${secs ? ' · ' + formatDuration(secs) : ''}`,
      images: imgs,
      fallbackColor: c?.kind === 'design' ? c.color : pl.color,
      shape: c?.kind === 'design' ? c.shape : undefined,
      tracks: pl.tracks,
      palette: localPalette.data.value ?? { ...seedPalette(pl.id), edge: mix(pl.color, '#000000', 0.4) },
      artists: [],
      description: pl.description,
    }
  }
  const d = remote.data.value
  if (!d) {
    // copertina e titolo si vedono subito: li aveva già la scheda toccata
    const pv = remote.error.value ? undefined : previewOf(props.id)
    if (!pv) return null
    const palette = cachedPalette(pv.artwork) ?? neutralPalette
    return {
      title: pv.title,
      kicker: pv.subtitle?.replace(/ • /g, ' · '),
      footer: undefined,
      images: pv.artwork ? [hiRes(pv.artwork)!] : [],
      fallbackColor: palette.primary,
      tracks: [] as Track[],
      palette,
      artists: [],
      description: undefined as string | undefined,
    }
  }
  return {
    title: d.title,
    kicker: d.subtitle?.replace(/ • /g, ' · '),
    footer: d.meta?.replace(/ • /g, ' · '),
    images: d.artwork ? [d.artwork] : [],
    fallbackColor: xmasPage.value ? CHRISTMAS_RED : (d.palette?.primary ?? neutralPalette.primary),
    tracks: d.tracks,
    // playlist di Natale: rossa come il resto dell'app mentre la ascolti
    palette: xmasPage.value ? christmasPalette(d.palette ?? neutralPalette) : (d.palette ?? neutralPalette),
    // YouTube Music mette «N/A» quando la playlist non ha un autore
    artists: d.artists.filter((a) => a.name && a.name !== 'N/A'),
    description: d.description,
  }
})

/** copertina e titolo ci sono già, l'elenco dei brani sta arrivando */
const pending = computed(() => (props.kind === 'album' || props.kind === 'playlist') && !remote.data.value && !remote.error.value)

const surface = useSurface(() => view.value?.palette)
/** scorrendo oltre la copertina la barra in alto diventa piena, col titolo */
const scrollY = ref(0)
function onScroll(e: { detail?: { scrollTop?: number } }) {
  scrollY.value = Math.max(0, e.detail?.scrollTop ?? 0)
}
const barK = computed(() => Math.max(0, Math.min(1, (scrollY.value - 240) / 90)))

// la palette della raccolta vale anche per i suoi brani con la stessa copertina
// (album): toccando un brano il colore è già pronto. Per le playlist, dove ogni
// brano ha la sua copertina, si scaricano in anticipo i primi.
watch(
  () => remote.data.value,
  (d) => {
    if (!d) return
    rememberPalette(d.artwork, d.palette)
    for (const t of d.tracks.slice(0, 10)) prefetchPalette(t.artwork)
    // «Riproduci» parte dal primo: il suo flusso è già pronto
    if (d.tracks[0]) api.prepareStream(d.tracks[0].id).catch(() => {})
  },
  { immediate: true },
)

const isAlbum = computed(() => props.kind === 'album')
const source = computed(() => view.value?.title ?? '')
const ctx = computed(() =>
  playContext(props.kind === 'album' ? 'album' : props.kind === 'playlist' || props.kind === 'local' ? 'playlist' : 'library', source.value, props.id),
)
const descOpen = ref(false)

const savedCard = computed<CollectionCard | null>(() => {
  if (props.kind !== 'album' && props.kind !== 'playlist') return null
  const d = remote.data.value
  if (!d) return null
  return { kind: props.kind, id: props.id, title: d.title, subtitle: d.subtitle ?? artistNames(d.artists, ''), artwork: d.artwork }
})
const isSaved = computed(() => library.isSaved(props.id))

function play(shuffle = false) {
  const tracks = view.value?.tracks ?? []
  if (!tracks.length) return
  player.playQueue(tracks, 0, { context: ctx.value, shuffle })
}

function playAt(i: number) {
  player.playQueue(view.value?.tracks ?? [], i, { context: ctx.value })
}

/* ------------------------------------------------------------- download */
const dlState = computed(() => offline.stateOf(view.value?.tracks ?? []))
async function toggleDownload() {
  const tracks = view.value?.tracks ?? []
  if (!tracks.length) return
  if (dlState.value === 'done') {
    await offline.remove(tracks.map((t) => t.id))
  } else {
    await offline.download(tracks)
  }
}

/* ------------------------------------------------------ podcast: segui */
const podcasts = usePodcastsStore()
const isShow = computed(() => props.kind === 'playlist' && props.id.startsWith('MPSP'))
const following = computed(() => podcasts.isSubscribed(props.id))
const followSub = computed(() => podcasts.sub(props.id))
function toggleFollow() {
  const d = remote.data.value
  if (!d) return
  if (following.value) {
    podcasts.unsubscribe(props.id)
    ui.showToast('Non segui più il programma', { icon: 'trash', action: { label: 'Annulla', run: () => podcasts.subscribe(d) } })
  } else {
    podcasts.subscribe(d)
    if (!library.isSaved(props.id) && savedCard.value) library.toggleSave(savedCard.value)
  }
}

/** segnalibri degli episodi di questo programma */
const showBookmarks = computed(() => {
  if (!isShow.value) return []
  const ids = new Set((view.value?.tracks ?? []).map((t) => t.id))
  return library.state.bookmarks.filter((b) => ids.has(b.track.id))
})
function removeBookmark(id: string) {
  const undo = library.removeBookmark(id)
  ui.showToast('Segnalibro tolto', { icon: 'trash', action: { label: 'Annulla', run: undo } })
}

function toggleSave() {
  if (isShow.value) return toggleFollow()
  if (!savedCard.value) return
  const card = savedCard.value
  const on = library.toggleSave(card)
  if (!on) ui.showToast('Rimosso dalla libreria', { icon: 'trash', action: { label: 'Annulla', run: () => void library.toggleSave(card) } })
}

/* ------------------------------------------------ playlist locale: modifica */
const editing = ref(false)
const draftName = ref('')
const editOpen = ref(false)
function startEdit() {
  editOpen.value = true
}
function onDraftInput(e: { detail?: { value?: string } }) {
  draftName.value = e.detail?.value ?? ''
}
/* playlist con gli amici */
const sharing = ref(false)
const sharedSub = computed(() => {
  const sh = localPlaylist.value?.shared
  if (!sh) return 'Chi ha il link aggiunge e toglie brani'
  const others = sh.members.filter((m) => m !== (prefs.state.displayName || prefs.state.togetherName))
  return others.length ? `Con ${others.slice(0, 3).join(', ')}${others.length > 3 ? ` e altri ${others.length - 3}` : ''}` : 'Manda il link: chi lo apre entra nella playlist'
})
async function inviteFriends() {
  const pl = localPlaylist.value
  if (!pl || sharing.value) return
  sharing.value = true
  try {
    const link = await sharePlaylist(pl.id)
    const text = `Facciamo insieme la playlist «${pl.name}» su Deep: ${link}`
    if (!shareRawText(pl.name, text)) {
      copyText(link)
      ui.showToast('Link copiato: mandalo ai tuoi amici', { icon: 'link' })
    }
  } catch (e) {
    ui.showToast((e as Error).message)
  } finally {
    sharing.value = false
  }
}
/* transizione condivisa: la copertina della scheda atterra sulla foto grande in cima */
watch(
  () => [!!view.value, ui.flight?.id] as const,
  ([ready]) => {
    const f = ui.flight
    if (!ready || !f || !f.plain || f.dir !== 'open' || f.to) return
    const W = screenWidth()
    const H = Math.round(Math.min(W * 1, Math.max(360, screenHeight() * 0.62)))
    ui.landFlight('open', { x: 0, y: 0, w: W, h: H }, 0)
  },
  { immediate: true },
)
onMounted(() => {
  if (localPlaylist.value?.shared) void syncShared(localPlaylist.value.id)
})

function saveEdit() {
  if (localPlaylist.value) library.renamePlaylist(localPlaylist.value.id, draftName.value)
  editing.value = false
}
function remove() {
  if (!localPlaylist.value) return
  const name = localPlaylist.value.name
  const undo = library.deletePlaylist(localPlaylist.value.id)
  ui.showToast(`Eliminata «${name}»`, { icon: 'trash', action: { label: 'Annulla', run: undo } })
  router.back()
}

const firstTrack = computed<Track | undefined>(() => view.value?.tracks[0])

function openShare() {
  const v = view.value
  if (!v) return
  ui.openShare({
    kind: props.kind === 'local' ? 'local' : props.kind === 'album' ? 'album' : 'playlist',
    id: props.id,
    title: v.title,
    subtitle: v.artists.length ? artistNames(v.artists, '') : undefined,
    artwork: v.images[0],
    tracks: props.kind === 'local' ? v.tracks : undefined,
  })
}
</script>

<template>
  <view :flatten="false" class="fill" :style="surface.pageStyle">
    <FloatingBar :title="view?.title ?? ''" :progress="barK">
      <IconButton v-if="kind !== 'liked' && kind !== 'smart' && kind !== 'offline' && view" icon="share" variant="tonal" @tap="openShare" />
      <IconButton v-if="kind === 'local'" icon="trash" variant="tonal" @tap="remove" />
      <IconButton v-else-if="firstTrack" icon="radio" variant="tonal" @tap="player.startRadio(firstTrack)" />
    </FloatingBar>

    <scroll-view class="page-scroll" scroll-orientation="vertical" @scroll="onScroll">
      <view>
        <Skeleton v-if="remote.loading.value && !view" variant="collection" />
        <StateView
          v-else-if="remote.error.value && !view"
          kind="error"
          :message="remote.error.value"
          :style="{ paddingTop: `${top + 80}px` }"
          @retry="remote.reload()"
        />
        <StateView v-else-if="!view" kind="empty" title="Playlist non trovata" :style="{ paddingTop: `${top + 80}px` }" />

        <template v-else>
          <HeroArtwork
            :images="view.images"
            :surface="surface"
            :fallback-color="view.fallbackColor"
            :shape="'shape' in view ? view.shape : undefined"
            :fallback-icon="kind === 'liked' ? 'heartFill' : kind === 'offline' ? 'download' : kind === 'smart' ? 'sparkle' : 'note'"
          >
            <view class="cp-hero-text">
              <view v-if="editing" class="cp-edit">
                <input
                  class="cp-input"
                  :value="draftName"
                  placeholder="Nome della playlist"
                  :style="{ color: surface.text1, backgroundColor: surface.chipBg }"
                  @input="onDraftInput"
                  @confirm="saveEdit"
                />
                <view class="cp-edit-ok" :style="{ backgroundColor: surface.primaryBg }" @tap="saveEdit" :accessibility-element="true" :accessibility-label="iconLabel('check')">
                  <Icon name="check" :size="18" :color="surface.primaryText" />
                </view>
              </view>
              <text v-else class="cp-title" text-maxline="1" :style="{ color: surface.text1, fontSize: fitFont(view.title, 30, 19, 16) }">{{ view.title }}</text>
              <text
                v-if="view.artists.length"
                class="cp-artist"
                text-maxline="1"
                :style="{ color: surface.text1 }"
                @tap="view.artists[0] && nav.openArtist(view.artists[0])"
              >{{ artistNames(view.artists) }}</text>
              <text v-if="view.kicker" class="cp-kicker" :style="{ color: surface.text2 }">{{ view.kicker }}</text>
            </view>
          </HeroArtwork>

          <SurfaceBody :surface="surface">
          <!-- comandi: casuale · Riproduci · salva/modifica -->
          <view class="cp-actions">
            <IconButton icon="shuffle" variant="tonal" size="md" label="Casuale" @tap="play(true)" />
            <M3Button class="cp-play" icon="play" label="Riproduci" size="md" @tap="play(false)" />
            <IconButton
              v-if="kind !== 'offline'"
              :icon="dlState === 'done' ? 'downloaded' : 'download'"
              variant="tonal"
              size="md"
              :selected="dlState === 'done' ? true : undefined"
              label="Scarica"
              @tap="toggleDownload"
            >
              <view v-if="dlState === 'pending'" class="cp-dl-dot" :style="{ backgroundColor: surface.chipText }" />
            </IconButton>
            <IconButton v-if="ruleList" class="cp-gap" icon="sliders" variant="tonal" size="md" label="Modifica le regole" @tap="ruleOpen = true" />
            <IconButton
              v-if="kind !== 'smart' && kind !== 'offline'"
              class="cp-gap"
              :icon="kind === 'local' ? 'edit' : kind === 'liked' ? 'heartFill' : (isShow ? following : isSaved) ? 'check' : 'plus'"
              variant="tonal"
              size="md"
              :selected="kind === 'local' || kind === 'liked' ? undefined : isShow ? following : isSaved"
              :label="kind === 'local' ? 'Modifica' : isShow ? (following ? 'Segui già' : 'Segui') : 'Salva'"
              @tap="kind === 'local' ? startEdit() : toggleSave()"
            />
          </view>

          <!-- playlist con gli amici: chi c'è e il link per invitare -->
          <view v-if="kind === 'local' && localPlaylist" class="row cp-shared" :style="{ backgroundColor: surface.chipBg }" @tap="inviteFriends">
            <Icon name="together" :size="20" :color="surface.chipText" />
            <view class="fill cp-shared-text">
              <text class="cp-shared-t" :style="{ color: surface.chipText }">{{ localPlaylist.shared ? 'Playlist con gli amici' : 'Falla insieme agli amici' }}</text>
              <text class="cp-shared-s" text-maxline="1" :style="{ color: surface.chipText }">{{ sharedSub }}</text>
            </view>
            <text class="cp-shared-cta" :style="{ color: surface.chipText }">{{ sharing ? '…' : 'Invita' }}</text>
          </view>

          <view v-if="isShow && followSub" class="row cp-follow">
            <view class="cp-follow-chip" :style="followSub.autoDownload ? { backgroundColor: surface.chipBg } : { borderColor: surface.hairline, borderWidth: '1px' }" @tap="podcasts.setAutoDownload(props.id, !followSub.autoDownload)">
              <Icon :name="followSub.autoDownload ? 'check' : 'download'" :size="16" :color="followSub.autoDownload ? surface.chipText : surface.text2" />
              <text class="cp-follow-t" :style="{ color: followSub.autoDownload ? surface.chipText : surface.text2 }">Scarica da solo i nuovi episodi</text>
            </view>
          </view>

          <view v-if="view.description" class="cp-desc" @tap="descOpen = !descOpen">
            <text class="cp-desc-text" :text-maxline="descOpen ? undefined : '2'" :style="{ color: surface.text2 }">{{ view.description }}</text>
            <text v-if="!descOpen" class="cp-desc-more" :style="{ color: surface.text1 }">Altro</text>
          </view>

          <!-- segnalibri del programma -->
          <view v-if="showBookmarks.length" class="cp-bm">
            <text class="cp-bm-h" :style="{ color: surface.text2 }">I tuoi segnalibri</text>
            <view v-for="b in showBookmarks" :key="b.id" class="row cp-bm-row" @tap="player.playFrom(b.track, b.pos)">
              <view class="cp-bm-time" :style="{ backgroundColor: surface.chipBg }">
                <Icon name="bookmarkFill" :size="14" :color="surface.chipText" />
                <text class="cp-bm-time-t" :style="{ color: surface.chipText }">{{ formatTime(b.pos) }}</text>
              </view>
              <text class="fill cp-bm-t" text-maxline="1" :style="{ color: surface.text1 }">{{ b.track.title }}</text>
              <view class="cp-bm-x" @tap.stop="removeBookmark(b.id)" :accessibility-element="true" :accessibility-label="iconLabel('close')"><Icon name="close" :size="16" :color="surface.text2" /></view>
            </view>
          </view>

          <!-- brani -->
          <view class="cp-tracks" :style="{ borderTopColor: surface.hairline }">
            <Skeleton v-if="pending" variant="list" :rows="6" />
            <StateView
              v-else-if="!view.tracks.length"
              kind="empty"
              :title="ruleList ? 'Nessun brano, per ora' : kind === 'liked' ? 'Nessun brano preferito' : kind === 'offline' ? 'Nessun brano scaricato' : 'Playlist vuota'"
              :message="ruleList ? 'Si riempie da sola quando qualche brano rispetta le regole' : kind === 'offline' ? 'Apri un album o una playlist e tocca «Scarica» per ascoltarli senza rete' : 'Usa il menu ⋯ di un brano per aggiungerlo qui'"
            />
            <VirtualRows v-slot="{ item: t, i }" :items="view.tracks" :scroll="scrollY">
            <TrackRow
              :key="`${t.id}-${i}`"
              :track="t"
              :number="isAlbum ? i + 1 : undefined"
              :show-artwork="!isAlbum"
              :show-duration="isAlbum"
              :meta="isAlbum ? artistNames(t.artists, '') : undefined"
              :playlist-id="kind === 'local' ? id : null"
              @play="playAt(i)"
            />
            </VirtualRows>
          </view>

          <text v-if="view.footer && view.tracks.length" class="cp-footer" :style="{ color: surface.text3 }">{{ view.footer }}</text>
          </SurfaceBody>
        </template>

        <view class="bottom-spacer" />
      </view>
    </scroll-view>
    <RuleSheet v-if="kind === 'smart'" :open="ruleOpen" :pl="ruleList" @close="ruleOpen = false" />
    <PlaylistEditSheet v-if="kind === 'local'" :open="editOpen" :pl="localPlaylist" @close="editOpen = false" />
  </view>
</template>

<style>
.cp-shared {
  align-items: center;
  margin: 24px 20px 12px 20px;
  padding: 12px 16px;
  border-radius: var(--shape-card);
}
.cp-shared-text {
  margin-left: 12px;
}
.cp-shared-t {
  font-size: var(--fs-body-l);
  font-weight: 700;
}
.cp-shared-s {
  font-size: var(--fs-body-s);
  opacity: 0.85;
  margin-top: 2px;
}
.cp-shared-cta {
  font-size: var(--fs-label-l);
  font-weight: 700;
  margin-left: 10px;
}

.cp-dl-dot {
  position: absolute;
  right: 12px;
  top: 12px;
  width: 7px;
  height: 7px;
  border-radius: 4px;
  animation: sk-pulse 1s ease-in-out infinite;
}
.cp-hero-text {
  align-items: center;
  padding: 0 24px 16px 24px;
}
.cp-title {
  font-size: var(--fs-headline-s);
  font-weight: 700;
  text-align: center;
}
.cp-artist {
  margin-top: 4px;
  font-size: var(--fs-title-l);
  font-weight: 500;
  text-align: center;
}
.cp-kicker {
  margin-top: 4px;
  font-size: var(--fs-body-s);
  font-weight: 600;
  text-align: center;
}
.cp-actions {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  padding: 8px 24px 0 24px;
}
.cp-gap {
  margin-left: 8px;
}
/* M3 Expressive: pulsante principale largo al centro, tonali ai lati */
.cp-play {
  margin: 0 12px;
  min-width: 148px;
}
.cp-desc {
  padding: 20px 20px 0 20px;
}
.cp-desc-text {
  font-size: var(--fs-body-s);
  line-height: 18px;
}
.cp-desc-more {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  font-weight: 600;
}
.cp-tracks {
  margin-top: 16px;
  padding-top: 8px;
  border-top-width: 0.5px;
  border-top-style: solid;
}
.cp-footer {
  padding: 16px 20px 0 20px;
  font-size: var(--fs-body-s);
}
.cp-edit {
  display: flex;
  flex-direction: row;
  align-items: center;
  align-self: stretch;
}
.cp-input {
  flex: 1;
  height: 44px;
  padding: 0 16px;
  border-radius: var(--shape-m);
  font-size: var(--fs-title-m);
  font-weight: 700;
}
.cp-input::placeholder {
  color: var(--md-on-surface-variant);
}
.cp-edit-ok {
  width: 44px;
  height: 44px;
  margin-left: 12px;
  border-radius: 22px;
  align-items: center;
  justify-content: center;
}
.cp-follow {
  padding: 0 20px 12px 20px;
}
.cp-follow-chip {
  flex-direction: row;
  align-items: center;
  height: 34px;
  padding: 0 14px;
  border-radius: 17px;
  border-style: solid;
  border-width: 0;
}
.cp-follow-t {
  margin-left: 8px;
  font-size: var(--fs-body-m);
  font-weight: 500;
}
.cp-bm {
  margin: 4px 20px 10px 20px;
}
.cp-bm-h {
  margin-bottom: 6px;
  font-size: var(--fs-body-m);
  font-weight: 500;
}
.cp-bm-row {
  align-items: center;
  height: 48px;
}
.cp-bm-time {
  flex-direction: row;
  align-items: center;
  height: 30px;
  padding: 0 10px;
  margin-right: 12px;
  border-radius: 15px;
}
.cp-bm-time-t {
  margin-left: 5px;
  font-size: var(--fs-body-s);
  font-weight: 600;
}
.cp-bm-t {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.cp-bm-x {
  width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
}
</style>
