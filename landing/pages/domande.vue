<script setup lang="ts">
useReveal()
useHead({ title: 'Domande · Deep Music' })

const GROUPS: { t: string; qs: { q: string; a: string }[] }[] = [
  {
    t: 'In generale',
    qs: [
      { q: 'Deep è gratis?', a: 'Sì, del tutto. Non ci sono abbonamenti, acquisti nell’app o pubblicità.' },
      { q: 'Da dove arriva la musica?', a: 'Dal catalogo di YouTube Music: Deep è un lettore diverso per gli stessi brani, album e podcast. I video musicali non ci sono: Deep è solo musica.' },
      { q: 'È un’app ufficiale di YouTube o Google?', a: 'No. Deep è un progetto indipendente e non affiliato. Usa lo stesso servizio che usa il sito di YouTube Music, per uso personale.' },
      { q: 'Serve un account?', a: 'No. Puoi usarla da ospite. Se accedi con Google ritrovi i tuoi Mi piace, le playlist e la cronologia di YouTube Music.' },
      { q: 'Posso portare la mia musica da Spotify?', a: 'Sì. Chiedi a Spotify il file con i tuoi dati e aprilo in Libreria, «Porta qui la tua musica»: Deep cerca playlist, preferiti, album e artisti su YouTube Music, e una guida spiega i passaggi. Per una sola playlist basta il link. Vanno bene anche gli elenchi CSV di altri servizi.' },
      { q: 'Perché non è sul Play Store o sull’App Store?', a: 'Perché si appoggia a YouTube Music senza un accordo ufficiale, e gli store non accettano app così. Per questo si scarica da qui.' },
    ],
  },
  {
    t: 'Installazione',
    qs: [
      { q: 'Il telefono o il computer dice che il file potrebbe essere pericoloso. È normale?', a: 'Sì. Succede con ogni app che non arriva da uno store o non ha un certificato a pagamento. Su Android consenti l’installazione da questa fonte, su Windows premi «Maggiori informazioni» e poi «Esegui comunque», su Mac fai clic destro su Deep e scegli «Apri».' },
      { q: 'Come si aggiorna?', a: 'Da sola. Quando esce una nuova versione, all’apertura compare un avviso con le novità e il pulsante «Aggiorna».' },
      { q: 'C’è per TV e orologio?', a: 'Sì. Per Android TV e Google TV c’è un file a parte: lo installi sul televisore e lo colleghi al telefono con il codice che compare sullo schermo. Anche per gli orologi Wear OS c’è un file dedicato, che lavora insieme a Deep sul telefono.' },
      { q: 'C’è per iPhone?', a: 'Sì, ma non dall’App Store: Deep scarica un file .ipa non firmato, che si installa con AltStore o Sideloadly usando il tuo Apple ID gratuito (la firma dura 7 giorni e va rinnovata). Gli aggiornamenti non arrivano da soli: scarica il nuovo file e reinstallalo.' },
    ],
  },
  {
    t: 'Ascolto',
    qs: [
      { q: 'Che qualità ha l’audio?', a: 'La più alta che YouTube Music offre per ogni brano. Se colleghi un account Premium, Deep prova a usare i 256 kbps. Il lossless (qualità CD o superiore) non c’è perché YouTube non lo fornisce.' },
      { q: 'Funziona senza internet?', a: 'Sì, per i brani che scarichi: album e playlist restano sul dispositivo e si ascoltano anche in aereo. Se lo accendi, lo scarico automatico tiene pronti i Mi piace e le playlist che scegli, solo con il Wi-Fi.' },
      { q: 'Posso usarla in auto o con la TV?', a: 'Sì: su Android funziona con Android Auto, c’è una versione per Android TV e Google TV e su tutti i sistemi puoi trasmettere su Chromecast.' },
      { q: 'Posso ascoltare con gli amici a distanza?', a: 'Sì, con Ascolta insieme: crei una sessione, mandi il link e ascoltate lo stesso brano nello stesso istante.' },
      { q: 'Come funziona la Serata con gli amici?', a: 'Apri «Ascolta insieme» dal player e avvia la serata: compare un QR. Chi lo inquadra apre una pagina web, cerca un brano e lo propone, senza installare nulla. Tu vedi la richiesta e decidi se metterla in coda. È in beta, quindi qualcosa può ancora non andare.' },
    ],
  },
  {
    t: 'Privacy',
    qs: [
      { q: 'Deep raccoglie i miei dati?', a: 'Non quello che ascolti. Una volta al giorno Deep manda un conteggio anonimo di quali funzioni e pagine si usano, con piattaforma, versione e impostazioni cambiate: è cifrato, lo legge solo chi ha creato Deep e non contiene brani, nomi o account. È acceso all’inizio e si spegne in Impostazioni, Aiuto e info, «Aiuta a migliorare Deep».' },
      { q: 'Chi vede le mie richieste a YouTube Music?', a: 'Solo YouTube Music, come con qualsiasi app o sito: il motore che le fa gira dentro l’app e non passa da server di Deep.' },
      { q: 'Come funziona la sincronizzazione tra dispositivi?', a: 'Libreria, ascolti e preferenze vanno in un Gist segreto sul tuo account GitHub, cifrati con una chiave che esiste solo sui tuoi dispositivi. GitHub conserva byte illeggibili.' },
      { q: 'Gli amici vedono sempre cosa ascolto?', a: 'No. «Cosa ascoltano gli amici» è spento finché non lo attivi, lo vedono solo gli amici che scegli e puoi spegnerlo quando vuoi.' },
    ],
  },
]
</script>

