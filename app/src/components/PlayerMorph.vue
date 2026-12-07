<script setup lang="ts">
import { computed, nextTick, watch } from 'vue-lynx'

import { usePlayerStore } from '../stores/player'
import { useUiStore } from '../stores/ui'
import { playerBackground } from '../utils/color'
import { animateById, EASE_GLIDE, EASE_GLIDE_OUT } from '../utils/measure'

/**
 * «Espandi»: il mini player si allarga fino a diventare il player.
 *
 * Una scheda nel colore del player parte dal rettangolo del mini player e
 * cresce fino a riempire lo schermo (angoli che si raddrizzano); il player
 * compare sopra di lei in dissolvenza e la scheda sparisce. In chiusura fa il
 * contrario: il player svanisce, la scheda si stringe nel mini player.
 * Si anima davvero la dimensione (niente scala), così nulla si deforma.
 */
const ui = useUiStore()
const player = usePlayerStore()

const GROW_MS = 440
const SHRINK_MS = 400
const FADE_MS = 180

const m = computed(() => ui.morph)
const box = (r: { x: number; y: number; w: number; h: number; r: number }) => ({
  left: `${r.x}px`,
  top: `${r.y}px`,
  width: `${r.w}px`,
  height: `${r.h}px`,
  borderRadius: `${r.r}px`,
})
const cardStyle = computed(() => {
  const x = m.value
  if (!x) return {}
  return { ...box(x.from), ...playerBackground(player.palette), opacity: x.dir === 'close' ? 0 : 1 }
})

const COVER_MS = 140
let coveredAt = 0

// chiusura: mentre il player svanisce la scheda compare a tutto schermo
watch(
  () => m.value?.id,
  async () => {
    const x = m.value
    if (!x || x.dir !== 'close') return
    await nextTick()
    coveredAt = Date.now() + COVER_MS
    if (!animateById('player-morph', [{ ...box(x.from), opacity: 0 }, { ...box(x.from), opacity: 1 }], { duration: COVER_MS, easing: 'ease-out', fill: 'forwards' }))
      ui.endMorph(x.id)
  },
)

watch(
  () => m.value?.to,
  async (to) => {
    const x = m.value
    if (!x || !to) return
    await nextTick()
    const open = x.dir === 'open'
    // la scheda deve aver finito di coprire il player prima di stringersi
    if (!open) await new Promise((r) => setTimeout(r, Math.max(0, coveredAt - Date.now())))
    if (m.value?.id !== x.id) return
    const ms = open ? GROW_MS : SHRINK_MS
    const ok = animateById('player-morph', [{ ...box(x.from), opacity: 1 }, { ...box(to), opacity: 1 }], {
      duration: ms,
      easing: open ? EASE_GLIDE : EASE_GLIDE_OUT,
      fill: 'forwards',
    })
    if (!ok) return ui.endMorph(x.id)
    setTimeout(() => {
      // arrivata: sotto c'è già il player (o il mini player), la scheda si dissolve
      animateById('player-morph', [{ ...box(to), opacity: 1 }, { ...box(to), opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' })
      setTimeout(() => ui.endMorph(x.id), FADE_MS)
    }, ms)
  },
  { immediate: true },
)
</script>

<template>
  <view v-if="m" id="player-morph" class="pm" :style="cardStyle" />
</template>

<style>
.pm {
  position: absolute;
  z-index: 190;
  overflow: hidden;
}
</style>
