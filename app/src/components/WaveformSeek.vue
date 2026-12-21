<script setup lang="ts">
import { computed, ref } from 'vue-lynx'

import { useMouseScrub } from '../composables/useMouseScrub'
import { WAVE_BINS, waveFor } from '../composables/useWaveform'
import { haptic } from '../services/native'
import { measure } from '../utils/measure'
import { ink } from '../utils/tokens'

/**
 * Barra di avanzamento «a forma d'onda»: una barretta per ogni tratto del
 * brano, più alta dove la musica è più forte. Si trascina come lo Slider.
 */
const props = withDefaults(defineProps<{ value: number; trackId: string; color?: string; trackColor?: string }>(), {
  color: ink.primary,
  trackColor: ink.faint,
})
const emit = defineEmits<{ (e: 'seek', ratio: number): void; (e: 'scrub', ratio: number | null): void }>()

const H = 44
const BAR_MIN = 4
const width = ref(0)
const dragging = ref<number | null>(null)
const shown = computed(() => Math.max(0, Math.min(1, dragging.value ?? props.value)))

const wave = computed(() => waveFor(props.trackId))
/** quante barrette entrano: ~5px ciascuna con 2px di stacco */
const count = computed(() => (width.value ? Math.max(24, Math.min(WAVE_BINS, Math.floor(width.value / 5))) : WAVE_BINS))
const bars = computed(() => {
  const n = count.value
  const w = wave.value
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i / n) * w.length)
    const b = Math.max(a + 1, Math.floor(((i + 1) / n) * w.length))
    let m = 0
    for (let j = a; j < b; j++) m = Math.max(m, w[j])
    out.push(Math.round(BAR_MIN + m * (H - 8 - BAR_MIN)))
  }
  return out
})
const barW = computed(() => (width.value ? Math.max(2, width.value / count.value - 2) : 3))
const playedBars = computed(() => shown.value * count.value)

type TouchLike = { touches?: Array<{ x: number }>; changedTouches?: Array<{ x: number }> }
const ratioFrom = (e: TouchLike) => {
  const x = e.touches?.[0]?.x ?? e.changedTouches?.[0]?.x
  if (x == null || !width.value) return null
  return Math.max(0, Math.min(1, x / width.value))
}
function onLayout(e: { detail?: { width?: number } }) {
  if (e.detail?.width) width.value = e.detail.width
}
/** col mouse (Mac, Windows) arriva solo il tap, con la x della finestra: si misura la barra */
const hitId = `wf-${Math.random().toString(36).slice(2, 9)}`
let touchedAt = 0
useMouseScrub(hitId, {
  start(r) {
    touchedAt = Date.now()
    dragging.value = r
    emit('scrub', r)
  },
  move(r) {
    if (dragging.value == null) return
    dragging.value = r
    emit('scrub', r)
  },
  end(r) {
    touchedAt = Date.now()
    if (dragging.value == null) return
    dragging.value = null
    emit('scrub', null)
    emit('seek', r)
  },
  cancel() {
    dragging.value = null
    emit('scrub', null)
  },
})
async function onTap(e: { detail?: { x?: number } }) {
  if (Date.now() - touchedAt < 600) return
  const x = e.detail?.x
  if (x == null) return
  const rect = await measure(hitId)
  if (!rect || !rect.w) return
  emit('scrub', null)
  emit('seek', Math.max(0, Math.min(1, (x - rect.x) / rect.w)))
}
function onStart(e: TouchLike) {
  touchedAt = Date.now()
  const r = ratioFrom(e)
  if (r == null) return
  dragging.value = r
  haptic('grab')
  emit('scrub', r)
}
function onMove(e: TouchLike) {
  if (dragging.value == null) return
  const r = ratioFrom(e)
  if (r != null) {
    dragging.value = r
    emit('scrub', r)
  }
}
function onEnd(e: TouchLike) {
  if (dragging.value == null) return
  const r = ratioFrom(e) ?? dragging.value
  dragging.value = null
  emit('scrub', null)
  emit('seek', r)
}
</script>

<template>
  <view class="wf" @layoutchange="onLayout">
    <view class="wf-bars">
      <view
        v-for="(h, i) in bars"
        :key="i"
        class="wf-bar"
        :style="{ height: `${h}px`, width: `${barW}px`, borderRadius: `${barW / 2}px`, backgroundColor: i + 0.5 <= playedBars ? color : trackColor }"
      />
    </view>
    <view :id="hitId" class="wf-hit" @tap="onTap" @touchstart="onStart" @touchmove="onMove" @touchend="onEnd" @touchcancel="onEnd" />
  </view>
</template>

<style>
.wf {
  position: relative;
  height: 44px;
  width: 100%;
}
.wf-bars {
  height: 44px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}
.wf-hit {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
}
</style>
