<script setup lang="ts">
import type { DemoCover } from '~/composables/useCover'

/** Statistiche: «La tua settimana», con le barre dei giorni che crescono e i più ascoltati. */
defineProps<{ cover: DemoCover }>()
const el = ref<HTMLElement | null>(null)
const seen = useInView(el)
// le barre crescono una volta sola
const grown = ref(false)
watch(seen, (v) => v && (grown.value = true))
const DAYS = [
  { d: 'L', m: 48 }, { d: 'M', m: 72 }, { d: 'M', m: 35 }, { d: 'G', m: 90 }, { d: 'V', m: 124 }, { d: 'S', m: 156 }, { d: 'D', m: 81 },
]
const max = Math.max(...DAYS.map((x) => x.m))
const total = DAYS.reduce((a, x) => a + x.m, 0)
</script>

<template>
  <section id="statistiche" ref="el" class="scene wrap" :class="{ 'scene--on': grown }">
    <div class="scene-text" data-reveal>
      <h2 class="display scene-h">I tuoi ascolti, contati davvero.</h2>
      <p class="lead">Ogni settimana una scheda con il tempo passato in musica, l’artista e il brano che hai ascoltato di più e il giorno con più musica. A fine anno c’è Deep Rewind, un riepilogo da sfogliare che suona mentre lo guardi, e durante l’anno i traguardi da raggiungere.</p>
      <p class="sub note">Un ascolto conta dopo 30 secondi. I tuoi ascolti restano sui tuoi dispositivi, se non scegli tu di condividerli.</p>
    </div>

    <div class="card" data-reveal style="--d: 120ms">
      <div class="card-h">
        <span class="display card-t">La tua settimana</span>
        <span class="card-tot"><b class="display">{{ Math.floor(total / 60) }} h {{ total % 60 }} min</b> di musica</span>
      </div>
      <div class="bars" aria-hidden="true">
        <div v-for="(x, i) in DAYS" :key="i" class="col" :style="{ '--h': x.m / max, '--i': i }">
          <span class="b" :class="{ 'b--top': x.m === max }" />
          <span class="d">{{ x.d }}</span>
        </div>
      </div>
      <div class="tops">
        <div class="top">
          <span class="top-av"><Shape :name="cover.shape" size="100%" color="var(--md-primary-container)" :spin="40" /></span>
          <div><span class="sub">Artista della settimana</span><b>{{ cover.artist }}</b></div>
        </div>
        <div class="top">
          <CoverArt :cover="cover" :size="48" :radius="14" />
          <div><span class="sub">Brano della settimana</span><b>{{ cover.title }}</b></div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.scene { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: clamp(32px, 6vw, 96px); align-items: center; padding-top: clamp(72px, 12vw, 160px); padding-bottom: clamp(24px, 4vw, 56px); }
.scene-h { font-size: clamp(40px, 5.4vw, 76px); }
.lead { margin-top: 22px; }
.note { margin-top: 18px; font-size: 15px; }
.card { padding: 28px; border-radius: 34px; background: var(--md-surface-container-low); box-shadow: 0 0 0 1px var(--md-outline-variant), 0 40px 80px -36px rgba(0, 0, 0, 0.7); }
.card-h { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 16px; }
.card-t { font-size: 28px; }
.card-tot { color: var(--md-on-surface-variant); font-size: 15px; }
.card-tot b { font-size: 22px; color: var(--md-primary); margin-right: 4px; }
.bars { display: grid; grid-template-columns: repeat(7, 1fr); gap: 10px; height: 200px; margin: 26px 0 22px; }
.col { display: grid; grid-template-rows: 1fr auto; justify-items: center; gap: 8px; }
.b { align-self: end; width: 100%; max-width: 44px; height: calc(var(--h) * 100%); border-radius: 14px; background: var(--md-secondary-container); transform: scaleY(0.04); transform-origin: bottom; transition: transform 1100ms var(--ease), background-color 600ms; transition-delay: calc(var(--i) * 80ms); }
.b--top { background: var(--md-primary); }
.scene--on .b { transform: none; }
.d { font-size: 13px; font-weight: 700; color: var(--md-on-surface-variant); }
.tops { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.top { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 22px; background: var(--md-surface-container-high); min-width: 0; }
.top div { display: grid; min-width: 0; }
.top b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.top .sub { font-size: 12px; }
.top-av { width: 48px; height: 48px; flex-shrink: 0; }
@media (max-width: 820px) { .scene { grid-template-columns: 1fr; } .tops { grid-template-columns: 1fr; } }
</style>
