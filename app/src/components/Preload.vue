<script setup lang="ts">
import { computed } from 'vue-lynx'

import { touched } from '../services/prefetch'
import { usePlayerStore } from '../stores/player'
import { hiRes } from '../utils/format'

/**
 * Scarica in anticipo le copertine grandi che stanno per servire (brani
 * vicini nella coda, schede appena toccate): immagini invisibili di un punto,
 * che riempiono la cache del dispositivo.
 */
const player = usePlayerStore()
const urls = computed(() => {
  const { queue, index } = player
  const near = [queue[index + 1], queue[index + 2], queue[index - 1]].map((t) => hiRes(t?.artwork))
  return [...new Set([...near, ...touched.value])].filter((u): u is string => !!u)
})
</script>

<template>
  <view class="preload" :user-interaction-enabled="false">
    <image v-for="u in urls" :key="u" class="preload-img" :src="u" />
  </view>
</template>

<style>
.preload {
  position: absolute;
  left: -4px;
  top: 0;
  width: 2px;
  height: 2px;
  overflow: hidden;
  opacity: 0;
}
.preload-img {
  position: absolute;
  width: 2px;
  height: 2px;
}
</style>
