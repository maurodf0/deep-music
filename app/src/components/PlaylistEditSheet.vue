<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'

import { safeAreaBottom } from '../config'
import { blockSheetDrag } from '../composables/sheetDrag'
import { PLAYLIST_COLORS, type LocalPlaylist, type PlaylistCoverStyle, useLibraryStore } from '../stores/library'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { SHAPE_CYCLE, type ShapeName } from '../utils/shapes'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'
import M3Shape from './M3Shape.vue'
import PlaylistCover from './PlaylistCover.vue'
import { iconLabel } from '../utils/a11y'

/** Foglio «Modifica playlist»: nome e copertina. */
const props = defineProps<{ open: boolean; pl: LocalPlaylist | undefined }>()
const emit = defineEmits<{ close: [] }>()

const library = useLibraryStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const bottom = safeAreaBottom()

type Mode = 'auto' | 'design' | 'track' | 'mosaic'
const name = ref('')
const mode = ref<Mode>('auto')
const shape = ref<ShapeName>('cookie9')
const color = ref(PLAYLIST_COLORS[0])
const src = ref('')
const folder = ref<string | undefined>(undefined)

const COLORS = [...PLAYLIST_COLORS, '#1b1b23', '#c9a227']

watch(
  () => props.open,
  (open) => {
    const pl = props.pl
    if (!open || !pl) return
    name.value = pl.name
    folder.value = pl.folder && library.state.folders.some((f) => f.id === pl.folder) ? pl.folder : undefined
    const c = pl.cover
    mode.value = c ? c.kind : 'auto'
    shape.value = c?.kind === 'design' ? c.shape : SHAPE_CYCLE[pl.name.length % SHAPE_CYCLE.length]
    color.value = c?.kind === 'design' ? c.color : pl.color
    src.value = c?.kind === 'track' ? c.src : (arts.value[0] ?? '')
  },
)

const arts = computed(() => {
  const seen = new Set<string>()
  for (const t of props.pl?.tracks ?? []) if (t.artwork) seen.add(t.artwork)
  return [...seen].slice(0, 30)
})
const modes = computed(() => {
  const list: { key: Mode; label: string }[] = [
    { key: 'auto', label: 'Automatica' },
    { key: 'design', label: 'Creata da Deep' },
  ]
  if (arts.value.length) list.push({ key: 'track', label: 'Da un brano' })
  if (arts.value.length >= 4) list.push({ key: 'mosaic', label: 'Mosaico' })
  return list
})

const draftCover = computed<PlaylistCoverStyle | undefined>(() => {
  if (mode.value === 'design') return { kind: 'design', shape: shape.value, color: color.value }
  if (mode.value === 'track' && src.value) return { kind: 'track', src: src.value }
  if (mode.value === 'mosaic') return { kind: 'mosaic' }
  return undefined
})
const preview = computed<LocalPlaylist | undefined>(() =>
  props.pl ? { ...props.pl, name: name.value.trim() || props.pl.name, cover: draftCover.value } : undefined,
)

function newFolder() {
  const f = library.createFolder('')
  folder.value = f.id
  ui.showToast(`Creata «${f.name}»: puoi rinominarla in Libreria con ⋯`, { icon: 'check' })
}

function save() {
  const pl = props.pl
  if (!pl) return
  if (name.value.trim() && name.value.trim() !== pl.name) library.renamePlaylist(pl.id, name.value)
  library.setPlaylistCover(pl.id, draftCover.value)
  library.movePlaylist(pl.id, folder.value)
  emit('close')
}
</script>

