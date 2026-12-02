<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed, ref, watch } from 'vue-lynx'

import { usePrefsStore } from '../stores/prefs'
import { cachedPalette } from '../services/palettes'
import { neutralPalette, tileGradient } from '../utils/color'
import Icon from './Icon.vue'

/**
 * Copertina con segnaposto nel colore della copertina (o neutro) mentre
 * l'immagine carica o se manca. `round` per gli artisti.
 */
const props = withDefaults(
  defineProps<{
    src?: string
    size: number
    seed?: string
    radius?: number
    round?: boolean
    shadow?: boolean
  }>(),
  { radius: 8, round: false, shadow: false },
)

/** URL effettivo: se hq720 (miniature video) non esiste si ripiega su mqdefault. */
const current = ref(props.src)
watch(
  () => props.src,
  (s) => (current.value = s),
)
function onError() {
  const s = current.value
  current.value = s && s.includes('/hq720.jpg') ? s.replace('/hq720.jpg', '/mqdefault.jpg') : undefined
}

const prefs = usePrefsStore()
const r = computed(() => (props.round ? props.size / 2 : prefs.artRadius(props.radius)))
const box = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  borderRadius: `${r.value}px`,
  // mentre carica: il colore vero della copertina se è già noto, altrimenti neutro (mai una tinta inventata)
  ...tileGradient((cachedPalette(props.src) ?? neutralPalette).primary),
  ...(props.shadow ? { boxShadow: `0px ${Math.round(props.size / 14)}px ${Math.round(props.size / 6)}px rgba(0, 0, 0, 0.45)` } : {}),
}))
const img = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  borderRadius: `${r.value}px`,
}))
</script>

<template>
  <view class="artwork" :style="box">
    <view v-if="!current" class="artwork-empty">
      <Icon :name="round ? 'user' : 'note'" :size="Math.max(16, Math.round(size * 0.34))" :color="ink.secondary" />
    </view>
    <image v-else :src="current" mode="aspectFill" :style="img" @error="onError" />
  </view>
</template>

<style>
.artwork {
  position: relative;
  overflow: hidden;
  flex-shrink: 0;
}
.artwork-empty {
  width: 100%;
  height: 100%;
  align-items: center;
  justify-content: center;
}
</style>
