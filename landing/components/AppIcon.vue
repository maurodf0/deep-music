<script setup lang="ts">
import { iconSvg, type IconName } from '@app/components/icons'

/** Icone disegnate dell'app (viewBox 24, tratto arrotondato), nel colore del testo. */
const props = withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 24 })
const svg = computed(() => iconSvg(props.name, 'currentColor', props.size))
</script>

<template>
  <span class="ic" :style="{ width: `${size}px`, height: `${size}px` }" aria-hidden="true" v-html="svg" />
</template>

<style scoped>
.ic { display: inline-flex; flex-shrink: 0; line-height: 0; }
.ic :deep(svg) { display: block; width: 100%; height: 100%; }
</style>
