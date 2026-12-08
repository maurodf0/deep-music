<script setup lang="ts">
import { computed } from 'vue-lynx'
import { useRoute, useRouter } from 'vue-router'

import { safeAreaBottom } from '../config'
import { activeTab as active } from '../router'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import Icon from './Icon.vue'
import type { IconName } from './icons'

const TABS: Array<{ path: string; label: string; icon: IconName }> = [
  { path: '/home', label: 'Home', icon: 'home' },
  { path: '/search', label: 'Cerca', icon: 'search' },
  { path: '/library', label: 'Libreria', icon: 'library' },
  { path: '/stats', label: 'Statistiche', icon: 'stats' },
]

const route = useRoute()
const router = useRouter()
const prefs = usePrefsStore()
const ui = useUiStore()
const bottom = safeAreaBottom()

/**
 * Barra di navigazione Material 3 Expressive (versione corta, 64dp): attaccata
 * al bordo inferiore, a tinta piena (surface container) fin sotto la barra di
 * sistema. La voce attiva ha l'indicatore a pillola (secondary container) che
 * si allarga con una piccola molla. Colori dallo schema della copertina.
 */
const bar = computed(() => ({ paddingBottom: `${bottom}px`, backgroundColor: prefs.scheme.surfaceContainer }))
const indicator = computed(() => ({ backgroundColor: prefs.scheme.secondaryContainer }))

function go(path: string) {
  ui.closeNowPlaying()
  if (route.path !== path) router.push(path)
}
</script>

<template>
  <view class="tabbar" :style="bar">
    <view class="tabbar-row">
      <view v-for="t in TABS" :key="t.path" class="tab" @tap="go(t.path)">
        <view class="tab-ind" :class="{ 'tab-ind--on': active === t.path }" :style="active === t.path ? indicator : undefined">
          <Icon :name="t.icon" :size="24" :color="active === t.path ? prefs.scheme.onSecondaryContainer : prefs.scheme.onSurfaceVariant" />
        </view>
        <text
          class="tab-label"
          :style="{ color: active === t.path ? prefs.scheme.secondary : prefs.scheme.onSurfaceVariant }"
        >
          {{ t.label }}
        </text>
      </view>
    </view>
  </view>
</template>

<style>
.tabbar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
}
.tabbar-row {
  display: flex;
  flex-direction: row;
  height: 64px;
  padding: 0 8px;
}
.tab {
  flex: 1;
  align-items: center;
  justify-content: center;
}
.tab-ind {
  width: 32px;
  height: 32px;
  border-radius: 16px;
  /* molla M3 Expressive: l'indicatore si allarga e si assesta */
  transition: width 0.4s cubic-bezier(0.34, 1.4, 0.64, 1);
  align-items: center;
  justify-content: center;
}
.tab-ind--on {
  width: 56px;
}
.tab-label {
  margin-top: 4px;
  font-size: var(--fs-label-m);
  font-weight: 500;
  letter-spacing: 0.5px;
}
</style>
