<script setup lang="ts">
import type { IconName } from '@app/components/icons'
import type { ShapeName } from '@app/utils/shapes'

/** Elenco asciutto di funzioni, a righe (non una griglia di card). */
export interface Feature { icon: IconName; t: string; d: string; tag?: 'Nuovo' | 'Beta' }
const props = defineProps<{ id?: string; title: string; intro?: string; items: Feature[] }>()
const SHAPES: ShapeName[] = ['cookie9', 'clover', 'flower', 'sun', 'gem', 'cookie6', 'cookie12', 'cookie4']
</script>

<template>
  <section :id="props.id" class="group wrap">
    <div class="group-h" data-reveal>
      <h2 class="display">{{ title }}</h2>
      <p v-if="intro" class="lead">{{ intro }}</p>
    </div>
    <ul class="rows">
      <li v-for="(it, i) in items" :key="it.t" class="r" data-reveal :style="{ '--d': `${(i % 4) * 70}ms` }">
        <span class="r-ic"><Shape :name="SHAPES[i % SHAPES.length]" size="100%" color="var(--md-secondary-container)" :spin="50 + i * 7" :reverse="i % 2 === 1" /><AppIcon :name="it.icon" :size="26" /></span>
        <span class="r-t display">{{ it.t }} <span v-if="it.tag" class="tag r-tag">{{ it.tag }}</span></span>
        <span class="r-d">{{ it.d }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.group { padding-top: clamp(64px, 10vw, 128px); scroll-margin-top: 24px; }
.group-h { display: grid; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr); gap: 16px 48px; align-items: end; }
.group-h h2 { font-size: clamp(36px, 4.6vw, 64px); }
.group-h .lead { justify-self: end; }
.rows { list-style: none; margin: clamp(24px, 4vw, 48px) 0 0; padding: 0; border-top: 1px solid var(--md-outline-variant); }
.r { display: grid; grid-template-columns: 72px minmax(0, 0.7fr) minmax(0, 1.3fr); gap: 20px; align-items: center; padding: 20px 0; border-bottom: 1px solid var(--md-outline-variant); transition: padding 400ms var(--ease); }
.r:hover { padding-left: 14px; }
.r-ic { position: relative; display: grid; place-items: center; width: 64px; height: 64px; color: var(--md-on-secondary-container); }
.r-ic :deep(.shape) { position: absolute; inset: 0; }
.r-ic :deep(.ic) { position: relative; }
.r-t { font-size: clamp(21px, 2.3vw, 28px); }
.r-tag { vertical-align: 0.22em; margin-left: 4px; }
.r-d { color: var(--md-on-surface-variant); max-width: 56ch; }
@media (max-width: 720px) {
  .group-h { grid-template-columns: 1fr; }
  .group-h .lead { justify-self: start; }
  .r { grid-template-columns: 64px minmax(0, 1fr); gap: 4px 18px; align-items: start; }
  .r-ic { grid-row: 1 / 3; }
  .r-t { padding-top: 6px; }
  .r-d { grid-column: 2; }
}
</style>
