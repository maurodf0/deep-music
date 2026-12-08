<script setup lang="ts" generic="T extends string">
/**
 * Gruppo di pulsanti connessi Material 3 Expressive (sostituisce i segmented
 * button): pulsanti affiancati a 2px, angoli interni stretti e angoli esterni
 * a pillola. La voce scelta prende l'accento e diventa tutta tonda.
 */
import { computed } from 'vue-lynx'

import { useScheme } from '../../composables/useSurface'
import type { IconName } from '../icons'
import Icon from '../Icon.vue'

const props = withDefaults(
  defineProps<{
    options: Array<{ key: T; label?: string; icon?: IconName }>
    modelValue: T
    size?: 'xs' | 'sm' | 'md'
  }>(),
  { size: 'sm' },
)
const emit = defineEmits<{ (e: 'update:modelValue', v: T): void }>()

const H = { xs: 32, sm: 40, md: 56 } as const
const INNER = { xs: 4, sm: 8, md: 8 } as const
const FONT = { xs: 13, sm: 14, md: 16 } as const

const scheme = useScheme()
const h = computed(() => H[props.size])

function itemStyle(i: number, on: boolean) {
  const m = scheme.value
  const full = h.value / 2
  const inner = INNER[props.size]
  const first = i === 0
  const last = i === props.options.length - 1
  const l = on || first ? full : inner
  const r = on || last ? full : inner
  return {
    height: `${h.value}px`,
    marginLeft: first ? '0px' : '2px',
    borderTopLeftRadius: `${l}px`,
    borderBottomLeftRadius: `${l}px`,
    borderTopRightRadius: `${r}px`,
    borderBottomRightRadius: `${r}px`,
    backgroundColor: on ? m.primary : m.surfaceContainerHighest,
  }
}
const fg = (on: boolean) => (on ? scheme.value.onPrimary : scheme.value.onSurfaceVariant)
</script>

<template>
  <view class="m3-group">
    <view
      v-for="(o, i) in options"
      :key="o.key"
      class="m3-group-item"
      :style="itemStyle(i, modelValue === o.key)"
      :accessibility-element="true"
      :accessibility-label="o.label"
      @tap="emit('update:modelValue', o.key)"
    >
      <Icon v-if="o.icon" :name="o.icon" :size="18" :color="fg(modelValue === o.key)" />
      <text
        v-if="o.label"
        class="m3-group-text"
        :style="{ color: fg(modelValue === o.key), fontSize: `${FONT[size]}px`, marginLeft: o.icon ? '6px' : '0px' }"
        text-maxline="1"
      >
        {{ o.label }}
      </text>
    </view>
  </view>
</template>

<style>
.m3-group {
  display: flex;
  flex-direction: row;
}
.m3-group-item {
  flex: 1;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  padding: 0 8px;
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1), background-color 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.m3-group-item:active {
  transform: scale(0.97);
}
.m3-group-text {
  font-weight: 500;
}
</style>
