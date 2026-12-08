# Deep per la TV

## Android TV / Google TV

La stessa interfaccia è dentro l'app Android (`TvActivity`, icona nel
launcher della TV). Ogni release ha un APK per la TV, `Deep-Music-x.y.z-tv.apk`,
con anche il motore a 32 bit (molte TV, Chromecast con Google TV compreso, lo
sono). Si installa con l'app *Downloader* o con `adb install`, si apre Deep e
si collega al telefono da Impostazioni → TV con il codice sullo schermo.

`node tv/build.mjs` prepara `tv/dist`, che Gradle copia negli asset (`tv/`).
Indietro e i tasti multimediali del telecomando arrivano dall'activity alla
pagina con `window.deepTvKey(nome)`; per uscire la pagina chiama
`DeepAndroid.exit()`.

## Samsung TV (Tizen)

App per i televisori Samsung (Tizen 5 o più recente, cioè dal 2019) con
un'interfaccia pensata per il telecomando: barra laterale, scaffali di
copertine, pagine di album e artisti, ricerca e un player a tutto schermo
con il testo sincronizzato. Dopo 8 secondi senza tasti il player diventa
uno «schermo ambiente» con la sola copertina e il testo.

## Come funziona

La TV non può far girare il motore di Deep: usa quello del **telefono
Android**, sulla stessa rete Wi-Fi.

1. La TV mostra un codice di 8 caratteri e lo ascolta sul relay (ntfy),
   come «Ascolta insieme».
2. Sul telefono: Impostazioni → TV → scrivi il codice. Il motore crea una
   chiave lunga e casuale per quella TV e gliela manda insieme al proprio
   indirizzo, cifrati (AES-256-GCM) con il codice.
3. Da lì la TV parla direttamente con il telefono su
   `http://<telefono>:8787/tv/<chiave>/…`: solo musica, testi, copertine e
   libreria in lettura (elenco in `bridge/src/tv.ts`). Account, impostazioni,
   statistiche e sincronizzazione restano chiusi.
4. Se l'indirizzo del telefono cambia, all'avvio l'app lo ripubblica per ogni
   TV abbinata e la TV lo ritrova da sola.

Il telefono deve restare acceso con Deep aperto (anche in background).

## Telecomando

| Tasto | Cosa fa |
| --- | --- |
| Frecce, OK | muoversi e scegliere |
| Indietro | pagina precedente; due volte dalla Home per uscire |
| Play/Pausa, ⏮ ⏭ | comandi della musica, ovunque |
| ⏪ ⏩ | indietro / avanti di 15 secondi |
| Canale su/giù | brano successivo / precedente |

## Prepararla

```sh
cd bridge && pnpm install   # serve esbuild del motore
cd .. && node tv/build.mjs  # crea tv/dist
```

Prova nel browser (anche senza TV): servi `tv/dist` con un server statico e
aprila a 1920×1080; le frecce della tastiera fanno da telecomando, Esc è
«Indietro».

## Installarla sulla TV

Serve **Tizen Studio** (con l'estensione *Samsung TV* e un certificato
Samsung, gratuito, dal Certificate Manager).

1. Sulla TV: app **App** → scrivi `12345` con il telecomando → attiva la
   *Modalità sviluppatore* e inserisci l'indirizzo IP del computer, poi
   riavvia la TV.
2. Sul computer, collega la TV e installa:

```sh
sdb connect <ip-della-tv>
tizen package -t wgt -s <nome-profilo-certificato> -- tv/dist
tizen install -n tv/dist/Deep.wgt -t <nome-della-tv-in-sdb-devices>
```

Per pubblicarla sul Samsung Apps TV Seller Office serve un account venditore
e la revisione di Samsung.
