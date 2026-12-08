<script setup lang="ts">
import { ink, surface } from '../utils/tokens'
import { computed, ref } from 'vue-lynx'
import { useUiStore } from '../stores/ui'

/**
 * Istogramma a una serie (minuti nel tempo). Specifiche:
 * - barre sottili, 2px di spazio fra l'una e l'altra, estremità superiore
 *   arrotondata (4px) e base ancorata alla linea di fondo
 * - etichetta diretta solo sul picco; tocca una barra per leggerne il valore
 * - testo nei colori del testo, mai nel colore della serie
 */
const props = withDefaults(
  defineProps<{
    data: Array<{ label: string; value: number }>
    color: string
    height?: number
    /** mostra un'etichetta dell'asse ogni N barre */
    labelEvery?: number
    format?: (v: number) => string
  }>(),
  { height: 140, labelEvery: 1, format: (v: number) => `${Math.round(v)} min` },
)

const ui = useUiStore()
const selected = ref<number | null>(null)
const max = computed(() => Math.max(1, ...props.data.map((d) => d.value)))
const peak = computed(() => props.data.reduce((best, d, i) => (d.value > props.data[best].value ? i : best), 0))
const focus = computed(() => selected.value ?? (props.data[peak.value]?.value ? peak.value : null))

function barStyle(v: number, i: number) {
  const h = v > 0 ? Math.max(4, (v / max.value) * props.height) : 3
  return {
    height: `${h}px`,
    backgroundColor: v > 0 ? props.color : surface.tint2,
    opacity: focus.value == null || focus.value === i || v === 0 ? 1 : 0.55,
    // le barre crescono dal basso una dopo l'altra
    ...(ui.reduceMotion ? {} : { animationDelay: `${Math.min(i, 30) * 22}ms` }),
  }
}
</script>

<template>
  <view class="bc">
    <view class="bc-plot" :style="{ height: `${height + 22}px` }">
      <view v-for="(d, i) in data" :key="i" class="bc-col" @tap="selected = selected === i ? null : i">
        <text v-if="focus === i && d.value > 0" class="bc-val">{{ format(d.value) }}</text>
        <view class="bc-bar" :style="barStyle(d.value, i)" />
      </view>
    </view>
    <view class="bc-base" />
    <view class="bc-labels">
      <view v-for="(d, i) in data" :key="i" class="bc-label-cell">
        <text v-if="i % labelEvery === 0 || i === data.length - 1" class="bc-label" :style="focus === i ? { color: ink.primary } : undefined">{{ d.label }}</text>
      </view>
    </view>
  </view>
</template>

<style>
.bc-plot {
  display: flex;
  flex-direction: row;
  align-items: flex-end;
}
.bc-col {
  flex: 1;
  height: 100%;
  align-items: center;
  justify-content: flex-end;
  margin: 0 1px;
}
.bc-val {
  margin-bottom: 4px;
  font-size: var(--fs-label-s);
  font-weight: 700;
  color: var(--label);
  white-space: nowrap;
}
.bc-bar {
  width: 70%;
  max-width: 26px;
  border-top-left-radius: 4px;
  border-top-right-radius: 4px;
}
.bc-bar {
  transform-origin: 50% 100%;
  animation: bc-grow 0.8s cubic-bezier(0.32, 0.72, 0, 1) backwards;
}
@keyframes bc-grow {
  0% {
    transform: scaleY(0);
  }
  100% {
    transform: scaleY(1);
  }
}
.bc-base {
  height: 1px;
  background-color: var(--surface-3);
}
.bc-labels {
  display: flex;
  flex-direction: row;
  margin-top: 8px;
}
.bc-label-cell {
  flex: 1;
  align-items: center;
}
.bc-label {
  font-size: var(--fs-label-s);
  font-weight: 600;
  color: var(--label-3);
  white-space: nowrap;
}
</style>
