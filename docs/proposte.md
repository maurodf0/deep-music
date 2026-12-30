# Proposte: funzioni nuove e rifinitura della UI

Stato al 8 dicembre 2026 (versione 0.21.1). Le misure qui sotto vengono dal
codice di `app/src`; i numeri tra parentesi sono occorrenze reali, contate con
`grep`. Ogni voce dice **cosa**, **perché**, **come esattamente** e **quando è
fatta** (criterio di accettazione), così si può lavorare una voce alla volta.

Le statistiche d'uso appena aggiunte (pagina «Uso dell'app» nell'app)
servono a decidere l'ordine: le voci segnate con 📊 hanno una domanda da
verificare nel cruscotto prima di investirci.

---

## Parte 1 — Rifinitura della UI

L'interfaccia è il motivo per cui si sceglie Deep (PRODUCT.md), ma oggi è
costruita con valori scritti a mano file per file. Il risultato si vede nei
dettagli: testi di 24 misure diverse, angoli di 20 raggi diversi, fogli che
ignorano il colore della copertina. La proposta è prima **fissare il
sistema** (1.1–1.5), poi **correggere le schermate** (1.6–1.12).

### 1.1 Scala tipografica unica

**Oggi.** 24 misure di testo distinte: 13px (85), 15px (74), 14px (52),
16px (33), 17px (32), 12px (29), 11px (28), 24px (18), 20px (14), 22px (11),
34px (10), più 9, 10, 18, 26, 28, 32, 42, 45, 46, 48, 57, 60, 64, 92px usate
una o due volte. Due testi «uguali» in schermate diverse hanno misure diverse
(titolo di riga: 15px nel cruscotto, 16px nelle impostazioni, 17px nei fogli).

**Proposta.** 11 ruoli in `styles/tokens.css`, ispirati alla scala M3 ma con
i pesi del brand (titoli in Deep Display, testo a 500):

| Ruolo | Misura / interlinea | Peso | Carattere | Uso |
|---|---|---|---|---|
| `display` | 45 / 52 | 400 | Deep Display | numeri grandi (riepilogo, statistiche) |
| `headline-l` | 34 / 40 | 400 | Deep Display | titolo di pagina (Home, Libreria…) |
| `headline-s` | 28 / 34 | 400 | Deep Display | titolo di foglio e pagina secondaria |
| `title-l` | 20 / 26 | 600 | sistema | titolo del brano nel player, sezione grande |
| `title-m` | 17 / 22 | 600 | sistema | intestazione di scaffale |
| `body-l` | 16 / 22 | 500 | sistema | titolo di riga, testo principale |
| `body-m` | 14 / 20 | 500 | sistema | sottotitolo di riga, descrizioni |
| `body-s` | 13 / 18 | 500 | sistema | note sotto i campi, piè di pagina |
| `label-l` | 14 / 20 | 600 | sistema | pulsanti, chip |
| `label-m` | 12 / 16 | 600 | sistema | etichette di tab, badge, assi dei grafici |
| `label-s` | 11 / 14 | 700, +0.5 spaziatura | sistema | sopratitoli in maiuscolo |

Conversione: 15→16 (body-l) o 14 (body-m) secondo il ruolo, 13→13, 12/11→
label-m/label-s, 22/24→title-l (20) o headline-s (28), 9 e 10 → 11 (sotto
11px non si legge su un telefono a un metro).

**Fatto quando** nessun `font-size` in px compare fuori da `tokens.css`,
salvo le eccezioni dichiarate del riepilogo annuale (testi a 60–92px).

### 1.2 Angoli e forme

**Oggi.** 20+ raggi diversi: 20px (47), 16 (27), 12 (20), 14 (18), 22 (17),
24 (14), 28 (11), poi 2, 3, 4, 8, 10, 15, 17, 18, 19, 23, 26, 27, 32px. Le card
delle impostazioni hanno 20px, i campi di testo 16, i fogli 28, i riquadri
del cruscotto 20, le copertine 8–14: a colpo d'occhio sembrano componenti di
app diverse.

