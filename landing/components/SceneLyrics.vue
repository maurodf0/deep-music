<script setup lang="ts">
import type { DemoCover } from '~/composables/useCover'

/** Testi sincronizzati: le righe si accendono a tempo, e due righe diventano una card da condividere. */
const props = defineProps<{ cover: DemoCover }>()
const el = ref<HTMLElement | null>(null)
const seen = useInView(el)
const line = ref(0)
let timer: ReturnType<typeof setInterval> | null = null
watch(seen, (v) => {
  if (timer) clearInterval(timer)
  timer = null
  if (v) timer = setInterval(() => (line.value = (line.value + 1) % props.cover.lyrics.length), 1900)
})
onBeforeUnmount(() => timer && clearInterval(timer))
const pair = computed(() => [props.cover.lyrics[line.value], props.cover.lyrics[(line.value + 1) % props.cover.lyrics.length]])
</script>

<template>
  <section id="testi" ref="el" class="scene wrap">
    <div class="scene-text" data-reveal>
      <h2 class="display scene-h">Canta ogni parola.</h2>
      <p class="lead">I testi scorrono a tempo con la musica e si possono tradurre in italiano. Tieni premuta una riga, condividi la card con la copertina e le parole che ami.</p>
      <ul class="facts">
        <li><AppIcon name="translate" :size="20" />Traduzione riga per riga</li>
        <li><AppIcon name="lyrics" :size="20" />Cerca un brano da una frase del testo</li>
        <li><AppIcon name="share" :size="20" />Card da condividere dai testi</li>
      </ul>
    </div>

    <div class="stage" data-reveal style="--d: 120ms">
      <div class="big" aria-hidden="true">
        <div v-for="(l, i) in cover.lyrics" :key="cover.id + i" class="big-l display" :class="{ 'big-l--on': i === line }">{{ l }}</div>
      </div>
      <div class="card" :style="{ '--tilt': `${line % 2 ? -3 : 2.4}deg` }">
        <CoverArt :cover="cover" size="100%" :radius="26" class="card-bg" />
        <div class="card-in">
          <p v-for="(p, i) in pair" :key="line + '-' + i" class="card-l display">{{ p }}</p>
          <div class="card-f">
            <span>{{ cover.title }} · {{ cover.artist }}</span>
            <AppIcon name="share" :size="18" />
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.scene { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: clamp(32px, 6vw, 96px); align-items: center; padding-top: clamp(72px, 12vw, 160px); padding-bottom: clamp(24px, 4vw, 56px); }
.scene-h { font-size: clamp(40px, 5.4vw, 76px); }
.lead { margin-top: 22px; }
.facts { list-style: none; margin: 30px 0 0; padding: 0; display: grid; gap: 14px; }
.facts li { display: flex; align-items: center; gap: 14px; font-weight: 600; color: var(--md-on-surface); }
.facts :deep(.ic) { color: var(--md-primary); }
.stage { position: relative; min-height: 460px; }
.big { padding: 8px 0 210px; }
.big-l { font-size: clamp(30px, 4.2vw, 58px); line-height: 1.04; margin: 0 0 10px; color: var(--md-on-surface); opacity: 0.22; transform-origin: left; transition: opacity 600ms var(--ease), transform 700ms var(--ease), color 600ms; }
.big-l--on { opacity: 1; transform: translateX(14px); color: var(--md-primary); }
.card { position: absolute; right: -2%; bottom: -4%; width: min(260px, 54%); aspect-ratio: 4 / 5; border-radius: 26px; transform: rotate(var(--tilt)); transition: transform 900ms var(--ease); box-shadow: 0 30px 60px -24px rgba(0, 0, 0, 0.7), 0 10px 24px -12px color-mix(in srgb, var(--md-primary-container) 60%, transparent); }
.card-bg { position: absolute; inset: 0; width: 100% !important; height: 100% !important; aspect-ratio: auto; }
.card-in { position: absolute; inset: 0; padding: 22px; display: flex; flex-direction: column; justify-content: flex-end; gap: 6px; color: #fff; background: linear-gradient(180deg, transparent 30%, rgba(0, 0, 0, 0.55)); border-radius: 26px; }
.card-l { font-size: 26px; line-height: 1.02; animation: card-in 700ms var(--ease) both; }
.card-f { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 10px; font-size: 12px; font-weight: 700; opacity: 0.85; }
@keyframes card-in { from { opacity: 0; transform: translateY(10px); } }
@media (max-width: 820px) {
  .scene { grid-template-columns: 1fr; }
  .stage { min-height: 0; padding-bottom: 150px; }
  .card { right: 0; bottom: 0; width: min(260px, 70%); }
}
</style>
