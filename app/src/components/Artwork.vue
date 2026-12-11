<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'

import { usePrefsStore } from '../stores/prefs'
import { artFailed } from '../services/artRepair'
import { cachedPalette } from '../services/palettes'
import { hashString, mix, neutralPalette, rgba, tileGradient } from '../utils/color'
import type { ShapeName } from '../utils/shapes'
import Icon from './Icon.vue'
import M3Shape from './M3Shape.vue'

/**
 * Copertina con segnaposto nel colore della copertina (o neutro) mentre
 * l'immagine carica. Se l'immagine manca del tutto: segnaposto a tema, nei
 * colori dell'app (cambiano con il colore in evidenza), con una forma M3
 * scelta dal `seed` così due elementi vicini non sono identici.
 * `round` per gli artisti.
 */
const props = withDefaults(
  defineProps<{
    src?: string
    size: number
    seed?: string
    radius?: number
    round?: boolean
    shadow?: boolean
    /** ombra nel colore della copertina (al posto di quella nera); `glowScale` la rimpicciolisce (copertina in pausa) */
    glow?: string
    glowScale?: number
  }>(),
  { radius: 8, round: false, shadow: false, glow: undefined, glowScale: 1 },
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
  if (!current.value) artFailed(props.src)
}

const prefs = usePrefsStore()
const r = computed(() => (props.round ? props.size / 2 : prefs.artRadius(props.radius)))
const shadow = computed(() => {
  const s = props.size
  if (!props.glow) return `0px ${Math.round(s / 14)}px ${Math.round(s / 6)}px rgba(0, 0, 0, 0.45)`
  // alone largo nel colore della copertina + un'ombra scura corta che dà peso al bordo
  const k = props.glowScale
  return [
    `0px ${Math.round((s / 8) * k)}px ${Math.round((s / 2.6) * k)}px ${rgba(props.glow, 0.6)}`,
    `0px ${Math.round(s / 40)}px ${Math.round(s / 16)}px rgba(0, 0, 0, 0.28)`,
  ].join(', ')
})
const box = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  borderRadius: `${r.value}px`,
  // mentre carica: il colore vero della copertina se è già noto, altrimenti neutro (mai una tinta inventata)
  ...tileGradient((cachedPalette(props.src) ?? neutralPalette).primary),
  ...(props.shadow ? { boxShadow: shadow.value } : {}),
}))
/* ------------------------------------------- segnaposto senza immagine */
const PH_SHAPES: ShapeName[] = ['cookie9', 'clover', 'flower', 'cookie6', 'sun', 'gem', 'cookie12', 'cookie4']
const ph = computed(() => {
  const m = prefs.scheme
  const h = hashString(props.seed ?? props.src ?? '')
  const corner = h % 4
  const big = Math.round(props.size * 0.95)
  const off = -Math.round(props.size * 0.28)
  return {
    box: {
      backgroundImage: `linear-gradient(${135 + (h % 3) * 30}deg, ${m.primaryContainer} 0%, ${mix(m.primaryContainer, m.secondaryContainer, 0.8)} 100%)`,
    },
    shape: PH_SHAPES[(h >>> 3) % PH_SHAPES.length],
    shapeColor: mix(m.primaryContainer, m.primary, 0.32),
    shapePos: {
      width: `${big}px`,
      height: `${big}px`,
      [corner < 2 ? 'top' : 'bottom']: `${off}px`,
      [corner % 2 ? 'left' : 'right']: `${off}px`,
    },
    big,
    icon: m.onPrimaryContainer,
  }
})

const img = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  borderRadius: `${r.value}px`,
}))
</script>

<template>
  <view class="artwork" :style="box">
    <view v-if="!current" class="artwork-empty" :style="ph.box">
      <view v-if="size >= 40" class="artwork-ph-shape" :style="ph.shapePos">
        <M3Shape :name="ph.shape" :size="ph.big" :color="ph.shapeColor" />
      </view>
      <Icon :name="round ? 'user' : 'note'" :size="Math.max(16, Math.round(size * 0.34))" :color="ph.icon" />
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
.artwork-ph-shape {
  position: absolute;
}
.artwork-empty {
  position: relative;
  overflow: hidden;
  width: 100%;
  height: 100%;
  align-items: center;
  justify-content: center;
}
</style>
