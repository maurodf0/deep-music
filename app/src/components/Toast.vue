<script setup lang="ts">
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import { computed, ref, watch } from 'vue-lynx'
import { isDesktop, keyboard, safeAreaBottom, screenHeight } from '../config'
import { measure } from '../utils/measure'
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
 * Sempre in basso, a 12px da quello che c'è sotto: barra di navigazione, mini
 * player o tastiera. Nel player sta appena sopra titolo e avanzamento, così
 * non copre mai i comandi.
 */
const overPlayer = ref(0)
/** misura prima di mostrarlo: l'avviso nasce già al suo posto */
const shown = ref<typeof ui.toast>(null)
watch(
  () => ui.toast,
  async (t) => {
    if (t && ui.nowPlayingOpen && !isDesktop()) {
      const r = await measure(ui.playerTab === 'artwork' ? 'np-card-text' : 'np-progress')
      if (ui.toast !== t) return
      overPlayer.value = r?.h ? Math.round(screenHeight() - r.y) : 0
    }
    shown.value = t
  },
)
const place = computed(() => {
  if (isDesktop()) return { bottom: '176px' }
  if (keyboard.h) return { bottom: `${keyboard.h + 12}px` }
  if (ui.nowPlayingOpen) return { bottom: `${(overPlayer.value || safeAreaBottom() + 330) + 12}px` }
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
    <view v-if="shown" :key="shown.id" class="row toast" :style="place">
      <Icon v-if="shown.icon" class="toast-icon" :name="shown.icon" :size="20" :color="prefs.scheme.inverseOnSurface" />
      <text class="fill toast-text">{{ shown.text }}</text>
      <view v-if="shown.action" class="toast-act" @tap="act">
        <text class="toast-act-t" :style="{ color: prefs.scheme.inversePrimary }">{{ shown.action.label }}</text>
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
