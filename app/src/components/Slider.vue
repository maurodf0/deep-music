<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed, ref } from 'vue-lynx'
import { useMouseScrub } from '../composables/useMouseScrub'
import { haptic } from '../services/native'
import { measure } from '../utils/measure'

/**
 * Barra di avanzamento trascinabile. Un overlay trasparente sopra la barra
 * riceve i tocchi: così `touch.x` è sempre relativo alla barra stessa.
 * Durante il trascinamento mostra il valore locale e lo applica al rilascio.
 */
const props = withDefaults(
  defineProps<{
    value: number
    color?: string
    trackColor?: string
    height?: number
    /** gradiente della traccia (es. arcobaleno per la tonalità): nasconde il riempimento */
    trackImage?: string
    /** mostra un pomello tondo sulla posizione corrente */
    thumb?: boolean
    thumbColor?: string
    /**
     * Stile "expressive" (Material 3): traccia spessa e arrotondata divisa in
     * due da un indicatore verticale, con uno stacco su entrambi i lati.
     */
    expressive?: boolean
    /** (solo expressive) parte già ascoltata disegnata come un'onda (M3 Expressive) */
    wavy?: boolean
    /** l'onda scorre; da ferma (pausa) la barra torna dritta */
    moving?: boolean
  }>(),
  {
    color: ink.primary,
    trackColor: ink.faint,
    height: 6,
    thumb: false,
    thumbColor: ink.primary,
    expressive: false,
    wavy: false,
    moving: false,
  },
)
const emit = defineEmits<{ (e: 'seek', ratio: number): void; (e: 'scrub', ratio: number | null): void }>()

const width = ref(0)
/** id per misurare la barra: col mouse (Mac, Windows) arriva solo il tap, con le coordinate della finestra */
const hitId = `slider-${Math.random().toString(36).slice(2, 9)}`
let touchedAt = 0
const dragging = ref<number | null>(null)

const shown = computed(() => Math.max(0, Math.min(1, dragging.value ?? props.value)))
const h = computed(() => (dragging.value != null ? props.height + 4 : props.height))

type TouchLike = { touches?: Array<{ x: number }>; changedTouches?: Array<{ x: number }>; detail?: { x?: number; width?: number } }

const ratioFrom = (e: TouchLike) => {
  const x = e.touches?.[0]?.x ?? e.changedTouches?.[0]?.x
  if (x == null || !width.value) return null
  return Math.max(0, Math.min(1, x / width.value))
}

/* ------------------------------------------- variante expressive (px) */
const GAP = 5
const HANDLE_W = 5
const ex = computed(() => {
  const w = width.value
  const active = dragging.value != null
  const th = active ? 16 : 12
  const hw = active ? 4 : HANDLE_W
  // il cursore resta tutto dentro la barra anche a 0 e alla fine
  const x = Math.max(hw / 2, Math.min(w - hw / 2, shown.value * w))
  // un tratto più corto della sua altezza diventerebbe un puntino staccato: non si disegna
  const rawLeft = Math.max(0, x - GAP - hw / 2)
  const left = rawLeft < th ? 0 : rawLeft
  const rightStart = Math.min(w, x + GAP + hw / 2)
  const restW = w - rightStart < th ? 0 : w - rightStart
  return {
    fill: { top: `${(44 - th) / 2}px`, width: `${left}px`, height: `${th}px`, borderRadius: `${th / 2}px`, backgroundColor: props.color },
    rest: {
      top: `${(44 - th) / 2}px`,
      left: `${rightStart}px`,
      width: `${restW}px`,
      height: `${th}px`,
      borderRadius: `${th / 2}px`,
      backgroundColor: props.trackColor,
    },
    handle: {
      top: `${(44 - (active ? 40 : 34)) / 2}px`,
      left: `${x - hw / 2}px`,
      width: `${hw}px`,
      height: `${active ? 40 : 34}px`,
      borderRadius: `${hw / 2}px`,
      backgroundColor: props.thumbColor,
    },
  }
})

/* ------------------------------------------------- onda (M3 Expressive) */
/** lunghezza d'onda, ampiezza e spessore del tratto (px), come l'indicatore M3 */
const WL = 40
const AMP = 3
const STROKE = 5
const WAVE_H = 44
/**
 * Un'unica onda larga quanto la barra più una lunghezza d'onda: scorre di
 * esattamente un periodo in loop (solo transform, niente ridisegni) e il
 * contenitore la ritaglia fino alla posizione corrente.
 */
