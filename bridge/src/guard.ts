/**
 * Protezione del motore nelle app (Android, iPhone, Mac).
 *
 * L'app che avvia il motore genera a ogni avvio una chiave di sessione
 * (ENGINE_KEY) e la passa sia al motore sia all'interfaccia. Con la chiave
 * impostata il motore:
 *  - risponde solo da 127.0.0.1 (eccezione: /cast/<token>/ per il Chromecast);
 *  - accetta solo Host locali (blocca il DNS rebinding);
 *  - rifiuta richieste con un'Origin estranea (siti aperti nel browser);
 *  - chiede la chiave su /api/* (header x-deep-key), così le altre app e i
 *    processi locali non leggono account, stato e preferenze.
 *
 * Senza ENGINE_KEY (sviluppo: `pnpm dev`) resta tutto aperto come prima.
 */
import { timingSafeEqual } from 'node:crypto'
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context, MiddlewareHandler } from 'hono'

import { trustedRequests } from './tv.js'

const KEY = process.env.ENGINE_KEY ?? ''
const CAST = process.env.CAST_TOKEN ?? ''
delete process.env.ENGINE_KEY

/** true nelle app installate (chiave di sessione presente). */
export const locked = KEY.length >= 16

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

function sameKey(given: string | undefined) {
  if (!given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(KEY)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Origini ammesse: la pagina servita dal motore stesso (Mac / iPhone) e gli
 * schemi propri delle app (es. lynx://), che nessun sito web può produrre.
 * Rifiutate: qualsiasi sito http(s) esterno, file:// e "null".
 */
const WEB_SCHEMES = new Set(['http:', 'https:', 'file:', 'data:', 'blob:', 'about:', 'chrome-extension:', 'moz-extension:', 'safari-web-extension:'])
export function allowedOrigin(origin: string, port: number) {
  try {
    const u = new URL(origin)
    if (!WEB_SCHEMES.has(u.protocol)) return true
    return u.protocol === 'http:' && LOCAL_HOSTS.has(u.hostname) && Number(u.port) === port
  } catch {
    return false
  }
}

const deny = (c: Context, why: string) => {
  if (process.env.LOG !== '0') console.warn(`[guard] 403 ${c.req.method} ${c.req.path}: ${why}`)
  return c.text('forbidden', 403)
}

/** Percorsi senza chiave: salute, interfaccia web, stream audio (letti da <audio>/ExoPlayer). */
const PUBLIC = (p: string, method: string) =>
  p === '/health' || p.startsWith('/app/') || p.startsWith('/fonts/') || p === '/app' || (method === 'GET' && /^\/api\/stream\/[^/]+$/.test(p))

export function guard(port: number): MiddlewareHandler {
  return async (c, next) => {
    // passaggio interno /tv/<chiave>/api/… → /api/… (chiave e percorso già controllati in index.ts)
    if (trustedRequests.has(c.req.raw)) return next()
    if (!locked) return next()
    const path = c.req.path
    // la TV abbinata: la chiave si controlla nella route /tv/… (tv.ts)
    const cast = (CAST && path.startsWith(`/cast/${CAST}/`)) || path.startsWith('/tv/')

    const addr = getConnInfo(c).remote.address ?? ''
    if (!LOOPBACK.has(addr) && !cast) return deny(c, `indirizzo ${addr}`)
    if (cast) return next()

    const host = (c.req.header('host') ?? '').replace(/:\d+$/, '')
    if (!LOCAL_HOSTS.has(host)) return deny(c, `host ${host}`)

    const origin = c.req.header('origin')
    if (origin && !allowedOrigin(origin, port)) return deny(c, `origine ${origin}`)

    if (!PUBLIC(path, c.req.method) && !sameKey(c.req.header('x-deep-key'))) {
      if (process.env.LOG !== '0') console.warn(`[guard] 401 ${c.req.method} ${path}`)
      return c.json({ error: 'sessione non valida' }, 401)
    }
    return next()
  }
}
