<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'

import { screenHeight, screenWidth } from '../config'
import { usePrefsStore, type TrackChangeFx } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { rgba } from '../utils/color'

/**
 * Cambio brano, uguale su tutti i dispositivi (Impostazioni → Aspetto):
 * «Dissolvenza», «Onda» o «Aurora». Si muovono solo opacità e scala, così
 * vale anche per Android. Il colore vecchio resta sopra quello nuovo e se ne
 * va; l'onda e gli aloni portano il colore nuovo.
 */
const props = withDefaults(
  defineProps<{
    /** cambia solo quando cambia il colore: fa partire l'animazione */
    tint: string
    /** colore nuovo, per l'onda e gli aloni */
    color?: string
    /** sfondo attuale; assente dove il colore di fondo sfuma già da solo */
    look?: Record<string, string>
    /** disegna anche lo sfondo attuale (altrimenti solo il passaggio) */
    base?: boolean
    /** da dove parte l'onda, in % */
    origin?: [number, number]
    mode?: TrackChangeFx
  }>(),
  { color: '', look: undefined, base: false, origin: () => [50, 35], mode: undefined },
)
const prefs = usePrefsStore()
const ui = useUiStore()

const fx = ref<{ key: number; kind: TrackChangeFx; old?: Record<string, string>; color: string } | null>(null)
let n = 0
let timer: ReturnType<typeof setTimeout> | null = null
watch(
  () => [props.tint, props.look] as const,
  ([tint, _look], [prevTint, prevLook]) => {
    if (tint === prevTint || !prevTint || ui.reduceMotion) return
    const saved = props.mode ?? prefs.state.trackChange
    const kind = saved === 'wave' || saved === 'aurora' ? saved : 'fade'
    const key = ++n
    fx.value = { key, kind, old: prevLook, color: props.color }
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => (fx.value = null), 1700)
  },
)

const size = computed(() => Math.round(Math.max(screenWidth(), screenHeight()) * 2.4))
const halo = (c: string, a: number) => `radial-gradient(circle, ${rgba(c, a)} 0%, ${rgba(c, a * 0.6)} 45%, ${rgba(c, 0)} 70%)`
function circle(left: string, top: string, d: number, image: string) {
  const r = Math.round(d / 2)
  return { left, top, width: `${d}px`, height: `${d}px`, marginLeft: `${-r}px`, marginTop: `${-r}px`, borderRadius: `${r}px`, backgroundImage: image }
}
/* l'onda ha il fronte pieno e il centro leggero: si vede che avanza */
const ring = (c: string, a: number) => `radial-gradient(circle, ${rgba(c, a * 0.3)} 0%, ${rgba(c, a * 0.45)} 40%, ${rgba(c, a)} 62%, ${rgba(c, 0)} 70%)`
const waveStyle = computed(() =>
  fx.value?.color ? circle(`${props.origin[0]}%`, `${props.origin[1]}%`, size.value, ring(fx.value.color, props.look ? 0.95 : 0.34)) : null,
)
const blobStyles = computed(() => {
  if (!fx.value?.color) return []
  const d = Math.round(size.value * 0.55)
  const image = halo(fx.value.color, props.look ? 0.55 : 0.24)
  return [circle('8%', '6%', d, image), circle('96%', '94%', d, image)]
})
</script>

<template>
  <view class="tch" :user-interaction-enabled="false">
    <view v-if="base && look" class="tch-layer" :style="look" :user-interaction-enabled="false" />
    <template v-if="fx">
      <view v-if="fx.old" :key="`o${fx.key}`" class="tch-layer" :class="`tch-old--${fx.kind}`" :style="fx.old" :user-interaction-enabled="false" />
      <view v-if="fx.kind === 'wave' && waveStyle" :key="`w${fx.key}`" class="tch-wave" :style="waveStyle" :user-interaction-enabled="false" />
      <template v-if="fx.kind === 'aurora'">
        <view v-for="(s, i) in blobStyles" :key="`a${fx.key}-${i}`" class="tch-blob" :class="`tch-blob--${i}`" :style="s" :user-interaction-enabled="false" />
      </template>
    </template>
  </view>
</template>

<style>
.tch {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
  pointer-events: none;
}
.tch-layer {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.tch-old--fade {
  animation: tch-out 1.2s cubic-bezier(0.4, 0, 0.2, 1) both;
}
.tch-old--aurora {
  animation: tch-out 1.1s ease-in-out both;
}
.tch-old--wave {
  animation: tch-out 0.5s ease-in-out 0.55s both;
}
.tch-wave {
  position: absolute;
  animation: tch-wave 1.1s cubic-bezier(0.32, 0.72, 0, 1) both;
}
.tch-blob {
  position: absolute;
  animation: tch-blob 1.5s ease-out both;
}
.tch-blob--1 {
  animation-delay: 0.15s;
}
@keyframes tch-out {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
@keyframes tch-wave {
  0% {
    transform: scale(0.03);
    opacity: 0;
  }
  20% {
    opacity: 1;
  }
  60% {
    opacity: 0.9;
  }
  100% {
    transform: scale(1);
    opacity: 0;
  }
}
@keyframes tch-blob {
  0% {
    transform: scale(0.2);
    opacity: 0;
  }
  40% {
    opacity: 1;
  }
  100% {
    transform: scale(1.5);
    opacity: 0;
  }
}
</style>