const waveSvg = computed(() => {
  const w = Math.ceil(width.value / WL) * WL + WL
  if (!w) return ''
  const c = WAVE_H / 2
  let d = `M0 ${c} Q${WL / 4} ${c - AMP * 2} ${WL / 2} ${c}`
  for (let x = WL / 2; x < w; x += WL / 2) d += ` T${x + WL / 2} ${c}`
  return {
    w,
    content: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${WAVE_H}" viewBox="0 0 ${w} ${WAVE_H}"><path d="${d}" fill="none" stroke="${props.color}" stroke-width="${STROKE}" stroke-linecap="round"/></svg>`,
  }
})
/** con l'onda la parte già ascoltata non ha fondo pieno; il resto è sottile */
const waveFill = computed(() => {
  const f = ex.value.fill
  // il ritaglio parte a metà spessore: lì sta il cappuccio tondo che segue l'onda
  const wpx = Math.max(0, parseFloat(String(f.width)) - STROKE / 2)
  return { top: '0px', left: `${STROKE / 2}px`, width: `${wpx}px`, height: `${WAVE_H}px` }
})
const thinRest = computed(() => {
  const r = ex.value.rest
  const th = dragging.value != null ? 8 : 6
  return { ...r, top: `${(WAVE_H - th) / 2}px`, height: `${th}px`, borderRadius: `${th / 2}px` }
})
const flatFill = computed(() => {
  const f = ex.value.fill
  const th = dragging.value != null ? 8 : 6
  return { ...f, top: `${(WAVE_H - th) / 2}px`, height: `${th}px`, borderRadius: `${th / 2}px` }
})

function onLayout(e: { detail?: { width?: number } }) {
  if (e.detail?.width) width.value = e.detail.width
}
function onStart(e: TouchLike) {
  touchedAt = Date.now()
  const r = ratioFrom(e)
  if (r == null) return
  dragging.value = r
  haptic('grab')
  emit('scrub', r)
}
function onMove(e: TouchLike) {
  if (dragging.value == null) return
  const r = ratioFrom(e)
  if (r != null) {
    // tocco agli estremi (inizio e fine del brano o del volume)
    const edge = (x: number) => (x <= 0.001 ? -1 : x >= 0.999 ? 1 : 0)
    if (edge(r) !== 0 && edge(r) !== edge(dragging.value)) haptic('tick')
    dragging.value = r
    emit('scrub', r)
  }
}
function onEnd(e: TouchLike) {
  if (dragging.value == null) return
  const r = ratioFrom(e) ?? dragging.value
  dragging.value = null
  emit('scrub', null)
  emit('seek', r)
}
useMouseScrub(hitId, {
  start(r) {
    touchedAt = Date.now()
    dragging.value = r
    emit('scrub', r)
  },
  move(r) {
    if (dragging.value == null) return
    dragging.value = r
    emit('scrub', r)
  },
  end(r) {
    // il clic che segue il rilascio non deve saltare una seconda volta
    touchedAt = Date.now()
    if (dragging.value == null) return
    dragging.value = null
    emit('scrub', null)
    emit('seek', r)
  },
  cancel() {
    dragging.value = null
    emit('scrub', null)
  },
})

/** clic del mouse: niente eventi touch, solo il tap con x della finestra; si misura la barra e si salta lì */
async function onTap(e: { detail?: { x?: number } }) {
  if (Date.now() - touchedAt < 600) return
  const x = e.detail?.x
  if (x == null) return
  const rect = await measure(hitId)
  if (!rect || !rect.w) return
  const r = Math.max(0, Math.min(1, (x - rect.x) / rect.w))
  emit('scrub', null)
  emit('seek', r)
}
</script>

