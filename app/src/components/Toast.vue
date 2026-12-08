<script setup lang="ts">
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import Icon from './Icon.vue'

/** Snackbar M3: testo, icona facoltativa e un'azione (es. «Annulla»). */
const ui = useUiStore()
const prefs = usePrefsStore()

function act() {
  const a = ui.toast?.action
  ui.hideToast()
  a?.run()
}
</script>

<template>
  <Transition name="toast" :duration="270">
    <view v-if="ui.toast" :key="ui.toast.id" class="row toast">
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
  left: 16px;
  right: 16px;
  bottom: 176px;
  z-index: 90;
  min-height: 48px;
  padding: 6px 8px 6px 16px;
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
  font-weight: 500;
  color: var(--md-inverse-on-surface);
}
.toast-act {
  height: 40px;
  padding: 0 12px;
  margin-left: 8px;
  border-radius: 20px;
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
