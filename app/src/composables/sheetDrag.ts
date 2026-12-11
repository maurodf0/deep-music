import { ref } from 'vue-lynx'

/**
 * Le liste che scorrono dentro un drawer (playlist, note di versione…)
 * chiamano `blockSheetDrag` al tocco: quel gesto scorre la lista invece di
 * trascinare il drawer. Il tocco arriva prima al figlio e poi al drawer.
 */
let blockedAt = 0
export function blockSheetDrag() {
  blockedAt = Date.now()
}
export function consumeSheetBlock(): boolean {
  const b = Date.now() - blockedAt < 120
  blockedAt = 0
  return b
}

/**
 * Registro dei fogli aperti: il tasto indietro chiude quello più in alto e
 * un cambio di pagina li chiude tutti, qualunque foglio sia.
 */
/** quanti fogli sono aperti: mentre ce n'è uno, mini player e barra in basso si nascondono (i fogli delle pagine stanno sotto di loro) */
export const openSheets = ref(0)
const open: Array<{ id: number; z: number; at: number; close: () => void }> = []
let nextId = 1
export function registerSheet(z: number, close: () => void): () => void {
  const id = nextId++
  open.push({ id, z, at: Date.now(), close })
  openSheets.value = open.length
  return () => {
    const i = open.findIndex((s) => s.id === id)
    if (i >= 0) open.splice(i, 1)
    openSheets.value = open.length
  }
}
/** chiude il foglio più in alto; false se non ce n'è nessuno */
export function closeTopSheet(): boolean {
  if (!open.length) return false
  const top = open.reduce((a, b) => (b.z > a.z || (b.z === a.z && b.id > a.id) ? b : a))
  top.close()
  return true
}
/** chiude i fogli aperti da almeno `minAgeMs` (un foglio aperto da un link insieme alla pagina resta) */
export function closeAllSheets(minAgeMs = 0) {
  const now = Date.now()
  for (const s of [...open]) if (now - s.at >= minAgeMs) s.close()
}
