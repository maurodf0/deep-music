<script setup lang="ts">
import { computed } from 'vue-lynx'

import { safeAreaTop, screenWidth } from '../config'

/**
 * Titolo grande delle pagine principali. Il titolo non si tronca mai con i
 * puntini: se accanto ci sono pulsanti e non entra, il carattere scende
 * (da 45 fino a 30 px) e solo allora va su due righe.
 */
const props = withDefaults(
  defineProps<{
    title: string
    caption?: string
    /** riga sotto il titolo (es. «1 h 20 min di musica oggi») */
    subtitle?: string
    /** quanti pulsanti da 40 px stanno a destra del titolo */
    actions?: number
  }>(),
  { actions: 0 },
)
const top = safeAreaTop()

const BASE = 45
const MIN = 30
/** larghezza media di un carattere di Deep Display, in frazioni della misura */
const CHAR = 0.5
const titleStyle = computed(() => {
  const avail = screenWidth() - 36 - props.actions * 48
  const fit = Math.floor(avail / (Math.max(1, props.title.length) * CHAR))
  const size = Math.max(MIN, Math.min(BASE, fit))
  return { fontSize: `${size}px`, lineHeight: `${Math.round(size * 1.12)}px` }
})
</script>

<template>
  <view class="large-header" :style="{ paddingTop: `${top + 8}px` }">
    <view class="fill">
      <text v-if="caption" class="t-caption">{{ caption }}</text>
      <text class="t-large-title" :style="titleStyle" text-maxline="2">{{ title }}</text>
      <text v-if="subtitle" class="lh-sub" text-maxline="1">{{ subtitle }}</text>
    </view>
    <view class="row lh-actions">
      <slot />
    </view>
  </view>
</template>

<style>
.large-header {
  display: flex;
  flex-direction: row;
  align-items: flex-end;
  padding-left: 20px;
  padding-right: 16px;
  padding-bottom: 8px;
}
.lh-actions {
  flex-shrink: 0;
  margin-left: 8px;
  margin-bottom: 4px;
}
.lh-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  line-height: 20px;
  font-weight: 500;
  color: var(--md-on-surface-variant);
}
</style>
