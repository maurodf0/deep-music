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
  { icon: 'playNext', t: 'Il prossimo è già pronto', tag: 'Nuovo', d: '«Avanti» parte prima e quello che riascolti parte subito. Su Android, tra un brano e l’altro non c’è più il vuoto.' },
  { icon: 'refresh', t: 'Non si arrende', tag: 'Nuovo', d: 'Se la rete o YouTube si bloccano a metà brano, Deep riprende da sola dallo stesso punto.' },
  { icon: 'eq', t: 'Equalizzatore e dissolvenza', d: 'Dieci bande da trascinare su una curva, preset pronti e passaggio morbido tra un brano e l’altro.' },
  { icon: 'sliders', t: 'Un suono per ogni uscita', tag: 'Nuovo', d: 'Su Android cuffie, auto e altoparlante hanno ognuno le proprie regolazioni, che cambiano da sole quando li colleghi.' },
  { icon: 'volume', t: 'Volume uniforme', d: 'Abbassa un po’ i brani registrati più forti, senza toccare la qualità.' },
  { icon: 'clock', t: 'Riprendi da dove eri', d: 'Chiudi Deep e, quando lo riapri, un tocco ti riporta al brano e al punto esatto di prima, con la coda.' },
  { icon: 'timer', t: 'Timer e sveglia', d: 'La musica si ferma da sola quando vuoi tu. Su Android ti sveglia anche, con il volume che sale piano.' },
  { icon: 'mic', t: 'Podcast', d: 'Velocità, salto dei silenzi, segnalibri e iscrizioni ai programmi.' },
]
const scoperta: Feature[] = [
  { icon: 'home', t: 'Home su misura', d: 'Mix personali che cambiano con l’ora del giorno, generi e umori, con le sezioni nell’ordine che preferisci.' },
  { icon: 'ear', t: 'Che brano è?', d: 'Su Android fai ascoltare a Deep la musica intorno a te: trova il brano e lo puoi riprodurre subito.' },
  { icon: 'search', t: 'Cerca da una frase del testo', d: 'Ricordi solo un pezzo di canzone? Scrivilo e Deep trova il brano. Su Android puoi cercare anche a voce.' },
  { icon: 'radio', t: 'Radio infinita', d: 'Finita una playlist la musica continua con brani simili. «Più così» e «Meno così» la correggono mentre ascolti.' },
  { icon: 'disc', t: 'Nuove uscite', d: 'Album e singoli appena usciti degli artisti che ascolti di più, con un avviso.' },
  { icon: 'flame', t: 'Un anno fa', tag: 'Nuovo', d: 'In Home ritrovi la musica che ascoltavi in questi giorni dell’anno scorso.' },
]
const amici: Feature[] = [
  { icon: 'together', t: 'Ascolta insieme', d: 'Stesso brano nello stesso istante, con chat, reazioni e una coda condivisa dove si vede chi ha proposto ogni brano. Anche sul Chromecast.' },
  { icon: 'qr', t: 'Serata con gli amici', tag: 'Beta', d: 'Alla festa mostri un QR: chi lo inquadra propone brani dal proprio telefono, anche senza Deep, e tu li approvi.' },
  { icon: 'note', t: 'Brano del giorno', tag: 'Nuovo', d: 'Scegli una canzone al giorno: i tuoi amici la vedono in Home e possono mandarti un cuore.' },
  { icon: 'stats', t: 'Classifica della settimana', tag: 'Nuovo', d: 'I brani e gli artisti più ascoltati fra te e i tuoi amici, solo per chi partecipa.' },
  { icon: 'addList', t: 'Playlist in comune', d: 'Mandi un link e chi lo apre può aggiungere e togliere brani. Le modifiche arrivano a tutti da sole.' },
  { icon: 'disc', t: 'Mix con un amico', d: 'Una playlist che unisce i gusti di tutti e due.' },
  { icon: 'heart', t: 'Dedica un brano', d: 'Mandi un brano con un messaggio: chi apre il link lo sente partire.' },
  { icon: 'user', t: 'Cosa ascoltano gli amici', d: 'Vedi cosa suona agli amici che hai scelto. È spento finché non lo attivi.' },
  { icon: 'share', t: 'Card da condividere', d: 'Righe del testo, la tua settimana o il riepilogo dell’anno come immagine.' },
]
const libreria: Feature[] = [
  { icon: 'spotify', t: 'Porta qui la tua musica', tag: 'Nuovo', d: 'Dal file con i tuoi dati che ti manda Spotify, Deep ritrova playlist, preferiti, album e artisti. Vanno bene anche gli elenchi CSV di altri servizi.' },
  { icon: 'edit', t: 'Ricordi', tag: 'Nuovo', d: 'Scrivi cosa ti ricorda una canzone: il ricordo torna in Home negli stessi giorni degli anni dopo. Lo vedi solo tu.' },
  { icon: 'library', t: 'Playlist e cartelle', d: 'Raggruppa le playlist in cartelle e dai a ognuna una copertina.' },
  { icon: 'queue', t: 'Coda sotto controllo', d: 'Riordini trascinando, aggiungi dopo il brano in corso, salvi la coda come playlist.' },
  { icon: 'folder', t: 'Copia di sicurezza', tag: 'Nuovo', d: 'Libreria, playlist, cronologia e preferenze in un file, da ripristinare quando vuoi.' },
  { icon: 'eyeOff', t: 'Nascondi brani o artisti', d: 'Quello che non vuoi sentire non torna nei mix.' },
  { icon: 'scrobble', t: 'Last.fm', d: 'Se lo usi, Deep registra lì i tuoi ascolti.' },
]
const ovunque: Feature[] = [
  { icon: 'downloaded', t: 'Ascolto senza rete', d: 'Scarica album e playlist, testi compresi, per l’aereo, la metro o la montagna.' },
  { icon: 'download', t: 'Scarico automatico', tag: 'Nuovo', d: 'I Mi piace e le playlist che scegli si scaricano da soli, solo con il Wi-Fi e mentre Deep è aperta.' },
  { icon: 'devices', t: 'Tutti i tuoi dispositivi', d: 'Telefono, PC e Mac si sincronizzano: uno suona, gli altri fanno da telecomando, e con «Ascolta qui» sposti la musica.' },
  { icon: 'cast', t: 'Chromecast', d: 'Trasmetti sulla TV o sulle casse e il telefono resta libero.' },
  { icon: 'tv', t: 'Android TV e Google TV', d: 'Deep sul televisore, da usare con il telecomando e con il testo a tutto schermo. Si collega al telefono con un codice.' },
  { icon: 'car', t: 'In auto', d: 'Android Auto con copertina e Mi piace accanto ai comandi, oppure la modalità auto sul telefono, con tasti enormi.' },
  { icon: 'clock', t: 'Sull’orologio', d: 'Con Wear OS comandi la musica dal polso e leggi il testo a tempo.' },
  { icon: 'laptop', t: 'Su Windows e Mac', tag: 'Nuovo', d: 'La musica continua anche a finestra chiusa, e una mini finestra può restare sempre in primo piano.' },
  { icon: 'phone', t: 'Widget e notifica', d: 'Su Android copertina e comandi stanno nella schermata Home, e il Mi piace anche nella notifica.' },
  { icon: 'snow', t: 'Modalità Natale', d: 'Durante le feste, fino al 6 gennaio: neve leggera, playlist di Natale e colori in rosso. Si spegne quando vuoi.' },
  { icon: 'timer', t: 'Modalità comodino', d: 'In carica e in orizzontale diventa un orologio con copertina e testo.' },
]
const privacy: Feature[] = [
  { icon: 'lock', t: 'Tutto sul tuo dispositivo', d: 'Il motore che parla con YouTube Music gira dentro l’app: nessun server di Deep in mezzo.' },
  { icon: 'user', t: 'Anche senza account', d: 'Puoi usarla da ospite. L’accesso con Google serve solo a ritrovare i tuoi Mi piace e le playlist.' },
  { icon: 'link', t: 'Dati cifrati', d: 'Sincronizzazione e funzioni con gli amici viaggiano cifrate: chi li trasporta vede solo byte illeggibili.' },
  { icon: 'eye', t: 'Conteggi anonimi, che puoi spegnere', d: 'Una volta al giorno Deep manda quali funzioni si usano e quante volte, cifrate e senza brani, nomi o account. Si spegne in Impostazioni, Aiuto e info.' },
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
    <SceneRules />
    <FeatureRows id="libreria" title="Libreria" intro="La tua collezione, ovunque l’avessi lasciata." :items="libreria" />
    <FeatureRows id="ovunque" title="Ovunque" intro="In casa, in auto, in viaggio, al polso, sul computer." :items="ovunque" />
    <FeatureRows id="privacy" title="Privacy" intro="Nessuna pubblicità, e quello che ascolti resta tuo." :items="privacy" />
    <DownloadBand title="Ti piace? Provala." />
  </div>
</template>

<style scoped>
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 32px; }
.chip { padding: 9px 18px; border-radius: 12px; text-decoration: none; font-weight: 600; font-size: 15px; box-shadow: inset 0 0 0 1.5px var(--md-outline-variant); transition: background-color 300ms, border-radius 300ms var(--ease); }
.chip:hover { background: var(--md-secondary-container); color: var(--md-on-secondary-container); box-shadow: none; border-radius: 20px; }
</style>
