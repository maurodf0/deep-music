<script setup lang="ts">
import { releases, giorno } from '~/utils/changelog'

const all = releases()
const showAll = ref(false)
const list = computed(() => (showAll.value ? all : all.slice(0, 6)))
useReveal()
useHead({ title: 'Novità · Deep Music' })
</script>

<template>
  <div>
    <PageHead title="Novità." lead="Ogni versione, in parole semplici. Sono le stesse note che compaiono nell’app quando arriva un aggiornamento." />

    <ol class="tl wrap">
      <li v-for="(r, i) in list" :key="r.version" class="rel" :data-reveal="i > 0 ? '' : undefined">
        <div class="rel-h">
          <span class="rel-dot"><Shape :name="i === 0 ? 'cookie9' : 'circle'" size="100%" color="var(--md-primary)" :spin="i === 0 ? 30 : 0" /></span>
          <h2 class="display rel-v">{{ r.version }}</h2>
          <span v-if="i === 0" class="rel-new">Ultima</span>
          <time class="sub rel-d" :datetime="r.date">{{ giorno(r.date) }}</time>
        </div>
        <ul class="rel-l">
          <li v-for="(it, j) in r.items" :key="j"><b v-if="it.lead">{{ it.lead }}. </b>{{ it.rest }}</li>
        </ul>
      </li>
    </ol>
    <div v-if="!showAll && all.length > 6" class="wrap more">
      <button class="btn btn--tonal" @click="showAll = true">Mostra le versioni precedenti ({{ all.length - 6 }})</button>
    </div>
    <DownloadBand title="Prendi l’ultima versione." />
  </div>
</template>

<style scoped>
.tl { list-style: none; margin: clamp(40px, 6vw, 80px) auto 0; display: grid; gap: clamp(40px, 5vw, 64px); }
.rel { position: relative; display: grid; grid-template-columns: minmax(0, 0.35fr) minmax(0, 1fr); gap: 16px 48px; padding-top: 28px; border-top: 1px solid var(--md-outline-variant); }
.rel-h { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; align-content: start; }
.rel-dot { width: 22px; height: 22px; }
.rel-v { font-size: clamp(32px, 3.6vw, 48px); }
.rel-new { padding: 4px 12px; border-radius: 12px; font-size: 13px; font-weight: 700; background: var(--md-primary); color: var(--md-on-primary); }
.rel-d { flex-basis: 100%; font-size: 15px; }
.rel-l { margin: 0; padding-left: 20px; display: grid; gap: 14px; max-width: 70ch; }
.rel-l li::marker { color: var(--md-primary); }
.rel-l b { color: var(--md-on-surface); }
.rel-l li { color: var(--md-on-surface-variant); }
.more { margin-top: 40px; }
@media (max-width: 820px) { .rel { grid-template-columns: 1fr; } }
</style>
