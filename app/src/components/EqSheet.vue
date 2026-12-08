<script setup lang="ts">
import { computed, ref } from 'vue-lynx'

import { safeAreaBottom } from '../config'
import { blockSheetDrag } from '../composables/sheetDrag'
import { EQ_FREQS, EQ_RANGE, eqGains, type EqPreset } from '../services/audio'
import { closeEqSheet, EQ_PRESETS, eqPresetLabel, eqSheetOpen } from '../services/eqSheet'
import { haptic } from '../services/native'
import { usePrefsStore } from '../stores/prefs'
import { rgba } from '../utils/color'
import BottomSheet from './BottomSheet.vue'
import M3Button from './m3/M3Button.vue'

/**
 * Equalizzatore in un drawer tutto suo: le 10 bande come colonne verticali
 * unite da una curva, da trascinare su e giù col dito (tutta l'area è
 * toccabile: la colonna è quella sotto il dito all'inizio del tocco). Sopra
 * i preset in una riga che scorre. Colori presi dallo schema in uso, in
 * linea (non da variabili CSS): così seguono subito la copertina.
 */
const prefs = usePrefsStore()
const bottom = safeAreaBottom()


const s = computed(() => prefs.scheme)
const gains = computed(() => eqGains(prefs.state.eq, prefs.state.eqBands))
/** durante il trascinamento: banda e valore */
const live = ref<{ i: number; db: number } | null>(null)
const shown = (i: number) => (live.value?.i === i ? live.value.db : gains.value[i])

const fmtHz = (hz: number) => (hz >= 1000 ? `${hz / 1000}k` : String(hz))
const fmtDb = (db: number) => (db === 0 ? '0 dB' : `${db > 0 ? '+' : ''}${db.toFixed(1).replace('.0', '')} dB`)

/* ------------------------------------------------------------- grafico */
const GRAPH_H = 232
/** margine sopra e sotto: il pomello resta dentro l'area */
const PAD = 16
const width = ref(0)
function onLayout(e: { detail?: { width?: number } }) {
  if (e.detail?.width) width.value = e.detail.width
}
const colW = computed(() => width.value / EQ_FREQS.length)
/** dB → y (px dall'alto) */
const yOf = (db: number) => PAD + ((EQ_RANGE - db) / (EQ_RANGE * 2)) * (GRAPH_H - PAD * 2)
const dbOf = (y: number) => {
  const r = Math.max(0, Math.min(1, (y - PAD) / (GRAPH_H - PAD * 2)))
  return Math.round((EQ_RANGE - r * EQ_RANGE * 2) * 2) / 2
}