**Proposta.** 6 gradini: `xs 4` (barre, tacche), `s 8` (copertine piccole
in lista), `m 12` (copertine medie, campi piccoli), `l 16` (campi di testo,
chip grandi), `xl 24` (card, riquadri), `xxl 32` (fogli dal basso, player),
più `full` per pillole e cerchi. Il player e le copertine rispettano già
«Angoli copertine: arrotondati / squadrati» (`artRadius`): restano fuori.

**Fatto quando** ogni `border-radius` usa `var(--shape-*)` o `artRadius()`.

### 1.3 Colori: tutto dai ruoli M3

**Oggi.** 292 colori scritti a mano in 17 file `.vue`. Esempi che si
vedono: i fogli `dk-sheet` hanno lo sfondo fisso `#1f1f28 → #141419`
(`styles/base.css`), quindi sondaggio, accesso con QR e dedica restano
grigio-blu anche quando la copertina ha tinto di rosso tutta l'app; in
`DedicaSheet.vue` i campi sono `rgba(255,255,255,0.08)` con testo `#ffffff`;
i testi d'errore sono `#ffb4ab` e `#ff5a6e` in punti diversi.

**Proposta.**
- Fogli: sfondo `--md-surface-container-low`, maniglia `--md-on-surface-variant`
  al 40%; campi `--md-surface-container-highest`.
- Errori: sempre `--md-error` (testo) e `--md-error-container` (fondo).
- Bianco fisso ammesso solo sopra le copertine (player a tutto schermo,
  riepilogo), dove il fondo è un'immagine.

**Fatto quando** `grep -E "#[0-9a-f]{6}|rgba\(255" app/src --include=*.vue`
trova solo i file del player, del riepilogo e delle copertine generate.

### 1.4 Movimento

**Oggi.** Una base buona (`0.22s cubic-bezier(0.2,0,0,1)` in 16 punti) ma
anche `0.2s ease`, `0.25s`, tre molle diverse (`1.4`, `1.45`) e durate da
0.4 a 0.5s scelte a mano.

**Proposta.** 4 durate (`short 150ms` stato di un pulsante, `medium 250ms`
comparse e chip, `long 400ms` fogli e pagine, `xlong 500ms` player) e 3 curve
(`standard 0.2,0,0,1`, `emphasized 0.32,0.72,0,1` per entrate grandi,
`spring 0.34,1.4,0.64,1` solo per forme che si trasformano). «Riduci
animazioni» porta tutto a 0 tranne le dissolvenze (≤150ms).

### 1.5 Tocchi, misure minime e accessibilità

**Oggi.** Solo 4 elementi in tutta l'app hanno `accessibility-label`: chi usa
TalkBack sente «pulsante» senza nome sui pulsanti a icona (indietro, ⋯, cuore,
coda, Cast). Alcune aree di tocco sono sotto i 48dp (es. la X di «Non
propormi» e il pulsante aggiorna del nuovo cruscotto, ~36dp).

**Proposta.**
- Ogni pulsante a sola icona riceve `accessibility-label` in italiano
  («Indietro», «Altre azioni», «Mi piace», «Apri la coda»…) e
  `accessibility-element`. Componente unico: `IconButton.vue` lo richiede
  come prop obbligatoria.
- Area di tocco minima 48×48dp anche se l'icona è 20px (padding, non
  ingrandire l'icona).
- Righe di lista: 56dp (una riga di testo), 72dp (due righe), 88dp (tre).
- Contrasto minimo 4.5:1 per il testo sotto i 18px: va verificato sullo
  schema «Accesi», dove `on-surface-variant` su copertine chiare può scendere.
- Nuova preferenza **Dimensione testo** (Aspetto): Normale / Grande (+2px a
  tutta la scala 1.1). Serve a chi è «poco pratico» (PRODUCT.md).

**Fatto quando** un giro con TalkBack su Home → album → player → coda
legge il nome di ogni pulsante.

### 1.6 Home: saluto troncato

**Oggi.** Su un telefono largo 412dp il titolo diventa «Buon pomer…»
perché le due icone a destra si prendono lo spazio.

