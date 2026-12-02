<script setup lang="ts">
import { useUiStore } from '../stores/ui'

const ui = useUiStore()
</script>

<template>
  <Transition name="toast">
    <view v-if="ui.toast" :key="ui.toast.id" class="toast">
      <text class="toast-text">{{ ui.toast.text }}</text>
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
  padding: 14px 16px;
  border-radius: 12px;
  /* snackbar M3: superficie inversa (chiara su tema scuro) */
  background-color: var(--md-inverse-surface);
  box-shadow: 0px 4px 12px rgba(0, 0, 0, 0.35);
  justify-content: center;
}
.toast-text {
  font-size: 14px;
  color: var(--md-inverse-on-surface);
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(12px);
}
</style>
