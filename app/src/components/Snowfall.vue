<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue-lynx'
import { onPageHide, onPageShow } from '../composables/pageActive'

import { usePrefsStore } from '../stores/prefs'

/**
 * Neve leggera dietro il titolo della Home (modalità Natale).
 *
 * Ogni fiocco cade una volta sola e poi rinasce in cima (nuovo key → la
 * vista si ricrea e l'animazione riparte da zero). Le animazioni CSS
 * «infinite» di Lynx si fermavano dopo un cambio pagina o il ritorno
 * dall'app in background; così non può succedere. Con «Riduci animazioni»
 * i fiocchi restano fermi. Leggera: pochi fiocchi, solo spostamenti
 * (niente ombre o sfocature), un controllo ogni 2 secondi.
 */
const props = withDefaults(defineProps<{ height?: number; count?: number }>(), { height: 300, count: 10 })
const prefs = usePrefsStore()
const still = computed(() => prefs.state.reduceMotion)

interface Flake {
  key: number
  left: string
  top: string
  size: number
  opacity: number
  /** durata della caduta (ms) */
  dur: number
  /** attesa prima di partire (ms) */
  delay: number
  sway: boolean
  /** quando è nato (ms) */
  born: number
}

let nextKey = 0
function make(first: boolean): Flake {
  const size = 3 + Math.floor(Math.random() * 5)
  return {
    key: nextKey++,
    left: `${Math.random() * 100}%`,
    // al primo giro i fiocchi sono già sparsi sullo schermo; poi nascono sopra il bordo
    top: first ? `${Math.random() * 70}%` : `-${size * 2}px`,
    size,
    opacity: 0.35 + Math.random() * 0.5,
    dur: 7000 + Math.random() * 6000,
    delay: first ? 0 : Math.random() * 1500,
    sway: Math.random() < 0.5,
    born: Date.now(),
  }
}

const flakes = ref<Flake[]>(Array.from({ length: props.count }, () => make(true)))

/** fiocchi che hanno finito di cadere → rinascono */
function tick() {
  const now = Date.now()
  let changed = false
  const next = flakes.value.map((f) => {
    if (now < f.born + f.delay + f.dur) return f
    changed = true
    return make(false)
  })
  if (changed) flakes.value = next
}

let timer: ReturnType<typeof setInterval> | null = null
function start() {
  stop()
  if (still.value) return
  // di ritorno sulla pagina: tutto da capo, le animazioni ferme non contano più
  flakes.value = Array.from({ length: props.count }, () => make(true))
  timer = setInterval(tick, 2000)
}
function stop() {
  if (timer) clearInterval(timer)
  timer = null
}
onMounted(start)
onPageShow(start)
onPageHide(stop)
onUnmounted(stop)
</script>

<template>
  <view class="snow" :style="{ height: `${height}px` }" :user-interaction-enabled="false">
    <view
      v-for="f in flakes"
      :key="f.key"
      class="snow-flake"
      :class="still ? '' : f.sway ? 'snow-flake--sway' : 'snow-flake--fall'"
      :style="{
        left: f.left,
        top: f.top,
        width: `${f.size}px`,
        height: `${f.size}px`,
        borderRadius: `${f.size}px`,
        opacity: f.opacity,
        animationDuration: `${Math.round(f.dur)}ms`,
        animationDelay: `${Math.round(f.delay)}ms`,
      }"
    />
  </view>
</template>

<style>
.snow {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  overflow: hidden;
}
.snow-flake {
  position: absolute;
  background-color: #ffffff;
}
.snow-flake--fall,
.snow-flake--sway {
  animation-timing-function: linear;
  animation-iteration-count: 1;
  animation-fill-mode: both;
}
.snow-flake--fall {
  animation-name: snow-fall;
}
.snow-flake--sway {
  animation-name: snow-sway;
}
@keyframes snow-fall {
  0% {
    transform: translate(0px, 0px);
  }
  50% {
    transform: translate(10px, 160px);
  }
  100% {
    transform: translate(0px, 320px);
  }
}
@keyframes snow-sway {
  0% {
    transform: translate(0px, 0px);
  }
  50% {
    transform: translate(-12px, 160px);
  }
  100% {
    transform: translate(0px, 320px);
  }
}
</style>
