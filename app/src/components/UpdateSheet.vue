<script setup lang="ts">
import { computed } from 'vue-lynx'

import { safeAreaBottom } from '../config'
import { usePrefsStore } from '../stores/prefs'
import { useUpdateStore } from '../stores/update'
import { ink } from '../utils/tokens'
import Icon from './Icon.vue'

/** Foglio «Nuova versione»: novità (changelog) e pulsante Aggiorna. */
const update = useUpdateStore()
const prefs = usePrefsStore()
const bottom = safeAreaBottom()

const s = computed(() => update.status)
const busy = computed(() => update.phase === 'downloading' || update.phase === 'restarting')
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

const label = computed(() => {
  if (update.phase === 'downloading') return 'Download in corso…'
  if (update.phase === 'restarting') return 'Riavvio…'
  if (update.phase === 'error') return 'Riprova'
  return apk.value ? 'Scarica la nuova app' : 'Aggiorna ora'
})
const hint = computed(() => {
  if (update.phase === 'error') return update.error
  if (apk.value) return 'Questa versione cambia anche la parte nativa: si scarica l\'APK da installare sopra quella attuale. I tuoi dati restano.'
  return `${mb(s.value?.size)} · l'app si riavvia da sola, la libreria e le preferenze restano`
})
</script>

<template>
  <Transition name="fade">
    <view v-if="update.open && s?.available" class="upd-root">
      <view class="upd-backdrop anim-fade" @tap="update.close()" />
      <view class="upd-sheet anim-sheet" :style="{ paddingBottom: `${bottom + 16}px` }">
        <view class="upd-grabber" />
        <view class="upd-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
          <Icon name="download" :size="26" :color="prefs.onAccent" />
        </view>
        <text class="upd-title">Nuova versione {{ s.version }}</text>
        <text class="upd-sub">Ora hai la {{ s.current }}</text>

        <scroll-view scroll-orientation="vertical" class="upd-notes">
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

        <view
          class="upd-cta"
          :class="{ 'upd-cta--busy': busy }"
          :style="{ backgroundColor: prefs.accent.colors[0] }"
          @tap="!busy && update.apply()"
        >
          <text class="upd-cta-t" :style="{ color: prefs.onAccent }">{{ label }}</text>
        </view>
        <text class="upd-hint" :class="{ 'upd-hint--err': update.phase === 'error' }">{{ hint }}</text>
        <view v-if="!busy" class="upd-later" @tap="update.close()">
          <text class="upd-later-t" :style="{ color: ink.secondary }">Più tardi</text>
        </view>
      </view>
    </view>
  </Transition>
</template>

<style>
.upd-root {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 88;
  justify-content: flex-end;
}
.upd-backdrop {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.62);
}
.upd-sheet {
  align-items: center;
  padding: 8px 20px 0 20px;
  border-top-left-radius: 28px;
  border-top-right-radius: 28px;
  background-image: linear-gradient(180deg, #1f1f28 0%, #141419 100%);
}
.upd-grabber {
  width: 38px;
  height: 5px;
  border-radius: 3px;
  background-color: var(--label-4);
  margin-bottom: 20px;
}
.upd-badge {
  width: 60px;
  height: 60px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
}
.upd-title {
  margin-top: 14px;
  font-size: 22px;
  font-weight: 800;
  color: var(--label);
}
.upd-sub {
  margin-top: 4px;
  font-size: 14px;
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
  border-radius: 18px;
  background-color: var(--surface-3);
}
.upd-rel-head {
  align-items: baseline;
  margin-bottom: 6px;
}
.upd-rel-v {
  font-size: 15px;
  font-weight: 800;
  color: var(--label);
}
.upd-rel-d {
  margin-left: 8px;
  font-size: 13px;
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
  font-size: 15px;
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
  font-size: 16px;
  font-weight: 800;
}
.upd-hint {
  margin-top: 10px;
  font-size: 13px;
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
  font-size: 15px;
  font-weight: 700;
}
</style>
