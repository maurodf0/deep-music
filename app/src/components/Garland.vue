<script setup lang="ts">
import { computed, ref } from 'vue-lynx'
import { onPageShow } from '../composables/pageActive'

import { screenWidth } from '../config'
import { LIGHTS } from '../services/christmas'
import { usePrefsStore } from '../stores/prefs'

/**
 * Fila di lucine appese a un filo, che si accendono a turno (modalità
 * Natale). Il filo scende un po' tra un gancio e l'altro.
 */
const prefs = usePrefsStore()
const W = screenWidth()
const N = Math.max(8, Math.round(W / 34))
const bulbs = computed(() =>
  Array.from({ length: N }, (_, i) => {
    const x = ((i + 0.5) / N) * W
    // tre campate: il filo fa una curva tra un gancio e l'altro
    const span = W / 3
    const t = (x % span) / span
    const y = 4 + Math.sin(t * Math.PI) * 10
    return { x, y, color: LIGHTS[i % LIGHTS.length], delay: `${(i % 4) * 0.5}s` }
  }),
)
const still = computed(() => prefs.state.reduceMotion)
/** di ritorno sulla pagina le lucine si ricreano: Lynx ferma le animazioni delle pagine nascoste */
const gen = ref(0)
onPageShow(() => gen.value++)

/** tratto di filo tra due lampadine (ruotato) */
function wire(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  return {
    left: `${(a.x + b.x) / 2 - len / 2}px`,
    top: `${(a.y + b.y) / 2}px`,
    width: `${len}px`,
    transform: `rotate(${(Math.atan2(dy, dx) * 180) / Math.PI}deg)`,
  }
}
</script>

<template>
  <view :key="gen" class="garland" :user-interaction-enabled="false">
    <!-- il filo: un tratto per ogni lampadina, dal punto di quella prima -->
    <view
      v-for="(b, i) in bulbs.slice(1)"
      :key="`w${i}`"
      class="garland-wire"
      :style="wire(bulbs[i], b)"
    />
    <view
      v-for="(b, i) in bulbs"
      :key="i"
      class="garland-bulb"
      :class="{ 'garland-bulb--twinkle': !still && i % 2 === 1 }"
      :style="{ left: `${b.x - 4}px`, top: `${b.y}px`, backgroundColor: b.color, animationDelay: b.delay, boxShadow: `0px 0px 8px ${b.color}` }"
    >
      <view class="garland-cap" />
    </view>
  </view>
</template>

<style>
.garland {
  position: relative;
  height: 28px;
  margin-top: -6px;
  margin-bottom: 2px;
}
.garland-wire {
  position: absolute;
  height: 1.5px;
  background-color: rgba(255, 255, 255, 0.22);
}
.garland-bulb {
  position: absolute;
  width: 8px;
  height: 11px;
  border-radius: 5px;
}
.garland-cap {
  position: absolute;
  top: -3px;
  left: 2px;
  width: 4px;
  height: 3px;
  border-radius: 1px;
  background-color: rgba(255, 255, 255, 0.35);
}
.garland-bulb--twinkle {
  animation: garland-twinkle 3s ease-in-out infinite;
}
@keyframes garland-twinkle {
  0% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
  100% {
    opacity: 1;
  }
}
</style>