/** curva morbida che passa per i pomelli, con una sfumatura sotto */
const curve = computed(() => {
  const w = width.value
  if (!w) return ''
  const pts = EQ_FREQS.map((_, i) => [colW.value * (i + 0.5), yOf(shown(i))] as const)
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const mx = (x0 + x1) / 2
    d += ` C${mx.toFixed(1)} ${y0.toFixed(1)} ${mx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`
  }
  const last = pts[pts.length - 1]
  const area = `${d} L${last[0].toFixed(1)} ${GRAPH_H} L${pts[0][0].toFixed(1)} ${GRAPH_H} Z`
  const c = s.value.primary
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${GRAPH_H}" viewBox="0 0 ${w} ${GRAPH_H}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="0.32"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
<path d="${area}" fill="url(#g)"/>
<path d="${d}" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`
})

/* ------------------------------------------------------------- tocchi */
type TouchLike = { touches?: Array<{ x: number; y: number }>; changedTouches?: Array<{ x: number; y: number }> }
const point = (e: TouchLike) => e.touches?.[0] ?? e.changedTouches?.[0]
let band = -1
let lastApply = 0

function apply(i: number, db: number, final: boolean) {
  live.value = final ? null : { i, db }
  // dal vivo ogni ~120 ms: si sente subito senza intasare il motore
  const now = Date.now()
  if (!final && now - lastApply < 120) return
  lastApply = now
  const next = [...gains.value]
  next[i] = db
  prefs.state.eqBands = next
  prefs.state.eq = 'custom'
}
function onStart(e: TouchLike) {
  const p = point(e)
  if (!p || !colW.value) return
  band = Math.max(0, Math.min(EQ_FREQS.length - 1, Math.floor(p.x / colW.value)))
  haptic('grab')
  apply(band, dbOf(p.y), false)
}
function onMove(e: TouchLike) {
  const p = point(e)
  if (band < 0 || !p) return
  const db = dbOf(p.y)
  if (db !== live.value?.db && (db === 0 || Math.abs(db) === EQ_RANGE)) haptic('tick')
  apply(band, db, false)
}
function onEnd(e: TouchLike) {
  if (band < 0) return
  const p = point(e)
  apply(band, p ? dbOf(p.y) : (live.value?.db ?? gains.value[band]), true)
  band = -1
}

/* ------------------------------------------------------------- preset */
const presetLabel = computed(() => eqPresetLabel(prefs.state.eq))
/** in alto: la banda che si sta toccando, altrimenti il preset */
const readout = computed(() =>
  live.value ? { big: fmtDb(live.value.db), small: `${fmtHz(EQ_FREQS[live.value.i])}Hz` } : { big: presetLabel.value, small: 'Preset in uso' },
)
function pick(k: EqPreset) {
  haptic('tick')
  prefs.state.eq = k
}
function reset() {
  prefs.state.eqBands = EQ_FREQS.map(() => 0)
  prefs.state.eq = 'custom'
}
</script>

<template>
  <BottomSheet :open="eqSheetOpen" :z="96" panel-class="eqs" :panel-style="{ paddingBottom: `${bottom + 16}px`, backgroundColor: s.surfaceContainerLow }" @close="closeEqSheet">
    <view class="row eqs-head">
      <view class="fill">
        <text class="eqs-title" :style="{ color: s.onSurface }">Equalizzatore</text>
        <text class="eqs-sub" :style="{ color: s.onSurfaceVariant }">Vale per tutta la musica di Deep, anche in cuffia e in auto</text>
      </view>
      <view class="eqs-read">
        <text class="eqs-read-big" :style="{ color: live ? s.primary : s.onSurface }">{{ readout.big }}</text>
        <text class="eqs-read-small" :style="{ color: s.onSurfaceVariant }">{{ readout.small }}</text>
      </view>
    </view>

    <scroll-view class="eqs-presets" scroll-orientation="horizontal" @touchstart="blockSheetDrag">
      <view class="row eqs-presets-in">
        <view
          v-for="p in EQ_PRESETS"
          :key="p.key"
          class="eqs-chip"
          :style="{ backgroundColor: prefs.state.eq === p.key ? s.primary : s.surfaceContainerHighest }"
          @tap="pick(p.key)"
        >
          <text class="eqs-chip-t" :style="{ color: prefs.state.eq === p.key ? s.onPrimary : s.onSurface }">{{ p.label }}</text>
        </view>
      </view>
    </scroll-view>

    <view class="eqs-card" :style="{ backgroundColor: s.surfaceContainer }">
      <view class="row eqs-scale">
        <text class="eqs-scale-t" :style="{ color: s.outline }">+{{ EQ_RANGE }}</text>
        <view class="fill" />
        <text class="eqs-scale-t" :style="{ color: s.outline }">dB</text>
      </view>
      <view class="eqs-graph" :style="{ height: `${GRAPH_H}px` }" @layoutchange="onLayout">
        <!-- linea dello zero -->
        <view class="eqs-zero" :style="{ top: `${yOf(0)}px`, backgroundColor: rgba(s.onSurface, 0.16) }" />
        <!-- colonne -->
        <view
          v-for="(hz, i) in EQ_FREQS"
          :key="hz"
          class="eqs-col"
          :style="{ left: `${colW * i}px`, width: `${colW}px` }"
        >
          <view class="eqs-rail" :style="{ top: `${PAD}px`, bottom: `${PAD}px`, backgroundColor: rgba(s.onSurface, 0.07) }" />
          <view
            class="eqs-bar"
            :style="{
              top: `${Math.min(yOf(shown(i)), yOf(0))}px`,
              height: `${Math.abs(yOf(shown(i)) - yOf(0))}px`,
              backgroundColor: rgba(s.primary, live?.i === i ? 0.55 : 0.3),
            }"
          />
        </view>
        <svg v-if="curve" class="eqs-curve" :content="curve" :style="{ width: `${width}px`, height: `${GRAPH_H}px` }" />
        <!-- pomelli -->
        <view
          v-for="(hz, i) in EQ_FREQS"
          :key="`k${hz}`"
          class="eqs-knob"
          :class="{ 'eqs-knob--on': live?.i === i }"
          :style="{
            left: `${colW * (i + 0.5) - (live?.i === i ? 13 : 9)}px`,
            top: `${yOf(shown(i)) - (live?.i === i ? 13 : 9)}px`,
            backgroundColor: s.primary,
            borderColor: s.surfaceContainer,
          }"
        />
        <view class="eqs-hit" @touchstart="(e: TouchLike) => { blockSheetDrag(); onStart(e) }" @touchmove="onMove" @touchend="onEnd" @touchcancel="onEnd" />
      </view>
      <view class="row eqs-scale">
        <text class="eqs-scale-t" :style="{ color: s.outline }">−{{ EQ_RANGE }}</text>
      </view>
      <view class="row eqs-hz">
        <text v-for="(hz, i) in EQ_FREQS" :key="hz" class="eqs-hz-t" :style="{ width: `${colW}px`, color: live?.i === i ? s.primary : s.onSurfaceVariant }">{{ fmtHz(hz) }}</text>
      </view>
    </view>

    <view class="row eqs-foot">
      <text class="fill eqs-note" :style="{ color: s.onSurfaceVariant }">Deep lascia margine e limita i picchi: alzare le bande non fa distorcere.</text>
      <M3Button label="Azzera" variant="tonal" size="sm" @tap="reset" />
    </view>
  </BottomSheet>
</template>

<style>
.eqs {
  padding-left: 20px;
  padding-right: 20px;
}
.eqs-head {
  align-items: flex-end;
  margin-top: 6px;
}
.eqs-title {
  font-family: 'Deep Display';
  font-size: var(--fs-headline-s);
  letter-spacing: 0.3px;
}
.eqs-sub {
  margin-top: 4px;
  font-size: var(--fs-body-s);
  line-height: 17px;
  padding-right: 12px;
}
.eqs-read {
  align-items: flex-end;
  min-width: 96px;
}
.eqs-read-big {
  font-family: 'Deep Display';
  font-size: var(--fs-title-l);
  text-align: right;
}
.eqs-read-small {
  margin-top: 2px;
  font-size: var(--fs-label-m);
  text-align: right;
}
.eqs-presets {
  margin: 16px -20px 0 -20px;
  height: 44px;
}
.eqs-presets-in {
  padding: 0 20px;
}
.eqs-chip {
  height: 40px;
  margin-right: 8px;
  padding: 0 16px;
  border-radius: 20px;
  justify-content: center;
}
.eqs-chip-t {
  font-size: var(--fs-body-m);
  font-weight: 600;
}
.eqs-card {
  margin-top: 14px;
  padding: 12px 6px 12px 6px;
  border-radius: var(--shape-card);
}
.eqs-scale {
  padding: 0 8px;
}
.eqs-scale-t {
  font-size: var(--fs-label-s);
  font-weight: 600;
}
.eqs-graph {
  position: relative;
  margin-top: 2px;
}
.eqs-zero {
  position: absolute;
  left: 8px;
  right: 8px;
  height: 1px;
}
.eqs-col {
  position: absolute;
  top: 0;
  bottom: 0;
  align-items: center;
}
.eqs-rail {
  position: absolute;
  width: 6px;
  border-radius: 3px;
}
.eqs-bar {
  position: absolute;
  width: 6px;
  border-radius: 3px;
}
.eqs-curve {
  position: absolute;
  top: 0;
  left: 0;
}
.eqs-knob {
  position: absolute;
  width: 18px;
  height: 18px;
  border-radius: 9px;
  border-width: 3px;
  border-style: solid;
}
.eqs-knob--on {
  width: 26px;
  height: 26px;
  border-radius: 13px;
}
.eqs-hit {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
}
.eqs-hz {
  margin-top: 6px;
}
.eqs-hz-t {
  text-align: center;
  font-size: var(--fs-label-m);
  font-weight: 600;
}
.eqs-foot {
  align-items: center;
  margin-top: 14px;
}
.eqs-note {
  margin-right: 12px;
  font-size: var(--fs-label-m);
  line-height: 16px;
}
</style>
