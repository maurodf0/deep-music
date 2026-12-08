<script setup lang="ts">
import { computed } from 'vue-lynx'

import { safeAreaBottom } from '../config'
import { usePrefsStore } from '../stores/prefs'
import { useUpdateStore } from '../stores/update'
import { ink } from '../utils/tokens'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import { blockSheetDrag } from '../composables/sheetDrag'
import { canSelfInstall } from '../services/native'

/** Foglio «Nuova versione»: novità (changelog) e pulsante Aggiorna. */
const update = useUpdateStore()
const prefs = usePrefsStore()
const bottom = safeAreaBottom()

const s = computed(() => update.status)
const busy = computed(() => update.phase === 'downloading' || update.phase === 'restarting' || update.phase === 'installing')
const apk = computed(() => s.value?.kind === 'apk')

function mb(bytes?: number) {
  return bytes ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : ''
}
function day(iso?: string) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  const months = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
  return d && m ? `${d} ${months[m - 1]} ${y}` : iso
}

const pct = computed(() => Math.round(update.progress * 100))
const label = computed(() => {
  if (update.phase === 'downloading') return apk.value && pct.value ? `Download ${pct.value}%` : 'Download in corso…'
  if (update.phase === 'installing') return 'Installazione…'
  if (update.phase === 'restarting') return 'Riavvio…'
  if (update.phase === 'permission') return 'Consenti gli aggiornamenti'
  if (update.phase === 'error') return 'Riprova'
  return 'Aggiorna ora'
})
const hint = computed(() => {
  if (update.phase === 'error') return update.error
  if (update.phase === 'permission')
    return 'Solo la prima volta: attiva «Consenti da questa fonte» per Deep, poi torna qui. Da lì in poi gli aggiornamenti si installano dall\'app.'
  if (update.phase === 'installing') return 'Se Android chiede conferma tocca «Aggiorna»: l\'app si riapre da sola.'
  if (apk.value && !canSelfInstall())
    return 'Ultima volta a mano: installa questo APK sopra quello attuale. Dalla prossima versione Deep si aggiorna da sola.'
  if (apk.value) return `${mb(s.value?.size)} · si installa dall'app e si riapre da sola, i tuoi dati restano`
  return `${mb(s.value?.size)} · l'app si riavvia da sola, la libreria e le preferenze restano`
})
function tap() {
  if (busy.value) return
  if (update.phase === 'permission') update.grant()
  else update.apply()
}
</script>

<template>
  <BottomSheet
    :open="update.open && !!s?.available"
    :z="88"
    panel-class="upd-sheet"
    :panel-style="{ paddingBottom: `${bottom + 16}px` }"
    :dismissible="!busy"
    @close="update.close()"
  >
      <view v-if="s" class="upd-inner">
        <view class="upd-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
          <Icon name="download" :size="26" :color="prefs.onAccent" />
        </view>
        <text class="upd-title">Nuova versione {{ s.version }}</text>
        <text class="upd-sub">Ora hai la {{ s.current }}</text>

        <scroll-view scroll-orientation="vertical" class="upd-notes" @touchstart="blockSheetDrag">
          <view v-for="r in s.releases" :key="r.version" class="upd-rel">
            <view class="row upd-rel-head">
              <text class="upd-rel-v">{{ r.version }}</text>
              <text class="upd-rel-d">{{ day(r.date) }}</text>
            </view>
            <view v-for="(n, i) in r.notes" :key="i" class="row upd-note">
              <view class="upd-dot" :style="{ backgroundColor: prefs.accent.colors[0] }" />
              <text class="upd-note-t">{{ n }}</text>
            </view>
          </view>
        </scroll-view>

        <view v-if="update.phase === 'downloading' && apk" class="upd-bar">
          <view class="upd-bar-fill" :style="{ width: `${pct}%`, backgroundColor: prefs.accent.colors[0] }" />
        </view>
        <view
          class="upd-cta"
          :class="{ 'upd-cta--busy': busy }"
          :style="{ backgroundColor: prefs.accent.colors[0] }"
          @tap="tap"
        >
          <text class="upd-cta-t" :style="{ color: prefs.onAccent }">{{ label }}</text>
        </view>
        <text class="upd-hint" :class="{ 'upd-hint--err': update.phase === 'error' }">{{ hint }}</text>
        <view v-if="!busy" class="upd-later" @tap="update.close()">
          <text class="upd-later-t" :style="{ color: ink.secondary }">Più tardi</text>
        </view>
      </view>
  </BottomSheet>
</template>

<style>
.upd-bar {
  align-self: stretch;
  height: 4px;
  border-radius: 2px;
  margin-top: 14px;
  background-color: rgba(255, 255, 255, 0.1);
  overflow: hidden;
}
.upd-bar-fill {
  height: 4px;
  border-radius: 2px;
  transition: width 0.4s cubic-bezier(0.32, 0.72, 0, 1);
}
.upd-sheet {
  padding-left: 20px;
  padding-right: 20px;
  background-color: var(--md-surface-container-low);
}
.upd-inner {
  align-items: center;
}
.upd-badge {
  width: 60px;
  height: 60px;
  border-radius: var(--shape-card);
  align-items: center;
  justify-content: center;
}
.upd-title {
  margin-top: 14px;
  font-size: var(--fs-title-l);
  font-weight: 800;
  color: var(--label);
}
.upd-sub {
  margin-top: 4px;
  font-size: var(--fs-body-m);
  color: var(--label-2);
}
.upd-notes {
  width: 100%;
  max-height: 300px;
  margin-top: 18px;
}
.upd-rel {
  padding: 14px 16px;
  margin-bottom: 10px;
  border-radius: var(--shape-card);
  background-color: var(--surface-3);
}
.upd-rel-head {
  align-items: baseline;
  margin-bottom: 6px;
}
.upd-rel-v {
  font-size: var(--fs-body-l);
  font-weight: 800;
  color: var(--label);
}
.upd-rel-d {
  margin-left: 8px;
  font-size: var(--fs-body-s);
  color: var(--label-3);
}
.upd-note {
  align-items: flex-start;
  margin-top: 6px;
}
.upd-dot {
  width: 6px;
  height: 6px;
  border-radius: 3px;
  margin-top: 8px;
  margin-right: 10px;
}
.upd-note-t {
  flex: 1;
  font-size: var(--fs-body-l);
  line-height: 21px;
  color: var(--label-2);
}
.upd-cta {
  width: 100%;
  height: 54px;
  margin-top: 16px;
  border-radius: 27px;
  align-items: center;
  justify-content: center;
}
.upd-cta--busy {
  opacity: 0.7;
}
.upd-cta-t {
  font-size: var(--fs-body-l);
  font-weight: 800;
}
.upd-hint {
  margin-top: 10px;
  font-size: var(--fs-body-s);
  line-height: 18px;
  text-align: center;
  color: var(--label-3);
}
.upd-hint--err {
  color: #ff8a80;
}
.upd-later {
  margin-top: 6px;
  padding: 12px 24px;
}
.upd-later-t {
  font-size: var(--fs-body-l);
  font-weight: 700;
}
</style>
