<script setup lang="ts">
/** Piccolo equalizzatore animato che indica il brano in riproduzione. */
withDefaults(defineProps<{ color?: string; playing?: boolean }>(), { color: '#fa2d48', playing: true })
</script>

<template>
  <view class="eq">
    <view class="eq-bar" :class="{ 'eq-bar--on': playing }" :style="{ backgroundColor: color, animationDelay: '0ms' }" />
    <view class="eq-bar" :class="{ 'eq-bar--on': playing }" :style="{ backgroundColor: color, animationDelay: '-320ms' }" />
    <view class="eq-bar" :class="{ 'eq-bar--on': playing }" :style="{ backgroundColor: color, animationDelay: '-640ms' }" />
  </view>
</template>

<style>
.eq {
  display: flex;
  flex-direction: row;
  align-items: flex-end;
  width: 14px;
  height: 12px;
}
.eq-bar {
  width: 3px;
  height: 5px;
  margin-right: 2px;
  border-radius: 1.5px;
}
.eq-bar--on {
  animation: eq-bounce 0.9s cubic-bezier(0.2, 0, 0, 1) infinite alternate;
}
@keyframes eq-bounce {
  0% {
    height: 3px;
  }
  50% {
    height: 12px;
  }
  100% {
    height: 6px;
  }
}
</style>
