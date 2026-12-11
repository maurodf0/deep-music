<script setup lang="ts">
import { computed } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { safeAreaBottom } from '../config'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { livePos, platformIcon, useSyncStore } from '../stores/sync'
import { useUiStore } from '../stores/ui'
import { artistNames, formatTime } from '../utils/format'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import Slider from './Slider.vue'
import M3Button from './m3/M3Button.vue'

/**
 * «Connetti a un dispositivo», come Spotify Connect: in cima il dispositivo
 * che sta suonando (con il volume), sotto gli altri. Toccare un dispositivo
 * gli passa la musica; toccare «Questo dispositivo» la riprende qui, alla
 * stessa posizione. Il dispositivo che suona è l'unico a riprodurre: gli
 * altri ne sono il telecomando. Senza sincronizzazione spiega cosa si guadagna.
 */
const ui = useUiStore()
const sync = useSyncStore()
const player = usePlayerStore()
const prefs = usePrefsStore()
const router = useRouter()
const bottom = safeAreaBottom()
type Dev = (typeof sync.devices)[number]

const myName = computed(() => sync.status.device?.name ?? 'Questo dispositivo')
const myPlatform = computed(() => sync.status.device?.platform)
/** il dispositivo che suona è un altro (questo fa da telecomando) */
const remoteDev = computed(() => sync.controlled)
/** gli altri dispositivi: prima quelli accesi */
const others = computed(() => sync.devices.filter((d) => d.id !== player.remote?.id).sort((a, b) => Number(b.online) - Number(a.online)))
const accent = computed(() => prefs.accent.colors[0])

function close() {
  ui.devicesOpen = false
}
function manage() {
  close()
  ui.closeNowPlaying()
  void router.push('/settings/devices')
}
/** «Ascolta qui» sul dispositivo corrente (se suona un altro) */
function here() {
  const d = remoteDev.value
  if (!d) return
  close()
  void sync.takeFrom(d)
}
function choose(d: Dev) {
  if (!d.online) return
  // il dispositivo ha qualcosa in corso e qui non c'è niente: si prende da lì
  if (!player.current && d.np) {
    close()
    void sync.takeFrom(d)
    return
  }
  if (!player.current) {
    ui.showToast('Scegli prima un brano da ascoltare')
    return
  }
  close()
  void sync.sendTo(d)
}
const status = (d: Dev) => {
  if (!d.online) return 'Non connesso'
  if (!d.np) return 'Disponibile'
  return `${d.np.playing ? 'Suona' : 'In pausa'} · ${d.np.track.title} · ${formatTime(livePos(d.np))}`
}
const nowTrack = computed(() => (player.current ? `${player.current.title} · ${artistNames(player.current.artists, '')}` : 'Niente in riproduzione'))
const currentName = computed(() => (player.remote ? player.remote.name : myName.value))
const currentPlatform = computed(() => (player.remote ? player.remote.platform : myPlatform.value))
</script>

