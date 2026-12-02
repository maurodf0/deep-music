/**
 * Traduzione dei testi delle canzoni (endpoint pubblico "gtx" di Google
 * Translate, senza chiave). Modulo portabile: usa solo `fetch`, così potrà
 * girare anche dentro l'app standalone.
 */
import { cached, HOUR } from './cache.js'

export interface Translation {
  /** lingua rilevata del testo originale (es. "en") */
  source: string
  target: string
  /** righe tradotte, allineate alle righe originali quando possibile */
  lines: string[]
  /** true se il numero di righe coincide con l'originale (vista interlineare) */
  aligned: boolean
}

const MAX_CHARS = 4800

const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'

/** Endpoint "gtx" (quello del widget di Google Translate). */
async function viaGtx(text: string, target: string) {
  const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'User-Agent': UA },
    body: `q=${encodeURIComponent(text)}`,
  })
  if (!res.ok) throw new Error(`traduzione non riuscita (${res.status})`)
  const data = (await res.json()) as [Array<[string, string]>, unknown, string]
  return { text: (data[0] ?? []).map((s) => s[0]).join(''), source: data[2] ?? 'auto' }
}

/** Riserva: endpoint dell'estensione Chrome (limiti separati). */
async function viaChromeExt(text: string, target: string) {
  const res = await fetch(`https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(target)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'User-Agent': UA },
    body: `q=${encodeURIComponent(text)}`,
  })
  if (!res.ok) throw new Error(`traduzione non riuscita (${res.status})`)
  const data = (await res.json()) as unknown
  // formato: [["testo tradotto","lingua"]] oppure ["testo tradotto"]
  const first = Array.isArray(data) ? data[0] : null
  if (Array.isArray(first)) return { text: String(first[0] ?? ''), source: String(first[1] ?? 'auto') }
  return { text: String(first ?? ''), source: 'auto' }
}

async function translateChunk(text: string, target: string): Promise<{ text: string; source: string }> {
  try {
    return await viaGtx(text, target)
  } catch (err) {
    console.warn('[translate] gtx:', (err as Error).message, '→ endpoint di riserva')
    return viaChromeExt(text, target)
  }
}

export function translate(text: string, target: string): Promise<Translation> {
  const key = `tr:${target}:${text.length}:${text.slice(0, 80)}:${text.slice(-80)}`
  return cached(key, 24 * HOUR, async () => {
    const original = text.split('\n')
    // blocchi entro il limite, tagliati sui fine riga
    const chunks: string[] = []
    let cur = ''
    for (const line of original) {
      if (cur.length + line.length + 1 > MAX_CHARS && cur) {
        chunks.push(cur)
        cur = ''
      }
      cur += (cur ? '\n' : '') + line
    }
    if (cur) chunks.push(cur)

    let source = 'auto'
    const out: string[] = []
    for (const c of chunks) {
      const r = await translateChunk(c, target)
      source = r.source
      out.push(r.text)
    }
    const lines = out.join('\n').split('\n')
    return { source, target, lines, aligned: lines.length === original.length }
  })
}
