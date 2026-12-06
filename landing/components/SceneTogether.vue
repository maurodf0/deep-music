<script setup lang="ts">
import type { DemoCover } from '~/composables/useCover'

/** Ascolta insieme: tutti sullo stesso brano nello stesso istante, con reazioni che salgono. */
const props = defineProps<{ cover: DemoCover }>()
const el = ref<HTMLElement | null>(null)
const seen = useInView(el)
const hearts = ref<{ id: number; x: number; s: number; icon: 'heartFill' | 'sparkle' | 'flame' }[]>([])
let timer: ReturnType<typeof setInterval> | null = null
let n = 0
watch(seen, (v) => {
  if (timer) clearInterval(timer)
  timer = null
  if (!v) return
  timer = setInterval(() => {
    const id = ++n
    hearts.value = [...hearts.value.slice(-6), { id, x: 8 + Math.random() * 84, s: 0.8 + Math.random() * 0.7, icon: (['heartFill', 'sparkle', 'flame'] as const)[id % 3] }]
  }, 900)
})
onBeforeUnmount(() => timer && clearInterval(timer))

const people = [
  { name: 'Sara', host: true, shape: 'cookie9' as const },
  { name: 'Luca', host: false, shape: 'clover' as const },
  { name: 'Tu', host: false, shape: 'flower' as const },
]
</script>

<template>
  <section id="insieme" ref="el" class="scene wrap">
    <div class="stage" data-reveal>
      <div class="sheet">
        <div class="sheet-h">
          <span class="sheet-badge"><AppIcon name="together" :size="26" /></span>
          <div>
            <div class="sheet-t display">Ascolta insieme</div>
            <div class="sheet-s">3 persone · codice K7M2Q-9XH4P</div>
          </div>
        </div>
        <div class="now">
          <CoverArt :cover="cover" :size="54" :radius="14" />
          <div class="now-t"><b>{{ cover.title }}</b><span>{{ cover.artist }}</span></div>
          <div class="eq" aria-hidden="true"><i /><i /><i /><i /></div>
        </div>
        <div v-for="(p, i) in people" :key="p.name" class="person" :style="{ '--i': i }">
          <span class="av"><Shape :name="p.shape" size="100%" color="var(--md-primary-container)" :spin="40 + i * 9" /><b>{{ p.name.slice(0, 1) }}</b></span>
          <span class="person-n">{{ p.name }}</span>
          <span v-if="p.host" class="person-tag">Conduce</span>
          <span class="person-sync"><span class="person-dot" />in sincrono</span>
        </div>
        <div class="reactions" aria-hidden="true">
          <span v-for="h in hearts" :key="h.id" class="react" :style="{ left: `${h.x}%`, '--sc': h.s }"><AppIcon :name="h.icon" :size="26" /></span>
        </div>
      </div>
    </div>

    <div class="scene-text" data-reveal style="--d: 120ms">
      <h2 class="display scene-h">Stessa canzone, ognuno a casa sua.</h2>
      <p class="lead">Crei una sessione e mandi un codice: tutti ascoltano lo stesso brano nello stesso istante, con reazioni in tempo reale e la coda in comune. Funziona anche sul Chromecast.</p>
      <ul class="facts">
        <li><AppIcon name="disc" :size="20" />Un mix con i gusti di tutti e due</li>
        <li><AppIcon name="heart" :size="20" />Dedica un brano con un messaggio</li>
        <li><AppIcon name="user" :size="20" />Cosa ascoltano gli amici, solo se lo attivi tu</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.scene { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.95fr); gap: clamp(32px, 6vw, 96px); align-items: center; padding-top: clamp(72px, 12vw, 160px); padding-bottom: clamp(24px, 4vw, 56px); }
.scene-h { font-size: clamp(40px, 5.4vw, 76px); }
.lead { margin-top: 22px; }
.facts { list-style: none; margin: 30px 0 0; padding: 0; display: grid; gap: 14px; }
.facts li { display: flex; align-items: center; gap: 14px; font-weight: 600; }
.facts :deep(.ic) { color: var(--md-primary); }
.stage { display: grid; place-items: center; }
.sheet { position: relative; width: min(100%, 440px); padding: 26px 22px 24px; border-radius: 34px; background: var(--md-surface-container-low); box-shadow: 0 0 0 1px var(--md-outline-variant), 0 40px 80px -36px rgba(0, 0, 0, 0.7); overflow: hidden; }
.sheet-h { display: flex; align-items: center; gap: 16px; margin-bottom: 20px; }
.sheet-badge { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 18px; background: var(--md-primary); color: var(--md-on-primary); }
.sheet-t { font-size: 25px; }
.sheet-s { font-size: 13px; color: var(--md-on-surface-variant); }
.now { display: flex; align-items: center; gap: 14px; padding: 12px; border-radius: 22px; background: var(--md-surface-container-high); }
.now-t { display: grid; flex: 1; min-width: 0; }
.now-t b { font-weight: 700; }
.now-t span { font-size: 13px; color: var(--md-on-surface-variant); }
.eq { display: flex; gap: 3px; align-items: flex-end; height: 22px; color: var(--md-primary); }
.eq i { width: 4px; height: 100%; border-radius: 2px; background: currentColor; transform-origin: bottom; animation: eq 900ms ease-in-out infinite alternate; }
.eq i:nth-child(2) { animation-delay: -300ms; } .eq i:nth-child(3) { animation-delay: -600ms; } .eq i:nth-child(4) { animation-delay: -150ms; }
@keyframes eq { from { transform: scaleY(0.25); } to { transform: scaleY(1); } }
.person { display: flex; align-items: center; gap: 14px; padding: 12px 6px; border-bottom: 1px solid var(--md-outline-variant); }
.person:last-of-type { border-bottom: 0; }
.av { position: relative; display: grid; place-items: center; width: 46px; height: 46px; }
.av :deep(.shape) { position: absolute; inset: 0; }
.av b { position: relative; font-family: var(--display); font-size: 19px; color: var(--md-on-primary-container); }
.person-n { font-weight: 700; flex: 1; }
.person-tag { padding: 3px 11px; border-radius: 12px; font-size: 12px; font-weight: 700; background: var(--md-secondary-container); color: var(--md-on-secondary-container); }
.person-sync { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 600; color: var(--md-on-surface-variant); }
.person-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--md-primary); animation: pulse 1.8s ease-in-out infinite; animation-delay: calc(var(--i) * 250ms); }
@keyframes pulse { 50% { transform: scale(1.7); opacity: 0.4; } }
.reactions { position: absolute; inset: 0; pointer-events: none; }
.react { position: absolute; bottom: -30px; color: var(--md-primary); animation: rise 3.4s var(--ease) forwards; }
@keyframes rise { 0% { transform: translateY(0) scale(calc(var(--sc) * 0.6)); opacity: 0; } 12% { opacity: 1; } 100% { transform: translateY(-330px) translateX(14px) scale(var(--sc)); opacity: 0; } }
@media (max-width: 820px) { .scene { grid-template-columns: 1fr; } .stage { order: 2; } }
</style>
