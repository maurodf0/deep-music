<script setup lang="ts">
import { ref, watch } from 'vue-lynx'

import { screenHeight, screenWidth } from '../config'
import { rgba } from '../utils/color'

/**
 * Quando il colore cambia, un cerchio del nuovo colore entra dal centro,
 * si allarga e svanisce: veloce e leggerissimo.
 */
const props = withDefaults(defineProps<{ color: string; strength?: number }>(), { strength: 0.42 })

const W = screenWidth()
const H = screenHeight()
const D = Math.ceil(Math.sqrt(W * W + H * H)) + 40

const waves = ref<Array<{ id: number; style: Record<string, string> }>>([])
let n = 0
watch(
  () => props.color,
  (c, old) => {
    if (!old || c === old) return
    const id = ++n
    waves.value = [
      ...waves.value.slice(-1),
      {
        id,
        style: {
          width: `${D}px`,
          height: `${D}px`,
          left: `${Math.round((W - D) / 2)}px`,
          top: `${Math.round((H - D) / 2)}px`,
          borderRadius: `${D / 2}px`,
          backgroundImage: `radial-gradient(circle, ${rgba(c, props.strength)} 0%, ${rgba(c, props.strength * 0.6)} 45%, ${rgba(c, 0)} 72%)`,
        },
      },
    ]
    setTimeout(() => (waves.value = waves.value.filter((w) => w.id !== id)), 760)
  },
)
</script>

<template>
  <view class="cw">
    <view v-for="w in waves" :key="w.id" class="cw-wave" :style="w.style" />
  </view>
</template>

<style>
@keyframes cw-grow {
  0% {
    transform: scale(0.04);
    opacity: 0;
  }
  25% {
    opacity: 1;
  }
  100% {
    transform: scale(1);
    opacity: 0;
  }
}
.cw {
  pointer-events: none;
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
}
.cw-wave {
  pointer-events: none;
  position: absolute;
  animation: cw-grow 0.72s cubic-bezier(0.32, 0.72, 0, 1) forwards;
}
</style>
