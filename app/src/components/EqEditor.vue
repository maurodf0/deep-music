<script setup lang="ts">
import { computed, ref } from 'vue-lynx'

import { blockSheetDrag } from '../composables/sheetDrag'
import { EQ_FREQS, EQ_RANGE, eqGains, type EqPreset } from '../services/audio'
import { usePrefsStore } from '../stores/prefs'
import Slider from './Slider.vue'

/**
 * Equalizzatore a 10 bande: preset in alto, poi una riga per banda.
 * Toccare una banda passa a «Personalizzato» partendo dalla curva in uso.
 * Il motore aggiunge margine e un limitatore, così alzare i bassi non distorce.
 */
const props = withDefaults(
  defineProps<{
    /** colore dei preset e delle barre attive */
    accent: string
    onAccent: string
    /** testo secondario e fondo dei chip spenti */
    text2: string
    chipBg?: Record<string, string>
    trackColor?: string
    /** bande nascoste finché non si tocca «Regola le bande» (pannello del player) */
    collapsible?: boolean
  }>(),
  { chipBg: () => ({}), trackColor: 'rgba(255,255,255,0.12)', collapsible: false },
)

const prefs = usePrefsStore()

const PRESETS: Array<{ key: EqPreset; label: string }> = [
  { key: 'flat', label: 'Normale' },
  { key: 'bass', label: 'Bassi' },
  { key: 'vocal', label: 'Voce' },
  { key: 'treble', label: 'Acuti' },
  { key: 'loud', label: 'Loudness' },
  { key: 'rock', label: 'Rock' },
  { key: 'electronic', label: 'Elettronica' },
  { key: 'acoustic', label: 'Acustica' },
  { key: 'custom', label: 'Personalizzato' },
]

const expanded = ref(!props.collapsible)
const gains = computed(() => eqGains(prefs.state.eq, prefs.state.eqBands))
/** durante il trascinamento: banda e valore mostrati */
const live = ref<{ i: number; db: number } | null>(null)
const shown = (i: number) => (live.value?.i === i ? live.value.db : gains.value[i])

const fmtHz = (hz: number) => (hz >= 1000 ? `${hz / 1000}k` : String(hz))
const fmtDb = (db: number) => (db === 0 ? '0 dB' : `${db > 0 ? '+' : ''}${db.toFixed(1).replace('.0', '')} dB`)
const toDb = (r: number) => Math.round((r * 2 - 1) * EQ_RANGE * 2) / 2

let lastApply = 0
function setBand(i: number, db: number, final: boolean) {
  live.value = final ? null : { i, db }
  // dal vivo ogni ~120 ms: si sente subito la differenza senza intasare il motore
  const now = Date.now()
  if (!final && now - lastApply < 120) return
  lastApply = now
  const next = [...gains.value]
  next[i] = db
  prefs.state.eqBands = next
  prefs.state.eq = 'custom'
}
function onScrub(i: number, r: number | null) {
  if (r == null) return
  setBand(i, toDb(r), false)
}
function onSeek(i: number, r: number) {
  setBand(i, toDb(r), true)
}
function pick(k: EqPreset) {
  // «Personalizzato» riparte dalle tue ultime bande; gli altri usano la loro curva
  prefs.state.eq = k
}
function reset() {
  prefs.state.eqBands = EQ_FREQS.map(() => 0)
  prefs.state.eq = 'custom'
}
</script>

<template>
  <view>
    <view class="row eqe-chips">
      <view
        v-for="p in PRESETS"
        :key="p.key"
        class="eqe-chip"
        :style="prefs.state.eq === p.key ? { backgroundColor: accent } : chipBg"
        @tap="pick(p.key)"
      >
        <text class="eqe-chip-t" :style="prefs.state.eq === p.key ? { color: onAccent } : undefined">{{ p.label }}</text>
      </view>
    </view>

    <view v-if="!expanded" class="eqe-more" :style="chipBg" @tap="expanded = true">
      <text class="eqe-chip-t">Regola le 10 bande</text>
    </view>

    <view v-if="expanded" class="eqe-bands" @touchstart="blockSheetDrag">
      <view v-for="(hz, i) in EQ_FREQS" :key="hz" class="row eqe-band">
        <text class="eqe-hz" :style="{ color: text2 }">{{ fmtHz(hz) }}</text>
        <view class="fill">
          <Slider
            :value="(shown(i) + EQ_RANGE) / (EQ_RANGE * 2)"
            :color="accent"
            :track-color="trackColor"
            :thumb-color="accent"
            :height="4"
            thumb
            @scrub="(r: number | null) => onScrub(i, r)"
            @seek="(r: number) => onSeek(i, r)"
          />
        </view>
        <text class="eqe-db" :style="{ color: shown(i) === 0 ? text2 : accent }">{{ fmtDb(shown(i)) }}</text>
      </view>
    </view>

    <view v-if="expanded" class="row eqe-foot">
      <text class="fill eqe-note" :style="{ color: text2 }">Deep lascia margine e limita i picchi: alzare le bande non fa distorcere.</text>
      <view v-if="prefs.state.eq === 'custom'" class="eqe-reset" :style="chipBg" @tap="reset">
        <text class="eqe-chip-t">Azzera</text>
      </view>
    </view>
  </view>
</template>

<style>
.eqe-chips {
  flex-wrap: wrap;
}
.eqe-chip {
  margin: 0 8px 8px 0;
  padding: 8px 14px;
  border-radius: var(--shape-l);
  background-color: var(--md-surface-container-highest);
}
.eqe-chip-t {
  font-size: var(--fs-body-m);
  font-weight: 600;
  color: var(--md-on-surface);
}
.eqe-more {
  align-self: flex-start;
  padding: 8px 14px;
  border-radius: var(--shape-l);
  background-color: var(--md-surface-container-highest);
}
.eqe-bands {
  margin-top: 6px;
}
.eqe-band {
  align-items: center;
  height: 36px;
}
.eqe-hz {
  width: 40px;
  font-size: var(--fs-body-s);
  font-weight: 600;
}
.eqe-db {
  width: 60px;
  margin-left: 10px;
  font-size: var(--fs-body-s);
  font-weight: 600;
  text-align: right;
}
.eqe-foot {
  align-items: center;
  margin-top: 8px;
}
.eqe-note {
  font-size: var(--fs-label-m);
  line-height: 16px;
}
.eqe-reset {
  margin-left: 12px;
  padding: 8px 14px;
  border-radius: var(--shape-l);
  background-color: var(--md-surface-container-highest);
}
</style>
