<script setup lang="ts">
import { detectPlatform, type Platform } from '~/composables/useRelease'
import type { IconName } from '@app/components/icons'

withDefaults(defineProps<{ heading?: boolean }>(), { heading: true })
const { rel } = useRelease()
const here = ref<Platform>('other')
onMounted(() => (here.value = detectPlatform()))

const targets = computed<{ id: Platform; icon: IconName; name: string; file: string; href: string; size?: string; steps: string[] }[]>(() => [
  {
    id: 'android', icon: 'phone', name: 'Android', file: 'APK', href: rel.value.android, size: rel.value.size.android,
    steps: ['Scarica il file e aprilo.', 'Se Android lo chiede, consenti l’installazione da questa fonte.', 'Gli aggiornamenti arrivano da soli nell’app.'],
  },
  {
    id: 'tv', icon: 'cast', name: 'Android TV', file: 'APK (anche 32 bit)', href: rel.value.tv, size: rel.value.size.tv,
    steps: ['Scarica il file sul televisore o su una chiavetta USB (per esempio con l’app Downloader).', 'Aprilo e, se la TV lo chiede, consenti l’installazione da questa fonte.', 'Gli aggiornamenti arrivano da soli nell’app.'],
  },
  {
    id: 'wear', icon: 'clock', name: 'Wear OS', file: 'APK (orologio)', href: rel.value.wear, size: rel.value.size.wear,
    steps: ['Serve prima l’app Deep sul telefono: l’orologio parla con quella.', 'Installa il file sull’orologio (per esempio via ADB o con un’app di installazione per Wear OS).', 'Gli aggiornamenti arrivano da soli.'],
  },
  {
    id: 'ios', icon: 'phone', name: 'iPhone', file: 'IPA (non firmato)', href: rel.value.ios, size: rel.value.size.ios,
    steps: ['Scarica il file .ipa (meglio dal computer).', 'Installalo con AltStore o Sideloadly: usano il tuo Apple ID gratuito per firmare l’app.', 'Con l’Apple ID gratuito la firma dura 7 giorni: poi va rinnovata dallo stesso programma.', 'Gli aggiornamenti non arrivano da soli: scarica il nuovo file e reinstallalo.'],
  },
  {
    id: 'windows', icon: 'laptop', name: 'Windows', file: 'Setup.exe', href: rel.value.windows, size: rel.value.size.windows,
    steps: ['Scarica ed esegui il file.', 'Se SmartScreen avvisa, premi «Maggiori informazioni» e poi «Esegui comunque»: l’app non è ancora firmata.', 'Si aggiorna da sola.'],
  },
  {
    id: 'mac', icon: 'desktop', name: 'Mac', file: 'DMG (Apple silicon)', href: rel.value.mac, size: rel.value.size.mac,
    steps: ['Apri il file e trascina Deep in Applicazioni.', 'Al primo avvio fai clic destro su Deep e scegli «Apri»: macOS avvisa perché non è firmata da Apple.', 'Serve un Mac con chip M1 o successivo.'],
  },
])
const open = ref<Platform | null>(null)
</script>

<template>
  <section id="scarica" class="dl wrap">
    <template v-if="heading">
      <h2 class="display dl-h" data-reveal>Scaricala. È gratis.</h2>
      <p class="lead" data-reveal style="--d: 80ms">
        Sei versioni, la stessa app.<template v-if="rel.version"> Ultima versione: {{ rel.version }}.</template>
      </p>
    </template>

    <div class="cols">
      <div v-for="(t, i) in targets" :key="t.id" class="col" :class="{ 'col--here': here === t.id }" data-reveal :style="{ '--d': `${i * 90}ms` }">
        <AppIcon :name="t.icon" :size="32" class="col-ic" />
        <div class="col-n display">{{ t.name }}</div>
        <div class="col-f sub">{{ t.file }}<template v-if="t.size"> · {{ t.size }}</template></div>
        <a class="btn btn--fill" :href="t.href" rel="noopener"><AppIcon name="download" :size="22" />Scarica per {{ t.name }}</a>
        <button class="how" :aria-expanded="open === t.id" @click="open = open === t.id ? null : t.id">Come si installa</button>
        <ol v-show="open === t.id" class="steps">
          <li v-for="s in t.steps" :key="s">{{ s }}</li>
        </ol>
      </div>
    </div>

  </section>
</template>

<style scoped>
.dl { padding-top: clamp(40px, 6vw, 72px); }
.dl-h { font-size: clamp(44px, 7vw, 104px); }
.lead { margin-top: 18px; }
.cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-top: clamp(32px, 5vw, 56px); align-items: start; }
.col { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 28px; border-radius: 34px; background: var(--md-surface-container-low); box-shadow: 0 0 0 1px var(--md-outline-variant); transition: background-color 400ms, box-shadow 300ms; }
.col--here { background: var(--md-primary-container); color: var(--md-on-primary-container); box-shadow: none; }
.col--here .sub { color: inherit; opacity: 0.8; }
.col--here .btn--fill { background: var(--md-on-primary-container); color: var(--md-primary-container); }
.col-ic { margin-bottom: 14px; color: var(--md-primary); }
.col--here .col-ic { color: inherit; }
.col-n { font-size: 36px; }
.col-f { font-size: 14px; margin-bottom: 14px; }
.col .btn { width: 100%; }
.how { margin-top: 8px; padding: 6px 2px; background: none; border: 0; cursor: pointer; font-weight: 700; font-size: 14px; text-decoration: underline; text-underline-offset: 4px; }
.steps { margin: 4px 0 0; padding-left: 20px; display: grid; gap: 8px; font-size: 14px; line-height: 1.45; }
@media (max-width: 1100px) { .cols { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 640px) { .cols { grid-template-columns: 1fr; } }
</style>
