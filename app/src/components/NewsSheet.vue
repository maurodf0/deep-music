<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { blockSheetDrag } from '../composables/sheetDrag'
import { safeAreaBottom } from '../config'
import { haptic } from '../services/native'
import { useNewsStore } from '../stores/news'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import type { NewsSlide } from '../utils/news'
import BottomSheet from './BottomSheet.vue'
import M3Button from './m3/M3Button.vue'
import NewsArt from './NewsArt.vue'

/**
 * Popup «Novità» dopo un aggiornamento: poche schede illustrate da sfogliare,
 * ognuna con il pulsante per provarla. L'elenco completo sta in UpdateSheet.
 */
const news = useNewsStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const router = useRouter()
const bottom = safeAreaBottom()

const i = ref(0)
/** trascinamento in corso (px) */
const dx = ref(0)
const n = computed(() => news.slides.length)
const last = computed(() => i.value >= n.value - 1)
watch(
  () => news.open,
  (o) => {
    if (o) i.value = dx.value = 0
  },
)
const close = () => (news.open = false)
function go(k: number) {
  const to = Math.max(0, Math.min(n.value - 1, k))
  if (to !== i.value) haptic('tick')
  i.value = to
}
function next() {
  if (last.value) close()
  else go(i.value + 1)
}
function tryIt(s: NewsSlide) {
  close()
  // il foglio esce, poi si cambia pagina
  setTimeout(() => (s.to === 'together' ? (ui.togetherOpen = true) : void router.push(s.to)), 260)
}

type Touch = { touches?: Array<{ pageX?: number; clientX?: number; x?: number }> }
const xOf = (e: Touch) => {
  const t = e.touches?.[0]
  return t?.pageX ?? t?.clientX ?? t?.x ?? 0
}
let from: number | null = null
function onStart(e: Touch) {
  // il gesto sfoglia le schede: il foglio si trascina dalla maniglia
  blockSheetDrag()
  from = xOf(e)
}
function onMove(e: Touch) {
  if (from === null) return
  const d = xOf(e) - from
  // ai due estremi il trascinamento resiste
  const edge = (i.value === 0 && d > 0) || (last.value && d < 0)
  dx.value = Math.round(edge ? d * 0.25 : d)
}
function onEnd() {
  const d = dx.value
  from = null
  dx.value = 0
  if (Math.abs(d) > 50) go(i.value + (d < 0 ? 1 : -1))
}

const track = computed(() => ({
  width: `${n.value * 100}%`,
  marginLeft: `${dx.value}px`,
  transform: `translateX(${(-i.value * 100) / Math.max(1, n.value)}%)`,
  transition: dx.value || ui.reduceMotion ? 'none' : 'transform 0.4s cubic-bezier(0.32, 0.72, 0, 1), margin-left 0.4s cubic-bezier(0.32, 0.72, 0, 1)',
}))
</script>

<template>
  <BottomSheet :open="news.open" :z="92" panel-class="nw-panel" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="nw-view" @touchstart="onStart" @touchmove="onMove" @touchend="onEnd" @touchcancel="onEnd">
      <view class="nw-track" :style="track">
        <view v-for="(s, k) in news.slides" :key="s.title" class="nw-slide" :style="{ width: `${100 / n}%` }">
          <NewsArt :art="s.art" :tone="k" />
          <text class="nw-title">{{ s.title }}</text>
          <text class="nw-text">{{ s.text }}</text>
        </view>
      </view>
    </view>

    <view class="row nw-dots" :accessibility-element="true" :accessibility-label="`Novità ${i + 1} di ${n}`">
      <view v-for="(s, k) in news.slides" :key="s.title" class="nw-dot-hit" @tap="go(k)">
        <view class="nw-dot" :style="{ width: k === i ? '24px' : '8px', backgroundColor: k === i ? prefs.scheme.primary : prefs.scheme.outlineVariant }" />
      </view>
    </view>
    <view class="dk-actions nw-actions">
      <M3Button v-if="news.slides[i]" :label="news.slides[i].cta" variant="tonal" size="md" @tap="tryIt(news.slides[i])" />
      <view class="dk-gap" />
      <M3Button :label="last ? 'Fatto' : 'Avanti'" size="md" @tap="next" />
    </view>
  </BottomSheet>
</template>

<style>
.nw-panel {
  background-color: var(--md-surface-container-low);
}
.nw-view {
  width: 100%;
  overflow: hidden;
}
.nw-track {
  display: flex;
  flex-direction: row;
}
.nw-slide {
  align-items: center;
  padding: 8px 28px 0 28px;
}
.nw-title {
  margin-top: 22px;
  font-family: 'Deep Display';
  font-size: var(--fs-headline-s);
  line-height: 34px;
  text-align: center;
  color: var(--md-on-surface);
}
.nw-text {
  margin-top: 8px;
  font-size: var(--fs-body-l);
  line-height: 23px;
  text-align: center;
  color: var(--md-on-surface-variant);
}
.nw-dots {
  justify-content: center;
  margin-top: 14px;
}
.nw-dot-hit {
  height: 32px;
  padding: 0 4px;
  justify-content: center;
}
.nw-dot {
  height: 8px;
  border-radius: 4px;
  transition: width 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.nw-actions {
  margin: 10px 24px 0 24px;
}
</style>
