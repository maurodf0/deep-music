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
