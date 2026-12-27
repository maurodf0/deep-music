<script setup lang="ts">
import { ink, status } from '../utils/tokens'
import { computed, ref, shallowRef, watch } from 'vue-lynx'

import { api } from '../api/client'
import { useNav } from '../composables/useNav'
import { safeAreaBottom, screenHeight } from '../config'
import { useLibraryStore } from '../stores/library'
import { useOfflineStore } from '../stores/offline'
import { usePlayerStore } from '../stores/player'
import { useUiStore } from '../stores/ui'
import { artistNames, formatTime, nTracks } from '../utils/format'
import type { Track, TrackCredits } from '../../../shared/music'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import PlaylistCover from './PlaylistCover.vue'
import { useCircleStore } from '../stores/circle'
import { useFriendsStore } from '../stores/friends'
import { track as countUse } from '../services/usage'
import { useTogetherStore } from '../stores/together'
import { blockSheetDrag } from '../composables/sheetDrag'
import type { IconName } from './icons'

const ui = useUiStore()
const player = usePlayerStore()
const library = useLibraryStore()
const nav = useNav()
const offline = useOfflineStore()
const bottom = safeAreaBottom()

/** resta l'ultimo brano mentre il drawer scende: il contenuto non sparisce a metà animazione */
const track = shallowRef(ui.sheetTrack)
watch(
  () => ui.sheetTrack,
  (t) => t && (track.value = t),
)

/** riproduzioni ufficiali del brano (da YouTube Music) */
const views = ref<string | undefined>()
const viewsCache = new Map<string, string | undefined>()
/** crediti ufficiali (autori, etichetta, data) quando YouTube Music li pubblica */
const credits = ref<TrackCredits | undefined>()
const creditsLoading = ref(false)
const creditsCache = new Map<string, TrackCredits | undefined>()
async function loadCredits(t: Track) {
  if (creditsCache.has(t.id)) {
    credits.value = creditsCache.get(t.id)
    return
  }
  creditsLoading.value = true
  try {
    const info = await api.track(t.id)
    creditsCache.set(t.id, info.credits)
    if (ui.sheetTrack?.id === t.id) credits.value = info.credits
  } catch {
    /* restano i dati del brano */
  } finally {
    creditsLoading.value = false
  }
}
watch(
  track,
  async (t) => {
    views.value = undefined
    credits.value = undefined
    if (!t) return
    if (t.plays) {
      views.value = t.plays
      return
    }
    if (viewsCache.has(t.id)) {
      views.value = viewsCache.get(t.id)
      return
    }
    try {
      const info = await api.track(t.id)
      viewsCache.set(t.id, info.viewsLabel)
      if (ui.sheetTrack?.id === t.id) views.value = info.viewsLabel
    } catch {
      /* le statistiche sono un di più */
    }
  },
  { immediate: true },
)
const together = useTogetherStore()
const circle = useCircleStore()
const friends = useFriendsStore()
const liked = computed(() => (track.value ? library.isLiked(track.value.id) : false))

interface Action {
  key: string
  label: string
  icon: IconName
  run: () => void
  danger?: boolean
}

