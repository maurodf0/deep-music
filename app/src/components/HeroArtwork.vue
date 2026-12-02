<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed, ref, watch } from 'vue-lynx'

import { screenHeight, screenWidth } from '../config'
import { usePrefsStore } from '../stores/prefs'
import { tileGradient } from '../utils/color'
import { imageFade, topScrim, type Surface } from '../utils/surface'
import Icon from './Icon.vue'
import type { IconName } from './icons'

/**
 * Copertina a tutta larghezza in stile Apple Music: l'immagine parte dal
 * bordo superiore dello schermo e sfuma verso il basso nel colore della
 * pagina. Lo slot `default` viene posato sulla sfumatura (titolo, artista…).
 *
 * - `images`: 1 immagine, oppure 4 per il mosaico delle playlist locali
 * - senza immagini: gradiente + icona (playlist vuote, "Brani che ti piacciono")
 */
const props = withDefaults(
  defineProps<{
    images?: string[]
    surface: Surface
    /** altezza / larghezza */
    ratio?: number
    fallbackColor?: string
    fallbackIcon?: IconName
    /** % dell'altezza da cui parte la sfumatura (default: secondo l'intensità scelta) */
    fadeStart?: number
  }>(),
  { images: () => [], ratio: 1, fallbackColor: '#5b2a86', fallbackIcon: 'note' },
)

const prefs = usePrefsStore()
const W = screenWidth()
// nel desktop la colonna è larga: l'immagine non supera ~60% dell'altezza della finestra
const H = computed(() => Math.round(Math.min(W * props.ratio, Math.max(360, screenHeight() * 0.62))))

/** Ripiego per le miniature video che non hanno la versione hq720. */
const srcs = ref<string[]>([...props.images])
watch(
  () => props.images,
  (v) => (srcs.value = [...v]),
)
function onError(i: number) {
  const s = srcs.value[i]
  const next = [...srcs.value]
  if (s?.includes('/hq720.jpg')) next[i] = s.replace('/hq720.jpg', '/mqdefault.jpg')
  else next.splice(i, 1)
  srcs.value = next
}

const mosaic = computed(() => srcs.value.length >= 4)
const fade = computed(() => imageFade(props.surface.bg, prefs.state.gradientIntensity, props.fadeStart))
const tile = computed(() => Math.round(W / 2))
</script>

<template>
  <view class="hart" :style="{ width: `${W}px`, height: `${H}px`, backgroundColor: surface.bg }">
    <view v-if="mosaic" class="hart-mosaic">
      <image
        v-for="(src, i) in srcs.slice(0, 4)"
        :key="src + i"
        :src="src"
        mode="aspectFill"
        class="hart-tile"
        :style="{ width: `${tile}px`, height: `${Math.round(H / 2)}px`, left: `${(i % 2) * tile}px`, top: `${Math.floor(i / 2) * Math.round(H / 2)}px` }"
        @error="onError(i)"
      />
    </view>
    <image
      v-else-if="srcs.length"
      class="hart-img"
      :src="srcs[0]"
      mode="aspectFill"
      :style="{ width: `${W}px`, height: `${H}px` }"
      @error="onError(0)"
    />
    <view v-else class="hart-img hart-empty" :style="{ width: `${W}px`, height: `${H}px`, ...tileGradient(fallbackColor, 155) }">
      <Icon :name="fallbackIcon" :size="Math.round(W * 0.28)" :color="ink.primary" />
    </view>

    <view class="hart-scrim" :style="topScrim()" />
    <view class="hart-fade" :style="fade" />
    <view class="hart-content">
      <slot />
    </view>
  </view>
</template>

<style>
.hart {
  position: relative;
  overflow: hidden;
}
.hart-img {
  position: absolute;
  left: 0;
  top: 0;
}
.hart-mosaic {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
}
.hart-tile {
  position: absolute;
}
.hart-empty {
  align-items: center;
  justify-content: center;
}
.hart-scrim {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  height: 180px;
}
.hart-fade {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.hart-content {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
}
</style>
