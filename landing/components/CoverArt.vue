<script setup lang="ts">
import { mix } from '@app/utils/color'
import type { DemoCover } from '~/composables/useCover'

/** Copertina d'esempio: colore e forma disegnati qui, non una copertina vera. */
const props = withDefaults(defineProps<{ cover: DemoCover; size?: number | string; radius?: number | string }>(), { size: '100%', radius: 22 })
const bg = computed(() => `linear-gradient(150deg, ${props.cover.seed} 0%, ${props.cover.b} 100%)`)
const light = computed(() => mix(props.cover.seed, '#ffffff', 0.35))
const dark = computed(() => mix(props.cover.b, '#000000', 0.2))
const px = (v: number | string) => (typeof v === 'number' ? `${v}px` : v)
</script>

<template>
  <div class="cover" :style="{ width: px(size), height: px(size), borderRadius: px(radius), backgroundImage: bg }" aria-hidden="true">
    <Shape :name="cover.shape" size="86%" :color="light" class="cover-a" :spin="60" />
    <Shape name="circle" size="34%" :color="dark" class="cover-b" />
  </div>
</template>

<style scoped>
.cover { position: relative; overflow: hidden; aspect-ratio: 1; flex-shrink: 0; transition: background-image 900ms; }
.cover-a { position: absolute; right: -22%; top: -18%; opacity: 0.9; }
.cover-b { position: absolute; left: 12%; bottom: 10%; opacity: 0.75; }
</style>
