<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue-lynx'

import { useLyrics } from '../composables/useLyrics'
import { useSurface } from '../composables/useSurface'
import { screenHeight, screenWidth } from '../config'
import { dimScreen, haptic } from '../services/native'
import { useBedsideStore } from '../stores/bedside'
import { usePlayerStore } from '../stores/player'
import { rgba } from '../utils/color'
import { artistNames, hiRes } from '../utils/format'
import Artwork from './Artwork.vue'
import Icon from './Icon.vue'
import { iconLabel } from '../utils/a11y'

/**
 * Modalità comodino: orologio, copertina e testo in grande, schermo acceso.
 * L'app resta in verticale: con il telefono girato è questo riquadro a
 * ruotare di 90°, così si legge dritto. Dopo un po' senza tocchi lo schermo
 * si attenua; ogni minuto il contenuto si sposta di pochi pixel (niente
 * immagini fisse impresse sugli schermi OLED).
 */
const bedside = useBedsideStore()
const player = usePlayerStore()
const surface = useSurface(() => player.palette, { tintTabBar: false })
const { lines, activeLine, isSynced } = useLyrics({ always: () => bedside.open })

/* ------------------------------------------------------- misure e verso */
const SW = screenWidth()
const SH = screenHeight()
const landscape = computed(() => bedside.rotation !== 0)
const W = computed(() => (landscape.value ? SH : SW))
const H = computed(() => (landscape.value ? SW : SH))
const shift = ref({ x: 0, y: 0 })
const boxStyle = computed(() => ({
  width: `${W.value}px`,
  height: `${H.value}px`,
  left: `${Math.round((SW - W.value) / 2)}px`,
  top: `${Math.round((SH - H.value) / 2)}px`,
  transform: `rotate(${bedside.rotation}deg)`,
}))
const bgStyle = computed(() => {
  const s = surface.value
  return {
    backgroundColor: '#000000',
    backgroundImage: `radial-gradient(circle at ${landscape.value ? '24% 50%' : '50% 42%'}, ${rgba(s.accent, 0.22)} 0%, ${rgba(s.accent, 0)} 62%)`,
  }
})
const innerStyle = computed(() => ({ transform: `translate(${shift.value.x}px, ${shift.value.y}px)` }))

/* lato corto dello schermo ruotato: tutte le misure partono da qui */
const S = computed(() => Math.min(W.value, H.value))
const artSize = computed(() => Math.round(landscape.value ? S.value * 0.58 : S.value * 0.62))
const clockSize = computed(() => Math.round(landscape.value ? S.value * 0.3 : S.value * 0.26))

/* ---------------------------------------------------------------- orologio */
const now = ref(new Date())
const tick = setInterval(() => {
  now.value = new Date()
}, 5000)
const pad = (n: number) => String(n).padStart(2, '0')
const clock = computed(() => `${pad(now.value.getHours())}:${pad(now.value.getMinutes())}`)
const DAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato']
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const date = computed(() => `${DAYS[now.value.getDay()]} ${now.value.getDate()} ${MONTHS[now.value.getMonth()]}`)

/* --------------------------------------------- testo: riga in corso e dopo */
const lyricNow = computed(() => {
  if (!isSynced.value || activeLine.value < 0) return ''
  return lines.value[activeLine.value]?.text.trim() ?? ''
})
const lyricNext = computed(() => {
  if (!isSynced.value) return ''
  for (let i = activeLine.value + 1; i < lines.value.length; i++) {
    const t = lines.value[i]?.text.trim()
    if (t) return t
  }
  return ''
})

/* ----------------------------------------------- attenuazione e movimento */
const DIM_AFTER_MS = 15_000
const dimmed = ref(false)
let dimTimer: ReturnType<typeof setTimeout> | null = null
function wake() {
  if (dimmed.value) dimScreen(-1)
  dimmed.value = false
  if (dimTimer) clearTimeout(dimTimer)
  dimTimer = setTimeout(() => {
    dimmed.value = true
    dimScreen(0.03)
  }, DIM_AFTER_MS)
}
const drift = setInterval(() => {
  const r = () => Math.round((Math.random() * 2 - 1) * 10)
  shift.value = { x: r(), y: r() }
}, 60_000)

watch(
  () => bedside.open,
  (o) => {
    if (o) wake()
    else if (dimTimer) clearTimeout(dimTimer)
  },
  { immediate: true },
)
onUnmounted(() => {
  clearInterval(tick)
  clearInterval(drift)
  if (dimTimer) clearTimeout(dimTimer)
  dimScreen(-1)
})

function tap(fn: () => void) {
  const wasDim = dimmed.value
  wake()
  if (wasDim) return // il primo tocco riaccende soltanto
  haptic()
  fn()
}
const playing = computed(() => player.isPlaying || player.isLoading)
const t = computed(() => player.current)
</script>

