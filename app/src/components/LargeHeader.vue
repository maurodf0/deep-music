<script setup lang="ts">
import { safeAreaTop } from '../config'

defineProps<{ title: string; caption?: string }>()
const top = safeAreaTop()
</script>

<template>
  <view class="large-header" :style="{ paddingTop: `${top + 8}px` }">
    <view class="fill">
      <text v-if="caption" class="t-caption">{{ caption }}</text>
      <text class="t-large-title" text-maxline="1">{{ title }}</text>
    </view>
    <view class="row">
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
</style>