const actions = computed<Action[]>(() => {
  const t = track.value
  if (!t) return []
  const list: Action[] = [
    { key: 'next', label: 'Riproduci dopo', icon: 'playNext', run: () => (player.playNext(t), done('In riproduzione dopo questo brano')) },
    { key: 'queue', label: 'Aggiungi alla coda', icon: 'addList', run: () => (player.addToQueue(t), done('Aggiunto alla coda')) },
    { key: 'radio', label: 'Avvia radio del brano', icon: 'radio', run: () => (player.startRadio(t), done()) },
    {
      key: 'like',
      label: liked.value ? 'Non mi piace più' : 'Mi piace',
      icon: liked.value ? 'heartFill' : 'heart',
      run: () => (library.toggleLike(t), done()),
    },
    { key: 'playlist', label: 'Aggiungi a una playlist…', icon: 'plus', run: () => (ui.sheetMode = 'add-to-playlist') },
    offline.isDownloaded(t.id)
      ? { key: 'dl', label: 'Rimuovi download', icon: 'downloaded', run: () => (offline.remove([t.id]), done('Download rimosso')) }
      : {
          key: 'dl',
          label: offline.isPending(t.id) ? 'Download in corso…' : 'Scarica per l\'ascolto offline',
          icon: 'download',
          run: () => (offline.download([t]), done('Scarico il brano…')),
        },
    ...(together.active && !together.isHost
      ? [{ key: 'suggest', label: `Proponi a ${together.host?.name ?? 'chi conduce'}`, icon: 'together' as IconName, run: () => (together.suggest(t), done()) }]
      : []),
    {
      key: 'share',
      label: 'Condividi…',
      icon: 'share',
      run: () => ui.openShare({ kind: 'track', id: t.id, title: t.title, subtitle: artistNames(t.artists, ''), artwork: t.artwork, duration: t.duration }),
    },
  ]
  if (!t.podcast) list.splice(list.findIndex((a) => a.key === 'share'), 0, { key: 'credits', label: 'Crediti e info', icon: 'info', run: () => ((ui.sheetMode = 'credits'), void loadCredits(t)) })
  if (!t.podcast) list.splice(list.findIndex((a) => a.key === 'share'), 0, { key: 'dedica', label: 'Dedica a qualcuno…', icon: 'heart', run: () => (ui.closeSheet(), (ui.dedica = { mode: 'send', track: t })) })
  if (!t.podcast) {
    const at = () => list.findIndex((a) => a.key === 'share')
    const old = library.memoriesOf(t.id)[0]
    list.splice(at(), 0, { key: 'memory', label: old ? 'Il tuo ricordo' : 'Aggiungi un ricordo…', icon: 'edit', run: () => (ui.closeSheet(), (ui.memory = { track: t, id: old?.id })) })
    if (friends.on && circle.mine?.id !== t.id) list.splice(at(), 0, { key: 'day', label: 'Scegli come brano del giorno', icon: 'sparkle', run: () => (ui.closeSheet(), circle.pick(t), countUse('day-pick')) })
  }
  if (t.album?.id) list.push({ key: 'album', label: "Vai all'album", icon: 'disc', run: () => (nav.openAlbum(t.album), done()) })
  const artist = t.artists.find((a) => a.id)
  if (artist) list.push({ key: 'artist', label: "Vai all'artista", icon: 'user', run: () => (nav.openArtist(artist), done()) })
  if (!t.podcast) {
    const hiddenT = library.isTrackHidden(t.id)
    list.push({
      key: 'hide',
      label: hiddenT ? 'Mostra di nuovo il brano' : 'Non propormi questo brano',
      icon: hiddenT ? 'eye' : 'eyeOff',
      run: () => {
        if (hiddenT) return (library.unhideTrack(t.id), done('Il brano torna in radio e mix'))
        const undo = library.hideTrack(t)
        ui.closeSheet()
        ui.showToast('Niente più questo brano in radio, mix e casuale', { icon: 'eyeOff', action: { label: 'Annulla', run: undo } })
      },
    })
    const main = t.artists[0]
    if (main?.name && !library.isArtistHidden(main))
      list.push({
        key: 'hideArtist',
        label: `Non propormi ${main.name}`,
        icon: 'eyeOff',
        run: () => {
          const undo = library.hideArtist(main)
          ui.closeSheet()
          ui.showToast(`Niente più ${main.name} in radio, mix e casuale`, { icon: 'eyeOff', action: { label: 'Annulla', run: undo } })
        },
      })
  }
  if (ui.sheetPlaylistId) {
    const pid = ui.sheetPlaylistId
    list.push({ key: 'remove', label: 'Rimuovi dalla playlist', icon: 'trash', danger: true, run: () => {
        const undo = library.removeFromPlaylist(pid, t.id)
        ui.closeSheet()
        ui.showToast('Rimosso dalla playlist', { icon: 'trash', action: { label: 'Annulla', run: undo } })
      },
    })
  }
  return list
})

function done(message?: string) {
  ui.closeSheet()
  if (message) ui.showToast(message)
}

function addTo(playlistId: string, name: string) {
  if (!track.value) return
  const added = library.addToPlaylist(playlistId, track.value)
  done(added ? `Aggiunto a «${name}»` : `Già presente in «${name}»`)
}

function createAndAdd() {
  if (!track.value) return
  const pl = library.createPlaylist(`Playlist ${library.state.playlists.length + 1}`, track.value)
  done(`Creata «${pl.name}»`)
}

/** elenco delle azioni: alto quanto serve; su schermi bassi scorre invece di schiacciare la testata */
const actionsH = computed(() => {
  const want = actions.value.length * 56 + 16
  const max = Math.round(screenHeight() * 0.86) - 128 - bottom
  return { h: Math.min(want, max), scroll: want > max }
})
</script>

