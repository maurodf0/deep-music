<script setup lang="ts">
import { ink } from '../utils/tokens'
import { computed } from 'vue-lynx'

import { iconSvg, type IconName } from './icons'

const props = withDefaults(defineProps<{ name: IconName; size?: number; color?: string }>(), { size: 24 })

const content = computed(() => iconSvg(props.name, props.color ?? ink.primary, props.size))
const style = computed(() => ({ width: `${props.size}px`, height: `${props.size}px` }))
</script>

<template>
  <svg :content="content" :style="style" />
</template>
