<script setup lang="ts">
/**
 * Pulsante Material 3 Expressive.
 *
 * - varianti: filled (accento), tonal, outlined, text, elevated;
 * - taglie M3 Expressive: xs 32 · sm 40 · md 56 · lg 96 · xl 136;
 * - forma: round (pillola) o square; alla pressione gli angoli si stringono
 *   (shape morph), come nei pulsanti Expressive;
 * - `selected` lo rende un pulsante "toggle": acceso = filled, spento = tonal.
 *
 * I colori arrivano dallo schema M3 del contesto (pagina della copertina o app).
 */
import { computed } from 'vue-lynx'

import { useScheme } from '../../composables/useSurface'
import type { IconName } from '../icons'
import Icon from '../Icon.vue'

export type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'elevated'
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

const props = withDefaults(
  defineProps<{
    label?: string
    icon?: IconName
    trailingIcon?: IconName
    variant?: ButtonVariant
    size?: ButtonSize
    shape?: 'round' | 'square'
    selected?: boolean
    disabled?: boolean
    /** larghezza piena del contenitore */
    block?: boolean
  }>(),
  { variant: 'filled', size: 'sm', shape: 'round', selected: undefined, disabled: false, block: false },
)
const emit = defineEmits<{ (e: 'tap'): void }>()

/** misure M3 Expressive per taglia */
const SIZES = {
  xs: { h: 32, pad: 12, icon: 20, font: 14, gap: 4, square: 12, pressed: 8 },
  sm: { h: 40, pad: 16, icon: 20, font: 14, gap: 8, square: 12, pressed: 8 },
  md: { h: 56, pad: 24, icon: 24, font: 16, gap: 8, square: 16, pressed: 12 },
  lg: { h: 96, pad: 48, icon: 32, font: 24, gap: 12, square: 28, pressed: 16 },
  xl: { h: 136, pad: 64, icon: 40, font: 32, gap: 16, square: 28, pressed: 16 },
} as const

const scheme = useScheme()
const dims = computed(() => SIZES[props.size])

/** variante effettiva: un toggle acceso è sempre filled (accento) */
const effective = computed<ButtonVariant>(() => {
  if (props.selected === true) return 'filled'
  if (props.selected === false && props.variant === 'filled') return 'tonal'
  return props.variant
})

const colors = computed(() => {
  const m = scheme.value
  switch (effective.value) {
    case 'filled':
      return { bg: m.primary, fg: m.onPrimary, border: 'transparent' }
    case 'tonal':
      return { bg: m.secondaryContainer, fg: m.onSecondaryContainer, border: 'transparent' }
    case 'outlined':
      return { bg: 'transparent', fg: m.onSurfaceVariant, border: m.outlineVariant }
    case 'elevated':
      return { bg: m.surfaceContainerLow, fg: m.primary, border: 'transparent' }
    default:
      return { bg: 'transparent', fg: m.primary, border: 'transparent' }
  }
})

/** forma: classe CSS (non inline, così lo stato :active può stringere gli angoli) */
const shapeClass = computed(() => `m3s-${props.size}-${props.shape === 'square' || props.selected ? 'square' : 'round'}`)
const iconOnlyPad = computed(() => !props.label)

const style = computed(() => ({
  height: `${dims.value.h}px`,
  padding: iconOnlyPad.value ? '0px' : `0px ${props.variant === 'text' ? Math.min(12, dims.value.pad) : dims.value.pad}px`,
  width: iconOnlyPad.value ? `${dims.value.h}px` : undefined,
  backgroundColor: colors.value.bg,
  borderWidth: effective.value === 'outlined' ? '1px' : '0px',
  borderColor: colors.value.border,
  ...(effective.value === 'elevated' ? { boxShadow: '0px 1px 3px rgba(0,0,0,0.35)' } : {}),
  opacity: props.disabled ? 0.38 : 1,
}))
const textStyle = computed(() => ({ fontSize: `${dims.value.font}px`, color: colors.value.fg }))

function onTap() {
  if (!props.disabled) emit('tap')
}
</script>

<template>
  <view
    class="m3-button"
    :class="[shapeClass, { 'm3-button--block': block }]"
    :style="style"
    :accessibility-element="true"
    :accessibility-label="label"
    @tap.stop="onTap"
  >
    <Icon v-if="icon" :name="icon" :size="dims.icon" :color="colors.fg" />
    <text v-if="label" class="m3-button-label" :style="{ ...textStyle, marginLeft: icon ? `${dims.gap}px` : '0px' }" text-maxline="1">
      {{ label }}
    </text>
    <Icon
      v-if="trailingIcon"
      :name="trailingIcon"
      :size="dims.icon"
      :color="colors.fg"
      :style="{ marginLeft: `${dims.gap}px` }"
    />
  </view>
</template>

<style>
.m3-button {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-style: solid;
  transition: border-radius 0.22s cubic-bezier(0.2, 0, 0, 1), transform 0.22s cubic-bezier(0.2, 0, 0, 1);
}
.m3-button--block {
  align-self: stretch;
  flex-shrink: 1;
}
.m3-button-label {
  font-weight: 500;
  letter-spacing: 0.1px;
}
</style>
