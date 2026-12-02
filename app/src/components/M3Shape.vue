<script setup lang="ts">
import { computed } from 'vue-lynx'

import { shapeSvg, type ShapeName } from '../utils/shapes'

/** Una forma M3 Expressive a tinta unita. `spin` la fa ruotare piano (secondi per giro). */
const props = withDefaults(defineProps<{ name: ShapeName; size: number; color: string; spin?: number; reverse?: boolean }>(), {
  spin: 0,
  reverse: false,
})

const content = computed(() => shapeSvg(props.name, props.color))
const box = computed(() => ({ width: `${props.size}px`, height: `${props.size}px` }))
const spinStyle = computed(() =>
  props.spin > 0 ? { animationDuration: `${props.spin}s`, animationDirection: props.reverse ? 'reverse' : 'normal' } : {},
)
</script>

<template>
  <view class="m3shape" :class="{ 'm3shape--spin': spin > 0 }" :style="{ ...box, ...spinStyle }">
    <svg :content="content" :style="box" />
  </view>
</template>

<style>
.m3shape {
  flex-shrink: 0;
}
.m3shape--spin {
  animation: m3shape-spin 24s linear infinite;
}
@keyframes m3shape-spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}
</style>
