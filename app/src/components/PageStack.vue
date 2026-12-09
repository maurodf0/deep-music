<script setup lang="ts">
/**
 * Pila delle pagine.
 *
 * Il problema: su Android una pagina appena creata a volte non viene disegnata
 * (resta lo sfondo, con tab bar e mini player al loro posto). Dai video:
 *  - Libreria creata la prima volta venendo da Cerca → vuota; la STESSA pagina,
 *    nascosta e poi mostrata di nuovo, compare perfetta;
 *  - «Personalizza Home» creata la prima volta → vuota;
 *  - prima (0.24.6, con KeepAlive) anche le pagine riattaccate dopo essere state
 *    staccate dallo schermo.
 * Il percorso che funziona sempre è: pagina già costruita, nascosta → visibile.
 *
 * Quindi qui:
 *  1. ogni pagina visitata viene creata una volta nel suo contenitore e da lì non
 *     si sposta più (niente KeepAlive che stacca e riattacca interi alberi);
 *  2. una pagina NUOVA nasce nascosta; solo quando il motore ha applicato tutta
 *     la sua costruzione (nextTick = conferma dal thread principale) e sono
 *     passati un paio di frame, viene mostrata. Nel frattempo resta a schermo la
 *     pagina di prima: non si vede mai il vuoto;
 *  3. lo stato visibile finale non dipende mai da un'animazione: le animazioni
 *     partono e finiscono sullo stile già impostato, e vengono comunque annullate
 *     poco dopo la loro fine (se il motore ne lasciasse una ferma a metà).
 *
 * Tutti i passaggi finiscono nel registro di diagnostica (services/diag).
 */
import { computed, nextTick, ref, shallowRef } from 'vue-lynx'
import { useRouter, type RouteLocationNormalizedLoaded } from 'vue-router'

import { diag, rectOf } from '../services/diag'
import { useUiStore } from '../stores/ui'
import PageSlot from './PageSlot.vue'

/** pagine tenute in memoria (come il vecchio KeepAlive :max="10") */
const MAX = 10
/** frame di margine tra «costruita» e «mostrata» */
const SETTLE_MS = 34

interface Entry {
  key: string
  /** id dell'elemento contenitore (unico, per le animazioni e le misure) */
  el: string
  route: RouteLocationNormalizedLoaded
  /** ultima volta in primo piano: per scartare la meno recente */
  used: number
  /** costruita dal motore e già mostrata almeno una volta */
  ready: boolean
}

const router = useRouter()
const ui = useUiStore()

let seq = 0
let clock = 0
/** cambia a ogni navigazione: le attese di una navigazione superata si fermano */
let nav = 0
const entries = shallowRef<Entry[]>([])
/** pagina di destinazione (riceve i tocchi subito) */
const activeKey = ref('')
/** pagina che lascia il posto: resta visibile finché la nuova non è pronta e ha finito di entrare */
const leavingKey = ref('')
/** la pagina che esce ha iniziato a sparire (finisce trasparente) */
const leavingFaded = ref(false)
let leaveTimer: ReturnType<typeof setTimeout> | null = null
/** percorso a ritroso: per capire se si torna indietro o si va avanti */
const trail: string[] = []

type Motion = 'tab' | 'forward' | 'back' | 'none'

/* Movimento: morbido, senza rimbalzi, curve «enfatizzate» di Material 3. */
const EASE_IN = 'cubic-bezier(0.05, 0.7, 0.1, 1)' // decelerazione lunga: arriva e si posa
const EASE_OUT = 'cubic-bezier(0.3, 0, 0.8, 0.15)' // accelera via, senza strappi
const MOTION: Record<Exclude<Motion, 'none'>, {
  in: Array<Record<string, string | number>>
  out: Array<Record<string, string | number>>
  inMs: number
  outMs: number
}> = {
  // cambio tab: dissolvenza incrociata, la nuova affiora appena da dietro
  tab: {
    in: [{ opacity: 0, transform: 'scale(0.985)' }, { opacity: 1, transform: 'scale(1)' }],
    out: [{ opacity: 1 }, { opacity: 0 }],
    inMs: 360,
    outMs: 160,
  },
  // dentro una pagina (album, artista, impostazioni): la nuova scivola da destra
  forward: {
    in: [{ opacity: 0, transform: 'translateX(32px)' }, { opacity: 1, transform: 'translateX(0px)' }],
    out: [{ opacity: 1, transform: 'translateX(0px)' }, { opacity: 0, transform: 'translateX(-24px)' }],
    inMs: 380,
    outMs: 200,
  },
  // indietro: il percorso inverso
  back: {
    in: [{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'translateX(0px)' }],
    out: [{ opacity: 1, transform: 'translateX(0px)' }, { opacity: 0, transform: 'translateX(32px)' }],
    inMs: 340,
    outMs: 180,
  },
}

/** Anima il contenitore e annulla comunque l'animazione poco dopo la sua fine. */
function animate(id: string, frames: Array<Record<string, string | number>>, ms: number, easing: string) {
  try {
    const el = lynx.getElementById(id) as unknown as { animate?: (k: unknown, o: unknown) => { cancel?: () => void } | undefined } | null
    const anim = el?.animate?.(frames, { duration: ms, easing })
    setTimeout(() => {
      try {
        anim?.cancel?.()
      } catch {
        /* già finita */
      }
    }, ms + 120)
  } catch {
    /* runtime senza animate: si cambia pagina e basta */
  }
}

