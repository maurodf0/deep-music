<script setup lang="ts">
import { computed } from 'vue-lynx'

import { bandGradient, type Surface } from '../utils/surface'

/**
 * Contenuto sotto la copertina full-bleed: una fascia che parte dalla tinta
 * della copertina e scende verso il quasi nero; il contenuto ci scorre sopra.
 * (Fascia in flusso + margine negativo: niente posizionamento assoluto, così
 * l'ordine di disegno resta quello del documento.)
 */
const props = withDefaults(defineProps<{ surface: Surface; height?: number }>(), { height: 560 })
const band = computed(() => ({ height: `${props.height}px`, ...bandGradient(props.surface) }))
</script>

<template>
  <view>
    <view :style="band" />
    <view :style="{ marginTop: `-${height}px` }">
      <slot />
    </view>
  </view>
</template>
