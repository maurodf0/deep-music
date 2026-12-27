<script setup lang="ts">
import { platform } from '../config'

/**
 * Campo a più righe. Lynx per il web (Mac, Windows, iPhone) non conosce
 * `textarea`: ne fa un campo HTML grezzo, che non manda mai il testo scritto.
 * Lì il componente vero si chiama `x-textarea`.
 */
defineProps<{ modelValue: string; placeholder?: string; maxlength?: number }>()
const emit = defineEmits<{ 'update:modelValue': [text: string] }>()
const tag = platform === 'web' ? 'x-textarea' : 'textarea'
function onInput(e: { detail?: { value?: unknown } }) {
  const v = e.detail?.value
  if (typeof v === 'string') emit('update:modelValue', v)
}
</script>

<template>
  <component :is="tag" :value="modelValue" :placeholder="placeholder" :maxlength="maxlength" @input="onInput" />
</template>
