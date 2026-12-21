<script setup lang="ts">
import { computed } from 'vue-lynx'

import { DESKTOP_BAR_H, safeAreaTop, SIDE_QUEUE_W } from '../config'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { artistNames, hiRes } from '../utils/format'
import { ink } from '../utils/tokens'
import Artwork from './Artwork.vue'
import Icon from './Icon.vue'
import QueuePanel from './QueuePanel.vue'
import { iconLabel } from '../utils/a11y'

/**
 * Desktop con finestra larga: coda sempre visibile a destra dei contenuti,
 * con il brano in corso in cima. Si chiude con la X o con il pulsante della
 * coda nella barra in basso (preferenza ricordata).
 */
const player = usePlayerStore()
const prefs = usePrefsStore()

const style = computed(() => ({
  width: `${SIDE_QUEUE_W}px`,
  bottom: `${DESKTOP_BAR_H}px`,
  backgroundColor: prefs.cardBg,
  borderLeftColor: prefs.cardLine,
}))
/* in alto c'è la fascia per spostare la finestra: la X deve starne fuori, o i clic si perdono */
const headTop = { paddingTop: `${safeAreaTop() + 6}px` }
</script>

<template>
  <view class="sq" :style="style">
    <view class="row sq-head" :style="headTop">
      <text class="fill sq-title">In coda</text>
      <view class="sq-x" @tap="prefs.state.sideQueue = false" :accessibility-element="true" :accessibility-label="iconLabel('close')">
        <Icon name="close" :size="18" :color="ink.secondary" />
      </view>
    </view>
    <view v-if="player.current" class="row sq-now">
      <Artwork :src="hiRes(player.current.artwork)" :size="56" :seed="player.current.id" :radius="prefs.artRadius(10)" />
      <view class="fill sq-now-text">
        <text class="sq-cap">In riproduzione</text>
        <text class="sq-now-t" text-maxline="1">{{ player.current.title }}</text>
        <text class="sq-now-s" text-maxline="1">{{ artistNames(player.current.artists, '') }}</text>
      </view>
    </view>
    <QueuePanel class="sq-list" :text2="ink.secondary" :text3="ink.tertiary" :panel="{ borderColor: prefs.cardLine }" />
  </view>
</template>

<style>
.sq {
  transition: background-color 1.2s cubic-bezier(0.4, 0, 0.2, 1), border-color 1.2s cubic-bezier(0.4, 0, 0.2, 1);
  position: absolute;
  top: 0;
  right: 0;
  z-index: 40;
  border-left-width: 1px;
  border-left-style: solid;
}
.sq-head {
  align-items: center;
  padding: 18px 12px 8px 20px;
}
.sq-title {
  font-family: 'Deep Display';
  font-weight: normal;
  font-size: var(--fs-title-l);
  color: var(--label);
}
.sq-x {
  width: 36px;
  height: 36px;
  border-radius: 18px;
  align-items: center;
  justify-content: center;
}
.sq-now {
  align-items: center;
  margin: 4px 16px 8px 16px;
  padding: 10px;
  border-radius: var(--shape-card);
  background-color: var(--md-surface-container-high);
}
.sq-now-text {
  margin-left: 12px;
}
.sq-cap {
  font-size: var(--fs-label-m);
  font-weight: 500;
  color: var(--md-primary);
}
.sq-now-t {
  margin-top: 1px;
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--label);
}
.sq-now-s {
  font-size: var(--fs-body-s);
  color: var(--label-2);
}
.sq-list {
  flex: 1;
}
</style>
