<script setup lang="ts">
import { computed, ref, watch } from 'vue-lynx'

import { useLibraryStore } from '../stores/library'
import { usePlayerStore } from '../stores/player'
import { layout, sideQueueFits } from '../config'
import { usePrefsStore } from '../stores/prefs'
import { useSyncStore } from '../stores/sync'
import { useUiStore, type PlayerTab } from '../stores/ui'
import { mix, rgba } from '../utils/color'
import { artistNames, formatTime } from '../utils/format'
import { measure, nextFrame } from '../utils/measure'
import { ink } from '../utils/tokens'
import Artwork from './Artwork.vue'
import Icon from './Icon.vue'
import Slider from './Slider.vue'
import { iconLabel } from '../utils/a11y'

/**
 * Mac: barra del player fissa in basso, a tutta larghezza (come le app
 * musicali da scrivania). Brano a sinistra, comandi e avanzamento al centro,
 * testi / coda / apri a destra. Resta visibile anche col brano aperto.
 */
const player = usePlayerStore()
const prefs = usePrefsStore()
const ui = useUiStore()
const sync = useSyncStore()
const library = useLibraryStore()

const ART_ID = 'mini-art'
const t = computed(() => player.current)
const from = computed(() => (player.source && player.source !== t.value?.title ? `Da: ${player.source}` : ''))
const liked = computed(() => (t.value ? library.isLiked(t.value.id) : false))
const accent = computed(() => prefs.accent.colors[0])
const playing = computed(() => player.isPlaying || player.isLoading)

const bg = computed(() => ({
  backgroundColor: mix(prefs.cardBg, '#000000', 0.25),
  borderTopColor: prefs.cardLine,
}))
const drawerStyle = computed(() => ({ backgroundColor: rgba(ink.primary, 0.07), borderColor: rgba(ink.primary, 0.08) }))

/* avanzamento con trascinamento */
const scrub = ref<number | null>(null)
const shown = computed(() => (scrub.value != null ? scrub.value * player.duration : player.position))

/* apri / chiudi il brano: la copertina vola tra barra e schermata */
function openTab(tab: PlayerTab) {
  if (ui.nowPlayingOpen && ui.playerTab === tab) return ui.closeNowPlaying()
  if (ui.nowPlayingOpen) {
    ui.playerTab = tab
    return
  }
  ui.openNowPlayingFrom(ART_ID, 8, t.value?.artwork, tab)
}
/** coda: con la finestra larga apre e chiude quella fissa a destra, altrimenti la scheda del brano */
const queueOn = computed(() => tabOn('queue') || layout.sideQueue)
function queueTap() {
  if (sideQueueFits()) prefs.state.sideQueue = !prefs.state.sideQueue
  else openTab('queue')
}
function toggleOpen() {
  if (ui.nowPlayingOpen) ui.closeNowPlaying()
  else openTab(ui.desktopTab)
}
function like() {
  if (!t.value) return
  const liked0 = t.value
  const on = library.toggleLike(liked0)
  ui.showToast(on ? 'Aggiunto a Brani che ti piacciono' : 'Rimosso da Brani che ti piacciono', { icon: on ? 'heartFill' : 'heart', action: on ? undefined : { label: 'Annulla', run: () => void library.toggleLike(liked0) } })
}

/* la barra non si smonta: il volo di ritorno atterra qui quando il brano si chiude */
const artHidden = computed(() => ui.flight?.dir === 'close' && !ui.flight.landed)
watch(
  () => ui.flight,
  async (f) => {
    if (!f || f.dir !== 'close' || f.to) return
    await nextFrame()
    const r = await measure(ART_ID)
    if (r) ui.landFlight('close', r, 8)
  },
)
const tabOn = (tab: PlayerTab) => ui.nowPlayingOpen && ui.playerTab === tab
</script>

