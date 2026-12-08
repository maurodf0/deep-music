<script setup lang="ts">
/**
 * Pulsante icona Material 3 Expressive.
 *
 * - varianti: standard (solo icona), filled (accento), tonal, outlined;
 * - taglie: xs 32 · sm 40 · md 56 · lg 96 · xl 136; larghezza narrow/default/wide;
 * - `selected` = toggle: acceso → filled nell'accento e forma quadrata (Expressive),
 *   spento → la variante scelta, rotondo.
 * - `scrim`: sopra immagini (copertine), fondo scuro traslucido.
 */
import { computed } from 'vue-lynx'

import { useScheme } from '../../composables/useSurface'
import type { IconName } from '../icons'
import Icon from '../Icon.vue'
import { iconLabel } from '../../utils/a11y'

export type IconButtonVariant = 'standard' | 'filled' | 'tonal' | 'outlined' | 'scrim'

const props = withDefaults(
  defineProps<{
    icon: IconName
    variant?: IconButtonVariant
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    width?: 'narrow' | 'default' | 'wide'
    shape?: 'round' | 'square'
    selected?: boolean
    disabled?: boolean
    label?: string
    /** colore dell'icona forzato (raro: es. "Mi piace" acceso) */
    color?: string
  }>(),
  { variant: 'standard', size: 'sm', width: 'default', shape: 'round', selected: undefined, disabled: false },
)
const emit = defineEmits<{ (e: 'tap'): void }>()

const SIZES = {
  xs: { h: 32, icon: 20, narrow: 28, wide: 40 },
  sm: { h: 40, icon: 24, narrow: 32, wide: 52 },
  md: { h: 56, icon: 24, narrow: 48, wide: 72 },
  lg: { h: 96, icon: 32, narrow: 64, wide: 128 },
  xl: { h: 136, icon: 40, narrow: 104, wide: 184 },
} as const

const scheme = useScheme()
const dims = computed(() => SIZES[props.size])
const w = computed(() => (props.width === 'default' ? dims.value.h : dims.value[props.width]))

const colors = computed(() => {
  const m = scheme.value
  const on = props.selected === true
  const off = props.selected === false
  switch (props.variant) {
    case 'filled':
      return off ? { bg: m.surfaceContainerHighest, fg: m.primary } : { bg: m.primary, fg: m.onPrimary }
    case 'tonal':
      return on ? { bg: m.primary, fg: m.onPrimary } : { bg: m.secondaryContainer, fg: m.onSecondaryContainer }
    case 'outlined':
      return on ? { bg: m.primary, fg: m.onPrimary } : { bg: 'transparent', fg: m.onSurfaceVariant, border: m.outlineVariant }
    case 'scrim':
      return on ? { bg: m.primary, fg: m.onPrimary } : { bg: 'rgba(0,0,0,0.38)', fg: '#ffffff' }
    default:
      return on ? { bg: m.primary, fg: m.onPrimary } : { bg: 'transparent', fg: m.onSurfaceVariant }
  }
})

const shapeClass = computed(() => `m3s-${props.size}-${props.shape === 'square' || props.selected ? 'square' : 'round'}`)
const style = computed(() => ({
  width: `${w.value}px`,
  height: `${dims.value.h}px`,
  backgroundColor: colors.value.bg,
  borderWidth: colors.value.border ? '1px' : '0px',
  borderColor: colors.value.border ?? 'transparent',
  opacity: props.disabled ? 0.38 : 1,
}))

function onTap() {
  if (!props.disabled) emit('tap')
}
</script>

<template>
  <view
    class="m3-icon-button"
    :class="shapeClass"
    :style="style"
    :accessibility-element="true"
    :accessibility-label="label || iconLabel(icon)"
    @tap.stop="onTap"
  >
    <Icon :name="icon" :size="dims.icon" :color="color ?? colors.fg" />
    <slot />
  </view>
</template>

<style>
.m3-icon-button {
  position: relative;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-style: solid;
  transition: border-radius 0.25s cubic-bezier(0.2, 0, 0, 1), transform 0.25s cubic-bezier(0.2, 0, 0, 1),
    background-color 0.25s cubic-bezier(0.2, 0, 0, 1);
}
</style>
