<script setup lang="ts">
import { computed } from 'vue-lynx'

import type { LocalPlaylist } from '../stores/library'
import { mix, tileGradient } from '../utils/color'
import { ink } from '../utils/tokens'
import Artwork from './Artwork.vue'
import Icon from './Icon.vue'
import M3Shape from './M3Shape.vue'

/**
 * Copertina di una playlist locale: quella scelta (forma e colore di Deep, un
 * brano, mosaico) oppure, in automatico, la copertina del primo brano.
 */
const props = withDefaults(defineProps<{ pl: LocalPlaylist; size: number; radius?: number; showName?: boolean }>(), {
  radius: 10,
  showName: false,
})

const arts = computed(() => {
  const seen = new Set<string>()
  for (const t of props.pl.tracks) if (t.artwork) seen.add(t.artwork)
  return [...seen].slice(0, 4)
})
const mode = computed(() => {
  const c = props.pl.cover
  if (c?.kind === 'design') return 'design'
  if (c?.kind === 'track') return 'track'
  if (c?.kind === 'mosaic' && arts.value.length >= 4) return 'mosaic'
  return arts.value.length ? 'first' : 'empty'
})
const design = computed(() => (props.pl.cover?.kind === 'design' ? props.pl.cover : null))
const bg = computed(() => tileGradient(design.value?.color ?? props.pl.color, 155))
const shapeColor = computed(() => mix(design.value?.color ?? props.pl.color, '#ffffff', 0.32))
const half = computed(() => Math.floor(props.size / 2))
const box = computed(() => ({ width: `${props.size}px`, height: `${props.size}px`, borderRadius: `${props.radius}px` }))
/** il nome si scrive solo sulle copertine grandi */
const nameSize = computed(() => Math.round(props.size * (props.pl.name.length > 14 ? 0.12 : 0.15)))
</script>

<template>
  <view class="plc" :style="{ ...box, ...(mode === 'design' || mode === 'empty' ? bg : {}) }">
    <template v-if="mode === 'design' && design">
      <view class="plc-shape" :style="{ right: `${-Math.round(size * 0.18)}px`, top: `${-Math.round(size * 0.12)}px` }">
        <M3Shape :name="design.shape" :size="Math.round(size * 0.92)" :color="shapeColor" />
      </view>
      <text
        v-if="showName && size >= 120"
        class="plc-name"
        text-maxline="3"
        :style="{ fontSize: `${nameSize}px`, lineHeight: `${Math.round(nameSize * 1.02)}px`, left: `${Math.round(size * 0.08)}px`, bottom: `${Math.round(size * 0.07)}px`, right: `${Math.round(size * 0.08)}px` }"
      >{{ pl.name }}</text>
    </template>
    <Artwork v-else-if="mode === 'track' && pl.cover?.kind === 'track'" :src="pl.cover.src" :size="size" :seed="pl.id" :radius="radius" />
    <view v-else-if="mode === 'mosaic'" class="plc-mosaic">
      <image v-for="(src, i) in arts" :key="src" :src="src" mode="aspectFill" class="plc-tile" :style="{ width: `${half}px`, height: `${half}px`, left: `${(i % 2) * half}px`, top: `${Math.floor(i / 2) * half}px` }" />
    </view>
    <Artwork v-else-if="mode === 'first'" :src="arts[0]" :size="size" :seed="pl.id" :radius="radius" />
    <Icon v-else name="note" :size="Math.round(size * 0.38)" :color="ink.primary" />
  </view>
</template>

<style>
.plc {
  position: relative;
  overflow: hidden;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.plc-shape {
  position: absolute;
}
.plc-name {
  position: absolute;
  font-family: 'Deep Display';
  color: #ffffff;
}
.plc-mosaic {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
.plc-tile {
  position: absolute;
}
</style>
