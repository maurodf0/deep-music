<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue-lynx'
import { audioLevel, useAudioLevel } from '../composables/useAudioLevel'

import { usePlayerStore } from '../stores/player'
import { useUiStore } from '../stores/ui'
import { usePrefsStore } from '../stores/prefs'
import { mix, rgba } from '../utils/color'
import { useSyncStore } from '../stores/sync'
import { artistNames, hiRes } from '../utils/format'
import { measure, nextFrame } from '../utils/measure'
import Artwork from './Artwork.vue'
import Icon from './Icon.vue'
import { haptic } from '../services/native'
import { iconLabel } from '../utils/a11y'

const props = withDefaults(defineProps<{ /** dentro la barra laterale del Mac */ docked?: boolean }>(), { docked: false })

const player = usePlayerStore()
const ui = useUiStore()
const prefs = usePrefsStore()
const sync = useSyncStore()

/**
 * Capsula opaca in stile Apple Music, senza vetro né gradienti: un colore
 * pieno, scuro, nella tinta della copertina in riproduzione.
 */
const bg = computed(() => {
  const base = prefs.scheme.surfaceContainerHigh
  if (prefs.state.miniStyle !== 'glass') return { backgroundColor: base }
  // opzione "Semitrasparente": tinta della copertina sul fondo, 86% di opacità e filo chiaro in alto
  return {
    backgroundColor: rgba(mix(base, prefs.accent.colors[0], 0.22), 0.86),
    borderTopWidth: '1px',
    borderTopStyle: 'solid',
    borderTopColor: 'rgba(255,255,255,0.08)',
  }
})
/**
 * Bordo che respira (opzione): segue il livello reale del brano quando il
 * motore audio lo misura, altrimenti pulsa piano da solo.
 */
const breathing = computed(() => prefs.state.miniBreathe && !ui.reduceMotion && player.isPlaying && !props.docked)
onBeforeUnmount(useAudioLevel(() => breathing.value))
const edge = computed(() => {
  const c = prefs.accent.colors[0]
  if (!breathing.value) return { borderColor: c, opacity: '0' }
  if (!audioLevel.supported) return { borderColor: c }
  return { borderColor: c, opacity: (0.2 + audioLevel.level * 0.8).toFixed(3), transition: 'opacity 0.12s linear' }
})
/** play/pausa pieno nel colore di accento della copertina in riproduzione */
const accent = computed(() => prefs.accent.colors[0])
const playBtn = computed(() => ({ backgroundColor: accent.value }))
const fill = computed(() => ({ width: `${player.progress * 100}%` }))
/** riga di stato: artista · da dove arriva la riproduzione */
const artist = computed(() => (player.current ? artistNames(player.current.artists, '') : ''))
const from = computed(() => (player.remote ? `In riproduzione su ${player.remote.name}` : player.source && player.source !== player.current?.title ? `Da: ${player.source}` : ''))
const playing = computed(() => player.isPlaying || player.isLoading)
const subline = computed(() => [artist.value, from.value].filter(Boolean).join(' · '))

/* copertina che vola: da qui parte (apertura) e qui atterra (chiusura) */
const ART_ID = 'mini-art'
const artRadius = computed(() => (props.docked ? prefs.artRadius(8) : 10))
function open() {
  ui.openNowPlayingFrom(ART_ID, artRadius.value, hiRes(player.current?.artwork))
}
/** durante il volo di ritorno la copertina vera resta nascosta */
const artHidden = computed(() => ui.flight?.dir === 'close' && !ui.flight.landed)
onMounted(async () => {
  if (ui.flight?.dir !== 'close' || ui.flight.to) return
  await nextFrame()
  const r = await measure(ART_ID)
  if (r) ui.landFlight('close', r, artRadius.value)
})
</script>

