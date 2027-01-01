<script setup lang="ts">
import { COVERS, type DemoCover } from '~/composables/useCover'
import { QR_PATH, QR_SIZE } from '~/utils/qr'

/**
 * Serata con gli amici: gli invitati propongono, chi organizza approva.
 * La demo va da sola, ma i pulsanti funzionano: se li tocchi aspetta te.
 */
interface Proposal { id: number; cover: DemoCover; who: string }
const el = ref<HTMLElement | null>(null)
const seen = useInView(el)

const extra = (id: string, title: string, artist: string, seed: string, b: string, shape: DemoCover['shape']): DemoCover => ({ id, title, artist, seed, b, shape, lyrics: [] })
const POOL: { cover: DemoCover; who: string }[] = [
  { cover: COVERS[1], who: 'Sara' },
  { cover: COVERS[2], who: 'Luca' },
  { cover: extra('tetto', 'Sabato sul tetto', 'I Lampioni', '#d9542b', '#4a1406', 'gem'), who: 'Giulia' },
  { cover: COVERS[3], who: 'Marco' },
  { cover: extra('giradischi', 'Giradischi', 'Tea Moretti', '#5f9e3a', '#1c360c', 'cookie6'), who: 'Sara' },
  { cover: COVERS[0], who: 'Giulia' },
]
let n = 0
const make = (): Proposal => ({ id: n, ...POOL[n++ % POOL.length] })
const queue = ref<Proposal[]>([make(), make()])
const asks = ref<Proposal[]>([make(), make()])
let touched = 0

function answer(id: number, ok: boolean, byHand = true) {
  const p = asks.value.find((x) => x.id === id)
  if (!p) return
  if (byHand) touched = Date.now() + 9000
  asks.value = asks.value.filter((x) => x.id !== id)
  // in coda restano i più recenti, per non allungare il foglio
  if (ok) queue.value = [...queue.value, p].slice(-2)
  if (!asks.value.length) asks.value = [make()]
}