<template>
  <view v-if="t" class="db" :style="bg">
    <!-- brano -->
    <view class="db-left" @tap="toggleOpen">
      <Artwork :id="ART_ID" :src="t.artwork" :size="56" :seed="t.id" :radius="8" :style="{ visibility: artHidden ? 'hidden' : 'visible' }" />
      <view class="db-text">
        <text class="db-title" text-maxline="1">{{ t.title }}</text>
        <text class="db-sub" text-maxline="1">{{ artistNames(t.artists, '') }}</text>
        <text v-if="from" class="db-from" text-maxline="1">{{ from }}</text>
      </view>
      <view class="db-icon" @tap.stop="like" :accessibility-element="true" :accessibility-label="iconLabel(liked ? 'heartFill' : 'heart')">
        <Icon :name="liked ? 'heartFill' : 'heart'" :size="18" :color="liked ? accent : ink.secondary" />
      </view>
    </view>

    <!-- comandi + avanzamento -->
    <view class="db-center">
      <view class="db-ctrls">
        <view v-if="prefs.state.controlsDrawer" class="db-drawer" :class="{ 'db-drawer--on': playing }" :style="drawerStyle" />
        <view class="db-icon" @tap="player.toggleShuffle()" :accessibility-element="true" :accessibility-label="iconLabel('shuffle')">
          <Icon name="shuffle" :size="18" :color="player.shuffle ? accent : ink.secondary" />
        </view>
        <view class="db-icon" @tap="player.previous()" :accessibility-element="true" :accessibility-label="iconLabel('skipPrev')"><Icon name="skipPrev" :size="22" /></view>
        <view class="db-play" @tap="player.toggle()" :accessibility-element="true" :accessibility-label="iconLabel(playing ? 'pause' : 'play')">
          <Icon :name="playing ? 'pause' : 'play'" :size="20" :color="ink.onLight" />
        </view>
        <view class="db-icon" @tap="player.next()" :accessibility-element="true" :accessibility-label="iconLabel('skipNext')"><Icon name="skipNext" :size="22" /></view>
        <view class="db-icon" @tap="player.cycleRepeat()" :accessibility-element="true" :accessibility-label="iconLabel(player.repeat === 'one' ? 'repeatOne' : 'repeat')">
          <Icon :name="player.repeat === 'one' ? 'repeatOne' : 'repeat'" :size="18" :color="player.repeat !== 'off' ? accent : ink.secondary" />
        </view>
      </view>
      <view class="db-prog">
        <text class="db-time">{{ formatTime(shown) }}</text>
        <view class="db-slider">
          <Slider
            :value="player.progress"
            :color="ink.primary"
            :track-color="ink.faint"
            :height="4"
            @scrub="(r) => (scrub = r)"
            @seek="(r) => player.seek(r * player.duration)"
          />
        </view>
        <text class="db-time">{{ formatTime(player.duration) }}</text>
      </view>
    </view>

    <!-- schermata del brano -->
    <view class="db-right">
      <view class="db-icon" :class="{ 'db-icon--on': tabOn('lyrics') }" @tap="openTab('lyrics')" :accessibility-element="true" :accessibility-label="iconLabel('lyrics')">
        <Icon name="lyrics" :size="19" :color="tabOn('lyrics') ? accent : ink.secondary" />
      </view>
      <view class="db-icon" :class="{ 'db-icon--on': queueOn }" @tap="queueTap" :accessibility-element="true" :accessibility-label="iconLabel('queue')">
        <Icon name="queue" :size="19" :color="queueOn ? accent : ink.secondary" />
      </view>
      <view v-if="sync.configured" class="db-icon" @tap="ui.devicesOpen = true" :accessibility-element="true" :accessibility-label="iconLabel('devices')">
        <Icon name="devices" :size="19" :color="sync.playingElsewhere ? accent : ink.secondary" />
      </view>
      <view class="db-icon" @tap="t && ui.openTrackSheet(t)" :accessibility-element="true" :accessibility-label="iconLabel('more')"><Icon name="more" :size="18" :color="ink.secondary" /></view>
      <view class="db-icon" @tap="toggleOpen" :accessibility-element="true" :accessibility-label="iconLabel(ui.nowPlayingOpen ? 'chevronDown' : 'chevronUp')">
        <Icon :name="ui.nowPlayingOpen ? 'chevronDown' : 'chevronUp'" :size="20" :color="ink.secondary" />
      </view>
    </view>
  </view>
</template>

<style>
.db {
  transition: background-color 1.2s cubic-bezier(0.4, 0, 0.2, 1), border-color 1.2s cubic-bezier(0.4, 0, 0.2, 1);
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  /* stessa misura di DESKTOP_BAR_H: comandi e avanzamento con aria sopra e sotto */
  height: 100px;
  z-index: 60;
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 0 16px;
  border-top-width: 1px;
  border-top-style: solid;
}
.db-left {
  width: 30%;
  display: flex;
  flex-direction: row;
  align-items: center;
}
.db-text {
  flex: 1;
  min-width: 0;
  margin-left: 12px;
}
.db-title {
  font-size: var(--fs-body-l);
  font-weight: 700;
}
.db-sub {
  margin-top: 2px;
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.db-from {
  margin-top: 2px;
  font-size: var(--fs-label-s);
  color: var(--label-3);
}
.db-center {
  flex: 1;
  align-items: center;
  padding-top: 6px;
}
.db-ctrls {
  position: relative;
  display: flex;
  flex-direction: row;
  align-items: center;
  padding: 0 8px;
}
/* capsula che avvolge i comandi mentre suona; i pulsanti singoli sono senza sfondo */
.db-drawer {
  position: absolute;
  left: 0;
  right: 0;
  top: -4px;
  bottom: -4px;
  border-radius: var(--shape-card);
  border-width: 1px;
  border-style: solid;
  opacity: 0;
  transform: scaleX(0.5);
  transition: transform 0.5s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.db-drawer--on {
  opacity: 1;
  transform: scaleX(1);
}
.db-icon {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
}
.db-icon--on {
  background-color: var(--surface-2);
}
.db-play {
  width: 40px;
  height: 40px;
  margin: 0 8px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
  background-color: var(--label);
}
.db-prog {
  display: flex;
  flex-direction: row;
  align-items: center;
  width: 100%;
  max-width: 560px;
  margin-top: 8px;
}
.db-slider {
  flex: 1;
  margin: 0 12px;
}
.db-time {
  width: 40px;
  font-size: var(--fs-label-s);
  color: var(--label-3);
  text-align: center;
}
.db-right {
  width: 30%;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
}
</style>
