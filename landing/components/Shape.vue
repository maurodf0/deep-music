<script setup lang="ts">
import { shapePath, type ShapeName } from '@app/utils/shapes'

/** Forma M3 Expressive dell'app: ruota piano e, cambiando nome, si trasforma nella nuova. */
const props = withDefaults(defineProps<{ name: ShapeName; size?: number | string; color?: string; spin?: number; reverse?: boolean }>(), {
  size: 48,
  color: 'currentColor',
  spin: 0,
  reverse: false,
})
const d = computed(() => shapePath(props.name))
const box = computed(() => {
  const s = typeof props.size === 'number' ? `${props.size}px` : props.size
  return { width: s, height: s }
})
</script>

<template>
  <span class="shape" :class="{ 'shape--spin': spin > 0 }" :style="{ ...box, color, animationDuration: `${spin}s`, animationDirection: reverse ? 'reverse' : 'normal' }" aria-hidden="true">
    <svg viewBox="0 0 100 100" width="100%" height="100%"><path :style="{ d: `path('${d}')` }" fill="currentColor" /></svg>
  </span>
</template>

<style scoped>
.shape { display: inline-block; flex-shrink: 0; line-height: 0; }
.shape svg { display: block; overflow: visible; }
.shape path { transition: d 1100ms var(--ease-soft); }
.shape--spin { animation: shape-spin 24s linear infinite; }
@keyframes shape-spin { to { transform: rotate(360deg); } }
</style>
