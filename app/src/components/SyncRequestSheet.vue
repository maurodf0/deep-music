<script setup lang="ts">
import { computed, ref } from 'vue-lynx'

import { safeAreaBottom } from '../config'
import { usePrefsStore } from '../stores/prefs'
import { platformIcon, useSyncStore } from '../stores/sync'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'

/**
 * «PC Windows vuole collegarsi»: richiesta di un nuovo dispositivo con lo
 * stesso account Google (vedi bridge/src/accountlink.ts). Le credenziali
 * partono solo con «Consenti».
 */
const sync = useSyncStore()
const prefs = usePrefsStore()
const bottom = safeAreaBottom()
const closed = ref(new Set<string>())
const req = computed(() => (sync.status.requests ?? []).find((r) => !closed.value.has(r.rid)) ?? null)

function answer(allow: boolean) {
  const r = req.value
  if (!r) return
  closed.value = new Set([...closed.value, r.rid])
  void sync.answer(r.rid, allow)
}
function later() {
  if (req.value) closed.value = new Set([...closed.value, req.value.rid])
}
</script>

<template>
  <BottomSheet :open="!!req" :z="90" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="later">
    <view v-if="req" class="dk-center">
      <view class="dk-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <Icon :name="platformIcon(req.platform)" :size="28" :color="prefs.onAccent" />
      </view>
      <text class="dk-title">{{ req.name }} vuole collegarsi</text>
      <text class="dk-sub">Usa il tuo stesso account Google. Se consenti riceve libreria, statistiche e preferenze. Controlla che sul suo schermo ci sia questo codice:</text>
      <view class="dk-code"><text class="dk-code-t">{{ req.code }}</text></view>
      <view class="dk-actions">
        <M3Button label="Rifiuta" variant="tonal" size="md" @tap="answer(false)" />
        <view class="dk-gap" />
        <M3Button label="Consenti" size="md" @tap="answer(true)" />
      </view>
    </view>
  </BottomSheet>
</template>
