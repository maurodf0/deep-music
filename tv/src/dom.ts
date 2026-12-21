/** Piccolo aiuto per creare elementi (niente framework: le TV sono lente). */

// TV del 2019-2020 (Chromium 63-69): manca replaceChildren
if (!Element.prototype.replaceChildren) {
  Element.prototype.replaceChildren = function (this: Element, ...nodes: (Node | string)[]) {
    while (this.firstChild) this.removeChild(this.firstChild)
    this.append(...nodes)
  }
}
type Child = Node | string | number | null | undefined | false
type Props = Record<string, unknown> & { class?: string; style?: Partial<CSSStyleDeclaration> | Record<string, string> }

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = String(v)
    else if (k === 'style') Object.assign(el.style, v)
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener)
    else if (k === 'text') el.textContent = String(v)
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  const flat: Child[] = []
  for (const c of children) Array.isArray(c) ? flat.push(...c) : flat.push(c)
  for (const c of flat) {
    if (c == null || c === false) continue
    el.append(typeof c === 'object' ? c : document.createTextNode(String(c)))
  }
  return el
}

export function clear(el: Element) {
  while (el.firstChild) el.removeChild(el.firstChild)
}

/** Icone (tracciati 24×24) */
const ICONS: Record<string, string> = {
  home: 'M12 3 3 10v11h6v-6h6v6h6V10z',
  search: 'M10 2a8 8 0 0 1 6.3 12.9l5.4 5.4-1.4 1.4-5.4-5.4A8 8 0 1 1 10 2m0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12',
  library: 'M4 6H2v14a2 2 0 0 0 2 2h14v-2H4zm16-4H8a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2m-2 5h-3v5.5a2.5 2.5 0 1 1-1-2V5h4z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
  next: 'M6 6v12l8.5-6zm10 0h2v12h-2z',
  prev: 'M6 6h2v12H6zm3.5 6 8.5 6V6z',
  shuffle: 'M10.6 9.2 5.4 4 4 5.4l5.2 5.2zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4zm.3 9.4-1.4 1.4 3.1 3.1-2 2H20v-5.5l-2 2z',
  radio: 'M12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4M7.8 7.8l-1.4-1.4a8 8 0 0 0 0 11.2l1.4-1.4a6 6 0 0 1 0-8.4m8.4 0a6 6 0 0 1 0 8.4l1.4 1.4a8 8 0 0 0 0-11.2z',
  lyrics: 'M3 5h13v2H3zm0 4h13v2H3zm0 4h9v2H3zm15-2v6.2a2.5 2.5 0 1 0 2 2.4V13h2v-2z',
  fx: 'M11 2l2.2 6.3L19.5 10.5l-6.3 2.2L11 19l-2.2-6.3L2.5 10.5l6.3-2.2zm7.500 12l1 2.900 2.900 1-2.900 1-1 2.900-1-2.900-2.900-1 2.900-1z',
  queue: 'M3 6h14v2H3zm0 4h14v2H3zm0 4h9v2H3zm12 0v6l5-3z',
  tv: 'M3 5h18v12H3zm2 2v8h14V7zm3 12h8v2H8z',
}
export function icon(name: string, size = 32): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(ns, 'path')
  p.setAttribute('d', ICONS[name] ?? '')
  p.setAttribute('fill', 'currentColor')
  svg.append(p)
  return svg
}

export function time(sec: number | undefined): string {
  if (!sec || !isFinite(sec)) return '0:00'
  const s = Math.floor(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** copertina a dimensione utile (le URL di Google accettano =wN-hN) */
export function art(url: string | undefined, size = 544): string {
  if (!url) return ''
  return url.replace(/=w\d+-h\d+[^/]*$/, `=w${size}-h${size}-l90-rj`)
}