let timer: ReturnType<typeof setInterval> | null = null
const stop = () => {
  if (timer) clearInterval(timer)
  timer = null
}
watch(seen, (v) => {
  stop()
  if (!v || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  timer = setInterval(() => {
    if (document.hidden || Date.now() < touched) return
    if (asks.value.length > 1) answer(asks.value[0].id, true, false)
    else asks.value = [...asks.value, make()]
  }, 2400)
})
onBeforeUnmount(stop)
</script>

<template>
  <section id="serata" ref="el" class="scene wrap">
    <div class="scene-text" data-reveal>
      <h2 class="display scene-h">Alla festa la musica la scelgono tutti.</h2>
      <p class="lead">Mostri un QR, gli amici lo inquadrano e propongono un brano dal loro telefono. Tu lo approvi con un tocco e va in coda.</p>
      <ul class="facts">
        <li><AppIcon name="phone" :size="20" />Chi propone non deve installare niente</li>
        <li><AppIcon name="check" :size="20" />Non parte nulla senza il tuo sì</li>
        <li><AppIcon name="together" :size="20" />Si apre dal player, in «Ascolta insieme»</li>
      </ul>
      <p class="sub note"><span class="tag">Beta</span>È in prova: qualcosa può ancora non andare.</p>
    </div>

    <div class="stage" data-reveal style="--d: 120ms">
      <figure class="qr">
        <svg :viewBox="`0 0 ${QR_SIZE} ${QR_SIZE}`" role="img" aria-label="Codice QR che porta alla pagina per scaricare Deep" shape-rendering="crispEdges"><path :d="QR_PATH" fill="currentColor" /></svg>
        <figcaption>Questo funziona davvero: inquadralo e scarichi Deep.</figcaption>
      </figure>

      <div class="sheet">
        <h3 class="display sheet-t">Richieste</h3>
        <TransitionGroup name="rq" tag="ul" class="list list--asks">
          <li v-for="p in asks" :key="p.id" class="it">
            <CoverArt :cover="p.cover" :size="46" :radius="12" />
            <div class="it-t"><b>{{ p.cover.title }}</b><span>{{ p.cover.artist }} · {{ p.who }}</span></div>
            <button class="ok" :aria-label="`Aggiungi alla coda ${p.cover.title}`" @click="answer(p.id, true)"><AppIcon name="plus" :size="20" /></button>
            <button class="no" :aria-label="`Rifiuta ${p.cover.title}`" @click="answer(p.id, false)"><AppIcon name="close" :size="20" /></button>
          </li>
        </TransitionGroup>
        <h3 class="display sheet-t">In coda</h3>
        <TransitionGroup name="rq" tag="ul" class="list list--queue">
          <li v-for="p in queue" :key="p.id" class="it">
            <CoverArt :cover="p.cover" :size="46" :radius="12" />
            <div class="it-t"><b>{{ p.cover.title }}</b><span>{{ p.cover.artist }} · {{ p.who }}</span></div>
          </li>
        </TransitionGroup>
      </div>
    </div>
  </section>
</template>

<style scoped>
.scene { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: clamp(32px, 6vw, 96px); align-items: center; padding-top: clamp(72px, 12vw, 160px); padding-bottom: clamp(24px, 4vw, 56px); }
.scene-h { font-size: clamp(40px, 5.4vw, 76px); }
.lead { margin-top: 22px; }
.facts { list-style: none; margin: 30px 0 0; padding: 0; display: grid; gap: 14px; }
.facts li { display: flex; align-items: center; gap: 14px; font-weight: 600; }
.facts :deep(.ic) { color: var(--md-primary); }
.note { display: flex; align-items: center; gap: 12px; margin-top: 26px; font-size: 15px; }
/* QR e foglio si toccano appena: il codice resta sempre tutto visibile, così si può inquadrare */
.stage { display: grid; grid-template-columns: minmax(0, 0.84fr) minmax(0, 1fr); gap: 10px; align-items: start; }
.qr { margin: 0; padding: 22px 22px 18px; border-radius: 34px; background: var(--md-on-surface); color: var(--md-surface); transform: rotate(-4deg); box-shadow: 0 30px 60px -28px rgba(0, 0, 0, 0.7); }
.qr svg { display: block; width: 100%; height: auto; }
.qr figcaption { margin-top: 14px; font-size: 14px; line-height: 1.35; font-weight: 700; }
.sheet { position: relative; margin-top: 96px; padding: 22px 18px 18px; border-radius: 34px; background: var(--md-surface-container-low); box-shadow: 0 0 0 1px var(--md-outline-variant), 0 40px 80px -36px rgba(0, 0, 0, 0.8); }
.sheet-t { font-size: 22px; }
.list { position: relative; list-style: none; margin: 10px 0 0; padding: 0; height: 132px; overflow: hidden; }
.list--asks { margin-bottom: 18px; }
.it { display: flex; align-items: center; gap: 10px; width: 100%; height: 66px; }
.it-t { display: grid; flex: 1; min-width: 0; }
.it-t b, .it-t span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.it-t b { font-weight: 700; font-size: 15px; line-height: 1.35; }
.it-t span { font-size: 13px; color: var(--md-on-surface-variant); }
.ok, .no { display: grid; place-items: center; flex-shrink: 0; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 22px; cursor: pointer; transition: border-radius 260ms var(--ease), transform 260ms var(--ease), background-color 300ms; }
.ok { background: var(--md-primary); color: var(--md-on-primary); }
.no { background: var(--md-surface-container-highest); color: var(--md-on-surface); }
.ok:hover, .no:hover { border-radius: 14px; }
.ok:active, .no:active { transform: scale(0.92); }
.rq-enter-active, .rq-leave-active, .rq-move { transition: transform 620ms var(--ease), opacity 420ms var(--ease); }
.rq-leave-active { position: absolute; }
.rq-enter-from { opacity: 0; transform: translateY(26px) scale(0.96); }
.rq-leave-to { opacity: 0; transform: translateY(40px) scale(0.96); }
@media (max-width: 1080px) { .scene { grid-template-columns: minmax(0, 1fr); } .stage { max-width: 640px; } }
@media (max-width: 560px) {
  .stage { grid-template-columns: minmax(0, 1fr); gap: 20px; }
  .qr { width: 68%; }
  .sheet { margin-top: 0; }
}
</style>
