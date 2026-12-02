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
