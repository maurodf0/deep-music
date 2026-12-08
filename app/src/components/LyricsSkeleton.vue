<script setup lang="ts">
/** Testo in arrivo: righe segnaposto che pulsano, con la tinta del player. */
withDefaults(defineProps<{ color: string; size?: number }>(), { size: 26 })
const WIDTHS = [78, 92, 64, 86, 55, 90, 70, 82]
</script>

<template>
  <view class="lsk">
    <view
      v-for="(w, i) in WIDTHS"
      :key="i"
      class="lsk-line"
      :style="{ width: `${w}%`, height: `${size}px`, borderRadius: `${Math.round(size / 2.6)}px`, backgroundColor: color, animationDelay: `${i * 90}ms` }"
    />
  </view>
</template>

<style>
.lsk {
  padding: 8px 0;
}
.lsk-line {
  margin-bottom: 18px;
  animation: lsk-pulse 1.4s cubic-bezier(0.2, 0, 0, 1) infinite;
}
@keyframes lsk-pulse {
  0% {
    opacity: 0.35;
  }
  50% {
    opacity: 0.8;
  }
  100% {
    opacity: 0.35;
  }
}
</style>
