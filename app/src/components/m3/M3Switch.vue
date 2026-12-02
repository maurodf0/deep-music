<script setup lang="ts">
/**
 * Interruttore Material 3: binario 52×32; spento = contorno e pallino piccolo,
 * acceso = binario nell'accento e pallino grande con la spunta.
 * Il tocco lo gestisce la riga che lo contiene.
 */
import { computed } from 'vue-lynx'

import { useScheme } from '../../composables/useSurface'
import Icon from '../Icon.vue'

const props = defineProps<{ on: boolean }>()
const scheme = useScheme()

const track = computed(() => {
  const m = scheme.value
  return props.on
    ? { backgroundColor: m.primary, borderColor: m.primary }
    : { backgroundColor: m.surfaceContainerHighest, borderColor: m.outline }
})
const knob = computed(() => ({ backgroundColor: props.on ? scheme.value.onPrimary : scheme.value.outline }))
</script>

<template>
  <view class="m3-switch" :style="track">
    <view class="m3-switch-knob" :class="{ 'm3-switch-knob--on': on }" :style="knob">
      <Icon v-if="on" name="check" :size="16" :color="scheme.onPrimaryContainer" />
    </view>
  </view>
</template>

<style>
.m3-switch {
  width: 52px;
  height: 32px;
  border-radius: 16px;
  border-width: 2px;
  border-style: solid;
  justify-content: center;
  flex-shrink: 0;
}
.m3-switch-knob {
  width: 16px;
  height: 16px;
  border-radius: 8px;
  align-items: center;
  justify-content: center;
  transform: translateX(6px);
  transition: transform 0.25s cubic-bezier(0.2, 0, 0, 1), width 0.25s cubic-bezier(0.2, 0, 0, 1), height 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.m3-switch-knob--on {
  width: 24px;
  height: 24px;
  border-radius: 12px;
  transform: translateX(22px);
}
</style>
