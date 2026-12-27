/** Cosa scaricare e cosa togliere nello scarico automatico. Funzione pura (provata in app/test). */
const DAY = 86_400_000
/** un brano tolto non torna da solo per un mese */
const SKIP_MS = 30 * DAY
/** spazio da lasciare sempre libero sul telefono */
const KEEP_FREE = 1024 * 1048576
const TYPICAL_BYTES = 4.5 * 1048576
/** per giro: pochi alla volta, il resto al prossimo */
const BATCH = 25

/** scaricati da soli: 0 = chiesto, 1 = arrivato */
export type AutoIds = Record<string, 0 | 1>

export interface AutoInput<T extends { id: string }> {
  wanted: T[]
  downloaded: Set<string>
  pending: Set<string>
  auto: AutoIds
  /** brani tolti: fino a quando non riprenderli (ms) */
  skip: Record<string, number>
  bytes: number
  /** tetto scelto in Spazio, 0 = nessuno */
  limitMb: number
  /** byte liberi sul telefono, se si sanno */
  free?: number
}

export function planAutoDownload<T extends { id: string }>(i: AutoInput<T>, now = Date.now()) {
  const auto: AutoIds = {}
  const skip: Record<string, number> = {}
  for (const [id, until] of Object.entries(i.skip)) if (until > now) skip[id] = until
  for (const [id, seen] of Object.entries(i.auto)) {
    if (i.downloaded.has(id)) auto[id] = 1
    else if (i.pending.has(id)) auto[id] = seen
    // c'era e non c'è più: tolto a mano o dalle regole dello spazio
    else if (seen === 1) skip[id] = now + SKIP_MS
    // mai arrivato (errore): si riprova
  }
  const want = new Set(i.wanted.map((t) => t.id))
  const remove = Object.keys(auto).filter((id) => auto[id] === 1 && !want.has(id))
  for (const id of remove) delete auto[id]

  const missing = i.wanted.filter((t) => !i.downloaded.has(t.id) && !i.pending.has(t.id) && !skip[t.id])
  const avg = i.downloaded.size ? i.bytes / i.downloaded.size : TYPICAL_BYTES
  // si resta sotto il tetto: superarlo toglierebbe brani scaricati a mano
  const underLimit = i.limitMb ? i.limitMb * 1048576 * 0.95 - i.bytes : Infinity
  const underFree = i.free != null ? i.free - KEEP_FREE : Infinity
  const room = Math.floor(Math.min(underLimit, underFree) / Math.max(1, avg)) - i.pending.size
  const add = missing.slice(0, Math.max(0, Math.min(BATCH, room)))
  return { auto, skip, remove, add, full: missing.length > 0 && room <= 0 }
}
