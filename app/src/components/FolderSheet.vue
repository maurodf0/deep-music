<script setup lang="ts">
import { ref, watch } from 'vue-lynx'

import { safeAreaBottom } from '../config'
import { useLibraryStore, type PlaylistFolder } from '../stores/library'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'

/**
 * Cartelle in Libreria. Senza `folder` crea una cartella nuova; con `folder`
 * la rinomina o la elimina (le playlist dentro tornano in Libreria).
 */
const props = defineProps<{ open: boolean; folder?: PlaylistFolder | null }>()
const emit = defineEmits<{ close: []; created: [id: string] }>()

const library = useLibraryStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const bottom = safeAreaBottom()
const name = ref('')

watch(
  () => props.open,
  (open) => {
    if (open) name.value = props.folder?.name ?? ''
  },
)

function save() {
  if (props.folder) {
    library.renameFolder(props.folder.id, name.value)
  } else {
    const f = library.createFolder(name.value)
    ui.showToast(`Creata la cartella «${f.name}»`, { icon: 'check' })
    emit('created', f.id)
  }
  emit('close')
}

function remove() {
  const f = props.folder
  if (!f) return
  const undo = library.deleteFolder(f.id)
  ui.showToast(`Eliminata la cartella «${f.name}»`, { icon: 'trash', action: { label: 'Annulla', run: undo } })
  emit('close')
}
</script>

<template>
  <BottomSheet :open="open" :z="86" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="emit('close')">
    <view class="row fs-head">
      <view class="dk-badge fs-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <Icon name="folder" :size="26" :color="prefs.onAccent" />
      </view>
      <view class="fill">
        <text class="dk-title fs-title">{{ folder ? 'Modifica cartella' : 'Nuova cartella' }}</text>
        <text class="dk-sub fs-sub">{{ folder ? 'Le playlist restano al loro posto' : 'Per tenere insieme playlist simili' }}</text>
      </view>
    </view>
    <input class="fs-input" :value="name" placeholder="Es. Palestra, Lavoro, Viaggi" :maxlength="40" confirm-type="done" @input="(e: any) => (name = e.detail.value)" @confirm="save" />
    <text v-if="folder" class="dk-sub">Per mettere una playlist in questa cartella aprila e tocca «Modifica».</text>
    <view class="dk-actions">
      <M3Button v-if="folder" label="Elimina" icon="trash" variant="text" size="md" @tap="remove" />
      <M3Button v-else label="Annulla" variant="text" size="md" @tap="emit('close')" />
      <view class="dk-gap" />
      <M3Button :label="folder ? 'Salva' : 'Crea'" icon="check" size="md" @tap="save" />
    </view>
  </BottomSheet>
</template>

<style>
.fs-input::placeholder {
  color: var(--md-on-surface-variant);
}
.fs-head {
  align-items: center;
  margin-bottom: 18px;
}
.fs-badge {
  margin-right: 16px;
}
.fs-title {
  margin-top: 0;
  font-size: var(--fs-headline-s);
}
.fs-sub {
  margin-top: 2px;
}
.fs-input {
  height: 50px;
  padding: 0 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-title-m);
  font-weight: 500;
  color: #ffffff;
  background-color: rgba(255, 255, 255, 0.08);
}
</style>
