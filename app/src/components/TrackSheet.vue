<script setup lang="ts">
import { ink, status } from '../utils/tokens'
import { computed, ref, shallowRef, watch } from 'vue-lynx'

import { api } from '../api/client'
import { useNav } from '../composables/useNav'
import { safeAreaBottom } from '../config'
import { useLibraryStore } from '../stores/library'
import { useOfflineStore } from '../stores/offline'
import { usePlayerStore } from '../stores/player'
import { useUiStore } from '../stores/ui'
import { artistNames } from '../utils/format'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import PlaylistCover from './PlaylistCover.vue'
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
watch(
  track,
  async (t) => {
    views.value = undefined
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
      run: () => done(library.toggleLike(t) ? 'Aggiunto a Brani che ti piacciono' : 'Rimosso da Brani che ti piacciono'),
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
  if (!t.podcast) list.splice(list.findIndex((a) => a.key === 'share'), 0, { key: 'dedica', label: 'Dedica a qualcuno…', icon: 'heart', run: () => (ui.closeSheet(), (ui.dedica = { mode: 'send', track: t })) })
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

      <view v-if="ui.sheetMode === 'actions'" class="sheet-list">
        <view v-for="a in actions" :key="a.key" class="sheet-item" @tap="a.run()">
          <Icon :name="a.icon" :size="24" :color="a.danger ? status.danger : ink.secondary" />
          <text class="sheet-item-text sheet-item-text--lead" :style="a.danger ? { color: status.danger } : undefined">{{ a.label }}</text>
        </view>
      </view>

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
                <text class="sheet-sub">{{ pl.tracks.length }} brani</text>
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
  max-height: 80%;
}
.sheet-head {
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 0 24px 16px 24px;
  border-bottom-width: 1px;
  border-bottom-style: solid;
  border-bottom-color: var(--md-outline-variant);
}
.sheet-views {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  font-weight: 600;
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
</style>
