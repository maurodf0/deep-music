<script setup lang="ts" generic="T extends string">
/**
 * Controllo segmentato: ora è il gruppo di pulsanti connessi Material 3
 * Expressive (vedi m3/ButtonGroup), con la voce scelta nell'accento.
 */
import ButtonGroup from './m3/ButtonGroup.vue'

defineProps<{ options: Array<{ key: T; label: string }>; modelValue: T }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: T): void }>()
</script>

<template>
  <ButtonGroup :options="options" :model-value="modelValue" size="sm" @update:model-value="(v: T) => emit('update:modelValue', v)" />
</template>
