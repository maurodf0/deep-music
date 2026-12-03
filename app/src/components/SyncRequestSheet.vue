<script setup lang="ts">
import { computed, ref } from 'vue-lynx'

import { safeAreaBottom } from '../config'
import { usePrefsStore } from '../stores/prefs'
import { PLATFORM_ICON, useSyncStore } from '../stores/sync'
import BottomSheet from './BottomSheet.vue'

/**
 * «Telefono Android vuole collegarsi»: richiesta di un nuovo dispositivo con
 * lo stesso account Google (vedi bridge/src/accountlink.ts). Le credenziali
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
  <BottomSheet :open="!!req" :z="90" panel-class="sr-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="later">
    <template v-if="req">
      <text class="sr-emoji">{{ PLATFORM_ICON[req.platform] ?? '📱' }}</text>
      <text class="sr-title">{{ req.name }} vuole collegarsi</text>
      <text class="sr-sub">Ha lo stesso account Google. Se consenti riceverà libreria, statistiche e preferenze. Controlla che sul suo schermo ci sia lo stesso codice:</text>
      <view class="sr-code"><text class="sr-code-t">{{ req.code }}</text></view>
      <view class="row sr-actions">
        <view class="sr-btn sr-btn--ghost" @tap="answer(false)"><text class="sr-btn-t">Rifiuta</text></view>
        <view class="sr-btn" :style="{ backgroundColor: prefs.accent.colors[0] }" @tap="answer(true)">
          <text class="sr-btn-t" :style="{ color: prefs.onAccent }">Consenti</text>
        </view>
      </view>
    </template>
  </BottomSheet>
</template>

<style>
.sr-sheet {
  padding-left: 22px;
  padding-right: 22px;
  align-items: center;
  background-image: linear-gradient(180deg, #1f1f28 0%, #141419 100%);
}
.sr-emoji {
  margin-top: 6px;
  font-size: 40px;
}
.sr-title {
  margin-top: 10px;
  font-size: 21px;
  font-weight: 800;
  color: #ffffff;
  text-align: center;
}
.sr-sub {
  margin-top: 8px;
  font-size: 14px;
  line-height: 20px;
  color: rgba(255, 255, 255, 0.7);
  text-align: center;
}
.sr-code {
  margin-top: 16px;
  padding: 12px 28px;
  border-radius: 18px;
  background-color: rgba(255, 255, 255, 0.08);
}
.sr-code-t {
  font-size: 34px;
  font-weight: 800;
  letter-spacing: 8px;
  color: #ffffff;
}
.sr-actions {
  margin-top: 22px;
  align-self: stretch;
}
.sr-btn {
  flex: 1;
  height: 50px;
  margin: 0 5px;
  border-radius: 25px;
  align-items: center;
  justify-content: center;
}
.sr-btn--ghost {
  background-color: rgba(255, 255, 255, 0.1);
}
.sr-btn-t {
  font-size: 16px;
  font-weight: 800;
  color: #ffffff;
}
</style>
