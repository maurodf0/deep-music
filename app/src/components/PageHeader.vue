<script setup lang="ts">
import { useRouter } from 'vue-router'

import { safeAreaTop } from '../config'
import Icon from './Icon.vue'
import { iconLabel } from '../utils/a11y'

/**
 * Intestazione delle pagine secondarie: tasto indietro e titolo sulla stessa
 * riga, centrati in verticale e allineati al margine della pagina.
 */
defineProps<{ title: string; subtitle?: string }>()
const router = useRouter()
const top = safeAreaTop()
</script>

<template>
  <view class="ph" :style="{ paddingTop: `${top + 10}px` }">
    <view class="row ph-row">
      <view class="ph-back" @tap="router.back()" :accessibility-element="true" :accessibility-label="iconLabel('chevronLeft')">
        <Icon name="chevronLeft" :size="22" />
      </view>
      <text class="ph-title" text-maxline="1">{{ title }}</text>
      <view class="row ph-actions"><slot /></view>
    </view>
    <text v-if="subtitle" class="ph-sub">{{ subtitle }}</text>
  </view>
</template>

<style>
.ph {
  padding: 0 16px 8px 16px;
}
.ph-row {
  align-items: center;
  min-height: 48px;
}
.ph-back {
  width: 48px;
  height: 48px;
  border-radius: 24px;
  margin-left: -4px;
  margin-right: 8px;
  align-items: center;
  justify-content: center;
  background-color: var(--surface-2);
}
.ph-title {
  flex: 1;
  font-size: var(--fs-display);
  font-weight: normal;
  letter-spacing: 0.4px;
  color: var(--label);
  font-family: 'Deep Display';
}
.ph-actions {
  margin-left: 8px;
}
.ph-sub {
  margin: 8px 0 0 48px;
  font-size: var(--fs-body-l);
  line-height: 19px;
  color: var(--label-2);
}
</style>
