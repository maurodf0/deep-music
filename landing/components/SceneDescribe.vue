<script setup lang="ts">
/** Playlist da una frase: scrivi cosa vuoi ascoltare, compare la lista. */
const el = ref<HTMLElement | null>(null)
const seen = useInView(el)
const PHRASES = [
  { q: 'canzoni di Lucio Dalla', out: ['Caruso', 'Come è profondo il mare', 'L’anno che verrà', 'Anna e Marco'] },
  { q: 'jazz per una cena tra amici', out: ['Fly Me to the Moon', 'Take Five', 'Autumn Leaves', 'So What'] },
  { q: 'musica per correre al mattino', out: ['Titanium', 'Blinding Lights', 'Don’t Stop Me Now', 'Levitating'] },
]
const idx = ref(0)
const typed = ref('')
const shown = ref(0)
let run = 0

async function wait(ms: number, id: number) {
  await new Promise((r) => setTimeout(r, ms))
  return id === run
}
async function loop() {
  const id = ++run
  while (id === run) {
    const p = PHRASES[idx.value % PHRASES.length]
    typed.value = ''
    shown.value = 0
    for (const ch of p.q) {
      typed.value += ch
      if (!(await wait(55, id))) return
    }
    if (!(await wait(450, id))) return
    for (let i = 1; i <= p.out.length; i++) {
      shown.value = i
      if (!(await wait(330, id))) return
    }
    if (!(await wait(2600, id))) return
    idx.value++
  }
}
watch(seen, (v) => {
  run++
  if (v) loop()
})
onBeforeUnmount(() => run++)
const cur = computed(() => PHRASES[idx.value % PHRASES.length])
</script>

<template>
  <section id="frase" ref="el" class="scene wrap">
    <div class="scene-text" data-reveal>
      <h2 class="display scene-h">Scrivi cosa vuoi. Parte la musica.</h2>
      <p class="lead">Una frase, anche semplice: un artista, un genere, un momento. Deep cerca i brani giusti e li mette in una playlist, senza che tu debba scegliere nulla.</p>
      <p class="sub note">Funziona sul tuo telefono, senza account e senza intelligenza artificiale online.</p>
    </div>

    <div class="stage" data-reveal style="--d: 120ms">
      <div class="field">
        <AppIcon name="sparkle" :size="22" />
        <span class="typed">{{ typed }}<i class="caret" /></span>
      </div>
      <ol class="list">
        <li v-for="(t, i) in cur.out" :key="idx + t" class="row" :class="{ 'row--on': i < shown }" :style="{ '--i': i }">
          <span class="row-n">{{ i + 1 }}</span>
          <span class="row-t">{{ t }}</span>
          <AppIcon name="play" :size="20" class="row-p" />
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.scene { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: clamp(32px, 6vw, 96px); align-items: center; padding-top: clamp(72px, 12vw, 160px); padding-bottom: clamp(24px, 4vw, 56px); }
.scene-h { font-size: clamp(40px, 5.4vw, 76px); }
.lead { margin-top: 22px; }
.note { margin-top: 18px; font-size: 15px; }
.stage { padding: 26px; border-radius: 34px; background: var(--md-surface-container-low); box-shadow: 0 0 0 1px var(--md-outline-variant), 0 40px 80px -36px rgba(0, 0, 0, 0.7); min-height: 380px; }
.field { display: flex; align-items: center; gap: 14px; height: 60px; padding: 0 22px; border-radius: 30px; background: var(--md-surface-container-highest); color: var(--md-primary); }
.typed { color: var(--md-on-surface); font-weight: 600; font-size: 18px; white-space: nowrap; overflow: hidden; }
.caret { display: inline-block; width: 2px; height: 1.1em; margin-left: 2px; vertical-align: -0.2em; background: var(--md-primary); animation: blink 1s steps(2) infinite; }
@keyframes blink { 50% { opacity: 0; } }
.list { list-style: none; margin: 18px 0 0; padding: 0; display: grid; gap: 8px; }
.row { display: flex; align-items: center; gap: 16px; height: 62px; padding: 0 20px; border-radius: 22px; background: var(--md-surface-container-high); opacity: 0; transform: translateY(14px) scale(0.98); transition: opacity 500ms var(--ease), transform 600ms var(--ease); }
.row--on { opacity: 1; transform: none; }
.row-n { width: 24px; font-family: var(--display); font-size: 20px; color: var(--md-primary); }
.row-t { flex: 1; font-weight: 700; }
.row-p { color: var(--md-on-surface-variant); }
@media (max-width: 820px) { .scene { grid-template-columns: 1fr; } }
</style>