<template>
  <BottomSheet :open="ui.devicesOpen" :z="91" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="row dvs-head">
      <view class="dk-badge dvs-badge" :style="{ backgroundColor: accent }">
        <Icon name="devices" :size="26" :color="prefs.onAccent" />
      </view>
      <view class="fill">
        <text class="dk-title dvs-title">Connetti a un dispositivo</text>
        <text class="dk-sub dvs-sub">{{ sync.configured ? 'Un solo dispositivo suona, gli altri sono il telecomando' : 'Stessa musica su telefono, PC e Mac' }}</text>
      </view>
    </view>

    <template v-if="sync.configured">
      <!-- dispositivo corrente -->
      <view class="dvs-dev dvs-now" :style="{ borderColor: accent }">
        <view class="row dvs-dev-top">
          <view class="dvs-dev-icon" :style="{ backgroundColor: accent }"><Icon :name="platformIcon(currentPlatform)" :size="20" :color="prefs.onAccent" /></view>
          <view class="fill">
            <text class="dvs-name" :style="{ color: accent }" text-maxline="1">{{ currentName }}</text>
            <text class="dvs-status" text-maxline="1">{{ player.current ? (player.isPlaying ? 'In riproduzione · ' : 'In pausa · ') : '' }}{{ nowTrack }}</text>
          </view>
          <view v-if="player.isPlaying" class="dvs-live" :style="{ backgroundColor: accent }" />
        </view>
        <view v-if="player.current" class="row dvs-vol">
          <Icon name="volume" :size="18" :color="prefs.scheme.onSurfaceVariant" />
          <view class="fill dvs-vol-bar">
            <Slider :value="sync.volume" :color="accent" :height="6" thumb :thumb-color="accent" @seek="sync.setVolume" />
          </view>
        </view>
      </view>

      <text v-if="player.remote" class="dvs-section">Questo dispositivo</text>
      <view v-if="player.remote" class="dvs-dev dvs-tap" @tap="here">
        <view class="row dvs-dev-top">
          <view class="dvs-dev-icon"><Icon :name="platformIcon(myPlatform)" :size="20" :color="prefs.scheme.onSurface" /></view>
          <view class="fill">
            <text class="dvs-name" text-maxline="1">{{ myName }}</text>
            <text class="dvs-status" text-maxline="1">Ascolta qui · riparte da {{ formatTime(player.position) }}</text>
          </view>
          <M3Button label="Ascolta qui" icon="play" variant="tonal" size="xs" @tap="here" />
        </view>
      </view>

      <text v-if="others.length" class="dvs-section">{{ player.remote ? 'Altri dispositivi' : 'Altri dispositivi · tocca per passare la musica' }}</text>
      <view v-else-if="!player.remote" class="dvs-empty">
        <text class="dk-sub">Nessun altro dispositivo collegato. Collegane uno da Gestisci dispositivi.</text>
      </view>
      <view v-for="d in others" :key="d.id" class="dvs-dev" :class="{ 'dvs-dev--off': !d.online, 'dvs-tap': d.online }" @tap="choose(d)">
        <view class="row dvs-dev-top">
          <view class="dvs-dev-icon"><Icon :name="platformIcon(d.platform)" :size="20" :color="prefs.scheme.onSurface" /></view>
          <view class="fill">
            <text class="dvs-name" text-maxline="1">{{ d.name }}</text>
            <text class="dvs-status" text-maxline="1">{{ status(d) }}</text>
          </view>
          <view v-if="d.online && d.np?.playing" class="dvs-live" :style="{ backgroundColor: accent }" />
        </view>
      </view>
      <view class="dk-actions">
        <M3Button label="Gestisci dispositivi" variant="text" size="sm" @tap="manage" />
      </view>
    </template>

    <template v-else>
      <view class="dvs-why">
        <view v-for="(t, i) in ['La stessa libreria, playlist e Mi piace ovunque', 'Controlla da telefono la musica che suona sul Mac, come Spotify Connect', 'Passa la musica da un dispositivo all\'altro con un tocco']" :key="i" class="row dvs-why-row">
          <Icon name="check" :size="18" :color="accent" />
          <text class="fill dvs-why-t">{{ t }}</text>
        </view>
      </view>
      <view class="dk-actions">
        <M3Button label="Collega i dispositivi" icon="devices" size="md" block @tap="manage" />
      </view>
    </template>
  </BottomSheet>
</template>

<style>
.dvs-head {
  align-items: center;
  margin-bottom: 18px;
}
.dvs-badge {
  margin-right: 16px;
}
.dvs-title {
  margin-top: 0;
  font-size: var(--fs-headline-s);
}
.dvs-sub {
  margin-top: 2px;
}
.dvs-empty {
  padding: 8px 0 4px;
}
.dvs-dev {
  padding: 14px 16px;
  margin-bottom: 10px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container-high);
}
.dvs-now {
  border-width: 2px;
  border-style: solid;
}
.dvs-tap:active {
  opacity: 0.8;
}
.dvs-section {
  margin: 14px 0 8px 4px;
  font-size: var(--fs-label-m);
  font-weight: 600;
  color: var(--label-2);
}
.dvs-vol {
  align-items: center;
  margin-top: 14px;
}
.dvs-vol-bar {
  margin-left: 12px;
  margin-right: 6px;
}
.dvs-dev--off {
  opacity: 0.62;
}
.dvs-dev-top {
  align-items: center;
}
.dvs-dev-icon {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  margin-right: 12px;
  align-items: center;
  justify-content: center;
  background-color: var(--md-surface-container-highest);
}
.dvs-name {
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--label);
}
.dvs-status {
  margin-top: 1px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.dvs-live {
  width: 10px;
  height: 10px;
  border-radius: 5px;
}
.dvs-track {
  align-items: center;
  margin-top: 12px;
}
.dvs-track-text {
  margin-left: 12px;
}
.dvs-track-t {
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--label);
}
.dvs-actions {
  margin-top: 12px;
}
.dvs-why {
  margin-top: 4px;
}
.dvs-why-row {
  align-items: center;
  margin-bottom: 12px;
}
.dvs-why-t {
  margin-left: 12px;
  font-size: var(--fs-body-l);
  color: var(--label);
}
</style>
