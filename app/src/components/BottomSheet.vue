<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue-lynx'

import { consumeSheetBlock, registerSheet } from '../composables/sheetDrag'
import { keyboard, screenHeight } from '../config'
import { haptic } from '../services/native'
import { useUiStore } from '../stores/ui'

/**
 * Drawer unico dell'app: sale dal basso, si trascina e segue il dito, si
 * chiude trascinandolo verso il basso, toccando fuori o col tasto indietro.
 * Finché è aperto la pagina dietro resta ferma. Rilasciato a metà torna su con una curva morbida; una
 * spinta veloce verso il basso basta per chiuderlo.
 */
const props = withDefaults(
  defineProps<{
    open: boolean
    /** livello sopra il resto dell'interfaccia */
    z?: number
    panelClass?: string
    panelStyle?: Record<string, string | number>
    /** false: il drawer non si può chiudere (es. aggiornamento in corso) */
    dismissible?: boolean
  }>(),
  { z: 80, panelClass: '', panelStyle: () => ({}), dismissible: true },
)
const emit = defineEmits<{ close: [] }>()
const ui = useUiStore()

const H = screenHeight()
/** montato (resta montato durante l'animazione di uscita) */
const shown = ref(false)
/** spostamento verso il basso in px (0 = aperto) */
const y = ref(H)
/** true: i cambi di `y` sono animati; false: seguono il dito */
const smooth = ref(false)
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'
const DUR = 0.34

let timer: ReturnType<typeof setTimeout> | null = null
const clear = () => timer && clearTimeout(timer)

function show() {
  clear()
  if (ui.reduceMotion) {
    shown.value = true
    smooth.value = false
    y.value = 0
    return
  }
  shown.value = true
  smooth.value = false
  y.value = H
  // un fotogramma fuori schermo, poi sale
  timer = setTimeout(() => {
    smooth.value = true
    y.value = 0
  }, 16)
}
function hide() {
  if (!shown.value) return
  clear()
  smooth.value = true
  y.value = H
  timer = setTimeout(() => (shown.value = false), ui.reduceMotion ? 0 : DUR * 1000)
}
let unregister: (() => void) | null = null
function track(o: boolean) {
  unregister?.()
  unregister = null
  // tasto indietro e cambio pagina chiudono i fogli che si possono chiudere
  if (o && props.dismissible) unregister = registerSheet(props.z, () => emit('close'))
}
watch(
  () => props.open,
  (o) => {
    track(o)
    if (o) show()
    else hide()
  },
  { immediate: true },
)
// aggiornamento in corso: il foglio non si può più chiudere
watch(
  () => props.dismissible,
  () => track(props.open),
)
onBeforeUnmount(() => {
  clear()
  unregister?.()
})

/* --------------------------------------------------------------- gesto */
type TouchEv = { touches?: Array<{ pageY?: number; clientY?: number; y?: number }>; changedTouches?: Array<{ pageY?: number; clientY?: number; y?: number }> }
const pointY = (e: TouchEv) => {
  const t = e.touches?.[0] ?? e.changedTouches?.[0]
  return t?.pageY ?? t?.clientY ?? t?.y ?? 0
}
let drag: { y0: number; active: boolean; samples: Array<{ y: number; t: number }> } | null = null

function onStart(e: TouchEv) {
  if (consumeSheetBlock() || !props.open) {
    drag = null
    return
  }
  drag = { y0: pointY(e), active: false, samples: [] }
}
function onMove(e: TouchEv) {
  if (!drag) return
  let dy = pointY(e) - drag.y0
  // si parte solo dopo qualche px: i tocchi sui pulsanti restano tocchi
  if (!drag.active) {
    if (Math.abs(dy) < 6) return
    drag.active = true
    haptic('grab')
    drag.y0 += dy > 0 ? 6 : -6
    dy = pointY(e) - drag.y0
  }
  // verso l'alto il drawer resiste (effetto elastico)
  if (dy < 0) dy = -Math.min(28, Math.pow(-dy, 0.62))
  if (!props.dismissible && dy > 0) dy = Math.pow(dy, 0.75)
  smooth.value = false
  y.value = dy
  const now = Date.now()
  drag.samples.push({ y: dy, t: now })
  while (drag.samples.length > 2 && now - drag.samples[0].t > 90) drag.samples.shift()
}
function onEnd() {
  const d = drag
  drag = null
  if (!d?.active) return
  const s = d.samples
  const v = s.length > 1 ? (s[s.length - 1].y - s[0].y) / Math.max(1, s[s.length - 1].t - s[0].t) : 0
  smooth.value = true
  if (props.dismissible && (y.value > 120 || (v > 0.5 && y.value > 24))) {
    y.value = H
    haptic('tick')
    emit('close')
  } else {
    y.value = 0
  }
}

/** tocco fuori dal foglio */
function onOutside() {
  if (!props.open || !props.dismissible) return
  emit('close')
}

/* --------------------------------------------------------------- stili */
const panel = computed(() => ({
  ...props.panelStyle,
  transform: `translateY(${Math.round(y.value)}px)`,
  transition: smooth.value ? `transform ${DUR}s ${EASE}` : 'none',
}))
const dim = computed(() => ({
  opacity: Math.max(0, Math.min(1, 1 - y.value / (H * 0.55))),
  transition: smooth.value ? `opacity ${DUR}s ${EASE}` : 'none',
}))
</script>

<template>
  <view v-if="shown" class="bs-root" :style="{ zIndex: z, bottom: `${keyboard.h}px` }">
    <!-- Su Android lo scorrimento è nativo e attraversa le view normali: il velo
         (che sta anche sotto il pannello) prende per sé i tocchi, così la pagina
         dietro non scorre. Mentre il foglio esce, la pagina è già libera. -->
    <view class="bs-dim" :style="dim" :native-interaction-enabled="open" :user-interaction-enabled="open" @tap="onOutside" />
    <view
      class="bs-panel"
      :class="panelClass"
      :style="panel"
      @touchstart="onStart"
      @touchmove="onMove"
      @touchend="onEnd"
      @touchcancel="onEnd"
    >
      <view class="bs-grabber" />
      <slot />
    </view>
  </view>
</template>

<style>
.bs-root {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  justify-content: flex-end;
}
.bs-dim {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.6);
}
.bs-panel {
  /* forma dei fogli (--shape-sheet) e maniglia 32×4 a 8dp dal bordo: uguali per tutti i fogli */
  border-top-left-radius: var(--shape-sheet);
  border-top-right-radius: var(--shape-sheet);
  padding-top: 8px;
  background-color: var(--md-surface-container-low);
  box-shadow: 0px -12px 40px rgba(0, 0, 0, 0.35);
}
.bs-grabber {
  width: 32px;
  height: 4px;
  border-radius: 2px;
  margin-bottom: 16px;
  align-self: center;
  background-color: var(--md-on-surface-variant);
  opacity: 0.45;
}
</style>
