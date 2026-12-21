import { onBeforeUnmount } from 'vue-lynx'

/**
 * Versione web (Mac, Windows, iPhone): il trascinamento delle barre lo segue la
 * pagina (desktop/web/shell.js) e arriva come evento «deepScrub». Lì il mouse
 * non genera tocchi e i tocchi non hanno la x relativa di Android. Su Android
 * l'evento non arriva mai e valgono i normali touchstart/move/end.
 */
export interface ScrubHandlers {
  start(ratio: number): void
  move(ratio: number): void
  end(ratio: number): void
  cancel(): void
}

type Emitter = {
  addListener(name: string, cb: (payload: unknown) => void): void
  removeListener?(name: string, cb: (payload: unknown) => void): void
}

export function useMouseScrub(id: string, on: ScrubHandlers) {
  const listener = (payload: unknown) => {
    const e = (typeof payload === 'string' ? JSON.parse(payload) : payload) as { id?: string; phase?: keyof ScrubHandlers; ratio?: number }
    if (e?.id !== id || !e.phase) return
    if (e.phase === 'cancel') on.cancel()
    else on[e.phase](Math.max(0, Math.min(1, Number(e.ratio) || 0)))
  }
  let emitter: Emitter | undefined
  try {
    emitter = lynx.getJSModule('GlobalEventEmitter') as Emitter
    emitter.addListener('deepScrub', listener)
  } catch {
    /* runtime senza eventi globali */
  }
  onBeforeUnmount(() => emitter?.removeListener?.('deepScrub', listener))
}
