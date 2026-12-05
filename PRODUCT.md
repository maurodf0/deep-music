# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

Mauro e una cerchia ristretta di amici e familiari, che ricevono l'APK a mano (nessuno store). Lo usano ogni giorno per ascoltare musica: in casa, in giro con le cuffie, in auto con Android Auto. Parlano italiano.

## Product Purpose

Deep Music porta tutto il catalogo di YouTube Music in un player curato, senza pubblicità nell'audio e senza niente da configurare: il motore gira dentro l'app. Funziona bene se chi la apre la preferisce alle app ufficiali per l'ascolto di tutti i giorni e la mostra agli altri.

## Positioning

Un'app musicale che cambia aspetto con la musica: la copertina in riproduzione ritinge l'intera interfaccia. Ha statistiche di ascolto vere con un riepilogo annuale da sfogliare, e un player Material 3 Expressive con forme che si trasformano, avanzamento ondulato e testi sincronizzati. L'interfaccia nel suo insieme è il motivo per sceglierla.

## Operating Context

- Ascolto in movimento (mini player, notifica, lock screen), in auto (Android Auto, comandi vocali), con Chromecast.
- Guest mode oppure accesso con Google per ritrovare «Mi piace», playlist e cronologia; scrobbling Last.fm facoltativo.
- Download offline di album e playlist.
- Anche su computer: app Windows (Electron) e Mac (Swift + WKWebView) con la stessa interfaccia, coda fissa a destra quando la finestra è larga. Libreria e statistiche si sincronizzano tra i dispositivi.
- Funzioni con gli amici, tutte facoltative e cifrate (il relay vede solo byte illeggibili): Ascolta insieme, Mix con un amico, Dedica un brano, Cosa ascoltano gli amici (solo per chi la attiva, amici aggiunti con un link o un codice).
- Landing (`landing/`, Nuxt statico su GitHub Pages) con la pagina dei link (`link.html`): spiega l'app, offre i download e apre i link condivisi (brani, album, inviti, dediche, amici) nell'app, o propone il download e YouTube Music a chi non ce l'ha.

## Capabilities and Constraints

- UI in Vue Lynx (pre-alpha, 0.5.x) dentro `app/src`; wrapper nativo Kotlin in `android/` (Media3, splash nativo `SplashView.kt`, `LoginActivity.kt`).
- Lynx non è un browser: niente `<audio>`, CSS limitato (niente `backdrop-filter`); animazioni con transition/keyframes CSS supportati da Lynx.
- Uso di API non ufficiali di YouTube Music: adatto a uso personale, non alla pubblicazione sugli store.
- Un ascolto conta dopo 30 secondi (o metà brano se più corto).
- Onboarding, obbligatorio: scelta finale tra accesso Google e ospite; nuovo passo per scegliere i gusti iniziali (generi/artisti) e personalizzare la Home.

## Brand Commitments

- Nome: Deep Music («DEEP»), logo in `app/src/components/DeepLogo.vue` / `logo.ts`.
- Il colore della copertina in riproduzione guida sempre l'accento; tema scuro come prima scelta; accento su ogni controllo attivo.
- Componenti Material 3 Expressive sempre attivi; in Aspetto lo «Stile dei colori» offre Material 3 (toni morbidi) o Accesi.
- Regole fisse: niente emoji nell'interfaccia (unica eccezione le reazioni di Ascolta insieme); testi semplici e in italiano, pensati anche per chi è poco pratico; titoli in «Deep Display», testi a peso 500; azioni e scelte nei fogli dal basso (`dk-sheet`) con pulsanti M3.

## Evidence on Hand

Nessuna testimonianza, numero di utenti o recensione: non inventarne.

## Product Principles

1. La musica comanda: copertina e riproduzione determinano colore e movimento.
2. Zero configurazione: si apre e suona, anche da ospite.
3. Ascolti veri: le statistiche sono un motivo per restare, non un'aggiunta.
4. Ogni schermata deve sembrare curata come il player.
