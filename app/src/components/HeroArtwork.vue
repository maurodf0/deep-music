<script setup lang="ts">
import { artFailed } from '../services/artRepair'
import { ink } from '../utils/tokens'
import { computed, ref, watch } from 'vue-lynx'

import { screenHeight, screenWidth } from '../config'
import { usePrefsStore } from '../stores/prefs'
import { mix, tileGradient } from '../utils/color'
import { type ShapeName } from '../utils/shapes'
import { imageFade, topScrim, type Surface } from '../utils/surface'
import Icon from './Icon.vue'
import M3Shape from './M3Shape.vue'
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
    /** copertina «creata da Deep»: forma grande sul colore */
    shape?: ShapeName
    /** % dell'altezza da cui parte la sfumatura (default: secondo l'intensità scelta) */
    fadeStart?: number
    /** scorrimento della pagina (px): se dato, la foto scorre più piano del resto (parallasse) */
    parallax?: number
  }>(),
  { images: () => [], ratio: 1, fallbackColor: '#5b2a86', fallbackIcon: 'note' },
)

const prefs = usePrefsStore()
const W = screenWidth()
// nel desktop la colonna è larga: l'immagine non supera ~60% dell'altezza della finestra
const H = computed(() => Math.round(Math.min(W * props.ratio, Math.max(360, screenHeight() * 0.62))))

/** Ripiego per le miniature video che non hanno la versione hq720. */
const srcs = ref<string[]>([...props.images])
// confronto per contenuto: il genitore ricrea l'array a ogni render (es. avanzamento
// del brano) e ripartire da capo faceva lampeggiare la copertina che non carica
watch(
  () => props.images.join('|'),
  () => (srcs.value = [...props.images]),
)
function onError(i: number) {
  const s = srcs.value[i]
  const next = [...srcs.value]
  if (s?.includes('/hq720.jpg')) next[i] = s.replace('/hq720.jpg', '/mqdefault.jpg')
  else {
    next.splice(i, 1)
    artFailed(s)
  }
  srcs.value = next
}

/** extra di foto sopra il bordo: la foto scende fino a coprirlo, senza mai lasciare un vuoto */
const EXTRA = computed(() => (props.parallax == null ? 0 : Math.round(H.value * 0.22)))
const imgStyle = computed(() => {
  const ex = EXTRA.value
  if (!ex) return { width: `${W}px`, height: `${H.value}px` }
  const t = Math.min(ex, Math.max(0, (props.parallax ?? 0) * 0.4))
  return { width: `${W}px`, height: `${H.value + ex}px`, top: `${-ex}px`, transform: `translateY(${Math.round(t)}px)` }
})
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
      :style="imgStyle"
      @error="onError(0)"
    />
    <view v-else class="hart-img hart-empty" :style="{ width: `${W}px`, height: `${H}px`, ...tileGradient(fallbackColor, 155) }">
      <view v-if="shape" class="hart-shape" :style="{ right: `${-Math.round(W * 0.16)}px`, top: `${-Math.round(W * 0.06)}px` }">
        <M3Shape :name="shape" :size="Math.round(W * 0.95)" :color="mix(fallbackColor, '#ffffff', 0.32)" />
      </view>
      <Icon v-else :name="fallbackIcon" :size="Math.round(W * 0.28)" :color="ink.primary" />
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
.hart-shape {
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