**Proposta.** Il saluto va su una riga propria sopra le icone *oppure* scende
da 34 a 28px quando non entra (c'è già `fitFont` in `utils/format.ts`);
mai puntini su una parola di 15 lettere. Sotto, in `body-m`, una riga
utile al posto del vuoto: «Hai ascoltato 1 h 20 min oggi» o il brano da
riprendere.

### 1.7 Messaggi d'errore in italiano, sempre

**Oggi.** Senza rete la Home mostra «Home non disponibile — fetch failed»:
il testo tecnico del motore arriva tale e quale.

**Proposta.** Una tabella unica in `utils/errors.ts` che traduce ogni
errore in titolo + spiegazione + azione:

| Causa | Titolo | Testo | Azione |
|---|---|---|---|
| nessuna rete | Sei offline | Puoi ascoltare i brani scaricati | Apri Scaricati |
| YouTube lento | YouTube non risponde | Di solito passa in un minuto | Riprova |
| sessione scaduta | Accedi di nuovo | L'accesso a Google è scaduto | Accedi |
| sconosciuto | Qualcosa non ha funzionato | Riprova; se continua, scrivici da «Dicci la tua» | Riprova |

**Fatto quando** nessuna stringa inglese o tecnica (`fetch`, `Error`,
codici HTTP) può arrivare sullo schermo.

### 1.8 Fogli dal basso

Regole comuni per tutti i 16 fogli (`*Sheet.vue`):
- maniglia 32×4dp, 8dp dal bordo;
- titolo `headline-s` centrato, sottotitolo `body-m` massimo 3 righe;
- pulsanti in fondo sempre M3, alti 56dp, distanza 10dp, quello principale
  a destra (oggi il «Vedi» dei toast e alcuni fogli usano ancora `pill`);
- contenuto più alto del 70% dello schermo: scorre dentro il foglio, i
  pulsanti restano fermi in fondo (come il nuovo sondaggio).

### 1.9 Stati di caricamento e vuoti

- Ogni lista ha uno scheletro con la **stessa geometria** del contenuto
  (stessa altezza di riga, stesso raggio di copertina), niente rotelline al
  centro dello schermo.
- Ogni pagina vuota ha: una forma M3 (come nelle impostazioni), un titolo
  che dice cosa manca e un pulsante che risolve. Esempio Statistiche con 0
  ascolti: «Le tue statistiche partono dal primo brano» → «Scegli cosa
  ascoltare».

### 1.10 Impostazioni

- In «Aiuto e info» l'ordine nel codice è Aiuto → Privacy → Informazioni,
  ma la pagina mostra prima Privacy: rimettere la guida in cima.
- Le spiegazioni lunghe (Aiuta a migliorare Deep, Volume uniforme) superano
  le 4 righe: una frase sotto il titolo e il resto dietro «Scopri di più».

### 1.11 Player

- Tempo trascorso e rimanente in cifre tabulari (`font-variant-numeric:
  tabular-nums` o carattere monospaziato per le cifre): oggi i numeri
  «ballano» mentre scorrono.
- Pressione lunga sulla copertina = menu del brano (stesso del ⋯), come
  nelle liste.

### 1.12 Verifica visiva prima di ogni versione

Una cartella `app/screens/` con screenshot di riferimento (Home, album,
player, coda, statistiche, impostazioni, 2 fogli) a 360dp e 412dp, colori
neutri e con una copertina rossa. Uno script Playwright sull'anteprima web
li rigenera e segnala le differenze: così una modifica ai token non rompe
una schermata senza che nessuno se ne accorga.

---

## Parte 2 — Funzioni nuove per chi usa l'app

Ordinate per rapporto valore / lavoro. «Lavoro» è indicativo: S = un giorno,
M = qualche giorno, L = una settimana o più.

### Da fare prima

1. **Sveglia con la musica** (M, Android). Imposti un'ora e una playlist o
   un mix; alle 7:00 parte piano e sale in 60 secondi. Usa `AlarmManager` e
   il motore già presente. È l'opposto del timer di spegnimento, che c'è già.
   📊 Verifica: quanti usano il timer di spegnimento.

2. **Notifica delle nuove uscite** (S). Lo scaffale «Nuove uscite per te»
   esiste già: una notifica il venerdì mattina («3 nuove uscite dai tuoi
   artisti») porta le persone a scoprirle. Spegnibile.

3. **Testi scaricati con i brani** (S). Chi scarica un album per il viaggio
   oggi resta senza testi offline. Salvare il testo sincronizzato accanto
   all'audio in `offline.ts`.

4. **Condividi una riga del testo** (S). Pressione lunga su una riga nei
   testi → immagine con la riga in Deep Display sui colori della copertina
   (la condivisione a immagine esiste già per le statistiche).

5. **Segnala un problema** (S). In «Dicci la tua», un pulsante che allega
   (con consenso) le ultime righe di log del motore e la versione, cifrate
   come le statistiche. Le segnalazioni «la musica si ferma» diventano
   correggibili.

### Poi

6. **Playlist condivisa con un amico** (L). Due persone aggiungono brani alla
   stessa playlist, sincronizzata dal relay cifrato come «Cosa ascoltano gli
   amici». 📊 Verifica: uso di Mix con un amico e Ascolta insieme.

7. **Modalità guida** (M). Per chi non ha Android Auto: schermata con tre
   pulsanti enormi (indietro, play, avanti), titolo grande, si apre da sola
   quando il telefono si collega al Bluetooth dell'auto.

8. **Profili audio per dispositivo** (M). Equalizzatore e volume uniforme
   diversi per cuffie, altoparlante e auto, scelti da soli quando cambia
   l'uscita.

9. **«Un anno fa oggi»** (S). In Statistiche e come scaffale in Home: cosa
   ascoltavi in questo giorno l'anno scorso. Usa la cronologia locale.

10. **Esporta e importa i tuoi dati** (S). Un file con libreria, playlist e
    cronologia, per chi non usa la sincronizzazione e cambia telefono.

### Prossimi passi (dicembre 2026)

- **Mix per la corsa** (L, rimandato). Brani al ritmo dei passi. Provato e poi
  tolto prima della 0.27. Cosa si è visto: Deezer pubblica i BPM per pochi
  brani, ma si ricavano dalle sue anteprime MP3 senza decodificare l'audio.
  Bastano le intestazioni dei blocchi: `global_gain` che sale rispetto ai due
  precedenti, più i blocchi corti (`block_type` 2), dà i colpi; si toglie la
  media mobile di un secondo e si cerca l'intervallo che si ripete
  (autocorrelazione su 1–4 battiti, 70–200 BPM). 320 KB per brano, circa 20 ms
  sul Mac. Su 23 brani noti quelli sbagliati avevano quasi tutti una chiarezza
  sotto 0,27: scartandoli il ritmo è affidabile. Metà e doppio del ritmo vanno
  bene per correre.
- **Passo dall'orologio** (M, dopo il mix). L'app Wear OS c'è già
  (`android/wear`): legge il passo dal sensore e lo manda al telefono con
  `WearHub`, così il mix segue la corsa. Serve un permesso in più
  sull'orologio e un aggiornamento della parte nativa.
- **Foto nei ricordi** (M). Oggi i ricordi sono solo testo: su Mac, Windows e
  iPhone il selettore di file accetta solo zip, json e csv.

### Da valutare con i dati

- **App per smartwatch / CarPlay / versione da browser**: sono già tra le
  scelte del sondaggio. Si decide quando ci sono abbastanza risposte.
- Funzioni che il cruscotto mostra **mai usate in 30 giorni**: prima di
  aggiungerne altre, capire se nessuno le trova (problema di UI, vedi 1.10)
  o se non servono (si possono togliere o nascondere).

---

## Ordine consigliato

1. 1.7 errori in italiano, 1.6 saluto, 1.5 etichette di accessibilità
   (piccoli, visibili a tutti).
2. 1.1–1.4 token: un lavoro per file, senza cambiare l'aspetto generale.
3. 1.12 screenshot di riferimento, per proteggere il lavoro fatto.
4. Funzioni 1–5.
5. Dopo 3–4 settimane di statistiche: rivedere la Parte 2 con i dati.
