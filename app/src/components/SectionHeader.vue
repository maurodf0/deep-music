<script setup lang="ts">
import M3Button from './m3/M3Button.vue'

defineProps<{ title: string; subtitle?: string; action?: string }>()
const emit = defineEmits<{ (e: 'action'): void }>()
</script>

<template>
  <view class="section-head">
    <view class="fill">
      <text class="t-title" text-maxline="1">{{ title }}</text>
      <text v-if="subtitle" class="section-sub" text-maxline="1">{{ subtitle }}</text>
    </view>
    <M3Button v-if="action" :label="action" trailing-icon="chevronRight" variant="text" size="sm" class="section-action" @tap="emit('action')" />
  </view>
</template>

<style>
.section-sub {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  color: var(--label-2);
}
.section-action {
  margin-right: -12px;
}
</style>
