<script setup lang="ts">
import { useRouter } from 'vue-router'

import { safeAreaTop } from '../config'
import Icon from './Icon.vue'
import { iconLabel } from '../utils/a11y'

const router = useRouter()
const top = safeAreaTop()
</script>

<template>
  <view class="back-btn" :style="{ top: `${top + 4}px` }" @tap="router.back()" :accessibility-element="true" :accessibility-label="iconLabel('chevronLeft')">
    <Icon name="chevronLeft" :size="22" />
  </view>
</template>

<style>
.back-btn {
  position: absolute;
  left: 14px;
  z-index: 20;
  width: 38px;
  height: 38px;
  border-radius: 19px;
  background-color: rgba(10, 10, 14, 0.55);
  align-items: center;
  justify-content: center;
}
</style>
