<script setup lang="ts">
/**
 * Chip Material 3 (filtro/suggerimento), alta 32px a pillola.
 * Scelta = fondo nell'accento con la spunta; altrimenti contorno tenue.
 * `tonal` per i chip di azione su fondo tonale.
 */
import { computed } from 'vue-lynx'

import { useScheme } from '../../composables/useSurface'
import type { IconName } from '../icons'
import Icon from '../Icon.vue'

const props = withDefaults(
  defineProps<{
    label: string
    icon?: IconName
    selected?: boolean
    tonal?: boolean
    /** puntino colorato al posto dell'icona (es. mood) */
    dot?: string
    trailingIcon?: IconName
  }>(),
  { selected: false, tonal: false },
)
const emit = defineEmits<{ (e: 'tap'): void }>()

const scheme = useScheme()
const c = computed(() => {
  const m = scheme.value
  if (props.selected) return { bg: m.primary, fg: m.onPrimary, border: m.primary }
  if (props.tonal) return { bg: m.surfaceContainerHigh, fg: m.onSurface, border: m.surfaceContainerHigh }
  return { bg: 'transparent', fg: m.onSurfaceVariant, border: m.outlineVariant }
})
const lead = computed<IconName | undefined>(() => (props.selected ? 'check' : props.icon))
</script>

<template>
  <view
    class="m3-chip"
    :class="{ 'm3-chip--lead': lead || dot }"
    :style="{ backgroundColor: c.bg, borderColor: c.border }"
    :accessibility-element="true"
    :accessibility-label="label"
    @tap="emit('tap')"
  >
    <view v-if="dot && !selected" class="m3-chip-dot" :style="{ backgroundColor: dot }" />
    <Icon v-else-if="lead" :name="lead" :size="18" :color="c.fg" />
    <text class="m3-chip-text" :style="{ color: c.fg, marginLeft: lead || dot ? '6px' : '0px' }" text-maxline="1">{{ label }}</text>
    <Icon v-if="trailingIcon" :name="trailingIcon" :size="18" :color="c.fg" :style="{ marginLeft: '6px' }" />
  </view>
</template>

<style>
.m3-chip {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 32px;
  padding: 0 16px;
  border-radius: 16px;
  border-width: 1px;
  border-style: solid;
  flex-shrink: 0;
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1), background-color 0.25s cubic-bezier(0.2, 0, 0, 1);
}
.m3-chip--lead {
  padding-left: 10px;
}
.m3-chip:active {
  border-radius: var(--shape-s);
}
.m3-chip-dot {
  width: 14px;
  height: 14px;
  border-radius: 7px;
  margin: 0 2px;
}
.m3-chip-text {
  font-size: var(--fs-body-m);
  font-weight: 500;
}
</style>
