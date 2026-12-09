<script setup lang="ts">
/**
 * Pila delle pagine.
 *
 * Perché non KeepAlive: KeepAlive, lasciando una pagina, ne stacca l'albero
 * dallo schermo e lo sposta in un contenitore fuori dalla pagina; tornandoci lo
 * riattacca. Sul motore Android di Lynx questi spostamenti di interi alberi
 * nativi (con dentro scroll-view, campi di testo, viste «appiattite») non sono
 * affidabili: la pagina nuova a volte non veniva più disegnata e restava lo
 * sfondo (Cerca → Libreria, Home al ritorno, «Personalizza Home"…). Le correzioni
 * precedenti (flatten, niente Transition, tema sulla radice) toccavano i sintomi.
 *
 * Qui ogni pagina visitata viene creata una volta dentro un suo contenitore e da
 * lì non si sposta più: cambiare pagina vuol dire solo mostrarne una e nascondere
 * l'altra (visibility). Nessun nodo cambia mai genitore, nessuna pagina viene
 * rimontata, e lo stato visibile finale non dipende mai da un'animazione: le
 * animazioni partono e finiscono sullo stile già impostato.
 */
import { computed, nextTick, ref, shallowRef } from 'vue-lynx'
import { useRouter, type RouteLocationNormalizedLoaded } from 'vue-router'

import { useUiStore } from '../stores/ui'
import { animateById } from '../utils/measure'
import PageSlot from './PageSlot.vue'

/** pagine tenute in memoria (come il vecchio KeepAlive :max="10") */
const MAX = 10

interface Entry {
  key: string
  /** id dell'elemento contenitore (unico, per le animazioni) */
  el: string
  route: RouteLocationNormalizedLoaded
  /** ultima volta in primo piano: per scartare la meno recente */
  used: number
}

const router = useRouter()
const ui = useUiStore()

let seq = 0
let clock = 0
const entries = shallowRef<Entry[]>([])
const activeKey = ref('')
/** pagina che sta uscendo: resta visibile (sotto le dita no) finché finisce l'animazione */
const leavingKey = ref('')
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

function motionFor(to: RouteLocationNormalizedLoaded, from: RouteLocationNormalizedLoaded): Motion {
  if (ui.reduceMotion || !from.matched.length) return 'none'
  const toTab = typeof to.meta.tab === 'string'
  const fromTab = typeof from.meta.tab === 'string'
  if (toTab && fromTab) return 'tab'
  if (toTab) {
    // dal dettaglio alla tab da cui eri partito: è un ritorno
    return trail.length >= 2 && trail[trail.length - 2] === to.fullPath ? 'back' : 'tab'
  }
  return trail.length >= 2 && trail[trail.length - 2] === to.fullPath ? 'back' : 'forward'
}

function remember(to: RouteLocationNormalizedLoaded, motion: Motion) {
  if (typeof to.meta.tab === 'string') trail.length = 0
  else if (motion === 'back') trail.pop()
  trail.push(to.fullPath)
  if (trail.length > 30) trail.splice(0, trail.length - 30)
}

function show(to: RouteLocationNormalizedLoaded, from: RouteLocationNormalizedLoaded | null) {
  const key = to.fullPath
  const motion = from ? motionFor(to, from) : 'none'
  if (from) remember(to, motion)
  const prevKey = activeKey.value
  if (prevKey === key) return

  let list = entries.value
  const found = list.find((e) => e.key === key)
  // già in pila: stesso contenitore (stesso el), mai ricreato né spostato
  if (found) list = list.map((e) => (e === found ? { ...e, route: to, used: ++clock } : e))
  else list = [...list, { key, el: `pg-${++seq}`, route: to, used: ++clock }]
  // troppe pagine: via la meno recente (mai quella che entra o che esce)
  while (list.length > MAX) {
    const victim = list
      .filter((e) => e.key !== key && e.key !== prevKey)
      .sort((a, b) => a.used - b.used)[0]
    if (!victim) break
    list = list.filter((e) => e !== victim)
  }
  entries.value = list

  // la pagina che esce: parte subito, poi sparisce dietro
  if (leaveTimer) clearTimeout(leaveTimer)
  const out = prevKey ? list.find((e) => e.key === prevKey) : undefined
  if (out && motion !== 'none') {
    const m = MOTION[motion]
    leavingKey.value = prevKey
    animateById(out.el, m.out, { duration: m.outMs, easing: EASE_OUT })
    leaveTimer = setTimeout(() => {
      leaveTimer = null
      leavingKey.value = ''
    }, m.outMs)
  } else {
    leavingKey.value = ''
  }
  activeKey.value = key

  // la pagina che entra: appena esiste sullo schermo (nuova o già in pila)
  if (motion !== 'none') {
    const m = MOTION[motion]
    const id = list.find((e) => e.key === key)!.el
    void nextTick(() => animateById(id, m.in, { duration: m.inMs, easing: EASE_IN }))
  }
}

router.afterEach((to, from, failure) => {
  if (failure) return
  show(to, from)
})
// prima pagina (la navigazione iniziale può essere già finita)
if (router.currentRoute.value.matched.length) show(router.currentRoute.value, null)

/** stile del contenitore: visibile solo la pagina in primo piano (e quella che esce, mentre esce) */
function slotStyle(e: Entry) {
  const visible = e.key === activeKey.value || e.key === leavingKey.value
  // la pagina che esce finisce trasparente: niente ritorno a piena opacità a fine animazione
  const leaving = e.key === leavingKey.value && e.key !== activeKey.value
  // niente variabili del tema qui: le pagine restano attaccate allo schermo ed
  // ereditano quelle della radice dell'app come tutto il resto
  return {
    visibility: (visible ? 'visible' : 'hidden') as 'visible' | 'hidden',
    opacity: leaving ? 0 : 1,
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
    <PageSlot :route="e.route" :active="e.key === activeKey" />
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
