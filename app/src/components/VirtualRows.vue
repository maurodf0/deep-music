<script setup lang="ts" generic="T">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue-lynx'

import { screenHeight } from '../config'
import { measure } from '../utils/measure'

/**
 * Righe tutte uguali di una lista lunga: si disegnano solo quelle vicine allo
 * schermo, il resto è spazio vuoto della misura giusta. Una playlist di mille
 * brani si apre come una di venti. Sta dentro la scroll-view della pagina, che
 * passa la sua posizione (`scroll`). Le liste corte si disegnano intere.
 */
const props = withDefaults(defineProps<{ items: T[]; scroll: number; /** altezza stimata di una riga */ row?: number }>(), { row: 66 })

/** fino a qui non conviene */
const PLAIN = 60
/** righe per blocco: la finestra si sposta a scatti, non a ogni pixel */
const STEP = 12
/** schermi disegnati sopra e sotto quello visibile */
const AHEAD = 1.5

const id = `vr-${Math.random().toString(36).slice(2, 9)}`
const H = screenHeight()
const long = computed(() => props.items.length > PLAIN)
/** inizio della lista nella pagina (px dall'inizio del contenuto) */
const top = ref(360)
const rowH = ref(props.row)

const range = computed(() => {
  if (!long.value) return { from: 0, to: props.items.length }
  const y = props.scroll - top.value
  const from = Math.floor((y - H * AHEAD) / rowH.value / STEP) * STEP
  const to = Math.ceil((y + H * (1 + AHEAD)) / rowH.value / STEP) * STEP
  const n = props.items.length
  const a = Math.max(0, Math.min(from, n - STEP))
  return { from: a, to: Math.max(a + STEP, Math.min(n, to)) }
})
// numeri e non oggetti: le righe si ricalcolano solo quando la finestra si sposta
const from = computed(() => range.value.from)
const to = computed(() => range.value.to)
const shown = computed(() => props.items.slice(from.value, to.value).map((item, k) => ({ item, i: from.value + k })))
const before = computed(() => from.value * rowH.value)
const after = computed(() => Math.max(0, props.items.length - to.value) * rowH.value)

/** altezza vera delle righe, dal blocco disegnato */
function onLayout(e: { detail?: { height?: number } }) {
  const h = e.detail?.height
  const n = shown.value.length
  if (!long.value || !h || !n) return
  const real = h / n
  if (Math.abs(real - rowH.value) > 0.5) rowH.value = real
}

let alive = true
async function locate() {
  if (!long.value) return
  const y = props.scroll
  const r = await measure(id)
  // se intanto si è scorso la misura non vale
  if (alive && r && Math.abs(y - props.scroll) < 2) top.value = Math.max(0, r.y + y)
}
let timer: ReturnType<typeof setTimeout> | null = null
function later(ms: number) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void locate(), ms)
}
onMounted(() => later(500))
watch(() => props.items.length, () => later(300))
// a scorrimento fermo: l'intestazione può aver cambiato altezza
watch(() => props.scroll, () => long.value && later(250))
onBeforeUnmount(() => {
  alive = false
  if (timer) clearTimeout(timer)
})
</script>

<template>
  <view :id="id">
    <view v-if="before" :style="{ height: `${before}px` }" />
    <view @layoutchange="onLayout">
      <slot v-for="r in shown" :item="r.item" :i="r.i" />
    </view>
    <view v-if="after" :style="{ height: `${after}px` }" />
  </view>
</template>