function motionFor(to: RouteLocationNormalizedLoaded, from: RouteLocationNormalizedLoaded): Motion {
  if (ui.reduceMotion || !from.matched.length) return 'none'
  const toTab = typeof to.meta.tab === 'string'
  const fromTab = typeof from.meta.tab === 'string'
  if (toTab && fromTab) return 'tab'
  const isBack = trail.length >= 2 && trail[trail.length - 2] === to.fullPath
  if (toTab) return isBack ? 'back' : 'tab'
  return isBack ? 'back' : 'forward'
}

function remember(to: RouteLocationNormalizedLoaded, motion: Motion) {
  if (typeof to.meta.tab === 'string') trail.length = 0
  else if (motion === 'back') trail.pop()
  trail.push(to.fullPath)
  if (trail.length > 30) trail.splice(0, trail.length - 30)
}

function setEntry(key: string, patch: Partial<Entry>) {
  entries.value = entries.value.map((e) => (e.key === key ? { ...e, ...patch } : e))
}

function show(to: RouteLocationNormalizedLoaded, from: RouteLocationNormalizedLoaded | null) {
  const key = to.fullPath
  const motion = from ? motionFor(to, from) : 'none'
  if (from) remember(to, motion)
  const prevKey = activeKey.value
  if (prevKey === key) return
  const my = ++nav
  const t0 = Date.now()

  let list = entries.value
  const found = list.find((e) => e.key === key)
  // già in pila: stesso contenitore (stesso el), mai ricreato né spostato
  if (found) list = list.map((e) => (e === found ? { ...e, route: to, used: ++clock } : e))
  else list = [...list, { key, el: `pg-${++seq}`, route: to, used: ++clock, ready: false }]
  // troppe pagine: via la meno recente (mai quella che entra o quella a schermo)
  const onScreen = leavingKey.value
  while (list.length > MAX) {
    const victim = list
      .filter((e) => e.key !== key && e.key !== prevKey && e.key !== onScreen)
      .sort((a, b) => a.used - b.used)[0]
    if (!victim) break
    list = list.filter((e) => e !== victim)
  }
  entries.value = list
  const entry = list.find((e) => e.key === key)!
  diag(`nav ${from?.fullPath ?? '∅'} → ${key} (${found ? 'in pila' : 'nuova'} ${entry.el}, ${motion})`)

  // la pagina a schermo resta lì (senza tocchi) finché la nuova non è pronta
  if (leaveTimer) clearTimeout(leaveTimer)
  leaveTimer = null
  // (se quella di prima non era ancora comparsa, a schermo c'è ancora la precedente: resta lei)
  if (list.find((e) => e.key === prevKey)?.ready) leavingKey.value = prevKey
  if (leavingKey.value === key) leavingKey.value = ''
  leavingFaded.value = false
  activeKey.value = key

  const reveal = () => {
    if (my !== nav) return
    if (!entry.ready) setEntry(key, { ready: true })
    diag(`mostro ${key} dopo ${Date.now() - t0}ms`)
    const outKey = leavingKey.value
    const out = outKey ? entries.value.find((e) => e.key === outKey) : undefined
    if (motion !== 'none') {
      const m = MOTION[motion]
      if (out) {
        animate(out.el, m.out, m.outMs, EASE_OUT)
        leavingFaded.value = true
        leaveTimer = setTimeout(() => {
          leaveTimer = null
          if (my === nav) leavingKey.value = ''
        }, m.outMs)
      }
      // l'entrata parte quando la pagina è di nuovo visibile sullo schermo
      void nextTick(() => my === nav && animate(entry.el, m.in, m.inMs, EASE_IN))
    } else {
      leavingKey.value = ''
    }
    // registro: la pagina ha davvero delle misure?
    setTimeout(() => void rectOf(`${entry.el}-in`).then((r) => diag(`${key} misure ${r}`)), 500)
  }

  if (found?.ready) {
    reveal()
  } else {
    // nuova: si mostra quando il thread principale ha applicato la costruzione
    void nextTick(() => {
      diag(`${key} costruita in ${Date.now() - t0}ms`)
      setTimeout(reveal, SETTLE_MS)
    })
  }
}

router.afterEach((to, from, failure) => {
  if (failure) return
  show(to, from)
})
// prima pagina (la navigazione iniziale può essere già finita)
if (router.currentRoute.value.matched.length) show(router.currentRoute.value, null)

/** stile del contenitore: visibile la pagina pronta in primo piano, e quella che lascia il posto */
function slotStyle(e: Entry) {
  const front = e.key === activeKey.value && e.ready
  const leaving = e.key === leavingKey.value && e.key !== activeKey.value
  const shown = front || leaving
  return {
    visibility: (shown ? 'visible' : 'hidden') as 'visible' | 'hidden',
    // su Android gli elementi con z-index (es. la freccia «indietro») vengono
    // disegnati fuori dal loro contenitore e restano visibili anche se la pagina
    // è nascosta: fuori dal disegno del tutto
    ...(shown ? {} : { display: 'none' as const }),
    // la pagina che esce finisce trasparente: niente ritorno a piena opacità a fine animazione
    opacity: leaving && leavingFaded.value ? 0 : 1,
  }
}
const ordered = computed(() => entries.value)
</script>

<template>
  <!-- un contenitore vero (non appiattito) per pagina, creato una volta e mai spostato -->
  <view
    v-for="e in ordered"
    :id="e.el"
    :key="e.key"
    class="page-slot"
    :flatten="false"
    :style="slotStyle(e)"
    :user-interaction-enabled="e.key === activeKey"
  >
    <view :id="`${e.el}-in`" class="page-slot" :flatten="false">
      <PageSlot :route="e.route" :active="e.key === activeKey" />
    </view>
  </view>
</template>

<style>
.page-slot {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
}
</style>