<template>
  <BottomSheet :open="!!ui.sheetTrack" :z="80" panel-class="sheet" :panel-style="{ paddingBottom: `${bottom + 12}px` }" @close="ui.closeSheet()">
    <template v-if="track">
      <view class="sheet-head">
        <Artwork :src="track.artwork" :size="52" :seed="track.id" :radius="8" />
        <view class="sheet-head-text">
          <text class="sheet-title" text-maxline="1">{{ track.title }}</text>
          <text class="sheet-sub" text-maxline="1">{{ artistNames(track.artists) }}</text>
          <text v-if="views" class="sheet-views" text-maxline="1">{{ views }} riproduzioni</text>
        </view>
      </view>

      <scroll-view v-if="ui.sheetMode === 'actions'" :style="{ height: `${actionsH.h}px` }" scroll-orientation="vertical" :enable-scroll="actionsH.scroll" @touchstart="actionsH.scroll && blockSheetDrag()">
        <view class="sheet-list">
        <view v-for="a in actions" :key="a.key" class="sheet-item" @tap="a.run()">
          <Icon :name="a.icon" :size="24" :color="a.danger ? status.danger : ink.secondary" />
          <text class="sheet-item-text sheet-item-text--lead" :style="a.danger ? { color: status.danger } : undefined">{{ a.label }}</text>
        </view>
        </view>
      </scroll-view>

      <scroll-view v-else-if="ui.sheetMode === 'credits'" class="sheet-scroll" scroll-orientation="vertical" @touchstart="blockSheetDrag">
        <view class="cr">
          <view class="cr-row" @tap="ui.sheetMode = 'actions'">
            <Icon name="chevronLeft" :size="20" :color="ink.secondary" />
            <text class="cr-back">Indietro</text>
          </view>
          <view class="cr-item"><text class="cr-k">Titolo</text><text class="cr-v">{{ track.title }}</text></view>
          <view class="cr-item"><text class="cr-k">Artisti</text><text class="cr-v">{{ artistNames(track.artists) }}</text></view>
          <view v-if="track.album?.name" class="cr-item"><text class="cr-k">Album</text><text class="cr-v">{{ track.album.name }}</text></view>
          <view v-if="track.duration" class="cr-item"><text class="cr-k">Durata</text><text class="cr-v">{{ formatTime(track.duration) }}</text></view>
          <view v-if="views" class="cr-item"><text class="cr-k">Riproduzioni</text><text class="cr-v">{{ views }}</text></view>
          <view v-if="credits?.released" class="cr-item"><text class="cr-k">Uscita</text><text class="cr-v">{{ credits.released }}</text></view>
          <view v-for="r in credits?.roles ?? []" :key="r.role + r.names" class="cr-item"><text class="cr-k">{{ r.role }}</text><text class="cr-v">{{ r.names }}</text></view>
          <view v-if="credits?.distributor" class="cr-item"><text class="cr-k">Distribuzione</text><text class="cr-v">{{ credits.distributor }}</text></view>
          <text v-if="credits?.rights" class="cr-rights">{{ credits.rights }}</text>
          <text v-if="creditsLoading" class="cr-note">Cerco i crediti…</text>
          <text v-else-if="!credits" class="cr-note">YouTube Music non pubblica altri crediti per questo brano.</text>
        </view>
      </scroll-view>

      <scroll-view v-else class="sheet-scroll" scroll-orientation="vertical" @touchstart="blockSheetDrag">
        <view class="sheet-list">
          <view class="sheet-item" @tap="createAndAdd">
            <view class="row">
              <view class="sheet-new"><Icon name="plus" :size="20" /></view>
              <text class="sheet-item-text">Nuova playlist</text>
            </view>
          </view>
          <view v-for="pl in library.state.playlists" :key="pl.id" class="sheet-item" @tap="addTo(pl.id, pl.name)">
            <view class="row fill">
              <PlaylistCover class="sheet-pl-cover" :pl="pl" :size="40" :radius="8" />
              <view class="fill">
                <text class="sheet-item-text" text-maxline="1">{{ pl.name }}</text>
                <text class="sheet-sub">{{ nTracks(pl.tracks.length) }}</text>
              </view>
            </view>
          </view>
        </view>
      </scroll-view>
    </template>
  </BottomSheet>
</template>

<style>
.sheet {
  max-height: 86%;
}
.sheet-head {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-shrink: 0;
  padding: 0 24px 16px 24px;
  border-bottom-width: 1px;
  border-bottom-style: solid;
  border-bottom-color: var(--md-outline-variant);
}
.sheet-views {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  line-height: 18px;
  font-weight: 500;
  color: var(--md-primary);
}
.sheet-head-text {
  flex: 1;
  margin-left: 12px;
}
.sheet-title {
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.sheet-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  line-height: 20px;
  color: var(--md-on-surface-variant);
}
.sheet-scroll {
  height: 360px;
}
.sheet-list {
  padding: 8px 0;
}
.sheet-item {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  margin: 0 12px;
  padding: 0 12px;
  border-radius: var(--shape-l);
}
.sheet-item:active {
  background-color: var(--md-surface-container-highest);
}
.sheet-item-text {
  font-size: var(--fs-body-l);
  color: var(--md-on-surface);
}
.sheet-item-text--lead {
  flex: 1;
  margin-left: 16px;
}
.sheet-new {
  width: 40px;
  height: 40px;
  border-radius: var(--shape-m);
  background-color: var(--md-secondary-container);
  align-items: center;
  justify-content: center;
  margin-right: 12px;
}
.sheet-pl-cover {
  width: 40px;
  height: 40px;
  border-radius: var(--shape-s);
  margin-right: 12px;
}
/* crediti e info */
.cr {
  padding: 8px 24px 16px 24px;
}
.cr-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 44px;
}
.cr-back {
  margin-left: 4px;
  font-size: var(--fs-body-m);
  color: var(--md-on-surface-variant);
}
.cr-item {
  padding: 10px 0;
  border-bottom-width: 1px;
  border-bottom-style: solid;
  border-bottom-color: var(--md-outline-variant);
}
.cr-k {
  font-size: var(--fs-body-s);
  color: var(--md-on-surface-variant);
}
.cr-v {
  margin-top: 2px;
  font-size: var(--fs-body-l);
  color: var(--md-on-surface);
}
.cr-rights,
.cr-note {
  margin-top: 12px;
  font-size: var(--fs-body-s);
  color: var(--md-on-surface-variant);
}
</style>
