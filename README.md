# DEEP Music

Un lettore musicale per Android (e Mac / iPhone) costruito sopra il catalogo di
YouTube Music: copertine che colorano tutta l'interfaccia, Material 3
Expressive, testi sincronizzati, coda, download offline, Chromecast e
statistiche d'ascolto. Tutto gira **sul telefono**: nessun server da tenere
acceso.

> Progetto personale e non ufficiale. Usa le API interne di YouTube tramite
> [youtubei.js](https://github.com/LuanRT/YouTube.js): non è affiliato a
> Google o YouTube e va usato solo a scopo personale.

---

## Installazione

1. Apri l'ultima [release](https://github.com/maurodf0/deep-music/releases/latest)
2. Scarica `Deep-Music-x.y.z.apk` e installalo (Android 8 o successivo)

Fatto. Da qui in poi **gli aggiornamenti arrivano dentro l'app**: all'apertura
compare un avviso con le novità e il pulsante «Aggiorna ora». Lo trovi anche in
*Impostazioni → Aiuto e info → Cerca aggiornamenti*.

## Cosa c'è

| | |
|---|---|
| **Home** | Mix personali, ascoltati di recente, mood e generi, sezioni riordinabili |
| **Player** | Copertina a tutto schermo che «vola» dal mini player, colori presi dalla copertina, barra a onda, gesti |
| **Testi** | Sincronizzati parola per parola (LRCLIB), con traduzione |
| **Coda** | Riordino, «riproduci dopo», radio infinita dal brano in corso |
| **Libreria** | Brani che ti piacciono, playlist, album, artisti, playlist intelligenti e con regole tue, ricordi legati ai brani |
| **Offline** | Download dei brani per ascoltarli senza rete, anche automatico con il Wi-Fi |
| **Audio** | Qualità standard / alta (Opus) / massima, crossfade, equalizzatore, timer di spegnimento |
| **Dispositivi** | Come Spotify Connect: con la sincronizzazione attiva suona un solo dispositivo, gli altri (telefono, Mac, PC) ne sono il telecomando; «Ascolta qui» riprende la musica alla stessa posizione |
| **Amici** | Ascolta insieme, brano del giorno, classifica della settimana, playlist e mix in comune |
| **Altro** | Chromecast, Android Auto, scrobbling Last.fm, riepilogo annuale stile «Wrapped», widget |

## Come funziona

```
┌──────────────────────── telefono ────────────────────────┐
│                                                          │
│  Interfaccia (Vue + Lynx)  ──fetch──▶  Motore (Node.js)   │──▶ YouTube Music
│   app/                                  bridge/           │
│        ▲                                   │              │
│        └──── audio nativo (ExoPlayer) ◀────┘ proxy audio  │
└──────────────────────────────────────────────────────────┘
```

- **`app/`** — l'interfaccia, scritta in Vue 3 e resa nativa da
  [Lynx](https://lynxjs.org) (niente WebView).
- **`bridge/`** — il «motore»: un piccolo server [Hono](https://hono.dev) che
  parla con YouTube Music tramite youtubei.js e fa da proxy per l'audio. Sul
  telefono gira dentro l'app con [nodejs-mobile](https://github.com/nodejs-mobile/nodejs-mobile),
  in locale con `pnpm dev`.
- **`android/`** — l'app Android (Kotlin): avvia il motore, ospita
  l'interfaccia, riproduce l'audio con Media3/ExoPlayer, Android Auto, Cast.
- **`desktop/`, `ios/`** — gli stessi pezzi impacchettati per Mac e iPhone.
- **`shared/`** — tipi e caratteri condivisi.

### Resistere ai cambiamenti di YouTube

YouTube cambia spesso le regole per ottenere l'audio. Deep si difende così:

- **Più metodi in fila.** Ogni brano viene chiesto a cinque client diversi
  (VisionOS, iOS, YouTube Music web, TV, Android VR): se uno viene bloccato si
  passa al successivo, sempre sullo *stesso* file, così la riproduzione non si
  rompe a metà. Se li blocca tutti, si rifà la sessione da zero.
- **Controllo quotidiano.** Un'azione GitHub
  ([`youtube-watch.yml`](.github/workflows/youtube-watch.yml)) prova ogni
  giorno lo streaming. Se esce una nuova versione di youtubei.js e i test
  passano, apre da sola una pull request pronta da unire. Se lo streaming è
  rotto e non c'è una correzione, apre una segnalazione.
- **Correzioni senza reinstallare.** Una volta unita la correzione, arriva a
  tutti con l'aggiornamento nell'app (vedi sotto).

### Aggiornamenti nell'app

Interfaccia e motore sono JavaScript, quindi si possono aggiornare senza un
nuovo APK:

1. si alza la versione in [`version.json`](version.json) e si scrivono le
   novità in [`CHANGELOG.md`](CHANGELOG.md);
2. al push su `main`, [`release.yml`](.github/workflows/release.yml) compila
   tutto e pubblica una release con interfaccia, motore, APK e un manifesto
   `update.json` **firmato** (ed25519);
3. l'app controlla la release all'avvio, mostra le novità, scarica i file,
   verifica firma e hash e si riavvia sulla versione nuova.

Se un aggiornamento non riesce ad avviarsi tre volte di fila, l'app torna da
sola alla versione precedente. Quando cambia la parte nativa (campo `native`
in `version.json`) l'avviso propone invece di scaricare il nuovo APK.

## Sviluppo

Serve Node 20+ e [pnpm](https://pnpm.io).

```bash
# motore (http://localhost:8787)
cd bridge && pnpm install && pnpm dev

# interfaccia: QR per LynxExplorer + anteprima web
cd app && pnpm install && pnpm dev
```

L'anteprima nel browser è su
`http://localhost:3000/__web_preview?casename=main.web.bundle`. Su un telefono
fisico indica l'indirizzo del motore in *Impostazioni*.

Variabili utili del motore: `PORT`, `YT_LANG` (predefinita `it`),
`YT_LOCATION` (`IT`), `DATA_DIR`, `LASTFM_KEY` / `LASTFM_SECRET`.

```bash
cd bridge && pnpm smoke     # lo streaming da YouTube funziona ancora?
cd bridge && pnpm typecheck
cd bridge && pnpm test        # unione e sincronizzazione (con un finto GitHub)
cd app && pnpm typecheck
node scripts/check-lynx.mjs    # funzioni che il motore di Lynx non ha
```

### Compilare l'APK

Prerequisiti: Android SDK, NDK 28.2, CMake 3.22, JDK 17 e le librerie di
[nodejs-mobile v18.20.4](https://github.com/nodejs-mobile/nodejs-mobile/releases/tag/v18.20.4)
estratte in `android/vendor/nodejs-mobile` (cartelle `bin/` e `include/`).

```bash
cd bridge && node scripts/build-mobile.mjs   # motore → bridge/dist/bridge.mjs
cd app && pnpm build                         # interfaccia → app/dist/main.lynx.bundle
cd android && ./gradlew assembleRelease      # → app/build/outputs/apk/release/
```

La firma si legge da `android/keystore.properties` (non nel repo:
`storeFile`, `storePassword`, `keyAlias`, `keyPassword`) oppure dalle
variabili `DEEP_KEYSTORE_FILE`, `DEEP_KEYSTORE_PASSWORD`, `DEEP_KEY_ALIAS`,
`DEEP_KEY_PASSWORD`.

### Mac e iPhone

```bash
desktop/build-web.sh          # interfaccia web condivisa
desktop/mac/build.sh          # app Mac
ios/build.sh [device]         # app iPhone (simulatore o dispositivo)
```

La release contiene anche `Deep-Music-<versione>-ios-unsigned.ipa`, costruito
da [`ios.yml`](.github/workflows/ios.yml) dopo ogni release. Non è firmato:
per installarlo su iPhone serve AltStore, Sideloadly o un certificato tuo.

### Pubblicare una versione

Segreti del repository richiesti da `release.yml`:

| Segreto | Cosa contiene |
|---|---|
| `DEEP_KEYSTORE_BASE64` | il keystore Android in base64 |
| `DEEP_KEYSTORE_PASSWORD`, `DEEP_KEY_ALIAS`, `DEEP_KEY_PASSWORD` | credenziali del keystore |
| `OTA_SIGNING_KEY` | chiave privata ed25519 (PEM) che firma `update.json` |

La chiave pubblica corrispondente è dentro l'app
([`android/node/main.mjs`](android/node/main.mjs)): un aggiornamento firmato con
un'altra chiave viene scartato.

## Struttura

```
app/        interfaccia (Vue 3 + Lynx)
bridge/     motore: API YouTube Music, proxy audio, testi, offline, aggiornamenti
android/    app Android (Kotlin, Media3, nodejs-mobile)
desktop/    app Mac e interfaccia web condivisa
ios/        app iPhone
shared/     tipi e caratteri condivisi
scripts/    strumenti di rilascio (manifesto firmato)
docs/       note tecniche
```

## Licenza e crediti

Codice personale, condiviso a scopo di studio. Il carattere dei titoli è
distribuito con la sua licenza in [`shared/fonts/LICENSE.txt`](shared/fonts/LICENSE.txt).
Grazie a [youtubei.js](https://github.com/LuanRT/YouTube.js),
[Lynx](https://lynxjs.org), [nodejs-mobile](https://github.com/nodejs-mobile/nodejs-mobile)
e [LRCLIB](https://lrclib.net).
