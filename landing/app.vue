<script setup lang="ts">
import type { IconName } from '@app/components/icons'

/** Guscio comune: barra in alto, barra di navigazione in basso su telefono (come nell'app), piè di pagina. */
const { vars, start, stop } = useCover()
const { load } = useRelease()
onMounted(() => {
  load()
  start()
})
onBeforeUnmount(stop)

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/funzioni', label: 'Funzioni', icon: 'sparkle' },
  { to: '/scarica', label: 'Scarica', icon: 'download' },
  { to: '/novita', label: 'Novità', icon: 'note' },
  { to: '/domande', label: 'Domande', icon: 'help' },
]
useHead({ meta: [{ name: 'theme-color', content: computed(() => vars.value['--md-surface'] ?? '#101114') }] })
</script>

<template>
  <div class="theme" :style="vars">
    <a class="skip" href="#contenuto">Vai al contenuto</a>
    <header class="bar wrap">
      <NuxtLink class="brand" to="/" aria-label="Deep Music, Home">
        <img src="/icon.png" alt="" width="36" height="36" />
        <span class="display">Deep</span>
      </NuxtLink>
      <nav class="nav" aria-label="Pagine">
        <NuxtLink v-for="n in NAV.slice(1)" :key="n.to" :to="n.to" class="nav-a">{{ n.label }}</NuxtLink>
      </nav>
      <NuxtLink to="/scarica" class="btn btn--fill bar-dl"><AppIcon name="download" :size="20" />Scarica</NuxtLink>
    </header>

    <main id="contenuto">
      <NuxtPage />
    </main>

    <footer class="foot wrap">
      <div class="foot-top">
        <NuxtLink class="brand" to="/"><img src="/icon.png" alt="" width="32" height="32" /><span class="display">Deep Music</span></NuxtLink>
        <nav class="foot-nav" aria-label="Pagine">
          <NuxtLink v-for="n in NAV" :key="n.to" :to="n.to">{{ n.label }}</NuxtLink>
          <a href="https://github.com/maurodf0/deep-music">GitHub</a>
        </nav>
      </div>
      <p class="sub foot-p">Deep Music è un progetto indipendente e gratuito, non affiliato a YouTube o Google. I titoli e le copertine d’esempio in queste pagine sono inventati.</p>
    </footer>

    <nav class="tabs" aria-label="Pagine">
      <NuxtLink v-for="n in NAV" :key="n.to" :to="n.to" class="tab">
        <span class="tab-pill"><AppIcon :name="n.icon" :size="22" /></span>
        <span class="tab-l">{{ n.label }}</span>
      </NuxtLink>
    </nav>
  </div>
</template>

<style scoped>
.skip { position: absolute; left: 16px; top: -60px; z-index: 50; padding: 10px 16px; border-radius: 14px; background: var(--md-primary); color: var(--md-on-primary); font-weight: 700; }
.skip:focus { top: 12px; }
.bar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 24px; padding-top: 14px; padding-bottom: 14px; background: color-mix(in srgb, var(--md-surface) 86%, transparent); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); }
.brand { display: inline-flex; align-items: center; gap: 12px; text-decoration: none; font-size: 26px; }
.brand img { border-radius: 10px; }
.nav { display: flex; gap: 4px; margin-left: auto; }
.nav-a { padding: 10px 18px; border-radius: 22px; text-decoration: none; font-weight: 600; color: var(--md-on-surface-variant); transition: background-color 300ms, color 300ms, border-radius 300ms var(--ease); }
.nav-a:hover { color: var(--md-on-surface); background: var(--md-surface-container-high); }
.nav-a.router-link-active { color: var(--md-on-secondary-container); background: var(--md-secondary-container); }
.bar-dl { height: 46px; padding: 0 22px; }

.foot { margin-top: clamp(80px, 10vw, 140px); padding-top: 40px; padding-bottom: 48px; border-top: 1px solid var(--md-outline-variant); display: grid; gap: 24px; }
.foot-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 20px; }
.foot .brand { font-size: 22px; }
.foot-nav { display: flex; flex-wrap: wrap; gap: 8px 24px; font-weight: 600; }
.foot-nav a { text-decoration: none; color: var(--md-on-surface-variant); }
.foot-nav a:hover { color: var(--md-primary); }
.foot-p { font-size: 14px; max-width: 70ch; }

.tabs { display: none; }
@media (max-width: 820px) {
  .nav, .bar-dl { display: none; }
  .foot { padding-bottom: 120px; }
  .tabs {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; display: grid; grid-template-columns: repeat(5, 1fr);
    padding: 10px 4px calc(12px + env(safe-area-inset-bottom)); background: var(--md-surface-container);
    box-shadow: 0 -1px 0 var(--md-outline-variant);
  }
  .tab { display: grid; justify-items: center; gap: 4px; text-decoration: none; font-size: 12px; font-weight: 600; color: var(--md-on-surface-variant); }
  .tab-pill { display: grid; place-items: center; width: 56px; height: 32px; border-radius: 16px; transition: background-color 300ms, width 400ms var(--ease); }
  .tab.router-link-exact-active { color: var(--md-on-surface); }
  .tab.router-link-exact-active .tab-pill { background: var(--md-secondary-container); color: var(--md-on-secondary-container); width: 64px; }
}
</style>
