<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue-lynx'

import { safeAreaBottom, safeAreaTop } from '../config'
import { useSurface } from '../composables/useSurface'
import { haptic, keepAwake } from '../services/native'
import { useLibraryStore } from '../stores/library'
import { useOfflineStore } from '../stores/offline'
import { playContext, usePlayerStore } from '../stores/player'
import { useStatsStore } from '../stores/stats'
import { useUiStore } from '../stores/ui'
import { rgba } from '../utils/color'
import { artistNames, hiRes } from '../utils/format'
import type { IconName } from './icons'
import { api } from '../api/client'
import { hasVoice, listenVoice } from '../services/voice'
import Artwork from './Artwork.vue'
import Icon from './Icon.vue'

/**
 * Modalità auto: per usare Deep mentre guidi (fuori da Android Auto).
 * Tasti enormi, testo grande, niente liste da scorrere: brano in corso,
 * avanti/indietro, voti della radio e quattro scorciatoie. Lo schermo resta
 * acceso finché la modalità è aperta.
 */
const ui = useUiStore()
const player = usePlayerStore()
const library = useLibraryStore()
const offline = useOfflineStore()
const stats = useStatsStore()
const surface = useSurface(() => player.palette, { tintTabBar: false })
const top = safeAreaTop()
const bottom = safeAreaBottom()

onMounted(() => keepAwake(true))
onUnmounted(() => keepAwake(false))

const now = ref(new Date())
const tick = setInterval(() => (now.value = new Date()), 10000)
onUnmounted(() => clearInterval(tick))
const pad = (n: number) => String(n).padStart(2, '0')
const clock = computed(() => `${pad(now.value.getHours())}:${pad(now.value.getMinutes())}`)

const bg = computed(() => ({
  backgroundColor: '#000000',
  backgroundImage: `radial-gradient(circle at 50% 18%, ${rgba(surface.value.accent, 0.3)} 0%, ${rgba(surface.value.accent, 0)} 70%)`,
  paddingTop: `${top + 8}px`,
  paddingBottom: `${bottom + 16}px`,
}))
const accent = computed(() => surface.value.accent)
const onAccent = computed(() => surface.value.primaryText)

function press(fn: () => void) {
  haptic('tick')
  fn()
}

/* «Metti …»: detto a voce, parte il primo brano trovato e poi una radio */
const voiceOk = hasVoice()
const voiceMsg = ref('')
async function voice() {
  haptic('tick')
  try {
    const text = await listenVoice()
    if (!text) return
    voiceMsg.value = `Cerco «${text}»…`
    const q = text.replace(/^(metti|riproduci|suona|fammi sentire|ascolta)\s+/i, '')
    const r = await api.search(q)
    const t = r.top?.type === 'track' ? r.top.track : r.songs[0]
    if (t) {
      player.startRadio(t)
      voiceMsg.value = ''
    } else voiceMsg.value = `Niente per «${q}»`
  } catch (e) {
    voiceMsg.value = (e as Error).message
  }
}

/* scorciatoie: si avviano con un tocco, senza scegliere da un elenco */
type Shortcut = { key: string; icon: IconName; label: string; run: () => void; off?: boolean }
const shortcuts = computed<Shortcut[]>(() => [
  {
    key: 'liked',
    icon: 'heartFill',
    label: 'Preferiti',
    off: !library.state.liked.length,
    run: () => player.playQueue(library.state.liked, 0, { context: playContext('library', 'Brani che ti piacciono'), shuffle: true }),
  },
  {
    key: 'mix',
    icon: 'sparkle',
    label: 'I tuoi più ascoltati',
    off: !stats.recentTracks(1).length,
    run: () => player.playQueue(stats.recentTracks(60), 0, { context: playContext('library', 'I tuoi più ascoltati'), shuffle: true }),
  },
  {
    key: 'radio',
    icon: 'radio',
    label: 'Radio del brano',
    off: !player.current,
    run: () => player.current && player.startRadio(player.current),
  },
  {
    key: 'offline',
    icon: 'download',
    label: 'Scaricati',
    off: !offline.list.tracks.length,
    run: () => player.playQueue(offline.list.tracks, 0, { context: playContext('library', 'Scaricati'), shuffle: true }),
  },
])
</script>