<template>
  <view class="bs" :style="bgStyle" @tap="wake">
    <view class="bs-box" :style="boxStyle">
      <view class="bs-inner" :class="{ 'bs-inner--row': landscape, 'bs-inner--dim': dimmed }" :style="innerStyle">
        <!-- copertina con titolo -->
        <view class="bs-art-col" :style="{ width: `${artSize}px` }">
          <Artwork v-if="t" :src="hiRes(t.artwork)" :size="artSize" :seed="t.id" :radius="Math.round(artSize * 0.06)" />
          <text v-if="t" class="bs-title" text-maxline="1">{{ t.title }}</text>
          <text v-if="t" class="bs-artist" :style="{ color: surface.text2 }" text-maxline="1">{{ artistNames(t.artists, '') }}</text>
        </view>

        <!-- orologio, data, testo -->
        <view class="bs-info" :class="{ 'bs-info--row': landscape }">
          <text class="bs-clock" :style="{ fontSize: `${clockSize}px`, lineHeight: `${Math.round(clockSize * 1.02)}px` }">{{ clock }}</text>
          <text class="bs-date" :style="{ color: surface.text2 }">{{ date }}</text>
          <view class="bs-lyric">
            <text v-if="lyricNow" class="bs-lyric-now" text-maxline="2">{{ lyricNow }}</text>
            <text v-if="lyricNext" class="bs-lyric-next" :style="{ color: surface.text3 }" text-maxline="1">{{ lyricNext }}</text>
            <text v-if="!playing" class="bs-paused" :style="{ color: surface.text2 }">In pausa</text>
          </view>

          <view v-if="!dimmed" class="row bs-ctrl">
            <view class="bs-btn" @tap.stop="tap(() => player.previous())" :accessibility-element="true" :accessibility-label="iconLabel('prev')"><Icon name="prev" :size="30" color="#ffffff" /></view>
            <view class="bs-play" :style="{ backgroundColor: surface.accent }" @tap.stop="tap(() => player.toggle())" :accessibility-element="true" :accessibility-label="iconLabel(playing ? 'pause' : 'play')">
              <Icon :name="playing ? 'pause' : 'play'" :size="30" :color="surface.primaryText" />
            </view>
            <view class="bs-btn" @tap.stop="tap(() => player.next())" :accessibility-element="true" :accessibility-label="iconLabel('next')"><Icon name="next" :size="30" color="#ffffff" /></view>
          </view>
        </view>
      </view>

      <!-- in alto: gira e chiudi -->
      <view v-if="!dimmed" class="row bs-top">
        <view class="bs-small" @tap.stop="tap(() => bedside.rotate())" :accessibility-element="true" :accessibility-label="iconLabel('refresh')"><Icon name="refresh" :size="20" color="#ffffff" /></view>
        <view class="bs-small" @tap.stop="bedside.close()" :accessibility-element="true" :accessibility-label="iconLabel('close')"><Icon name="close" :size="22" color="#ffffff" /></view>
      </view>
    </view>
  </view>
</template>

<style>
.bs {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 98;
  overflow: hidden;
}
.bs-box {
  position: absolute;
}
.bs-inner {
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px;
  transition: opacity 1.2s cubic-bezier(0.2, 0, 0, 1);
}
.bs-inner--row {
  flex-direction: row;
  padding: 24px 48px;
}
.bs-inner--dim {
  opacity: 0.55;
}
.bs-art-col {
  align-items: flex-start;
}
.bs-title {
  margin-top: 14px;
  font-size: var(--fs-title-l);
  font-weight: 500;
  color: #ffffff;
}
.bs-artist {
  margin-top: 2px;
  font-size: var(--fs-body-l);
}
.bs-info {
  align-items: center;
  margin-top: 28px;
}
.bs-info--row {
  flex: 1;
  margin-top: 0;
  margin-left: 48px;
  align-items: flex-start;
}
.bs-clock {
  font-family: 'Deep Display';
  font-weight: normal;
  color: #ffffff;
  letter-spacing: -1px;
}
.bs-date {
  margin-top: 4px;
  font-size: var(--fs-title-m);
  font-weight: 500;
}
.bs-lyric {
  margin-top: 22px;
  min-height: 72px;
}
.bs-lyric-now {
  font-size: var(--fs-headline-s);
  line-height: 31px;
  font-weight: 600;
  color: #ffffff;
}
.bs-lyric-next {
  margin-top: 6px;
  font-size: var(--fs-title-m);
  font-weight: 500;
}
.bs-paused {
  margin-top: 6px;
  font-size: var(--fs-body-l);
  font-weight: 500;
}
.bs-ctrl {
  margin-top: 20px;
  align-items: center;
}
.bs-btn {
  width: 56px;
  height: 56px;
  align-items: center;
  justify-content: center;
}
.bs-play {
  width: 64px;
  height: 64px;
  border-radius: var(--shape-card);
  margin: 0 14px;
  align-items: center;
  justify-content: center;
}
.bs-top {
  position: absolute;
  top: 16px;
  right: 16px;
}
.bs-small {
  width: 44px;
  height: 44px;
  border-radius: 22px;
  margin-left: 8px;
  align-items: center;
  justify-content: center;
  background-color: rgba(255, 255, 255, 0.1);
}
</style>
