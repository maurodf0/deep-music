/// <reference types="@lynx-js/rspeedy/client" />

declare global {
  /** Iniettato da lynx.config.ts (source.define). */
  const __BRIDGE_URL__: string
  /** versione di questa interfaccia, da version.json */
  const __UI_VERSION__: string

  /** Informazioni di sistema esposte da Lynx (piattaforma, densità, dimensioni). */
  const SystemInfo:
    | {
        platform?: 'iOS' | 'Android' | 'web' | string
        pixelRatio?: number
        pixelWidth?: number
        pixelHeight?: number
        osVersion?: string
      }
    | undefined

  /**
   * Moduli nativi opzionali forniti dall'app host (vedi docs/native-audio.md).
   * In LynxExplorer non esistono: l'app ricade su motore simulato + bridge.
   */
  // eslint-disable-next-line no-var
  var NativeModules:
    | {
        DeepAudio?: {
          /** Carica e (opzionalmente) avvia uno stream. `meta` è JSON (titolo, artista, copertina, durata). */
          load(url: string, meta: string, autoplay: boolean): void
          play(): void
          pause(): void
          seek(seconds: number): void
          stop(): void
          setVolume?(v: number): void
          setGain?(g: number): void
          setCrossfade?(sec: number): void
          setEq?(preset: string): void
          /** 10 bande in dB (JSON), con margine e limitatore */
          setEqBands?(gains: string): void
          /** audio spaziale per le cuffie compatibili (Android 13+) */
          setSpatial?(on: boolean): void
          /** livello della musica per il player animato (evento «deepLevel») */
          setVisualizer?(on: boolean): void
          /** velocità e salto dei silenzi (podcast) */
          setPlayback?(rate: number, skipSilence: boolean): void
          fadeOutAndPause?(sec: number): void
          /** brani che seguono quello in corso (JSON), per proseguire se l'interfaccia viene chiusa */
          setUpcoming?(tracks: string, radio: boolean): void
          /** brano successivo già in fila (passaggio senza pause); meta vuoto = nessuno */
          setNext?(url: string, meta: string): void
          /** segue l'uscita audio (evento «deepOutput») */
          watchOutput?(): void
        }
        /** File scelti con il selettore di sistema */
        DeepFiles?: {
          pick(cb: (name: string) => void): void
          save(name: string, cb: (result: string) => void): void
          /** l'importazione continua anche ad app chiusa, con una notifica */
          importInBackground?(): void
        }
        /** Chromecast: stato con l'evento globale "deepCast" */
        DeepCast?: {
          startScan(): void
          stopScan(): void
          select(routeId: string): void
          disconnect(): void
          /** indirizzo del telefono sul Wi-Fi, "" se non c'è */
          lanIp?(cb: (ip: string) => void): void
        }
        /** Foglio di condivisione di sistema e appunti. `share` riceve JSON { title, text, url, image } */
        DeepShare?: {
          share(payload: string): void
          copy(text: string): void
          openUrl?(url: string): void
          /** manda l'app in background */
          background?(): void
          /** condivide lo schermo come immagine (ritaglio in px logici) */
          shareScreen?(title: string, cropTop: number, cropBottom: number): void
          /** card di condivisione disegnata dall'app (immagine + testo); payload JSON */
          shareCard?(payload: string): void
          /** Android: impostazione "Apri link supportati" dell'app */
          openLinkSettings?(): void
          /** riapre l'app da capo (dopo un aggiornamento) */
          restartApp?(): void
          /** vibrazione leggera di sistema: tap, like, tick, grab, off */
          haptic?(kind: string): void
        }
        /** Modalità comodino: carica e inclinazione (evento "deepBedside"), schermo acceso e attenuato */
        DeepBedside?: {
          watch?(): void
          unwatch?(): void
          keepAwake?(on: boolean): void
          dim?(level: number): void
        }
        /** Ricerca a voce e microfono per «Che brano è?» (eventi deepVoice / deepHeard) */
        DeepVoice?: {
          listen(): void
          hear(seconds: number): void
          stopHearing(): void
        }
        /** Sveglia con la musica (AlarmManager) */
        DeepAlarm?: {
          set(json: string): void
          next(cb: (at: number) => void): void
        }
        /** Aggiornamenti dell'APK dall'app (PackageInstaller) */
        DeepUpdate?: {
          /** callback(json { canInstall, silent }) */
          status(callback: (json: string) => void): void
          /** impostazione «Installa app sconosciute» per Deep */
          allowInstalls(): void
          install(path: string): void
        }
        /** Login Google (pagina ufficiale) → cookie di music.youtube.com */
        DeepAuth?: {
          login(callback: (cookie: string) => void): void
          logout(): void
        }
        NativeLocalStorageModule?: {
          setStorageItem(key: string, value: string): void
          getStorageItem(key: string, callback: (value: string) => void): void
          clearStorage(): void
        }
      }
    | undefined
}

declare module '@lynx-js/types' {
  interface GlobalProps {
    /** Altezza della safe area superiore, se l'host la fornisce. */
    safeAreaTop?: number
    safeAreaBottom?: number
    bridgeUrl?: string
    /** chiave di sessione del motore (cambia a ogni avvio dell'app) */
    engineKey?: string
    /** app installata con motore interno */
    standalone?: boolean
  }
}

export {}
