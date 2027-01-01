<script setup lang="ts">
import { releases, giorno } from '~/utils/changelog'

const { rel, page } = useRelease()
const last = releases()[0]
useReveal()
useHead({ title: 'Scarica · Deep Music' })

const REQ = [
  { k: 'Android', v: 'Android 8 o successivo. Funziona anche con Android Auto e Chromecast.' },
  { k: 'Android TV', v: 'Android TV o Google TV con Android 8 o successivo, anche a 32 bit.' },
  { k: 'Wear OS', v: 'Orologio con Wear OS 3 o successivo, abbinato a un telefono Android con Deep.' },
  { k: 'Windows', v: 'Windows 10 o 11, a 64 bit.' },
  { k: 'Mac', v: 'Mac con chip Apple (M1 o successivo). I Mac con processore Intel non sono supportati.' },
  { k: 'iPhone', v: 'iOS 15 o successivo. Il file non è firmato: si installa con AltStore o Sideloadly (Apple ID gratuito, firma da rinnovare ogni 7 giorni) o con un tuo certificato.' },
]
</script>

<template>
  <div>
    <PageHead title="Scarica Deep." lead="Gratis, senza pubblicità e senza account obbligatorio. Scegli il tuo sistema: il pulsante evidenziato è quello giusto per questo dispositivo." />

    <DownloadSection :heading="false" />

    <section class="wrap info">
      <div class="block" data-reveal>
        <h2 class="display">Aggiornamenti automatici</h2>
        <p>Installi una volta sola. Quando esce una nuova versione Deep te lo dice all’apertura, con le novità e il pulsante «Aggiorna». Le correzioni più piccole arrivano anche senza reinstallare.</p>
        <NuxtLink v-if="last" to="/novita" class="latest">
          <span class="sub">Ultima versione<template v-if="last.date"> · {{ giorno(last.date) }}</template></span>
          <b class="display">{{ rel.version || last.version }}</b>
          <span class="latest-l"><template v-if="last.items[0]?.lead">{{ last.items[0].lead }}: </template>{{ last.items[0]?.rest }}</span>
          <span class="latest-go">Leggi le novità<AppIcon name="chevronRight" :size="18" /></span>
        </NuxtLink>
      </div>

      <div class="block" data-reveal style="--d: 100ms">
        <h2 class="display">Requisiti</h2>
        <dl class="req">
          <template v-for="r in REQ" :key="r.k">
            <dt>{{ r.k }}</dt>
            <dd>{{ r.v }}</dd>
          </template>
        </dl>
      </div>

      <div class="block" data-reveal>
        <h2 class="display">Perché il sistema avvisa?</h2>
        <p>Deep non è sugli store e i file non sono firmati con un certificato a pagamento, quindi Android, Windows e macOS chiedono una conferma la prima volta. I file arrivano direttamente da GitHub, dove si può leggere tutto il codice dell’app.</p>
        <NuxtLink to="/domande" class="link">Altre domande<AppIcon name="chevronRight" :size="18" /></NuxtLink>
      </div>

      <div class="block" data-reveal style="--d: 100ms">
        <h2 class="display">Versioni precedenti</h2>
        <p>Tutte le versioni pubblicate, con i file per ogni sistema, sono nella pagina delle release su GitHub.</p>
        <a :href="page.replace('/latest', '')" class="link">Apri le release<AppIcon name="chevronRight" :size="18" /></a>
      </div>
    </section>
  </div>
</template>

<style scoped>
.info { display: grid; grid-template-columns: 1fr 1fr; gap: clamp(40px, 6vw, 88px) clamp(32px, 5vw, 72px); margin-top: clamp(64px, 9vw, 120px); }
.block h2 { font-size: clamp(28px, 3vw, 40px); margin-bottom: 16px; }
.block p { color: var(--md-on-surface-variant); max-width: 52ch; }
.latest { display: grid; gap: 6px; margin-top: 24px; padding: 22px 24px; border-radius: 28px; background: var(--md-surface-container-high); text-decoration: none; transition: background-color 300ms, border-radius 300ms var(--ease); }
.latest:hover { background: var(--md-surface-container-highest); border-radius: 20px; }
.latest .sub { font-size: 13px; }
.latest b { font-size: 34px; color: var(--md-primary); }
.latest-l { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.latest-go, .link { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; color: var(--md-primary); }
.link { margin-top: 16px; text-decoration: none; }
.req { display: grid; grid-template-columns: auto 1fr; gap: 14px 24px; margin: 0; }
.req dt { font-weight: 800; }
.req dd { margin: 0; color: var(--md-on-surface-variant); }
@media (max-width: 820px) { .info { grid-template-columns: 1fr; } }
</style>
