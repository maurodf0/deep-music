/**
 * Navigazione con le frecce del telecomando: si va all'elemento «.f» più
 * vicino nella direzione premuta, pesando di più lo scarto laterale (così
 * dal basso si scende dritti e non in diagonale).
 */
export type Dir = 'up' | 'down' | 'left' | 'right'

/** contenitore attivo (pagina, player a schermo intero, avvisi) */
let scope: () => HTMLElement = () => document.body
export function setScope(fn: () => HTMLElement) {
  scope = fn
}

function visible(el: HTMLElement) {
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

export function focusables(root: HTMLElement = scope()): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('.f')).filter((el) => !el.hasAttribute('disabled') && visible(el))
}

export function focus(el: HTMLElement | null | undefined, scroll = true) {
  if (!el) return false
  el.focus({ preventScroll: true })
  if (scroll) reveal(el)
  return true
}

/** porta in vista l'elemento: scaffali in orizzontale, pagina in verticale */
export function reveal(el: HTMLElement) {
  const row = el.closest<HTMLElement>('.shelf-row')
  if (row) {
    const r = el.getBoundingClientRect()
    const rr = row.getBoundingClientRect()
    const pad = 64
    if (r.left < rr.left + pad) row.scrollLeft -= rr.left + pad - r.left
    else if (r.right > rr.right - pad) row.scrollLeft += r.right - (rr.right - pad)
  }
  const page = el.closest<HTMLElement>('.scroll')
  if (page) {
    const r = el.getBoundingClientRect()
    const pr = page.getBoundingClientRect()
    // l'elemento resta a un terzo dall'alto: si vede cosa c'è sotto
    const target = pr.top + pr.height * 0.3
    if (r.top < pr.top + 80 || r.bottom > pr.bottom - 80) {
      const next = page.scrollTop + r.top - target
      // vicino all'inizio: si torna in cima, così il titolo della pagina resta visibile
      page.scrollTop = next < 260 ? 0 : next
    }
  }
}

export function move(dir: Dir): boolean {
  const items = focusables()
  const cur = document.activeElement as HTMLElement | null
  if (!cur || !items.includes(cur)) return focus(items[0])
  const a = cur.getBoundingClientRect()
  const ax = a.left + a.width / 2
  const ay = a.top + a.height / 2
  let best: HTMLElement | null = null
  let bestScore = Infinity
  for (const el of items) {
    if (el === cur) continue
    const b = el.getBoundingClientRect()
    const bx = b.left + b.width / 2
    const by = b.top + b.height / 2
    let main: number
    let side: number
    if (dir === 'right') {
      if (b.left < a.right - 4 && bx <= ax + 4) continue
      main = Math.max(0, b.left - a.right)
      side = Math.abs(by - ay)
    } else if (dir === 'left') {
      if (b.right > a.left + 4 && bx >= ax - 4) continue
      main = Math.max(0, a.left - b.right)
      side = Math.abs(by - ay)
    } else if (dir === 'down') {
      if (b.top < a.bottom - 4 && by <= ay + 4) continue
      main = Math.max(0, b.top - a.bottom)
      // stesso bordo sinistro o sovrapposizione: è «sotto»
      side = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right)) + Math.abs(b.left - a.left) * 0.15
    } else {
      if (b.bottom > a.top + 4 && by >= ay - 4) continue
      main = Math.max(0, a.top - b.bottom)
      side = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right)) + Math.abs(b.left - a.left) * 0.15
    }
    const score = main + side * 3
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  return focus(best)
}
