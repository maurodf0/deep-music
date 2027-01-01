<script setup lang="ts">
import { applyRule, DEFAULT_RULE, ruleText, type PlaylistRule, type PlayStat, type RuleFrom, type RuleLength, type RuleWhen } from '@app/utils/rules'
import type { DemoCover } from '~/composables/useCover'

/**
 * Playlist con regole: una piccola libreria d'esempio filtrata con le stesse
 * funzioni dell'app. Le copertine che entrano nella regola si accendono.
 */
const el = ref<HTMLElement | null>(null)
const seen = useInView(el)

const DAY = 86_400_000
const NOW = Date.UTC(2027, 0, 1, 12)
const TINTS: [string, string][] = [['#5b57d6', '#1c1a5c'], ['#16a5a0', '#06403f'], ['#e69b12', '#5a2f05'], ['#e0457d', '#4d0a2a'], ['#5f9e3a', '#1c360c'], ['#d9542b', '#4a1406']]
const SHAPES: DemoCover['shape'][] = ['cookie9', 'flower', 'sun', 'clover', 'gem', 'cookie6', 'cookie4']
// [dove, giorni dall'ultimo ascolto, durata in secondi] · L = Mi piace, P = playlist, H = solo ascoltato
const LIB: [string, number, number][] = [
  ['L', 4, 172], ['LP', 120, 214], ['P', 12, 238], ['L', 200, 318], ['H', 2, 176], ['LP', 20, 201],
  ['P', 95, 341], ['L', 110, 165], ['L', 6, 305], ['H', 15, 222], ['LP', 140, 178], ['P', 3, 199],
  ['L', 28, 247], ['P', 180, 174], ['LP', 9, 322], ['H', 130, 233], ['L', 98, 209], ['P', 25, 168],
  ['H', 7, 312], ['L', 160, 226], ['P', 1, 251], ['LP', 101, 330], ['L', 17, 179], ['P', 220, 216],
]
const songs = LIB.map(([src, days, duration], i) => {
  const [seed, b] = TINTS[(i * 5 + Math.floor(i / 6)) % TINTS.length]
  const id = `t${i}`
  return {
    src, days,
    track: { id, title: id, artists: [], duration },
    cover: { id, title: '', artist: '', seed, b, shape: SHAPES[i % SHAPES.length], lyrics: [] } satisfies DemoCover,
  }
})
const data = {
  liked: songs.filter((s) => s.src.includes('L')).map((s) => s.track),
  playlists: songs.filter((s) => s.src.includes('P')).map((s) => s.track),
  plays: new Map<string, PlayStat>(songs.map((s) => [s.track.id, { n: 5, last: NOW - s.days * DAY, track: s.track }])),
  genres: {},
}

const rule = reactive<PlaylistRule>({ ...DEFAULT_RULE })
const inside = computed(() => new Set(applyRule(rule, data, NOW).map((t) => t.id)))
const phrase = computed(() => ruleText(rule).split(' · ')[0])

