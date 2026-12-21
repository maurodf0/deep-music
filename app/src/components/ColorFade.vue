<script setup lang="ts">
import { ref, watch } from 'vue-lynx'

import { useUiStore } from '../stores/ui'

/**
 * Sfondo che cambia colore in dissolvenza (Mac, Windows). Un gradiente non si
 * può animare con una transizione: quello nuovo entra in opacità sopra il
 * vecchio, che resta fermo sotto finché non è coperto.
 */
const props = defineProps<{
  look: Record<string, string>
  /** cambia solo quando cambia il colore (non a ogni battito della luce) */
  tint: string
}>()
const ui = useUiStore()

const old = ref<Record<string, string> | null>(null)
let timer: ReturnType<typeof setTimeout> | null = null
watch(
  () => [props.tint, props.look] as const,
  ([tint, _look], [prevTint, prevLook]) => {
    if (tint === prevTint || ui.reduceMotion) return
    old.value = prevLook
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => (old.value = null), 1300)
  },
)
</script>

<template>
  <view class="cfade" :user-interaction-enabled="false">
    <view v-if="old" class="cfade-layer" :style="old" />
    <view :key="tint" class="cfade-layer" :class="{ 'cfade-layer--in': old }" :style="look" />
  </view>
</template>

<style>
.cfade {
  /* dietro al contenuto: chi lo usa deve avere un proprio z-index */
  z-index: -1;
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  pointer-events: none;
}
.cfade-layer {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.cfade-layer--in {
  animation: cfade-in 1.2s cubic-bezier(0.4, 0, 0.2, 1) both;
}
@keyframes cfade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>
