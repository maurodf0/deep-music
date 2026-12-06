<script setup lang="ts">
import type { Feature } from '~/components/FeatureRows.vue'

const { cover } = useCover()
useReveal()
useHead({ title: 'Cosa fa · Deep Music' })

const SECTIONS = [
  { id: 'ascolto', label: 'Ascolto' },
  { id: 'scoperta', label: 'Scoperta' },
  { id: 'amici', label: 'Con gli amici' },
  { id: 'libreria', label: 'Libreria' },
  { id: 'ovunque', label: 'Ovunque' },
  { id: 'privacy', label: 'Privacy' },
]

const ascolto: Feature[] = [
  { icon: 'play', t: 'Player che cambia colore', d: 'La copertina in riproduzione colora tutta l’app; le forme si muovono e la barra di avanzamento ondeggia.' },
  { icon: 'lyrics', t: 'Testi sincronizzati', d: 'Da più fonti, a tempo con la musica e con la traduzione in italiano.' },
  { icon: 'volume', t: 'Volume uniforme', d: 'Abbassa un po’ i brani registrati più forti, senza toccare la qualità.' },
  { icon: 'eq', t: 'Equalizzatore e dissolvenza', d: 'Bassi e alti a tuo gusto e passaggio morbido tra un brano e l’altro.' },
  { icon: 'clock', t: 'Riprendi da dove eri', d: 'Chiudi Deep e, quando lo riapri, un tocco ti riporta al brano e al punto esatto di prima, con la coda.' },
  { icon: 'timer', t: 'Timer di spegnimento', d: 'La musica si ferma da sola quando vuoi tu.' },
  { icon: 'radio', t: 'Podcast', d: 'Velocità, salto dei silenzi, segnalibri e iscrizioni ai programmi.' },
]
const scoperta: Feature[] = [
  { icon: 'home', t: 'Home su misura', d: 'Mix personali, generi e umori, con le sezioni nell’ordine che preferisci.' },
  { icon: 'disc', t: 'Nuove uscite', d: 'Album e singoli appena usciti degli artisti che ascolti di più, con un avviso.' },
  { icon: 'search', t: 'Cerca da una frase del testo', d: 'Ricordi solo un pezzo di canzone? Scrivilo e Deep trova il brano.' },
  { icon: 'radio', t: 'Radio infinita', d: 'Dal brano in corso parte una radio di canzoni simili, senza fine.' },
]
const amici: Feature[] = [
  { icon: 'together', t: 'Ascolta insieme', d: 'Stesso brano nello stesso istante, con chat, reazioni e una coda condivisa dove si vede chi ha proposto ogni brano. Anche sul Chromecast.' },
  { icon: 'disc', t: 'Mix con un amico', d: 'Una playlist che unisce i gusti di tutti e due.' },
  { icon: 'heart', t: 'Dedica un brano', d: 'Mandi un brano con un messaggio: chi apre il link lo sente partire.' },
  { icon: 'user', t: 'Cosa ascoltano gli amici', d: 'Vedi cosa suona agli amici che hai scelto. È spento finché non lo attivi.' },
  { icon: 'share', t: 'Card da condividere', d: 'Righe del testo, la tua settimana o il riepilogo dell’anno come immagine.' },
]
const libreria: Feature[] = [
  { icon: 'library', t: 'Playlist e cartelle', d: 'Raggruppa le playlist in cartelle e dai a ognuna una copertina.' },
  { icon: 'queue', t: 'Coda sotto controllo', d: 'Riordini trascinando, aggiungi dopo il brano in corso, salvi la coda come playlist.' },
  { icon: 'eyeOff', t: 'Nascondi brani o artisti', d: 'Quello che non vuoi sentire non torna nei mix.' },
  { icon: 'scrobble', t: 'Last.fm', d: 'Se lo usi, Deep registra lì i tuoi ascolti.' },
]
const ovunque: Feature[] = [
  { icon: 'cast', t: 'Chromecast', d: 'Trasmetti sulla TV o sulle casse e il telefono resta libero.' },
  { icon: 'phone', t: 'Android Auto', d: 'Comandi grandi e copertina sul display dell’auto.' },
  { icon: 'downloaded', t: 'Ascolto senza rete', d: 'Scarica album e playlist per l’aereo, la metro o la montagna.' },
  { icon: 'devices', t: 'Tutti i tuoi dispositivi', d: 'Telefono, PC e Mac si sincronizzano: riprendi da dove avevi lasciato o passi la musica a un altro.' },
  { icon: 'phone', t: 'Widget', d: 'Su Android un widget grande con copertina, brano successivo e comandi, subito nella schermata Home.' },
  { icon: 'clock', t: 'Modalità comodino', d: 'In carica e in orizzontale diventa un orologio con copertina e testo.' },
]
const privacy: Feature[] = [
  { icon: 'lock', t: 'Tutto sul tuo dispositivo', d: 'Il motore che parla con YouTube Music gira dentro l’app: nessun server di Deep in mezzo.' },
  { icon: 'user', t: 'Anche senza account', d: 'Puoi usarla da ospite. L’accesso con Google serve solo a ritrovare i tuoi Mi piace e le playlist.' },
  { icon: 'link', t: 'Dati cifrati', d: 'Sincronizzazione e funzioni con gli amici viaggiano cifrate: chi li trasporta vede solo byte illeggibili.' },
]
</script>

<template>
  <div>
    <PageHead title="Cosa fa Deep." lead="Tutto quello che ti aspetti da un’app musicale, più qualche idea che non trovi altrove. Ecco le funzioni, una per una.">
      <nav class="chips" aria-label="Sezioni della pagina">
        <a v-for="s in SECTIONS" :key="s.id" :href="`#${s.id}`" class="chip">{{ s.label }}</a>
      </nav>
    </PageHead>

    <FeatureRows id="ascolto" title="Ascolto" intro="Il player è il cuore di Deep: curato come un oggetto, comodo come uno strumento." :items="ascolto" />
    <SceneDescribe />
    <FeatureRows id="scoperta" title="Scoperta" intro="Musica nuova che ti somiglia, senza cercarla." :items="scoperta" />
    <SceneStats :cover="cover" />
    <FeatureRows id="amici" title="Con gli amici" intro="Tutto facoltativo: lo attivi solo se ti va." :items="amici" />
    <FeatureRows id="libreria" title="Libreria" :items="libreria" />
    <FeatureRows id="ovunque" title="Ovunque" intro="In casa, in auto, in viaggio, sul computer." :items="ovunque" />
    <FeatureRows id="privacy" title="Privacy" intro="Deep non ha pubblicità e non raccoglie i tuoi dati." :items="privacy" />
    <DownloadBand title="Ti piace? Provala." />
  </div>
</template>

<style scoped>
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 32px; }
.chip { padding: 9px 18px; border-radius: 12px; text-decoration: none; font-weight: 600; font-size: 15px; box-shadow: inset 0 0 0 1.5px var(--md-outline-variant); transition: background-color 300ms, border-radius 300ms var(--ease); }
.chip:hover { background: var(--md-secondary-container); color: var(--md-on-secondary-container); box-shadow: none; border-radius: 20px; }
</style>
