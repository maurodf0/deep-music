<script setup lang="ts">
import type { DemoCover } from '~/composables/useCover'

/**
 * Il player di Deep, vivo: copertina, testo sincronizzato che scorre, barra
 * ondulata che avanza, comandi. Il colore arriva dalla copertina attiva.
 */
const props = defineProps<{ cover: DemoCover; index: number }>()

const DURATION = [204, 187, 231, 176]
const START = [0.18, 0.42, 0.6, 0.31]
const playing = ref(true)
const progress = ref(0.2)
const line = ref(0)
let timer: ReturnType<typeof setInterval> | null = null
let t0 = 0

const wave = (() => {
  // un'onda lunga quanto la barra più un periodo, che scorre di un periodo alla volta
  const period = 22
  const w = 250 + period * 2
  let d = 'M0 6'
  for (let x = 0; x <= w; x += period / 2) d += ` Q${x + period / 4} ${((x / (period / 2)) % 2 === 0 ? 0 : 12)} ${x + period / 2} 6`
  return d
})()

function reset() {
  progress.value = START[props.index % START.length]
  line.value = 0
  t0 = Date.now()
}
watch(() => props.index, reset)

onMounted(() => {
  reset()
  timer = setInterval(() => {
    if (!playing.value) return
    progress.value = Math.min(0.98, progress.value + 0.1 / DURATION[props.index % DURATION.length])
    line.value = Math.floor((Date.now() - t0) / 1450) % 4
  }, 100)
})
onBeforeUnmount(() => timer && clearInterval(timer))

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const total = computed(() => DURATION[props.index % DURATION.length])
const now = computed(() => fmt(progress.value * total.value))
const left = computed(() => `-${fmt((1 - progress.value) * total.value)}`)
</script>

<template>
  <div class="phone">
    <div class="screen">
      <div class="top">
        <AppIcon name="chevronDown" :size="24" />
        <span class="top-t">In riproduzione</span>
        <AppIcon name="more" :size="22" />
      </div>

      <div class="art" :class="{ 'art--pause': !playing }">
        <CoverArt :cover="cover" size="100%" :radius="30" />
      </div>

      <div class="meta">
        <div class="meta-t display">{{ cover.title }}</div>
        <div class="meta-a">{{ cover.artist }}</div>
      </div>

      <div class="lyrics" aria-hidden="true">
        <div class="lyrics-in" :style="{ transform: `translateY(${-line * 30 + 30}px)` }">
          <div v-for="(l, i) in cover.lyrics" :key="cover.id + i" class="ly" :class="{ 'ly--on': i === line, 'ly--past': i < line }">{{ l }}</div>
        </div>
      </div>

      <div class="bar">
        <div class="bar-track">
          <div class="bar-rest" :style="{ left: `${progress * 100}%` }" />
          <div class="bar-played" :style="{ width: `${progress * 100}%` }">
            <svg class="bar-wave" :width="250 + 44" height="12" viewBox="0 0 294 12"><path :d="wave" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" /></svg>
          </div>
          <div class="bar-thumb" :style="{ left: `${progress * 100}%` }" />
        </div>
        <div class="bar-times"><span>{{ now }}</span><span>{{ left }}</span></div>
      </div>

      <div class="ctrl">
        <AppIcon name="shuffle" :size="22" class="ctrl-s" />
        <AppIcon name="skipPrev" :size="30" />
        <button class="play" :class="{ 'play--pause': !playing }" :aria-label="playing ? 'Pausa' : 'Riproduci'" @click="playing = !playing">
          <AppIcon :name="playing ? 'pause' : 'play'" :size="30" />
        </button>
        <AppIcon name="skipNext" :size="30" />
        <AppIcon name="repeat" :size="22" class="ctrl-s" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.phone {
  width: min(310px, 78vw);
  aspect-ratio: 310 / 640;
  padding: 9px;
  border-radius: 50px;
  background: #07070a;
  box-shadow:
    0 0 0 1.5px rgba(255, 255, 255, 0.14),
    0 50px 90px -30px rgba(0, 0, 0, 0.75),
    0 20px 40px -20px color-mix(in srgb, var(--md-primary-container) 55%, transparent);
  transition: box-shadow 1100ms var(--ease-soft);
}
.screen {
  position: relative;
  height: 100%;
  padding: 18px 20px 20px;
  border-radius: 42px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: linear-gradient(185deg, color-mix(in srgb, var(--md-primary-container) 78%, #000) 0%, color-mix(in srgb, var(--md-primary-container) 30%, var(--md-surface)) 46%, var(--md-surface) 100%);
  color: var(--md-on-surface);
}
.top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; opacity: 0.9; }
.top-t { font-size: 12px; font-weight: 700; letter-spacing: 0.04em; }
.art { align-self: center; width: 100%; max-width: 246px; animation: float 7s ease-in-out infinite; transition: transform 700ms var(--ease); }
.art--pause { transform: scale(0.9); animation-play-state: paused; }
@keyframes float { 0%, 100% { transform: translateY(0) rotate(-0.6deg); } 50% { transform: translateY(-7px) rotate(0.6deg); } }
.meta { margin-top: 16px; }
.meta-t { font-size: 27px; line-height: 1; }
.meta-a { margin-top: 5px; font-size: 14px; color: var(--md-on-surface-variant); }
.lyrics { position: relative; height: 90px; margin-top: 10px; overflow: hidden; mask-image: linear-gradient(180deg, transparent, #000 22%, #000 78%, transparent); }
.lyrics-in { transition: transform 700ms var(--ease); }
.ly { height: 30px; line-height: 30px; font-size: 16px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0.32; transition: opacity 500ms, transform 500ms var(--ease); transform-origin: left center; }
.ly--on { opacity: 1; transform: scale(1.06); color: var(--md-on-surface); }
.ly--past { opacity: 0.2; }
.bar { margin-top: auto; }
.bar-track { position: relative; height: 12px; display: flex; align-items: center; color: var(--md-primary); }
.bar-rest { position: absolute; right: 0; top: 4px; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--md-on-surface) 22%, transparent); }
.bar-played { position: absolute; left: 0; top: 0; height: 12px; overflow: hidden; }
.bar-wave { display: block; animation: wave 1.1s linear infinite; }
@keyframes wave { to { transform: translateX(-22px); } }
.bar-thumb { position: absolute; top: -1px; width: 5px; height: 14px; margin-left: -3px; border-radius: 3px; background: var(--md-primary); }
.bar-times { display: flex; justify-content: space-between; margin-top: 6px; font-size: 12px; font-weight: 600; color: var(--md-on-surface-variant); font-variant-numeric: tabular-nums; }
.ctrl { display: flex; align-items: center; justify-content: space-between; margin-top: 12px; }
.ctrl-s { opacity: 0.7; }
.play {
  display: grid; place-items: center; width: 78px; height: 58px; border: 0; cursor: pointer;
  border-radius: 29px; background: var(--md-primary); color: var(--md-on-primary);
  transition: border-radius 420ms var(--ease), transform 260ms var(--ease), background-color 900ms;
}
.play--pause { border-radius: 20px; }
.play:active { transform: scale(0.94); }
</style>
