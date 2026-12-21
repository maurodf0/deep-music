<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed } from 'vue-lynx'
import { useRouter } from 'vue-router'

import { DESKTOP_BAR_H, SIDEBAR_W, safeAreaTop } from '../config'
import { activeTab } from '../router'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { rgba } from '../utils/color'
import DeepLogo from './DeepLogo.vue'
import Icon from './Icon.vue'
import type { IconName } from './icons'

/** Barra laterale del layout desktop (Mac): sostituisce la barra in basso. */
const router = useRouter()
const prefs = usePrefsStore()
const ui = useUiStore()
const player = usePlayerStore()
const top = safeAreaTop()

const TABS: Array<{ path: string; label: string; icon: IconName }> = [
  { path: '/home', label: 'Home', icon: 'home' },
  { path: '/search', label: 'Cerca', icon: 'search' },
  { path: '/library', label: 'Libreria', icon: 'library' },
  { path: '/stats', label: 'Statistiche', icon: 'stats' },
]

const inSettings = computed(() => router.currentRoute.value.path.startsWith('/settings'))
const style = computed(() => ({ bottom: player.current ? `${DESKTOP_BAR_H}px` : '0px', width: `${SIDEBAR_W}px`, paddingTop: `${top + 8}px`, backgroundColor: prefs.cardBg, borderRightColor: prefs.cardLine }))
const activeBg = computed(() => ({ backgroundColor: rgba(prefs.accent.colors[0], 0.18) }))
const accent = computed(() => prefs.accent.colors[0])

function go(path: string) {
  ui.closeNowPlaying()
  if (router.currentRoute.value.path !== path) router.push(path)
}
const isActive = (path: string) => !inSettings.value && activeTab.value === path
</script>

<template>
  <view class="sb" :style="style">
    <view class="row sb-brand">
      <DeepLogo :size="34" />
      <text class="sb-brand-text">Deep Music</text>
    </view>

    <view v-for="t in TABS" :key="t.path" class="row sb-item" :style="isActive(t.path) ? activeBg : undefined" @tap="go(t.path)">
      <Icon :name="t.icon" :size="22" :color="isActive(t.path) ? accent : ink.secondary" />
      <text class="sb-label" :style="{ color: isActive(t.path) ? ink.primary : ink.secondary, fontWeight: isActive(t.path) ? '700' : '500' }">{{ t.label }}</text>
    </view>

    <view class="fill" />


    <view class="row sb-item sb-item--last" :style="inSettings ? activeBg : undefined" @tap="go('/settings')">
      <Icon name="sliders" :size="22" :color="inSettings ? accent : ink.secondary" />
      <text class="sb-label" :style="{ color: inSettings ? ink.primary : ink.secondary, fontWeight: inSettings ? '700' : '500' }">Impostazioni</text>
    </view>
  </view>
</template>

<style>
.sb {
  transition: background-color 1.2s cubic-bezier(0.4, 0, 0.2, 1), border-color 1.2s cubic-bezier(0.4, 0, 0.2, 1);
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  padding: 0 12px 16px 12px;
  border-right-width: 1px;
  border-right-style: solid;
}
.sb-brand {
  padding: 12px 12px 24px 12px;
}
.sb-brand-text {
  margin-left: 12px;
  font-size: var(--fs-title-m);
  font-weight: 800;
  letter-spacing: -0.3px;
}
.sb-item {
  height: 44px;
  padding: 0 12px;
  margin-bottom: 4px;
  border-radius: var(--shape-m);
}
.sb-item--last {
  margin-bottom: 0;
}
.sb-label {
  margin-left: 12px;
  font-size: var(--fs-body-l);
}
</style>
