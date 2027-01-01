<script setup lang="ts">
import type { Platform } from '~/composables/useRelease'
import { detectPlatform } from '~/composables/useRelease'
import type { Feature } from '~/components/FeatureRows.vue'

const { index, cover, pick } = useCover()
const { rel } = useRelease()
const here = ref<Platform>('other')
useReveal()
onMounted(() => (here.value = detectPlatform()))

const NAMES: Record<Platform, string> = { android: 'Android', tv: 'Android TV', wear: 'Wear OS', ios: 'iPhone', windows: 'Windows', mac: 'Mac', other: '' }
const heroHref = computed(() => (here.value === 'other' ? undefined : rel.value[here.value]))
const heroLabel = computed(() => (here.value === 'other' ? 'Scarica Deep' : `Scarica per ${NAMES[here.value]}`))

const more: Feature[] = [
  { icon: 'spotify', t: 'Porta qui la tua musica', tag: 'Nuovo', d: 'Playlist, preferiti, album e artisti da Spotify, tutti insieme, con un solo file.' },
  { icon: 'downloaded', t: 'Scarico automatico', tag: 'Nuovo', d: 'Con il Wi-Fi Deep tiene pronti i brani che ami, anche per quando la rete non c’è.' },
  { icon: 'sliders', t: 'Playlist con regole', tag: 'Nuovo', d: '«Mi piace che non ascolto da 3 mesi»: scegli la regola, al resto pensa Deep.' },
  { icon: 'sparkle', t: 'Playlist da una frase', d: 'Scrivi «rock tranquillo per studiare» e la playlist è pronta.' },
  { icon: 'stats', t: 'Statistiche vere', d: 'La tua settimana in musica e, a fine anno, Deep Rewind.' },
  { icon: 'cast', t: 'TV, auto e orologio', d: 'Chromecast, Android TV, Android Auto e Wear OS.' },
]
useHead({ title: 'Deep Music · il lettore che si colora con la musica' })
</script>

<template>
  <div>
    <section class="hero wrap">
      <div class="hero-text">
        <h1 class="display hero-h">La musica comanda i colori.</h1>
        <p class="lead">Deep porta tutto il catalogo di YouTube Music in un lettore curato: i colori seguono la copertina, i testi scorrono a tempo, ascolti insieme agli amici.</p>
        <div class="hero-cta">
          <a v-if="heroHref" class="btn btn--fill" :href="heroHref" rel="noopener"><AppIcon name="download" :size="22" />{{ heroLabel }}</a>
          <NuxtLink v-else class="btn btn--fill" to="/scarica"><AppIcon name="download" :size="22" />{{ heroLabel }}</NuxtLink>
          <NuxtLink class="btn btn--ghost" to="/funzioni">Cosa fa</NuxtLink>
        </div>
        <p class="sub hero-note">Gratis · Android, Android TV, Wear OS, iPhone, Windows e Mac<template v-if="rel.version"> · versione {{ rel.version }}</template></p>
      </div>
      <div class="hero-demo">
        <PhonePlayer :cover="cover" :index="index" />
        <div class="picker" role="group" aria-label="Cambia copertina e colori della pagina">
          <button v-for="(c, i) in COVERS" :key="c.id" class="pick" :class="{ 'pick--on': i === index }" :aria-label="`${c.title}, ${c.artist}`" :aria-pressed="i === index" @click="pick(i)">
            <CoverArt :cover="c" size="100%" :radius="16" />
          </button>
        </div>
      </div>
    </section>

    <SceneLyrics :cover="cover" />
    <SceneTogether :cover="cover" />
    <SceneParty />
    <FeatureRows title="E molto altro." :items="more" />
    <div class="wrap all" data-reveal>
      <NuxtLink to="/funzioni" class="btn btn--tonal">Tutte le funzioni<AppIcon name="chevronRight" :size="20" /></NuxtLink>
    </div>
    <DownloadBand />
  </div>
</template>

<style scoped>
.hero { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr); gap: clamp(32px, 5vw, 80px); align-items: center; padding-top: clamp(24px, 5vw, 64px); padding-bottom: clamp(32px, 5vw, 64px); }
.hero-h { font-size: clamp(52px, 8.4vw, 124px); }
.hero-text .lead { margin-top: 26px; }
.hero-cta { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 34px; }
.hero-note { margin-top: 18px; font-size: 15px; }
.hero-demo { display: grid; justify-items: center; gap: 22px; }
.picker { display: flex; gap: 12px; }
.pick { width: 58px; height: 58px; padding: 0; border: 0; border-radius: 18px; background: none; cursor: pointer; opacity: 0.6; transition: opacity 300ms, transform 400ms var(--ease), box-shadow 300ms; }
.pick:hover { opacity: 1; transform: translateY(-3px); }
.pick--on { opacity: 1; transform: scale(1.12); box-shadow: 0 0 0 3px var(--md-surface), 0 0 0 6px var(--md-primary); }
.all { margin-top: 32px; }
@media (max-width: 820px) { .hero { grid-template-columns: 1fr; } }
</style>
