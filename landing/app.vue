<script setup lang="ts">
import type { Platform } from '~/composables/useRelease'
import { detectPlatform } from '~/composables/useRelease'

const { index, cover, vars, pick, start, stop } = useCover()
const { rel, load } = useRelease()
const here = ref<Platform>('other')
useReveal()
onMounted(() => {
  here.value = detectPlatform()
  load()
  start()
})
onBeforeUnmount(stop)

const NAMES: Record<Platform, string> = { android: 'Android', windows: 'Windows', mac: 'Mac', other: '' }
const heroHref = computed(() => (here.value === 'other' ? '#scarica' : rel.value[here.value]))
const heroLabel = computed(() => (here.value === 'other' ? 'Scarica Deep' : `Scarica per ${NAMES[here.value]}`))

useHead({ meta: [{ name: 'theme-color', content: computed(() => vars.value['--md-surface'] ?? '#101114') }] })
</script>

<template>
  <div class="theme" :style="vars">
    <header class="bar wrap">
      <a class="brand" href="#" aria-label="Deep Music">
        <img src="/icon.png" alt="" width="36" height="36" />
        <span class="display">Deep</span>
      </a>
      <nav class="nav" aria-label="Sezioni">
        <a href="#testi">Testi</a>
        <a href="#insieme">Insieme</a>
        <a href="#ovunque">Funzioni</a>
        <a class="btn btn--tonal nav-dl" href="#scarica">Scarica</a>
      </nav>
    </header>

    <main>
      <section class="hero wrap">
        <div class="hero-text">
          <h1 class="display hero-h">La musica comanda i colori.</h1>
          <p class="lead">Deep porta tutto il catalogo di YouTube Music in un lettore curato: i colori seguono la copertina, i testi scorrono a tempo, ascolti insieme agli amici.</p>
          <div class="hero-cta">
            <a class="btn btn--fill" :href="heroHref" rel="noopener"><AppIcon name="download" :size="22" />{{ heroLabel }}</a>
            <a class="btn btn--ghost" href="#testi">Vedi le funzioni</a>
          </div>
          <p class="sub hero-note">Gratis · Android, Windows e Mac</p>
        </div>
        <div class="hero-demo">
          <PhonePlayer :cover="cover" :index="index" />
          <div class="picker" role="group" aria-label="Cambia copertina">
            <button v-for="(c, i) in COVERS" :key="c.id" class="pick" :class="{ 'pick--on': i === index }" :aria-label="`${c.title}, ${c.artist}`" :aria-pressed="i === index" @click="pick(i)">
              <CoverArt :cover="c" size="100%" :radius="16" />
            </button>
          </div>
        </div>
      </section>

      <SceneLyrics :cover="cover" />
      <SceneTogether :cover="cover" />
      <SceneDescribe />
      <SceneEverywhere />
      <DownloadSection />
    </main>

    <footer class="foot wrap">
      <p class="sub">Deep Music è un progetto indipendente, non affiliato a YouTube o Google. I nomi e le copertine d’esempio in questa pagina sono inventati.</p>
      <p><a href="https://github.com/maurodf0/deep-music">GitHub</a> · <a href="https://github.com/maurodf0/deep-music/blob/main/CHANGELOG.md">Novità</a></p>
    </footer>
  </div>
</template>

<style scoped>
.bar { display: flex; align-items: center; justify-content: space-between; padding-top: 22px; padding-bottom: 6px; }
.brand { display: inline-flex; align-items: center; gap: 12px; text-decoration: none; font-size: 26px; }
.brand img { border-radius: 10px; }
.nav { display: flex; align-items: center; gap: clamp(14px, 2.4vw, 32px); font-weight: 600; }
.nav a { text-decoration: none; color: var(--md-on-surface-variant); transition: color 200ms; }
.nav a:hover { color: var(--md-on-surface); }
.nav .nav-dl { height: 44px; padding: 0 22px; color: var(--md-on-secondary-container); }
.hero { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr); gap: clamp(32px, 5vw, 80px); align-items: center; padding-top: clamp(32px, 6vw, 80px); padding-bottom: clamp(32px, 5vw, 64px); }
.hero-h { font-size: clamp(52px, 8.4vw, 124px); }
.hero-text .lead { margin-top: 26px; }
.hero-cta { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 34px; }
.hero-note { margin-top: 18px; font-size: 15px; }
.hero-demo { display: grid; justify-items: center; gap: 22px; }
.picker { display: flex; gap: 12px; }
.pick { width: 58px; height: 58px; padding: 0; border: 0; border-radius: 18px; background: none; cursor: pointer; opacity: 0.6; transition: opacity 300ms, transform 400ms var(--ease), box-shadow 300ms; }
.pick:hover { opacity: 1; transform: translateY(-3px); }
.pick--on { opacity: 1; transform: scale(1.12); box-shadow: 0 0 0 3px var(--md-surface), 0 0 0 6px var(--md-primary); }
.foot { padding-top: 64px; padding-bottom: 56px; display: grid; gap: 10px; font-size: 14px; }
.foot a { color: var(--md-primary); font-weight: 700; }
@media (max-width: 820px) {
  .hero { grid-template-columns: 1fr; }
  .nav a:not(.nav-dl) { display: none; }
}
</style>
