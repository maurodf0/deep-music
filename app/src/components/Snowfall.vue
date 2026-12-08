<script setup lang="ts">
import { computed } from 'vue-lynx'

import { usePrefsStore } from '../stores/prefs'

/**
 * Neve leggera dietro il titolo della Home (modalità Natale). Pochi fiocchi,
 * solo trasformazioni (niente ridisegni): con «Riduci animazioni» restano fermi.
 */
const props = withDefaults(defineProps<{ height?: number; count?: number }>(), { height: 300, count: 16 })
const prefs = usePrefsStore()
const still = computed(() => prefs.state.reduceMotion)

/** posizioni e tempi fissi (non casuali: niente salti a ogni ridisegno) */
const flakes = computed(() =>
  Array.from({ length: props.count }, (_, i) => {
    const r = ((i * 37) % 100) / 100
    const size = 3 + ((i * 7) % 5)
    return {
      left: `${(i * 61 + 7) % 100}%`,
      top: still.value ? `${(i * 43) % 85}%` : `-${size * 2}px`,
      size,
      opacity: 0.35 + r * 0.5,
      dur: `${7 + ((i * 13) % 7)}s`,
      delay: `-${(i * 1.7) % 9}s`,
    }
  }),
)
</script>

<template>
  <view class="snow" :style="{ height: `${height}px` }" :user-interaction-enabled="false">
    <view
      v-for="(f, i) in flakes"
      :key="i"
      class="snow-flake"
      :class="{ 'snow-flake--fall': !still, 'snow-flake--sway': !still && i % 2 === 0 }"
      :style="{
        left: f.left,
        top: f.top,
        width: `${f.size}px`,
        height: `${f.size}px`,
        borderRadius: `${f.size}px`,
        opacity: f.opacity,
        animationDuration: f.dur,
        animationDelay: f.delay,
      }"
    />
  </view>
</template>

<style>
.snow {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  overflow: hidden;
}
.snow-flake {
  position: absolute;
  background-color: #ffffff;
}
.snow-flake--fall {
  animation-name: snow-fall;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}
.snow-flake--sway {
  animation-name: snow-sway;
}
@keyframes snow-fall {
  0% {
    transform: translate(0px, 0px);
  }
  50% {
    transform: translate(10px, 160px);
  }
  100% {
    transform: translate(0px, 320px);
  }
}
@keyframes snow-sway {
  0% {
    transform: translate(0px, 0px);
  }
  50% {
    transform: translate(-12px, 160px);
  }
  100% {
    transform: translate(0px, 320px);
  }
}
</style>
