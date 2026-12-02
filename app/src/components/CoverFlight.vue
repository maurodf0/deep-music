<script setup lang="ts">
import { computed, nextTick, watch } from 'vue-lynx'

import { useUiStore } from '../stores/ui'
import { animateById, EASE_GLIDE, EASE_GLIDE_OUT } from '../utils/measure'

/**
 * Copertina che vola tra mini player e player. Sta sopra tutta l'app (anche
 * sopra la barra laterale del Mac): parte dal rettangolo misurato al tocco e
 * atterra su quello che la schermata di arrivo comunica a ui.landFlight.
 * Curva morbida, senza rimbalzo; la copertina si allarga davvero (niente
 * scala), così passa da tonda a quadrata senza deformarsi.
 */
const ui = useUiStore()

const OPEN_MS = 560
const CLOSE_MS = 460
const FADE_MS = 220

const f = computed(() => ui.flight)
const box = (r: { x: number; y: number; w: number; h: number; r: number }) => ({
  left: `${r.x}px`,
  top: `${r.y}px`,
  width: `${r.w}px`,
  height: `${r.h}px`,
  borderRadius: `${r.r}px`,
})
const start = computed(() => {
  const r = f.value?.from
  if (!r) return {}
  const fl = f.value
  return {
    ...box(r),
    // immagine come sfondo: segue l'allargamento del riquadro senza rifare il layout
    ...(fl?.art ? { backgroundImage: `url(${fl.art})`, backgroundSize: 'cover', backgroundPosition: 'center' } : {}),
  }
})

/**
 * Velo del player (sfumatura nel colore della pagina + ombra in cima): parte
 * invisibile in apertura e pieno in chiusura, poi segue il volo.
 */
const veilStyle = computed(() => {
  const fl = f.value
  if (!fl?.from || !fl.to || !fl.veil) return {}
  // Un solo livello con entrambe le sfumature come sfondo: i figli posizionati
  // non seguono l'allargamento animato, gli sfondi in percentuale sì.
  // Il velo in cima è alto 180px nel player: in percentuale dell'altezza finale.
  const k = Math.min(1, 180 / Math.max(1, fl.to.h))
  const scrim = SCRIM_STOPS.map(([a, at]) => `rgba(0, 0, 0, ${a}) ${Math.round(at * k)}%`).join(', ')
  return {
    ...box(fl.from),
    opacity: fl.dir === 'open' ? 0 : 1,
    backgroundImage: `linear-gradient(180deg, ${scrim}), ${fl.veil.backgroundImage}`,
  }
})
/** stesse tappe di topScrim() */
const SCRIM_STOPS: Array<[number, number]> = [
  [0.58, 0],
  [0.46, 34],
  [0.24, 62],
  [0.08, 84],
  [0, 100],
]

watch(
  () => f.value?.to,
  async (to) => {
    const fl = f.value
    if (!fl || !to) return
    await nextTick()
    const ms = fl.dir === 'open' ? OPEN_MS : CLOSE_MS
    const easing = fl.dir === 'open' ? EASE_GLIDE : EASE_GLIDE_OUT
    const ok = animateById('cover-flight', [box(fl.from), box(to)], { duration: ms, easing, fill: 'forwards' })
    if (fl.veil) {
      // Il velo è un livello a parte che fa lo stesso tragitto della copertina
      // (dentro la copertina non seguiva l'allargamento e compariva solo
      // all'atterraggio). In apertura si accende mentre la copertina cresce.
      const [a, b] = fl.dir === 'open' ? [0, 1] : [1, 0]
      animateById(
        'cover-flight-veil',
        [
          { ...box(fl.from), opacity: a },
          { ...box(to), opacity: b },
        ],
        { duration: ms, easing, fill: 'forwards' },
      )
    }
    if (!ok) return ui.endFlight(fl.id)
    setTimeout(() => {
      // atterrata: sotto c'è già la copertina vera, quella in volo si dissolve
      ui.landedFlight(fl.id)
      const fade = { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' }
      animateById('cover-flight', [{ ...box(to), opacity: 1 }, { ...box(to), opacity: 0 }], fade)
      if (fl.veil) animateById('cover-flight-veil', [{ ...box(to), opacity: fl.dir === 'open' ? 1 : 0 }, { ...box(to), opacity: 0 }], fade)
      setTimeout(() => ui.endFlight(fl.id), FADE_MS)
    }, ms)
  },
)
</script>

<template>
  <view v-if="f && f.to" id="cover-flight" class="cf" :style="start" />
  <view v-if="f && f.to && f.veil" id="cover-flight-veil" class="cf-veil" :style="veilStyle" />
</template>

<style>
.cf {
  position: absolute;
  z-index: 200;
  overflow: hidden;
  background-color: var(--surface-3);
}
.cf-veil {
  position: absolute;
  z-index: 201;
  overflow: hidden;
}
</style>
