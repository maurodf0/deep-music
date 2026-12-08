/**
 * «Che brano è?»: qualche secondo registrato dal microfono del telefono
 * (WAV scritto dall'app) va al servizio di riconoscimento AudD; il brano
 * trovato si cerca poi su YouTube Music per poterlo ascoltare subito.
 *
 * AudD funziona anche senza chiave, con poche richieste al giorno; con una
 * chiave gratuita o a pagamento (https://dashboard.audd.io) il limite sale.
 * La chiave si imposta da Impostazioni e resta cifrata sul telefono.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import type { Track } from '../../shared/music.js'
import { toTrack } from './normalize.js'
import { seal, unseal } from './secret.js'
import { getYT } from './yt.js'

const DIR = process.env.DATA_DIR ?? path.resolve('data')
const FILE = path.join(DIR, 'recognize.json')
const API = 'https://api.audd.io/'

function token(): string {
  try {
    const raw = existsSync(FILE) ? readFileSync(FILE, 'utf8') : ''
    return raw ? (unseal<{ token?: string }>(raw).value?.token ?? '') : ''
  } catch {
    return ''
  }
}
export function recognizeStatus() {
  return { hasToken: !!token() }
}
export function setRecognizeToken(t: string) {
  mkdirSync(DIR, { recursive: true })
  if (!t.trim()) rmSync(FILE, { force: true })
  else writeFileSync(FILE, seal({ token: t.trim() }), { mode: 0o600 })
  return recognizeStatus()
}

export interface Recognized {
  title: string
  artist: string
  album?: string
  /** il brano su YouTube Music, se trovato */
  track?: Track
}

/** Riconosce il brano nel file audio (path locale del telefono). null = non riconosciuto. */
export async function recognizeFile(file: string): Promise<Recognized | null> {
  // solo i file scritti dall'app nella sua cache, niente percorsi arbitrari
  if (!/\/heard\.wav$/.test(file) || !existsSync(file)) throw new Error('registrazione non trovata')
  const audio = readFileSync(file)
  const form = new FormData()
  const t = token()
  if (t) form.append('api_token', t)
  form.append('file', new Blob([audio], { type: 'audio/wav' }), 'heard.wav')
  const res = await fetch(API, { method: 'POST', body: form })
  if (!res.ok) throw new Error(`servizio di riconoscimento non disponibile (${res.status})`)
  const data = (await res.json()) as {
    status?: string
    error?: { error_code?: number; error_message?: string }
    result?: { artist?: string; title?: string; album?: string } | null
  }
  if (data.status !== 'success') {
    const code = data.error?.error_code
    // 901/902: limite di richieste senza chiave (o chiave esaurita)
    if (code === 901 || code === 902) throw new Error('limite giornaliero raggiunto: aggiungi una chiave AudD in Impostazioni')
    throw new Error(data.error?.error_message || 'riconoscimento non riuscito')
  }
  const r = data.result
  if (!r?.title || !r.artist) return null
  const out: Recognized = { title: r.title, artist: r.artist, album: r.album }
  try {
    const yt = await getYT()
    const s: any = await yt.music.search(`${r.artist} ${r.title}`, { type: 'song' })
    for (const shelf of s?.contents ?? []) {
      for (const n of shelf.contents ?? []) {
        const tr = toTrack(n)
        if (tr && !tr.isVideo) {
          out.track = tr
          break
        }
      }
      if (out.track) break
    }
  } catch {
    /* si mostra comunque titolo e artista */
  }
  return out
}
