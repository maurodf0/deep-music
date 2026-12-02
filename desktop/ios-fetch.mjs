/**
 * Node su iPhone (nodejs-mobile, senza JIT) non ha WebAssembly, che il fetch
 * integrato (undici) usa per il parser HTTP. Qui: un WebAssembly "vuoto" perché
 * undici si carichi (servono solo Request/Response/Headers) e un fetch basato
 * su http/https con redirect, gzip/br/deflate, body, AbortSignal.
 */
import http from 'node:http'
import https from 'node:https'
import zlib from 'node:zlib'
import { Readable } from 'node:stream'

if (typeof globalThis.WebAssembly === 'undefined') {
  const no = () => Promise.reject(new Error('WebAssembly non disponibile'))
  globalThis.WebAssembly = {
    compile: no, instantiate: no, validate: () => false,
    Module: class { constructor() { throw new Error('WebAssembly non disponibile') } },
    Instance: class { constructor() { throw new Error('WebAssembly non disponibile') } },
    Memory: class {}, Table: class {}, Global: class {},
    CompileError: Error, LinkError: Error, RuntimeError: Error,
  }
}

const agents = {
  'http:': new http.Agent({ keepAlive: true, maxSockets: 64 }),
  'https:': new https.Agent({ keepAlive: true, maxSockets: 64 }),
}

async function bodyOf(input, init) {
  const b = init?.body
  if (b != null) {
    if (typeof b === 'string') return { data: Buffer.from(b), type: 'text/plain;charset=UTF-8' }
    if (b instanceof URLSearchParams) return { data: Buffer.from(b.toString()), type: 'application/x-www-form-urlencoded;charset=UTF-8' }
    if (b instanceof ArrayBuffer) return { data: Buffer.from(b) }
    if (ArrayBuffer.isView(b)) return { data: Buffer.from(b.buffer, b.byteOffset, b.byteLength) }
    return { data: Buffer.from(await new Response(b).arrayBuffer()) }
  }
  if (typeof input !== 'string' && !(input instanceof URL) && input.method && !['GET', 'HEAD'].includes(input.method)) {
    const buf = Buffer.from(await input.clone().arrayBuffer())
    return buf.length ? { data: buf } : null
  }
  return null
}

export async function fetchImpl(input, init = {}) {
  const isReq = typeof input !== 'string' && !(input instanceof URL)
  let url = new URL(isReq ? input.url : String(input))
  let method = (init.method ?? (isReq ? input.method : 'GET')).toUpperCase()
  const headers = new Headers(isReq ? input.headers : undefined)
  if (init.headers) new Headers(init.headers).forEach((v, k) => headers.set(k, v))
  const signal = init.signal ?? (isReq ? input.signal : undefined)
  let body = await bodyOf(input, init)
  if (body?.type && !headers.has('content-type')) headers.set('content-type', body.type)
  if (!headers.has('accept-encoding')) headers.set('accept-encoding', 'gzip, deflate, br')

  for (let hop = 0; hop < 10; hop++) {
    const res = await new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      const lib = url.protocol === 'http:' ? http : https
      const h = {}
      headers.forEach((v, k) => (h[k] = v))
      if (body) h['content-length'] = String(body.data.length)
      const req = lib.request(url, { method, headers: h, agent: agents[url.protocol] }, resolve)
      req.on('error', reject)
      const onAbort = () => req.destroy(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      signal?.addEventListener('abort', onAbort, { once: true })
      req.on('close', () => signal?.removeEventListener('abort', onAbort))
      if (body) req.write(body.data)
      req.end()
    })
    const status = res.statusCode ?? 0
    const loc = res.headers.location
    if (loc && [301, 302, 303, 307, 308].includes(status) && (init.redirect ?? 'follow') === 'follow') {
      res.resume()
      url = new URL(loc, url)
      if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) { method = 'GET'; body = null }
      continue
    }
    let stream = res
    const enc = String(res.headers['content-encoding'] ?? '').toLowerCase()
    if (enc === 'gzip' || enc === 'x-gzip') stream = res.pipe(zlib.createGunzip())
    else if (enc === 'br') stream = res.pipe(zlib.createBrotliDecompress())
    else if (enc === 'deflate') stream = res.pipe(zlib.createInflate())
    const rh = new Headers()
    for (const [k, v] of Object.entries(res.headers)) {
      if (v == null) continue
      if (['content-encoding', 'content-length'].includes(k) && stream !== res) continue
      Array.isArray(v) ? v.forEach((x) => rh.append(k, x)) : rh.set(k, String(v))
    }
    const nullBody = [101, 204, 205, 304].includes(status) || method === 'HEAD'
    const out = new Response(nullBody ? null : Readable.toWeb(stream), { status, statusText: res.statusMessage, headers: rh })
    Object.defineProperty(out, 'url', { value: url.href })
    return out
  }
  throw new TypeError('troppi reindirizzamenti')
}

Object.defineProperty(globalThis, 'fetch', { value: fetchImpl, writable: true, configurable: true })
