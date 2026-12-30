/**
 * Scarica un blocco con un limite sul «silenzio»: non sul tempo totale.
 * Una rete lenta ma viva può impiegare più di 20 s per 1 MB e non va abortita;
 * una connessione che non manda più niente va scoperta in fretta (IDLE_MS)
 * e il blocco rifatto, invece di lasciare il lettore in caricamento.
 */
export const CONNECT_MS = 10_000
export const IDLE_MS = 8_000
export const TOTAL_MS = 90_000

export class StallError extends Error {
  constructor(what: string) {
    super(`blocco fermo: ${what}`)
  }
}

export async function fetchBlock(
  url: string,
  init: RequestInit,
  opts: { connectMs?: number; idleMs?: number; totalMs?: number } = {},
): Promise<{ ok: boolean; status: number; buf: Uint8Array }> {
  const { connectMs = CONNECT_MS, idleMs = IDLE_MS, totalMs = TOTAL_MS } = opts
  const ctl = new AbortController()
  let reason: StallError | null = null
  const stop = (what: string) => {
    reason = new StallError(what)
    ctl.abort()
  }
  const total = setTimeout(() => stop('troppo lento'), totalMs)
  let idle = setTimeout(() => stop('nessuna risposta'), connectMs)
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal })
    const chunks: Uint8Array[] = []
    let len = 0
    if (res.body) {
      const reader = res.body.getReader()
      for (;;) {
        clearTimeout(idle)
        idle = setTimeout(() => stop('nessun dato'), idleMs)
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        len += value.byteLength
      }
    }
    const buf = new Uint8Array(len)
    let at = 0
    for (const c of chunks) {
      buf.set(c, at)
      at += c.byteLength
    }
    return { ok: res.ok, status: res.status, buf }
  } catch (err) {
    throw reason ?? err
  } finally {
    clearTimeout(total)
    clearTimeout(idle)
  }
}