<template>
  <!-- Mac: scheda nella barra laterale -->
  <view v-if="player.current && props.docked" class="mini-dock" :style="bg" @tap="open">
    <view class="mini-dock-row">
      <Artwork :id="ART_ID" :src="hiRes(player.current.artwork)" :size="44" :seed="player.current.id" :radius="8" :style="{ visibility: artHidden ? 'hidden' : 'visible' }" />
      <view class="mini-text">
        <text class="mini-title" text-maxline="1">{{ player.current.title }}</text>
        <text class="mini-sub" text-maxline="1">{{ artist }}</text>
      </view>
    </view>
    <text v-if="from" class="mini-from" text-maxline="1">{{ from }}</text>
    <view class="mini-dock-progress">
      <view class="mini-progress-fill" :style="fill" />
    </view>
    <view class="mini-dock-ctrl">
      <view class="mini-btn" @tap.stop="haptic(); player.previous()" :accessibility-element="true" :accessibility-label="iconLabel('prev')">
        <Icon name="prev" :size="22" />
      </view>
      <view class="mini-play" :style="playBtn" @tap.stop="haptic(); player.toggle()" :accessibility-element="true" :accessibility-label="iconLabel(player.isPlaying || player.isLoading ? 'pause' : 'play')">
        <Icon :name="player.isPlaying || player.isLoading ? 'pause' : 'play'" :size="20" :color="prefs.onAccent" />
      </view>
      <view class="mini-btn" @tap.stop="haptic(); player.next()" :accessibility-element="true" :accessibility-label="iconLabel('next')">
        <Icon name="next" :size="22" />
      </view>
      <view class="mini-btn" @tap.stop="ui.openNowPlaying('queue')" :accessibility-element="true" :accessibility-label="iconLabel('queue')">
        <Icon name="queue" :size="20" />
      </view>
    </view>
  </view>

  <!-- mobile: foglio attaccato alla barra di navigazione (M3), avanzamento sul bordo alto -->
  <view v-else-if="player.current" class="mini" :style="bg" @tap="open">
    <view v-if="prefs.state.miniBreathe" class="mini-edge" :class="{ 'mini-edge--idle': breathing && !audioLevel.supported }" :style="edge" :user-interaction-enabled="false" />
    <view class="mini-progress">
      <view class="mini-progress-fill" :style="fill" />
    </view>
    <view class="mini-row">
      <Artwork :id="ART_ID" :src="hiRes(player.current.artwork)" :size="44" :seed="player.current.id" :radius="10" :style="{ visibility: artHidden ? 'hidden' : 'visible' }" />
      <view class="mini-text">
        <text class="mini-title" text-maxline="1">{{ player.current.title }}</text>
        <text class="mini-sub" text-maxline="1">{{ subline }}</text>
      </view>
      <!-- dispositivi: il puntino dice che su un altro sta suonando qualcosa -->
      <view v-if="sync.configured" class="mini-btn" @tap.stop="ui.devicesOpen = true">
        <Icon name="devices" :size="22" :color="sync.playingElsewhere || player.remote ? accent : prefs.scheme.onSurfaceVariant" />
        <view v-if="sync.playingElsewhere || player.remote" class="mini-dot" :style="playBtn" />
      </view>
      <view class="mini-play" :class="{ 'mini-play--on': playing }" :style="playBtn" @tap.stop="haptic(); player.toggle()" :accessibility-element="true" :accessibility-label="iconLabel(playing ? 'pause' : 'play')">
        <Icon :name="playing ? 'pause' : 'play'" :size="22" :color="prefs.onAccent" />
      </view>
      <view class="mini-btn" @tap.stop="haptic(); player.next()" :accessibility-element="true" :accessibility-label="iconLabel('next')">
        <Icon name="next" :size="24" :color="prefs.scheme.onSurfaceVariant" />
      </view>
    </view>
  </view>
</template>

<style>
.mini {
  position: absolute;
  left: 0;
  right: 0;
  height: 68px;
  border-top-left-radius: 20px;
  border-top-right-radius: 20px;
  overflow: hidden;
}
.mini-edge {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  border-width: 2px;
  border-style: solid;
  border-top-left-radius: 20px;
  border-top-right-radius: 20px;
}
.mini-edge--idle {
  animation: mini-breathe 2.4s ease-in-out infinite alternate;
}
@keyframes mini-breathe {
  from { opacity: 0.15; }
  to { opacity: 0.8; }
}
.mini-row {
  flex: 1;
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 0 8px 0 16px;
}
.mini-text {
  flex: 1;
  min-width: 0;
  margin-left: 12px;
}
.mini-title {
  font-size: var(--fs-body-l);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mini-sub {
  margin-top: 1px;
  font-size: var(--fs-body-m);
  color: var(--label-2);
  overflow: hidden;
  text-overflow: ellipsis;
}
.mini-play {
  width: 48px;
  height: 48px;
  border-radius: 24px;
  margin-left: 8px;
  align-items: center;
  justify-content: center;
  transition: border-radius 0.4s cubic-bezier(0.34, 1.4, 0.64, 1);
}
/* in riproduzione il pulsante si fa quadrato (shape morph M3 Expressive, con molla) */
.mini-play--on {
  border-radius: var(--shape-m);
}
.mini-play:active {
  border-radius: var(--shape-s);
}
.mini-btn {
  width: 48px;
  height: 48px;
  align-items: center;
  justify-content: center;
}
.mini-dot {
  position: absolute;
  top: 9px;
  right: 7px;
  width: 8px;
  height: 8px;
  border-radius: 4px;
}
.mini-progress {
  height: 3px;
  margin: 0 20px;
  background-color: var(--md-surface-container-highest);
  border-bottom-left-radius: 2px;
  border-bottom-right-radius: 2px;
}
.mini-progress-fill {
  height: 3px;
  border-top-right-radius: 2px;
  border-bottom-right-radius: 2px;
  background-color: var(--accent);
}
.mini-dock {
  margin: 0 0 12px 0;
  padding: 12px;
  border-radius: var(--shape-l);
  border-width: 0.5px;
  border-style: solid;
}
.mini-dock-row {
  display: flex;
  flex-direction: row;
  align-items: center;
}
.mini-from {
  margin-top: 8px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.mini-dock-progress {
  height: 2px;
  margin-top: 12px;
  background-color: var(--surface-3);
  border-radius: 1px;
}
.mini-dock-ctrl {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}
</style>
