<script setup lang="ts">
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { computed } from 'vue-lynx'
import { openSheets } from '../composables/sheetDrag'
import { isDesktop, keyboard, safeAreaBottom, safeAreaTop } from '../config'
import { usePlayerStore } from '../stores/player'
import Icon from './Icon.vue'

/** Snackbar M3: testo, icona facoltativa e un'azione (es. «Annulla»). */
const ui = useUiStore()
const prefs = usePrefsStore()
const player = usePlayerStore()

/** barra di navigazione (64) e mini player (68), come in App.vue */
const TAB_H = 64
const MINI_H = 68
/**
 * Sempre a 12px da quello che c'è sotto. Nel player e sopra i fogli sta in
 * alto: in basso coprirebbe i comandi.
 */
const onTop = computed(() => ui.nowPlayingOpen || openSheets.value > 0)
const place = computed(() => {
  if (isDesktop()) return { bottom: '176px' }
  if (onTop.value) return { top: `${safeAreaTop() + 62}px` }
  if (keyboard.h) return { bottom: `${keyboard.h + 12}px` }
  return { bottom: `${safeAreaBottom() + TAB_H + (player.current ? MINI_H : 0) + 12}px` }
})

function act() {
  const a = ui.toast?.action
  ui.hideToast()
  a?.run()
}
</script>

<template>
  <Transition name="toast" :duration="270">
    <view v-if="ui.toast" :key="ui.toast.id" class="row toast" :style="place">
      <Icon v-if="ui.toast.icon" class="toast-icon" :name="ui.toast.icon" :size="20" :color="prefs.scheme.inverseOnSurface" />
      <text class="fill toast-text">{{ ui.toast.text }}</text>
      <view v-if="ui.toast.action" class="toast-act" @tap="act">
        <text class="toast-act-t" :style="{ color: prefs.scheme.inversePrimary }">{{ ui.toast.action.label }}</text>
      </view>
    </view>
  </Transition>
</template>

<style>
.toast {
  position: absolute;
  left: 20px;
  right: 20px;
  z-index: 90;
  min-height: 48px;
  padding: 4px 8px 4px 16px;
  border-radius: var(--shape-l);
  /* snackbar M3: superficie inversa (chiara su tema scuro) */
  background-color: var(--md-inverse-surface);
  box-shadow: 0px 4px 12px rgba(0, 0, 0, 0.35);
  align-items: center;
}
.toast-icon {
  margin-right: 12px;
}
.toast-text {
  padding: 8px 0;
  font-size: var(--fs-body-m);
  line-height: 20px;
  font-weight: 500;
  color: var(--md-inverse-on-surface);
}
.toast-act {
  height: 48px;
  padding: 0 12px;
  margin-left: 8px;
  border-radius: 24px;
  justify-content: center;
}
.toast-act-t {
  font-size: var(--fs-body-m);
  font-weight: 600;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.25s cubic-bezier(0.2, 0, 0, 1), transform 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(12px);
}
</style>