<template>
  <view class="car" :style="bg">
    <view class="row car-top">
      <view class="car-exit" @tap="ui.carOpen = false" :accessibility-element="true" accessibility-label="Esci dalla modalità auto">
        <Icon name="close" :size="26" color="#ffffff" />
        <text class="car-exit-t">Esci</text>
      </view>
      <view class="fill" />
      <text class="car-clock">{{ clock }}</text>
    </view>

    <template v-if="player.current">
      <view class="row car-now">
        <Artwork :src="hiRes(player.current.artwork)" :size="96" :seed="player.current.id" :radius="16" />
        <view class="fill car-now-text">
          <text class="car-title" text-maxline="2">{{ player.current.title }}</text>
          <text class="car-artist" text-maxline="1">{{ artistNames(player.current.artists, '') }}</text>
        </view>
      </view>
      <view class="car-bar">
        <view class="car-bar-in" :style="{ width: `${Math.round(player.progress * 100)}%`, backgroundColor: accent }" />
      </view>

      <view class="row car-controls">
        <view class="car-btn" @tap="press(player.previous)" :accessibility-element="true" accessibility-label="Brano precedente">
          <Icon name="skipPrev" :size="44" color="#ffffff" />
        </view>
        <view class="car-btn car-btn--main" :style="{ backgroundColor: accent }" @tap="press(player.toggle)" :accessibility-element="true" :accessibility-label="player.isPlaying ? 'Pausa' : 'Riproduci'">
          <Icon :name="player.isPlaying || player.isLoading ? 'pause' : 'play'" :size="56" :color="onAccent" />
        </view>
        <view class="car-btn" @tap="press(player.next)" :accessibility-element="true" accessibility-label="Brano successivo">
          <Icon name="skipNext" :size="44" color="#ffffff" />
        </view>
      </view>

      <view v-if="player.radioActive" class="row car-votes">
        <view class="row car-vote" @tap="press(() => void player.vote('less'))">
          <Icon name="thumbDown" :size="28" color="#ffffff" />
          <text class="car-vote-t">Meno così</text>
        </view>
        <view class="row car-vote" @tap="press(() => void player.vote('more'))">
          <Icon name="thumbUp" :size="28" color="#ffffff" />
          <text class="car-vote-t">Più così</text>
        </view>
      </view>
    </template>
    <view v-else class="car-empty">
      <text class="car-title">Scegli cosa ascoltare</text>
    </view>

    <view class="fill" />
    <text v-if="voiceMsg" class="car-msg">{{ voiceMsg }}</text>
    <view v-if="voiceOk" class="row car-voice" :style="{ backgroundColor: accent }" @tap="voice" :accessibility-element="true" accessibility-label="Cerca a voce">
      <Icon name="mic" :size="32" :color="onAccent" />
      <text class="car-voice-t" :style="{ color: onAccent }">Dimmi cosa vuoi ascoltare</text>
    </view>
    <view class="car-grid">
      <view
        v-for="s in shortcuts"
        :key="s.key"
        class="row car-tile"
        :style="{ opacity: s.off ? 0.4 : 1 }"
        @tap="!s.off && press(s.run)"
      >
        <Icon :name="s.icon" :size="30" :color="accent" />
        <text class="car-tile-t" text-maxline="2">{{ s.label }}</text>
      </view>
    </view>
  </view>
</template>

<style>
.car {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 120;
  display: flex;
  flex-direction: column;
}
.car-top {
  align-items: center;
  padding: 0 20px;
  height: 64px;
}
.car-exit {
  flex-direction: row;
  align-items: center;
  height: 56px;
  padding: 0 20px 0 14px;
  border-radius: 28px;
  background-color: rgba(255, 255, 255, 0.12);
}
.car-exit-t {
  font-size: 20px;
  font-weight: 600;
  color: #ffffff;
  margin-left: 8px;
}
.car-clock {
  font-size: 30px;
  font-weight: 700;
  color: #ffffff;
}
.car-now {
  align-items: center;
  padding: 20px 20px 0 20px;
}
.car-now-text {
  margin-left: 18px;
}
.car-title {
  font-size: 30px;
  line-height: 35px;
  font-weight: 800;
  color: #ffffff;
}
.car-artist {
  font-size: 22px;
  color: rgba(255, 255, 255, 0.72);
  margin-top: 4px;
}
.car-bar {
  height: 6px;
  margin: 20px 20px 0 20px;
  border-radius: 3px;
  background-color: rgba(255, 255, 255, 0.16);
  overflow: hidden;
}
.car-bar-in {
  height: 6px;
}
.car-controls {
  align-items: center;
  justify-content: space-between;
  padding: 28px 20px 0 20px;
}
.car-btn {
  width: 104px;
  height: 104px;
  border-radius: 52px;
  align-items: center;
  justify-content: center;
  background-color: rgba(255, 255, 255, 0.12);
}
.car-btn--main {
  width: 136px;
  height: 136px;
  border-radius: 44px;
}
.car-votes {
  padding: 20px 20px 0 20px;
  justify-content: space-between;
}
.car-vote {
  flex: 1;
  height: 64px;
  margin: 0 6px;
  border-radius: 32px;
  align-items: center;
  justify-content: center;
  background-color: rgba(255, 255, 255, 0.1);
}
.car-vote-t {
  font-size: 20px;
  font-weight: 600;
  color: #ffffff;
  margin-left: 10px;
}
.car-empty {
  padding: 40px 20px;
}
.car-msg {
  font-size: 18px;
  color: rgba(255, 255, 255, 0.8);
  margin: 0 20px 10px 20px;
}
.car-voice {
  height: 76px;
  margin: 0 20px 8px 20px;
  border-radius: 38px;
  align-items: center;
  justify-content: center;
}
.car-voice-t {
  font-size: 21px;
  font-weight: 700;
  margin-left: 12px;
}
.car-grid {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  padding: 0 14px;
}
.car-tile {
  width: 47%;
  height: 84px;
  margin: 6px 1.5%;
  padding: 0 16px;
  border-radius: 24px;
  align-items: center;
  background-color: rgba(255, 255, 255, 0.1);
}
.car-tile-t {
  flex: 1;
  font-size: 19px;
  font-weight: 600;
  color: #ffffff;
  margin-left: 12px;
}
</style>