<template>
  <BottomSheet :open="open" :z="86" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="emit('close')">
    <text class="dk-title pe-title">Modifica playlist</text>

    <view class="pe-preview">
      <PlaylistCover v-if="preview" :pl="preview" :size="168" :radius="18" show-name />
    </view>

    <text class="pe-label">NOME</text>
    <input class="pe-input" :value="name" placeholder="Nome della playlist" :maxlength="60" @input="(e: any) => (name = e.detail.value)" />

    <text class="pe-label">COPERTINA</text>
    <scroll-view class="h-scroll pe-row" scroll-orientation="horizontal" @touchstart="blockSheetDrag">
      <view class="row">
        <view
          v-for="m in modes"
          :key="m.key"
          class="pe-chip"
          :style="mode === m.key ? { backgroundColor: prefs.accent.colors[0] } : undefined"
          @tap="mode = m.key"
        >
          <text class="pe-chip-t" :style="mode === m.key ? { color: prefs.onAccent } : undefined">{{ m.label }}</text>
        </view>
      </view>
    </scroll-view>

    <template v-if="mode === 'design'">
      <scroll-view class="h-scroll pe-row" scroll-orientation="horizontal" @touchstart="blockSheetDrag">
        <view class="row">
          <view v-for="s in SHAPE_CYCLE" :key="s" class="pe-pick" :class="{ 'pe-pick--on': shape === s }" @tap="shape = s">
            <M3Shape :name="s" :size="30" color="#ffffff" />
          </view>
        </view>
      </scroll-view>
      <scroll-view class="h-scroll pe-row" scroll-orientation="horizontal" @touchstart="blockSheetDrag">
        <view class="row">
          <view v-for="c in COLORS" :key="c" class="pe-color" :class="{ 'pe-color--on': color === c }" :style="{ backgroundColor: c }" @tap="color = c" :accessibility-element="true" :accessibility-label="iconLabel('check')">
            <Icon v-if="color === c" name="check" :size="18" color="#ffffff" />
          </view>
        </view>
      </scroll-view>
    </template>

    <scroll-view v-else-if="mode === 'track'" class="h-scroll pe-row" scroll-orientation="horizontal" @touchstart="blockSheetDrag">
      <view class="row">
        <view v-for="a in arts" :key="a" class="pe-art" :class="{ 'pe-art--on': src === a }" @tap="src = a">
          <Artwork :src="a" :size="56" :radius="10" />
        </view>
      </view>
    </scroll-view>

    <text v-else class="dk-sub pe-hint">{{ mode === 'auto' ? 'La copertina del primo brano, e il mosaico in cima alla playlist' : 'Le copertine dei primi quattro brani' }}</text>

    <text class="pe-label">CARTELLA</text>
    <scroll-view class="h-scroll pe-row" scroll-orientation="horizontal" @touchstart="blockSheetDrag">
      <view class="row">
        <view class="pe-chip" :style="!folder ? { backgroundColor: prefs.accent.colors[0] } : undefined" @tap="folder = undefined">
          <text class="pe-chip-t" :style="!folder ? { color: prefs.onAccent } : undefined">Nessuna</text>
        </view>
        <view
          v-for="f in library.state.folders"
          :key="f.id"
          class="pe-chip row pe-chip--ic"
          :style="folder === f.id ? { backgroundColor: prefs.accent.colors[0] } : undefined"
          @tap="folder = f.id"
        >
          <Icon name="folder" :size="16" :color="folder === f.id ? prefs.onAccent : '#ffffff'" />
          <text class="pe-chip-t pe-chip-tt" :style="folder === f.id ? { color: prefs.onAccent } : undefined">{{ f.name }}</text>
        </view>
        <view class="pe-chip row pe-chip--ic pe-chip--new" @tap="newFolder">
          <Icon name="plus" :size="16" color="#ffffff" />
          <text class="pe-chip-t pe-chip-tt">Nuova cartella</text>
        </view>
      </view>
    </scroll-view>

    <view class="dk-actions">
      <M3Button label="Annulla" variant="text" size="md" @tap="emit('close')" />
      <view class="dk-gap" />
      <M3Button label="Salva" icon="check" size="md" @tap="save" />
    </view>
  </BottomSheet>
</template>

<style>
.pe-input::placeholder {
  color: var(--md-on-surface-variant);
}
.pe-title {
  margin-top: 0;
}
.pe-preview {
  align-items: center;
  margin: 16px 0 6px 0;
}
.pe-label {
  margin-top: 16px;
  margin-bottom: 8px;
  font-size: var(--fs-label-m);
  font-weight: 700;
  letter-spacing: 1px;
  color: var(--md-on-surface-variant);
}
.pe-input {
  height: 48px;
  padding: 0 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--md-on-surface);
  background-color: var(--md-surface-container-highest);
}
.pe-row {
  margin-bottom: 10px;
}
.pe-chip {
  height: 38px;
  padding: 0 16px;
  margin-right: 8px;
  border-radius: 19px;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.pe-chip--ic {
  align-items: center;
}
.pe-chip--new {
  background-color: rgba(0, 0, 0, 0);
  border-width: 1px;
  border-style: solid;
  border-color: var(--md-outline-variant);
}
.pe-chip-tt {
  margin-left: 6px;
}
.pe-chip-t {
  font-size: var(--fs-body-m);
  font-weight: 600;
  color: var(--md-on-surface);
}
.pe-pick {
  width: 48px;
  height: 48px;
  margin-right: 8px;
  border-radius: var(--shape-m);
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.pe-pick--on {
  background-color: rgba(255, 255, 255, 0.2);
}
.pe-color {
  width: 40px;
  height: 40px;
  margin-right: 10px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
}
.pe-color--on {
  border-width: 2px;
  border-style: solid;
  border-color: #ffffff;
}
.pe-art {
  margin-right: 8px;
  padding: 2px;
  border-radius: var(--shape-m);
  border-width: 2px;
  border-style: solid;
  border-color: rgba(0, 0, 0, 0);
}
.pe-art--on {
  border-color: #ffffff;
}
.pe-hint {
  margin-top: 0;
}
</style>
