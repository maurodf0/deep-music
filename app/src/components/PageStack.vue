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
import { computed, nextTick, nodeOps, ref, shallowRef } from 'vue-lynx'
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
/**
 * pagina che sta entrando: diventa visibile già trasparente (stesso aggiornamento),
 * così non c'è mai il fotogramma «piena» prima che l'animazione parta
 */
const enteringKey = ref('')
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
  // cambio tab: la vecchia si allontana appena e sfuma, la nuova si accende;
  // il movimento vero lo fanno i blocchi della pagina, uno dopo l'altro (stagger)
  tab: {
    in: [{ opacity: 0 }, { opacity: 1 }],
    out: [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.97)' }],
    inMs: 180,
    outMs: 120,
  },
  // dentro una pagina (album, artista, impostazioni): la nuova arriva da destra,
  // quella sotto arretra un po' e si scurisce, come una carta posata sopra
  forward: {
    in: [{ opacity: 0, transform: 'translateX(56px)' }, { opacity: 1, transform: 'translateX(0px)' }],
    out: [{ opacity: 1, transform: 'translateX(0px) scale(1)' }, { opacity: 0, transform: 'translateX(-28px) scale(0.96)' }],
    inMs: 300,
    outMs: 200,
  },
  // indietro: la carta se ne va a destra e quella sotto torna avanti
  back: {
    in: [{ opacity: 0, transform: 'translateX(-28px) scale(0.96)' }, { opacity: 1, transform: 'translateX(0px) scale(1)' }],
    out: [{ opacity: 1, transform: 'translateX(0px)' }, { opacity: 0, transform: 'translateX(56px)' }],
    inMs: 280,
    outMs: 180,
  },
}

/* Stagger: i primi blocchi della pagina salgono e si accendono uno dopo l'altro. */
const STAGGER_MAX = 6
const STAGGER_STEP = 24
const STAGGER_MS = 280
let stgSeq = 0

type Shadow = { type: string; id: number; _id?: string; firstChild: Shadow | null; next: Shadow | null }

/** primi blocchi del contenuto scorrevole della pagina (o i figli della radice, se non scorre) */
function staggerTargets(rootId: string): Shadow[] {
  const root = nodeOps.querySelector?.(`#${rootId}`) as unknown as Shadow | null
  if (!root) return []
  const isEl = (n: Shadow) => n.type !== '#comment' && n.type !== '#text' && n.type !== '#tpl-hole'
  const kids = (n: Shadow) => {
    const out: Shadow[] = []
    for (let c = n.firstChild; c; c = c.next) if (isEl(c)) out.push(c)
    return out
  }
  // la prima scroll-view verticale entro pochi livelli: i suoi blocchi sono la pagina
  const queue: Array<{ n: Shadow; d: number }> = [{ n: root, d: 0 }]
  while (queue.length) {
    const { n, d } = queue.shift()!
    if (n.type === 'scroll-view') {
      let content = kids(n)
      // contenuto avvolto in un'unica view: si scende di un livello
      if (content.length === 1) content = kids(content[0])
      if (content.length >= 2) return content.slice(0, STAGGER_MAX)
    }
    if (d < 5) for (const c of kids(n)) queue.push({ n: c, d: d + 1 })
  }
  return []
}

function stagger(rootId: string, my: number) {
  const targets = staggerTargets(rootId)
  if (!targets.length) return
  const ids = targets.map((t) => {
    if (!t._id) nodeOps.patchProp(t as never, 'id', undefined, `stg-${++stgSeq}`)
    return (t as { _id?: string })._id!
  })
  // gli id appena dati devono arrivare al thread principale prima di animare
  void nextTick(() => {
    if (my !== nav) return
    ids.forEach((id, i) =>
      animate(id, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'translateY(0px)' }], STAGGER_MS, EASE_IN, i * STAGGER_STEP),
    )
  })
}

/**
 * Anima un elemento e annulla comunque l'animazione poco dopo la sua fine: se il
 * motore ne lasciasse una ferma, l'elemento torna comunque al suo stile (visibile).
 * fill «backwards»: durante il ritardo dello stagger il blocco resta già nascosto.
 */
function animate(id: string, frames: Array<Record<string, string | number>>, ms: number, easing: string, delay = 0) {
  try {
    const el = lynx.getElementById(id) as unknown as { animate?: (k: unknown, o: unknown) => { cancel?: () => void } | undefined } | null
    const anim = el?.animate?.(frames, delay ? { duration: ms, easing, delay, fill: 'backwards' } : { duration: ms, easing })
    setTimeout(() => {
      try {
        anim?.cancel?.()
      } catch {
        /* già finita */
      }
    }, delay + ms + 150)
  } catch {
    /* runtime senza animate: si cambia pagina e basta */
  }
}

function motionFor(to: RouteLocationNormalizedLoaded, from: RouteLocationNormalizedLoaded): Motion {
  if (ui.reduceMotion || !from.matched.length) return 'none'
  // la copertina che si allarga fa già da transizione: la pagina compare ferma sotto
  if (ui.flight?.plain && !ui.flight.to) return 'none'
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
      // la pagina compare già trasparente; l'entrata parte quando è sullo schermo.
      // Lo stile torna pieno a metà animazione (l'animazione ha la precedenza
      // finché gira): alla fine non c'è nessun salto, e se l'animazione non
      // partisse la pagina diventa comunque visibile.
      enteringKey.value = key
      void nextTick(() => {
        if (my !== nav) return
        animate(entry.el, m.in, m.inMs, EASE_IN)
        setTimeout(() => {
          if (enteringKey.value === key) enteringKey.value = ''
        }, Math.round(m.inMs * 0.6))
      })
      stagger(`${entry.el}-in`, my)
    } else {
      enteringKey.value = ''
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

/**
 * Le tab si costruiscono in disparte poco dopo l'avvio, una alla volta: il primo
 * tocco su Cerca, Libreria o Statistiche mostra una pagina già pronta. Nascoste
 * come ogni altra pagina della pila; se intanto si naviga, si aspetta.
 */
const WARM_TABS = ['/library', '/search', '/stats']
const WARM_FIRST_MS = 2500
const WARM_STEP_MS = 700
function warmTabs(left: string[], wait: number) {
  if (!left.length) return
  setTimeout(() => {
    const [path, ...rest] = left
    if (leavingKey.value || enteringKey.value) return warmTabs(left, WARM_STEP_MS)
    if (!entries.value.some((e) => e.key === path)) {
      const t0 = Date.now()
      const route = router.resolve(path) as unknown as RouteLocationNormalizedLoaded
      entries.value = [...entries.value, { key: path, el: `pg-${++seq}`, route, used: 0, ready: false }]
      void nextTick(() => {
        diag(`${path} preparata in ${Date.now() - t0}ms`)
        setTimeout(() => {
          // se nel frattempo è stata aperta, ci pensa show()
          if (activeKey.value !== path) setEntry(path, { ready: true })
        }, SETTLE_MS)
      })
    }
    warmTabs(rest, WARM_STEP_MS)
  }, wait)
}
warmTabs(WARM_TABS, WARM_FIRST_MS)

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
    opacity: (leaving && leavingFaded.value) || (front && e.key === enteringKey.value) ? 0 : 1,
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
