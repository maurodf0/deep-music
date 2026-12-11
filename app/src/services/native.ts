/**
 * Integrazione con l'app host (Android): tasto indietro di sistema e
 * accesso all'account Google. In LynxExplorer / web questi moduli mancano.
 */
type Emitter = { addListener(name: string, cb: (payload: unknown) => void): void }

export function onNativeEvent(name: string, cb: (payload: unknown) => void) {
  try {
    ;(lynx.getJSModule('GlobalEventEmitter') as Emitter).addListener(name, cb)
  } catch {
    /* runtime senza eventi globali */
  }
}

function mod<K extends keyof NonNullable<typeof NativeModules>>(name: K) {
  try {
    return typeof NativeModules !== 'undefined' ? NativeModules?.[name] : undefined
  } catch {
    return undefined
  }
}

/** Manda l'app in background (nessuna schermata da chiudere). */
export function moveToBackground() {
  mod('DeepShare')?.background?.()
}

/** Permesso per le notifiche del player (Android 13+): no-op se già concesso. */
export function askNotifications() {
  mod('DeepShare')?.askNotifications?.()
}

/** Riavvia l'app per caricare un aggiornamento appena scaricato. */
export function restartApp(): boolean {
  const share = mod('DeepShare')
  if (!share?.restartApp) return false
  share.restartApp()
  return true
}

export function openExternal(url: string) {
  mod('DeepShare')?.openUrl?.(url)
}

/* ------------------------------------------------ aggiornamenti dell'APK */
export const canSelfInstall = () => !!mod('DeepUpdate')

/** Deep può installare aggiornamenti? `silent`: senza nemmeno la conferma di Android. */
export function installStatus(): Promise<{ canInstall: boolean; silent: boolean } | null> {
  const m = mod('DeepUpdate')
  if (!m) return Promise.resolve(null)
  return new Promise((resolve) =>
    m.status((json: string) => {
      try {
        resolve(JSON.parse(json))
      } catch {
        resolve(null)
      }
    }),
  )
}
export function allowInstalls() {
  mod('DeepUpdate')?.allowInstalls()
}
export function installApk(path: string) {
  mod('DeepUpdate')?.install(path)
}

export const canLogin = () => !!mod('DeepAuth')

/** Apre il login Google ufficiale; restituisce il cookie o '' se annullato. */
export function googleLogin(): Promise<string> {
  const auth = mod('DeepAuth')
  if (!auth) return Promise.resolve('')
  return new Promise((resolve) => auth.login((cookie: string) => resolve(cookie || '')))
}

export function googleLogout() {
  mod('DeepAuth')?.logout()
}

/* ------------------------------------------------------- vibrazioni leggere */
export type HapticKind = 'tap' | 'like' | 'tick' | 'grab' | 'off'
let lastHaptic = 0
/**
 * Vibrazione di sistema (Android; rispetta «Vibrazione al tocco» del telefono).
 * Altrove non fa nulla. Al massimo una ogni 40 ms, per non ronzare.
 */
let hapticsOn = true
/** interruttore in Aspetto: spento, niente vibrazioni dell'app */
export function setHapticsEnabled(on: boolean) {
  hapticsOn = on
}
export function haptic(kind: HapticKind = 'tap') {
  if (!hapticsOn) return
  const now = Date.now()
  if (now - lastHaptic < 40) return
  lastHaptic = now
  try {
    mod('DeepShare')?.haptic?.(kind)
  } catch {
    /* modulo vecchio senza vibrazione */
  }
}

/* ------------------------------------------------------- modalità comodino */
export const hasBedsideNative = () => !!mod('DeepBedside')
/** inizia ad ascoltare carica e inclinazione (evento "deepBedside") */
export function bedsideWatch() {
  mod('DeepBedside')?.watch?.()
}
/** schermo sempre acceso e barre di sistema nascoste */
export function keepAwake(on: boolean) {
  mod('DeepBedside')?.keepAwake?.(on)
}
/** luminosità 0.01–1, o -1 per quella di sistema */
export function dimScreen(level: number) {
  mod('DeepBedside')?.dim?.(level)
}

/* ------------------------------------------------ sveglia con la musica */
export interface AlarmConfig {
  on: boolean
  hour: number
  minute: number
  /** lunedì = 1 … domenica = 7; vuoto = tutti i giorni */
  days: number[]
  /** cosa suona: 'liked', 'recent' o 'local:<id playlist>' */
  source: string
  shuffle: boolean
}
export const canAlarm = () => !!mod('DeepAlarm')
export function setAlarm(cfg: AlarmConfig) {
  mod('DeepAlarm')?.set(JSON.stringify(cfg))
}
/** prossima suonata (ms), 0 = spenta */
export function nextAlarm(): Promise<number> {
  const m = mod('DeepAlarm')
  if (!m) return Promise.resolve(0)
  return new Promise((resolve) => m.next((at: number) => resolve(Number(at) || 0)))
}

/* ------------------------------------------------------------------- TV */

/** la TV usa il motore del telefono: c'è solo dove il motore si apre alla rete di casa (Android) */
export const canTv = () => !!mod('DeepCast')?.lanIp
/** indirizzo del telefono sul Wi-Fi ('' se non c'è o non serve: lo trova il motore) */
export function lanIp(): Promise<string> {
  const m = mod('DeepCast')
  if (!m?.lanIp) return Promise.resolve('')
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(''), 2000)
    m.lanIp!((ip: string) => {
      clearTimeout(t)
      resolve(String(ip ?? ''))
    })
  })
}
