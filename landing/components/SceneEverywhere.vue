<script setup lang="ts">
import type { IconName } from '@app/components/icons'
import type { ShapeName } from '@app/utils/shapes'

/** Il resto, in una lista asciutta di righe (non una griglia di card). */
const items: { icon: IconName; shape: ShapeName; t: string; d: string }[] = [
  { icon: 'cast', shape: 'cookie9', t: 'Chromecast', d: 'Trasmetti sulla TV o sulle casse: il telefono resta libero.' },
  { icon: 'phone', shape: 'clover', t: 'Android Auto', d: 'Controlli grandi in auto, copertina e testi sul display.' },
  { icon: 'downloaded', shape: 'flower', t: 'Ascolto senza rete', d: 'Scarichi quello che vuoi: parte anche in aereo o in galleria.' },
  { icon: 'devices', shape: 'sun', t: 'Tutti i tuoi dispositivi', d: 'Preferiti e playlist si sincronizzano e riprendi da dove avevi lasciato.' },
  { icon: 'radio', shape: 'gem', t: 'Podcast', d: 'Velocità, salto dei silenzi, segnalibri e iscrizioni.' },
  { icon: 'volume', shape: 'cookie6', t: 'Volume uniforme', d: 'Niente più brani troppo forti dopo uno piano.' },
  { icon: 'eq', shape: 'cookie12', t: 'Equalizzatore', d: 'Bassi e alti a tuo gusto, con preset pronti.' },
  { icon: 'stats', shape: 'cookie4', t: 'Statistiche vere', d: 'La tua settimana, gli artisti che ascolti di più e i traguardi.' },
]
</script>

<template>
  <section id="ovunque" class="scene wrap">
    <h2 class="display scene-h" data-reveal>E poi, tutto il resto.</h2>
    <ul class="rows">
      <li v-for="(it, i) in items" :key="it.t" class="r" data-reveal :style="{ '--d': `${(i % 4) * 70}ms` }">
        <span class="r-ic"><Shape :name="it.shape" size="100%" color="var(--md-secondary-container)" :spin="50 + i * 7" :reverse="i % 2 === 1" /><AppIcon :name="it.icon" :size="26" /></span>
        <span class="r-t display">{{ it.t }}</span>
        <span class="r-d">{{ it.d }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.scene { padding-top: clamp(72px, 12vw, 160px); padding-bottom: clamp(24px, 4vw, 56px); }
.scene-h { font-size: clamp(40px, 5.4vw, 76px); max-width: 14ch; }
.rows { list-style: none; margin: clamp(32px, 5vw, 64px) 0 0; padding: 0; border-top: 1px solid var(--md-outline-variant); }
.r { display: grid; grid-template-columns: 72px minmax(0, 0.7fr) minmax(0, 1.3fr); gap: 20px; align-items: center; padding: 22px 0; border-bottom: 1px solid var(--md-outline-variant); transition: padding 400ms var(--ease); }
.r:hover { padding-left: 14px; }
.r-ic { position: relative; display: grid; place-items: center; width: 64px; height: 64px; color: var(--md-on-secondary-container); }
.r-ic :deep(.shape) { position: absolute; inset: 0; }
.r-ic :deep(.ic) { position: relative; }
.r-t { font-size: clamp(22px, 2.4vw, 30px); }
.r-d { color: var(--md-on-surface-variant); max-width: 52ch; }
@media (max-width: 720px) { .r { grid-template-columns: 64px 1fr; } .r-d { grid-column: 2; } }
</style>
