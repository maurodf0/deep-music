<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed, onMounted, ref } from 'vue-lynx'
import { haptic } from '../services/native'

import type { Track } from '../../../shared/music'
import { useTone } from '../composables/useSurface'
import { prefetchPalette } from '../services/palettes'
import { usePlayerStore } from '../stores/player'
import { useUiStore } from '../stores/ui'
import { formatTime, trackSubtitle } from '../utils/format'
import Artwork from './Artwork.vue'
import EqBars from './EqBars.vue'
import Icon from './Icon.vue'
import { iconLabel } from '../utils/a11y'

const props = withDefaults(
  defineProps<{
    track: Track
    /** numero di traccia (album) al posto della copertina */
    number?: number
    showArtwork?: boolean
    showDuration?: boolean
    /** se la riga sta in una playlist locale, il menu offre "Rimuovi" */
    playlistId?: string | null
    /** testo secondario alternativo (es. "12 ascolti") */
    meta?: string
    /** «scorri per mettere in coda»: solo nelle liste, mai dove si scorre di lato */
    swipeable?: boolean
  }>(),
  { showArtwork: true, showDuration: false, playlistId: null, swipeable: true },
)
const emit = defineEmits<{ (e: 'play'): void }>()

const player = usePlayerStore()
const ui = useUiStore()

const tone = useTone()
// il colore della copertina si prepara appena la riga compare
onMounted(() => prefetchPalette(props.track.artwork))
const isCurrent = computed(() => player.current?.id === props.track.id)
const subtitle = computed(() => props.meta ?? trackSubtitle(props.track))

/* scorri verso destra: «Riproduci dopo» (come Spotify e Apple Music) */
const SWIPE_AT = 80
type TouchEv = { touches?: Array<{ pageX?: number; pageY?: number; clientX?: number; clientY?: number; x?: number; y?: number }> }
const swipe = ref<{ x: number; y: number; dx: number; horizontal: boolean | null } | null>(null)
const pt = (e: TouchEv) => {
  const t = e.touches?.[0]
  return { x: t?.pageX ?? t?.clientX ?? t?.x ?? 0, y: t?.pageY ?? t?.clientY ?? t?.y ?? 0 }
}
function swipeStart(e: TouchEv) {
  prefetchPalette(props.track.artwork, true)
  if (!props.swipeable) return
  const p = pt(e)
  swipe.value = { x: p.x, y: p.y, dx: 0, horizontal: null }
}
function swipeMove(e: TouchEv) {
  const s = swipe.value
  if (!s) return
  const p = pt(e)
  const dx = p.x - s.x
  const dy = p.y - s.y
  const horizontal = s.horizontal ?? (Math.abs(dx) > 10 || Math.abs(dy) > 10 ? Math.abs(dx) > Math.abs(dy) : null)
  const next = horizontal ? Math.max(0, Math.min(140, dx)) : 0
  if (horizontal && s.dx < SWIPE_AT && next >= SWIPE_AT) haptic('tick')
  swipe.value = { ...s, horizontal, dx: next }
}
function swipeEnd() {
  const s = swipe.value
  swipe.value = null
  if (!s?.horizontal || s.dx < SWIPE_AT) return
  haptic('like')
  player.playNext(props.track)
  ui.showToast('In riproduzione dopo questo brano', { icon: 'playNext' })
}
const rowShift = computed(() => (swipe.value?.dx ? { transform: `translateX(${swipe.value.dx}px)` } : undefined))
const hintOn = computed(() => (swipe.value?.dx ?? 0) >= SWIPE_AT)
</script>

