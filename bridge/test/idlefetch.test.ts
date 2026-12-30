import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, it } from 'node:test'
import { fetchBlock, StallError } from '../src/idlefetch.js'

const serve = (h: Parameters<typeof createServer>[1]) =>
  new Promise<{ url: string; close: () => void }>((ok) => {
    const srv = createServer(h).listen(0, '127.0.0.1', () =>
      ok({ url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/`, close: () => { srv.closeAllConnections(); srv.close() } }),
    )
  })

describe('blocchi con limite sul silenzio', () => {
  it('un download che si pianta a metà viene scoperto in fretta', async () => {
    const s = await serve((_q, r) => { r.writeHead(200, { 'Content-Length': 1000 }); r.write(Buffer.alloc(400)) })
    const t = Date.now()
    await assert.rejects(fetchBlock(s.url, {}, { idleMs: 300 }), StallError)
    assert.ok(Date.now() - t < 1500)
    s.close()
  })
  it('una rete lenta ma viva non viene abortita, anche oltre il vecchio limite', async () => {
    const s = await serve((_q, r) => {
      r.writeHead(200, { 'Content-Length': 10 })
      let n = 0
      const i = setInterval(() => { r.write('x'); if (++n === 10) { clearInterval(i); r.end() } }, 100)
    })
    const r = await fetchBlock(s.url, {}, { idleMs: 300 })
    assert.equal(r.buf.length, 10)
    s.close()
  })
  it('il server che non risponde affatto si abbandona', async () => {
    const s = await serve(() => {})
    await assert.rejects(fetchBlock(s.url, {}, { connectMs: 300 }), StallError)
    s.close()
  })
  it('i codici di errore passano senza eccezioni', async () => {
    const s = await serve((_q, r) => { r.writeHead(403); r.end() })
    const r = await fetchBlock(s.url, {})
    assert.equal(r.status, 403)
    s.close()
  })
})