const GROUPS: { title: string; field: 'from' | 'when' | 'length'; options: { key: RuleFrom | RuleWhen | RuleLength; label: string }[] }[] = [
  { title: 'Da dove', field: 'from', options: [{ key: 'liked', label: 'Mi piace' }, { key: 'playlists', label: 'Le tue playlist' }, { key: 'all', label: 'Tutti' }] },
  { title: 'Quando li hai ascoltati', field: 'when', options: [{ key: 'any', label: 'Non importa' }, { key: 'q90', label: 'Non da 3 mesi' }, { key: 'r30', label: 'Ultimo mese' }] },
  { title: 'Durata', field: 'length', options: [{ key: 'any', label: 'Qualsiasi' }, { key: 'short', label: 'Fino a 3 min' }, { key: 'long', label: 'Oltre 5 min' }] },
]
/** giro d'esempio, finché non tocchi tu */
const TOUR: Partial<PlaylistRule>[] = [
  { from: 'liked', when: 'q90', length: 'any' },
  { from: 'playlists', when: 'r30', length: 'any' },
  { from: 'all', when: 'any', length: 'short' },
  { from: 'all', when: 'q90', length: 'long' },
]
let step = 0
let byHand = false
function set(field: 'from' | 'when' | 'length', key: string) {
  byHand = true
  Object.assign(rule, { [field]: key })
}
let timer: ReturnType<typeof setInterval> | null = null
const stop = () => {
  if (timer) clearInterval(timer)
  timer = null
}
watch(seen, (v) => {
  stop()
  if (!v || byHand || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  timer = setInterval(() => {
    if (byHand) return stop()
    Object.assign(rule, TOUR[++step % TOUR.length])
  }, 3200)
})
onBeforeUnmount(stop)
</script>

<template>
  <section id="regole" ref="el" class="scene wrap">
    <div class="stage" data-reveal>
      <div class="grid" aria-hidden="true">
        <span v-for="(s, i) in songs" :key="s.track.id" class="g" :class="{ 'g--on': inside.has(s.track.id) }" :style="{ '--i': (i % 6) + Math.floor(i / 6) }">
          <CoverArt :cover="s.cover" size="100%" radius="inherit" />
        </span>
      </div>
      <div class="sum">
        <b class="display sum-n">{{ inside.size }} {{ inside.size === 1 ? 'brano' : 'brani' }}</b>
        <span class="sub sum-t">{{ phrase }}</span>
      </div>
    </div>

    <div class="scene-text" data-reveal style="--d: 120ms">
      <h2 class="display scene-h">Playlist che si scrivono da sole.</h2>
      <p class="lead">Scegli le regole: la playlist si riempie e si aggiorna mentre ascolti. Prova qui, tocca una voce.</p>
    </div>

    <div class="rules" data-reveal style="--d: 180ms">
      <div v-for="g in GROUPS" :key="g.field" class="rg" role="group" :aria-label="g.title">
        <span class="rg-t">{{ g.title }}</span>
        <div class="rg-o">
          <button v-for="o in g.options" :key="o.key" class="opt" :class="{ 'opt--on': rule[g.field] === o.key }" :aria-pressed="rule[g.field] === o.key" @click="set(g.field, o.key)">{{ o.label }}</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.scene { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr); grid-template-areas: 'stage text' 'stage rules'; column-gap: clamp(32px, 6vw, 96px); align-items: center; padding-top: clamp(72px, 12vw, 160px); padding-bottom: clamp(24px, 4vw, 56px); }
.scene-h { font-size: clamp(40px, 5.4vw, 76px); }
.scene-text { grid-area: text; align-self: end; }
.rules { grid-area: rules; align-self: start; }
.stage { grid-area: stage; }
.lead { margin-top: 22px; }
.grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: clamp(6px, 1vw, 12px); }
.g { aspect-ratio: 1; border-radius: 50%; opacity: 0.16; transform: scale(0.56); transition: transform 700ms var(--ease), opacity 500ms var(--ease), border-radius 700ms var(--ease); transition-delay: calc(var(--i) * 26ms); }
.g--on { border-radius: 24%; opacity: 1; transform: none; }
.sum { display: grid; gap: 4px; margin-top: 24px; min-height: 84px; align-content: start; }
.sum-n { font-size: clamp(28px, 3vw, 40px); color: var(--md-primary); font-variant-numeric: tabular-nums; }
.rg { display: grid; gap: 10px; margin-top: 24px; }
.rg-t { font-weight: 700; font-size: 15px; }
.rg-o { display: flex; flex-wrap: wrap; gap: 8px; }
.opt { min-height: 44px; padding: 0 18px; border: 0; border-radius: 14px; background: transparent; box-shadow: inset 0 0 0 1.5px var(--md-outline-variant); font-weight: 600; font-size: 15px; cursor: pointer; transition: background-color 300ms, color 300ms, border-radius 300ms var(--ease); }
.opt:hover { background: var(--md-surface-container-high); }
.opt--on, .opt--on:hover { background: var(--md-primary); color: var(--md-on-primary); box-shadow: none; border-radius: 22px; }
@media (max-width: 820px) {
  .scene { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'text' 'stage' 'rules'; }
  .stage { margin-top: 32px; }
  .rules { margin-top: 0; }
  .opt { padding: 0 14px; }
}
</style>
