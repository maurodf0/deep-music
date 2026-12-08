<script setup lang="ts">
import { computed } from 'vue-lynx'

import { moodColor } from '../utils/color'
import { SHAPE_CYCLE } from '../utils/shapes'
import M3Shape from './M3Shape.vue'

/**
 * Muro di copertine inclinato: quattro colonne che scorrono in versi opposti.
 * Senza copertine (prima connessione, offline) le caselle diventano forme M3
 * colorate, così il muro non è mai vuoto.
 */
const props = withDefaults(defineProps<{ covers: string[]; still?: boolean }>(), { still: false })

const COLS = 4
const PER_COL = 6
const TILE = 118
const GAP = 12
const STEP = TILE + GAP

const FALLBACK = ['Pop', 'Rock', 'Jazz', 'Relax', 'Hip-hop', 'Dance', 'Indie', 'Soul', 'Classica', 'Latino', 'Metal', 'Elettronica']

interface Tile {
  key: string
  src?: string
  color: string
  shape: (typeof SHAPE_CYCLE)[number]
}

const columns = computed(() => {
  const list = props.covers.filter(Boolean)
  const cols: Tile[][] = []
  for (let c = 0; c < COLS; c++) {
    const tiles: Tile[] = []
    for (let r = 0; r < PER_COL; r++) {
      const k = c * PER_COL + r
      // colonne sfalsate: copertine vicine non si ripetono anche con poche immagini
      const src = list.length ? list[(k * 7 + c * 3) % list.length] : undefined
      const name = FALLBACK[(k + c) % FALLBACK.length]
      tiles.push({ key: `${c}-${r}`, src, color: moodColor(name), shape: SHAPE_CYCLE[(k + c) % SHAPE_CYCLE.length] })
    }
    // tre giri di caselle: la colonna scorre di un giro (PER_COL × STEP = 780px) e riparte senza stacchi,
    // e resta abbastanza lunga da coprire anche schermi alti
    cols.push([...tiles, ...tiles.map((t) => ({ ...t, key: `${t.key}b` })), ...tiles.map((t) => ({ ...t, key: `${t.key}c` }))])
  }
  return cols
})

const SPEEDS = [46, 58, 40, 64]
function colStyle(c: number) {
  return {
    marginTop: `${c % 2 ? -STEP / 2 : 0}px`,
    animationDuration: `${SPEEDS[c]}s`,
    animationPlayState: props.still ? 'paused' : 'running',
  }
}
</script>

<template>
  <view class="wall">
    <view class="wall-tilt">
      <view
        v-for="(col, c) in columns"
        :key="c"
        class="wall-col"
        :class="c % 2 ? 'wall-col--down' : 'wall-col--up'"
        :style="colStyle(c)"
      >
        <view v-for="t in col" :key="t.key" class="wall-tile" :style="{ backgroundColor: t.src ? '#15161b' : t.color }">
          <image v-if="t.src" :src="t.src" mode="aspectFill" class="wall-img" />
          <view v-else class="wall-shape">
            <M3Shape :name="t.shape" :size="64" color="rgba(10,10,14,0.28)" />
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style>
.wall {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  overflow: hidden;
}
.wall-tilt {
  position: absolute;
  left: -84px;
  top: -150px;
  /* misure esplicite: Lynx ritaglia i figli ai bordi del contenitore */
  width: 540px;
  height: 1800px;
  display: flex;
  flex-direction: row;
  transform: rotate(-9deg);
}
.wall-col {
  width: 118px;
  flex-shrink: 0;
  margin-right: 12px;
  display: flex;
  flex-direction: column;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}
.wall-col--up {
  animation-name: wall-up;
}
.wall-col--down {
  animation-name: wall-down;
}
@keyframes wall-up {
  0% {
    transform: translateY(0px);
  }
  100% {
    transform: translateY(-780px);
  }
}
@keyframes wall-down {
  0% {
    transform: translateY(-780px);
  }
  100% {
    transform: translateY(0px);
  }
}
.wall-tile {
  width: 118px;
  height: 118px;
  flex-shrink: 0;
  margin-bottom: 12px;
  border-radius: var(--shape-card);
  overflow: hidden;
}
.wall-img {
  width: 118px;
  height: 118px;
}
.wall-shape {
  width: 118px;
  height: 118px;
  align-items: center;
  justify-content: center;
}
</style>