<template>
  <view v-if="expressive && wavy" class="slider slider--ex" @layoutchange="onLayout">
    <!-- in pausa: tratto dritto e sottile; mentre suona: l'onda che scorre -->
    <view class="slider-ex-part slider-wave-flat" :class="{ 'slider-wave--hidden': moving }" :style="flatFill" />
    <view class="slider-ex-part slider-wave" :class="{ 'slider-wave--hidden': !moving }" :style="waveFill">
      <svg
        v-if="waveSvg"
        class="slider-wave-svg"
        :class="{ 'slider-wave-svg--run': moving }"
        :content="waveSvg.content"
        :style="{ left: `${-STROKE / 2}px`, width: `${waveSvg.w}px`, height: `${WAVE_H}px` }"
      />
    </view>
    <!-- inizio arrotondato: un punto grande quanto il tratto che sale e scende con l'onda -->
    <view
      v-if="ex.fill.width !== '0px'"
      class="slider-ex-part slider-wave-cap"
      :class="{ 'slider-wave--hidden': !moving, 'slider-wave-cap--run': moving }"
      :style="{ top: `${(WAVE_H - STROKE) / 2}px`, width: `${STROKE}px`, height: `${STROKE}px`, borderRadius: `${STROKE / 2}px`, backgroundColor: color }"
    />
    <view class="slider-ex-part slider-ex-rest" :style="thinRest" />
    <view class="slider-ex-handle" :style="ex.handle" />
    <view :id="hitId" class="slider-hit" @tap="onTap" @touchstart="onStart" @touchmove="onMove" @touchend="onEnd" @touchcancel="onEnd" />
  </view>
  <view v-else-if="expressive" class="slider slider--ex" @layoutchange="onLayout">
    <view class="slider-ex-part" :style="ex.fill" />
    <view class="slider-ex-part slider-ex-rest" :style="ex.rest" />
    <view class="slider-ex-handle" :style="ex.handle" />
    <view :id="hitId" class="slider-hit" @tap="onTap" @touchstart="onStart" @touchmove="onMove" @touchend="onEnd" @touchcancel="onEnd" />
  </view>
  <view v-else class="slider" @layoutchange="onLayout">
    <view
      class="slider-track"
      :style="{ height: `${h}px`, borderRadius: `${h / 2}px`, backgroundColor: trackImage ? 'transparent' : trackColor, ...(trackImage ? { backgroundImage: trackImage } : {}) }"
    >
      <view v-if="!trackImage" class="slider-fill" :style="{ width: `${shown * 100}%`, backgroundColor: color, borderRadius: `${h / 2}px` }" />
    </view>
    <view
      v-if="thumb"
      class="slider-thumb"
      :style="{ left: `${shown * 100}%`, backgroundColor: thumbColor }"
    />
    <view :id="hitId" class="slider-hit" @tap="onTap" @touchstart="onStart" @touchmove="onMove" @touchend="onEnd" @touchcancel="onEnd" />
  </view>
</template>

<style>
.slider {
  position: relative;
  height: 28px;
  justify-content: center;
}
.slider--ex {
  height: 44px;
}
.slider-ex-part {
  position: absolute;
  left: 0;
}
.slider-ex-rest {
  position: absolute;
}
.slider-ex-handle {
  position: absolute;
  box-shadow: 0px 2px 6px rgba(0, 0, 0, 0.35);
}
.slider-wave {
  overflow: hidden;
  transition: opacity 0.4s cubic-bezier(0.2, 0, 0, 1);
}
.slider-wave-flat {
  transition: opacity 0.4s cubic-bezier(0.2, 0, 0, 1);
}
.slider-wave--hidden {
  opacity: 0;
}
.slider-wave-svg {
  position: absolute;
  left: 0;
  top: 0;
}
.slider-wave-cap {
  left: 0;
}
.slider-wave-cap--run {
  animation: slider-wave-cap 1.4s linear infinite;
  animation-delay: 0.0875s;
}
@keyframes slider-wave-cap {
  0% { transform: translateY(0px); }
  12.5% { transform: translateY(2.12px); }
  25% { transform: translateY(3px); }
  37.5% { transform: translateY(2.12px); }
  50% { transform: translateY(0px); }
  62.5% { transform: translateY(-2.12px); }
  75% { transform: translateY(-3px); }
  87.5% { transform: translateY(-2.12px); }
  100% { transform: translateY(0px); }
}
.slider-wave-svg--run {
  animation: slider-wave 1.4s linear infinite;
}
@keyframes slider-wave {
  from {
    transform: translateX(-40px);
  }
  to {
    transform: translateX(0px);
  }
}
.slider-track {
  width: 100%;
  overflow: hidden;
}
.slider-fill {
  height: 100%;
}
.slider-thumb {
  position: absolute;
  top: 3px;
  width: 22px;
  height: 22px;
  margin-left: -12px;
  border-radius: 11px;
  border-width: 3px;
  border-style: solid;
  border-color: var(--label);
  box-shadow: 0px 2px 8px rgba(0, 0, 0, 0.45);
}
.slider-hit {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
</style>