<template>
  <div>
    <PageHead title="Domande." lead="Le risposte alle cose che ci chiedono più spesso. Se manca la tua, scrivila su GitHub." />
    <section v-for="(g, gi) in GROUPS" :key="g.t" class="grp wrap" data-reveal :style="{ '--d': `${gi * 40}ms` }">
      <h2 class="display grp-t">{{ g.t }}</h2>
      <div class="qs">
        <details v-for="x in g.qs" :key="x.q" class="q">
          <summary><span>{{ x.q }}</span><span class="q-ic"><AppIcon name="plus" :size="22" /></span></summary>
          <p>{{ x.a }}</p>
        </details>
      </div>
    </section>
    <div class="wrap ask" data-reveal>
      <a class="btn btn--tonal" href="https://github.com/maurodf0/deep-music/issues">Fai una domanda su GitHub</a>
    </div>
  </div>
</template>

<style scoped>
.grp { display: grid; grid-template-columns: minmax(0, 0.35fr) minmax(0, 1fr); gap: 16px 48px; padding-top: clamp(48px, 7vw, 88px); }
.grp-t { font-size: clamp(28px, 3vw, 40px); }
.qs { display: grid; gap: 8px; }
.q { border-radius: 24px; background: var(--md-surface-container-low); transition: background-color 300ms, border-radius 300ms var(--ease); }
.q[open] { background: var(--md-surface-container-high); border-radius: 30px; }
.q summary { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 20px 22px; cursor: pointer; list-style: none; font-weight: 700; font-size: 18px; }
.q summary::-webkit-details-marker { display: none; }
.q-ic { display: grid; place-items: center; width: 40px; height: 40px; flex-shrink: 0; border-radius: 20px; background: var(--md-secondary-container); color: var(--md-on-secondary-container); transition: transform 400ms var(--ease), border-radius 400ms var(--ease); }
.q[open] .q-ic { transform: rotate(45deg); border-radius: 12px; }
.q p { padding: 0 22px 22px; color: var(--md-on-surface-variant); max-width: 66ch; animation: q-in 500ms var(--ease); }
@keyframes q-in { from { opacity: 0; transform: translateY(-6px); } }
.ask { margin-top: 48px; }
@media (max-width: 820px) { .grp { grid-template-columns: 1fr; } }
</style>
