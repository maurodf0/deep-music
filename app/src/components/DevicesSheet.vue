<script setup lang="ts">
import { computed } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { safeAreaBottom } from '../config'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { livePos, platformIcon, useSyncStore } from '../stores/sync'
import { useUiStore } from '../stores/ui'
import { artistNames, formatTime } from '../utils/format'
import Artwork from './Artwork.vue'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import M3Button from './m3/M3Button.vue'

/**
 * Unico foglio dei dispositivi: si apre dal mini player, dal player e dal
 * banner della Home. Mostra cosa suona su ogni dispositivo e permette di
 * prendere la musica da lì o di passargliela. Senza sincronizzazione spiega
 * cosa si guadagna collegando gli altri dispositivi.
 */
const ui = useUiStore()
const sync = useSyncStore()
const player = usePlayerStore()
const prefs = usePrefsStore()
const router = useRouter()
const bottom = safeAreaBottom()

/** prima quelli accesi, poi gli altri visti di recente */
const list = computed(() => [...sync.devices].sort((a, b) => Number(b.online) - Number(a.online)))

function close() {
  ui.devicesOpen = false
}
function manage() {
  close()
  ui.closeNowPlaying()
  void router.push('/settings/devices')
}
function take(d: (typeof list.value)[number]) {
  close()
  void sync.takeFrom(d)
}
function send(d: (typeof list.value)[number]) {
  close()
  void sync.sendTo(d)
}
const status = (d: (typeof list.value)[number]) => {
  if (!d.online) return 'Non connesso'
  if (!d.np) return 'Connesso · niente in riproduzione'
  return `${d.np.playing ? 'Suona' : 'In pausa'} · ${formatTime(livePos(d.np))}`
}
</script>

<template>
  <BottomSheet :open="ui.devicesOpen" :z="91" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="row dvs-head">
      <view class="dk-badge dvs-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <Icon name="devices" :size="26" :color="prefs.onAccent" />
      </view>
      <view class="fill">
        <text class="dk-title dvs-title">I tuoi dispositivi</text>
        <text class="dk-sub dvs-sub">{{ sync.configured ? 'Passa la musica o riprendi quello che suona altrove' : 'Stessa musica su telefono, PC e Mac' }}</text>
      </view>
    </view>

    <template v-if="sync.configured">
      <view v-if="!list.length" class="dvs-empty">
        <text class="dk-sub">Nessun altro dispositivo collegato. Collegane uno da Gestisci dispositivi.</text>
      </view>
      <view v-for="d in list" :key="d.id" class="dvs-dev" :class="{ 'dvs-dev--off': !d.online }">
        <view class="row dvs-dev-top">
          <view class="dvs-dev-icon"><Icon :name="platformIcon(d.platform)" :size="20" :color="prefs.scheme.onSurface" /></view>
          <view class="fill">
            <text class="dvs-name" text-maxline="1">{{ d.name }}</text>
            <text class="dvs-status" text-maxline="1">{{ status(d) }}</text>
          </view>
          <view v-if="d.online && d.np?.playing" class="dvs-live" :style="{ backgroundColor: prefs.accent.colors[0] }" />
        </view>
        <view v-if="d.np" class="row dvs-track">
          <Artwork :src="d.np.track.artwork" :size="44" :seed="d.np.track.id" :radius="10" />
          <view class="fill dvs-track-text">
            <text class="dvs-track-t" text-maxline="1">{{ d.np.track.title }}</text>
            <text class="dvs-status" text-maxline="1">{{ artistNames(d.np.track.artists, '') }}</text>
          </view>
        </view>
        <view v-if="d.np || (d.online && player.current)" class="row dvs-actions">
          <view v-if="d.np" class="fill"><M3Button label="Ascolta qui" icon="play" variant="tonal" size="sm" block @tap="take(d)" /></view>
          <view v-if="d.np && d.online && player.current" class="dk-gap" />
          <view v-if="d.online && player.current" class="fill"><M3Button :label="d.np ? 'Passa lì' : `Passa a ${d.name}`" icon="devices" size="sm" block @tap="send(d)" /></view>
        </view>
      </view>
      <view class="dk-actions">
        <M3Button label="Gestisci dispositivi" variant="text" size="sm" @tap="manage" />
      </view>
    </template>

    <template v-else>
      <view class="dvs-why">
        <view v-for="(t, i) in ['La stessa libreria, playlist e Mi piace ovunque', 'Riprendi il brano dal punto in cui eri', 'Passa la musica dal telefono al computer con un tocco']" :key="i" class="row dvs-why-row">
          <Icon name="check" :size="18" :color="prefs.accent.colors[0]" />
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
