# Modulo nativo `DeepAudio`

Lynx non ha un elemento `<audio>`. Per sentire la musica l'app host (iOS/Android) deve registrare un
**Native Module** chiamato `DeepAudio`. Il lato JS è già pronto in
[`app/src/services/audio.ts`](../app/src/services/audio.ts): se `NativeModules.DeepAudio` esiste viene
usato automaticamente, altrimenti l'app usa il motore simulato (UI funzionante, nessun suono).

> LynxExplorer non permette di aggiungere moduli nativi: serve un'app host propria
> (vedi "Integrate with Existing Apps" su lynxjs.org, oppure un fork di LynxExplorer).

## Contratto JS → nativo

| Metodo | Firma | Note |
| --- | --- | --- |
| `load` | `load(url: string, meta: string, autoplay: boolean)` | `url` = `http://<bridge>/api/stream/<videoId>` (AAC in MP4, supporta Range). `meta` è JSON: `{ id, title, artist, album?, artwork?, duration? }` |
| `play` | `play()` | |
| `pause` | `pause()` | |
| `seek` | `seek(seconds: number)` | |
| `stop` | `stop()` | rilascia il player |

## Eventi nativo → JS

Un solo evento globale, `deepAudio`, con un oggetto (o la sua stringa JSON) come primo parametro:

```jsonc
{ "type": "state", "state": "loading" | "playing" | "paused" | "ended" | "error", "error": "…" }
{ "type": "progress", "position": 12.4, "duration": 201.0, "buffered": 80.0 }   // ~4 volte al secondo
{ "type": "remote", "command": "play" | "pause" | "toggle" | "next" | "previous" | "seek", "position": 30 }
```

- iOS: `[lynxView sendGlobalEvent:@"deepAudio" withParams:@[payload]]`
- Android: `lynxView.sendGlobalEvent("deepAudio", JavaOnlyArray.of(payload))`

Gli eventi `remote` arrivano dalla lock screen, dal Centro di Controllo, dalle cuffie e da CarPlay/Android
Auto: il JS li gestisce già (`stores/player.ts`), così la coda resta in un unico posto.

## iOS (Swift)

- `AVPlayer` + `AVPlayerItem(url:)`: riproduce l'MP4 AAC del bridge e gestisce da sé le richieste Range.
- `AVAudioSession.sharedInstance().setCategory(.playback)` e la capability **Background Modes → Audio**.
- `MPNowPlayingInfoCenter` (titolo, artista, copertina, durata, posizione) e `MPRemoteCommandCenter`
  (play/pause/next/previous/changePlaybackPosition), che inoltrano a JS come eventi `remote`.
- Il bridge è HTTP in rete locale: aggiungi un'eccezione ATS (`NSAllowsLocalNetworking`) in `Info.plist`.
- Gli stream di YouTube sono MP4 frammentati (DASH). AVPlayer li riproduce in download progressivo,
  ma va verificato sul dispositivo: se un brano non parte, la strada alternativa è far generare al
  bridge una playlist HLS.

```swift
@objcMembers
public final class DeepAudioModule: NSObject, LynxModule {
  public static var name: String { "DeepAudio" }
  public static var methodLookup: [String: String] {
    [
      "load": NSStringFromSelector(#selector(load(_:meta:autoplay:))),
      "play": NSStringFromSelector(#selector(play)),
      "pause": NSStringFromSelector(#selector(pause)),
      "seek": NSStringFromSelector(#selector(seek(_:))),
      "stop": NSStringFromSelector(#selector(stop)),
    ]
  }
  // load(_:meta:autoplay:) → AVPlayer, addPeriodicTimeObserver ogni 0.25 s → evento "progress"
}
// registrazione: [globalConfig registerModule:DeepAudioModule.class];
```

## Android (Kotlin)

- **Media3**: `ExoPlayer` dentro un `MediaSessionService` (servizio in foreground con notifica
  multimediale), così la riproduzione continua con lo schermo spento.
- `MediaSession` espone i comandi di sistema e li inoltra a JS come eventi `remote`.
- Permessi: `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `INTERNET`; per l'HTTP in chiaro
  verso il bridge serve `android:usesCleartextTraffic="true"` (o una network security config limitata
  all'IP del bridge).

```kotlin
class DeepAudioModule(context: Context) : LynxModule(context) {
  @LynxMethod fun load(url: String, meta: String, autoplay: Boolean) { /* MediaItem + prepare() */ }
  @LynxMethod fun play() { /* player.play() */ }
  @LynxMethod fun pause() { /* player.pause() */ }
  @LynxMethod fun seek(seconds: Double) { /* player.seekTo((seconds * 1000).toLong()) */ }
  @LynxMethod fun stop() { /* player.stop(); release */ }
}
// registrazione: LynxEnv.inst().registerModule("DeepAudio", DeepAudioModule::class.java)
```

## Persistenza locale (facoltativa)

Se l'host registra anche `NativeLocalStorageModule` (l'esempio ufficiale della documentazione Lynx),
`services/storage.ts` salva libreria, statistiche e preferenze anche sul dispositivo, oltre che sul bridge.