<template>
  <!-- al primo tocco si scarica già il colore della copertina: al tap è pronto -->
  <view class="track-wrap">
  <view v-if="swipe?.dx" class="track-hint" :style="{ opacity: hintOn ? 1 : 0.5 }">
    <Icon name="playNext" :size="22" :color="tone.accent" />
    <text class="track-hint-text" :style="{ color: tone.accent }">Dopo</text>
  </view>
  <view
    class="track-row"
    :class="{ 'track-row--on': isCurrent }"
    :style="{ ...(isCurrent ? { backgroundColor: tone.scheme.secondaryContainer } : {}), ...rowShift }"
    @touchstart="swipeStart" @touchmove="swipeMove" @touchend="swipeEnd" @touchcancel="swipeEnd" @tap="haptic('tap'); emit('play')">
    <view v-if="number != null && !showArtwork" class="track-num">
      <EqBars v-if="isCurrent" :color="tone.accent" :playing="player.isPlaying" />
      <text v-else class="track-num-text" :style="{ color: tone.text3 }">{{ number }}</text>
    </view>
    <view v-else-if="showArtwork" class="track-art">
      <Artwork :src="track.artwork" :size="48" :seed="track.album?.id ?? track.id" :radius="8" />
      <view v-if="isCurrent" class="track-art-overlay">
        <EqBars :color="ink.primary" :playing="player.isPlaying" />
      </view>
    </view>

    <view class="track-text">
      <text class="track-title" text-maxline="1" :style="{ color: isCurrent ? tone.scheme.onSecondaryContainer : tone.text1 }">{{ track.title }}</text>
      <view class="row track-sub-row">
        <view v-if="track.explicit" class="explicit" :style="{ backgroundColor: tone.text3 }"><text class="explicit-text" :style="{ color: tone.bg }">E</text></view>
        <text class="track-sub" text-maxline="1" :style="{ color: tone.text2 }">{{ subtitle }}</text>
      </view>
    </view>

    <text v-if="showDuration && track.duration" class="track-dur" :style="{ color: tone.text3 }">{{ formatTime(track.duration) }}</text>
    <view class="track-more" @tap.stop="ui.openTrackSheet(track, playlistId)" :accessibility-element="true" :accessibility-label="iconLabel('more')">
      <Icon name="more" :size="20" :color="tone.text2" />
    </view>
  </view>
  </view>
</template>

<style>
.track-wrap {
  position: relative;
}
.track-hint {
  position: absolute;
  left: 20px;
  top: 0;
  bottom: 0;
  flex-direction: row;
  align-items: center;
}
.track-hint-text {
  margin-left: 8px;
  font-size: var(--fs-body-m);
  font-weight: 600;
}
.track-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  margin: 0 8px;
  padding: 8px 0 8px 12px;
  border-radius: var(--shape-l);
}
/* brano in riproduzione: contenitore tonale arrotondato (lista M3 Expressive) */
.track-row--on {
  margin: 2px 8px;
}
.track-row:active {
  background-color: var(--md-surface-container-high);
}
.track-art {
  position: relative;
  margin-right: 12px;
}
.track-art-overlay {
  position: absolute;
  left: 0;
  top: 0;
  width: 48px;
  height: 48px;
  border-radius: var(--shape-s);
  background-color: rgba(0, 0, 0, 0.45);
  align-items: center;
  justify-content: center;
}
.track-num {
  width: 28px;
  margin-right: 12px;
  align-items: center;
  justify-content: center;
}
.track-num-text {
  font-size: var(--fs-body-m);
  color: var(--label-3);
}
.track-text {
  flex: 1;
  min-width: 0;
  justify-content: center;
}
.track-title {
  font-size: var(--fs-body-l);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
}
.track-sub-row {
  margin-top: 4px;
}
.track-sub {
  flex: 1;
  font-size: var(--fs-body-m);
  color: var(--label-2);
  overflow: hidden;
  text-overflow: ellipsis;
}
.explicit {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  background-color: var(--label-3);
  align-items: center;
  justify-content: center;
  margin-right: 4px;
}
.explicit-text {
  font-size: var(--fs-label-s);
  font-weight: 800;
  color: #08080c;
}
.track-dur {
  font-size: var(--fs-body-m);
  color: var(--label-3);
  margin-left: 8px;
}
.track-more {
  width: 48px;
  height: 48px;
  margin-right: -2px;
  align-items: center;
  justify-content: center;
}
</style>
