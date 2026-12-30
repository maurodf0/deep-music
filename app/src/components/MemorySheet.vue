<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue-lynx'

import { safeAreaBottom } from '../config'
import { track as countUse } from '../services/usage'
import { useLibraryStore } from '../stores/library'
import { useUiStore } from '../stores/ui'
import { artistNames, longDate } from '../utils/format'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import TextArea from './TextArea.vue'
import M3Button from './m3/M3Button.vue'

/** Un ricordo legato a un brano: si scrive qui e torna in Home negli anni dopo e nel riepilogo. */
const library = useLibraryStore()
const ui = useUiStore()
const bottom = safeAreaBottom()
const text = ref('')
/** resta mentre il foglio scende */
const shown = shallowRef(ui.memory)
const existing = computed(() => library.state.memories.find((m) => m.id === shown.value?.id))

watch(
  () => ui.memory,
  (m) => {
    if (!m) return
    shown.value = m
    text.value = existing.value?.text ?? ''
  },
  { immediate: true },
)
const close = () => (ui.memory = null)

function save() {
  const m = shown.value
  if (!m || !text.value.trim()) return
  library.saveMemory(m.track, text.value, m.id)
  close()
  if (m.id) return
  countUse('memory')
  ui.showToast('Ricordo salvato: lo ritrovi in Libreria', { icon: 'edit' })
}
function remove() {
  const id = shown.value?.id
  if (!id) return
  const undo = library.deleteMemory(id)
  close()
  ui.showToast('Ricordo eliminato', { icon: 'trash', action: { label: 'Annulla', run: undo } })
}
</script>

<template>
  <BottomSheet :open="!!ui.memory" :z="88" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <template v-if="shown">
      <text class="dk-title mm-title">{{ existing ? 'Il tuo ricordo' : 'Aggiungi un ricordo' }}</text>
      <view class="row mm-track">
        <Artwork :src="shown.track.artwork" :size="52" :seed="shown.track.id" :radius="10" />
        <view class="fill mm-track-text">
          <text class="mm-track-t" text-maxline="1">{{ shown.track.title }}</text>
          <text class="mm-track-s" text-maxline="1">{{ existing ? longDate(existing.at) : artistNames(shown.track.artists, '') }}</text>
        </view>
      </view>
      <TextArea v-model="text" class="mm-input" placeholder="Dove eri, con chi, cosa ti ricorda" :maxlength="400" />
      <text class="mm-note">Lo vedi solo tu. Torna in Home negli stessi giorni degli anni prossimi, e nel riepilogo dell'anno.</text>
      <view class="dk-actions">
        <M3Button v-if="existing" label="Elimina" icon="trash" variant="text" size="md" @tap="remove" />
        <M3Button v-else label="Annulla" variant="text" size="md" @tap="close" />
        <view class="dk-gap" />
        <M3Button label="Salva" icon="check" size="md" :disabled="!text.trim()" @tap="save" />
      </view>
    </template>
  </BottomSheet>
</template>

<style>
.mm-title {
  margin-top: 0;
}
.mm-track {
  align-items: center;
  margin: 16px 0;
}
.mm-track-text {
  margin-left: 14px;
}
.mm-track-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--md-on-surface);
}
.mm-track-s {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  color: var(--md-on-surface-variant);
}
.mm-input {
  height: 120px;
  padding: 14px 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-body-l);
  color: var(--md-on-surface);
  background-color: var(--md-surface-container-highest);
}
.mm-input::placeholder {
  color: var(--md-on-surface-variant);
}
.mm-note {
  margin-top: 10px;
  font-size: var(--fs-body-s);
  line-height: 18px;
  color: var(--md-on-surface-variant);
}
</style>
