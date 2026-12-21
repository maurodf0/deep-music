<script setup lang="ts">
import { computed } from 'vue-lynx'

import { usePrefsStore } from '../stores/prefs'
import { LOGO_BG, logoArt } from './logo'

/** Logo di Deep: barre di LastWave con un puntino, nel colore del tema. `plain` = senza fondo, `color` = tinta propria. */
const props = withDefaults(defineProps<{ size?: number; plain?: boolean; color?: string }>(), { size: 96, plain: false })

const prefs = usePrefsStore()
const content = computed(
  () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">${props.plain ? '' : LOGO_BG}${logoArt(props.color ?? prefs.accent.colors[0])}</svg>`,
)
</script>

<template>
  <svg :content="content" :style="{ width: `${size}px`, height: `${size}px` }" />
</template>
