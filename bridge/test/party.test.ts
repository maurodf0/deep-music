import assert from 'node:assert/strict'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'

import type { Track } from '../../shared/music.js'

/** Mini relay in stile ntfy: POST /argomento pubblica, GET /argomento/json trasmette i messaggi. */
function fakeRelay() {
  const subs = new Map<string, Set<ServerResponse>>()
  let n = 0
  const server = createServer((req, res) => {
    const topic = (req.url ?? '').split('/')[1]
    if (req.method === 'POST') {
      let body = ''
      req.on('data', (d) => (body += d))
      req.on('end', () => {
        const line = JSON.stringify({ id: `m${++n}`, event: 'message', time: Math.floor(Date.now() / 1000), message: body }) + '\n'
        for (const r of subs.get(topic) ?? []) r.write(line)
        res.end('{}')
      })
    } else {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' })
      res.write(JSON.stringify({ event: 'open' }) + '\n')
      if (!subs.has(topic)) subs.set(topic, new Set())
      subs.get(topic)!.add(res)
      req.on('close', () => subs.get(topic)?.delete(res))
    }
  })
  return new Promise<{ url: string; close: () => void }>((ok) =>
    server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => (server.closeAllConnections(), server.close()) })),
  )
}

const wait = async (cond: () => boolean, ms = 4000) => {
  const t = Date.now()
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('timeout')
    await new Promise((r) => setTimeout(r, 25))
  }
}

test('serata via QR: ricerca, richiesta, approvazione', async () => {
  const relay = await fakeRelay()
  process.env.DEEP_RELAY = relay.url
  const { derive, publish, subscribe } = await import('../src/relay.js')
  const t = await import('../src/together.js')

  const song: Track = { id: 'abc123xyz_1', title: 'Una canzone', artists: [{ name: 'Qualcuno' }], duration: 200 } as Track
  t.setPartySearcher(async (q) => (q === 'canzone' ? [song] : []))
  const { code } = t.startSession('Mauro')
  assert.equal(t.startParty()?.code, code)

  // l'ospite dal web
  const key = derive('key', code)
  const topic = `deep-${derive('topic', code).toString('hex').slice(0, 32)}`
  const got: any[] = []
  const sub = subscribe<any>(topic, key, 'all', (m) => got.push(m))
  const guest = { from: 'webguest', name: 'Giulia', role: 'guest' }
  await wait(() => sub.connected)

  await publish(topic, key, { ...guest, k: 'ask', q: 'canzone', rid: 'r1' })
  await wait(() => got.some((m) => m.k === 'found'))
  const found = got.find((m) => m.k === 'found')
  assert.equal(found.to, 'webguest')
  assert.equal(found.items[0].id, song.id)

  // un id mai restituito dalla ricerca non passa
  await publish(topic, key, { ...guest, k: 'req', id: 'inventato', rid: 'r2' })
  await wait(() => got.some((m) => m.k === 'ans' && m.id === 'inventato' && m.err === true))
  await publish(topic, key, { ...guest, k: 'req', id: song.id, rid: 'r1' })
  await wait(() => (t.sessionStatus() as any).requests.length === 1)
  const st = t.sessionStatus() as any
  assert.equal(st.requests[0].track.id, song.id)
  assert.equal(st.requests[0].name, 'Giulia')
  assert.ok(st.events.some((e: any) => e.kind === 'request'))

  // un secondo amico chiede lo stesso brano: una richiesta sola, con i due nomi
  await publish(topic, key, { ...guest, from: 'web2', name: 'Luca', k: 'req', id: song.id, rid: 'r3' })
  await wait(() => (t.sessionStatus() as any).requests[0].name === 'Giulia, Luca')

  // un ospite non può chiudere la serata fingendosi chi conduce
  await publish(topic, key, { ...guest, role: 'host', k: 'end' })
  // tante ricerche non consumano il limite delle proposte
  for (let i = 0; i < 9; i++) await publish(topic, key, { ...guest, k: 'ask', q: 'canzone', rid: `x${i}` })
  await wait(() => got.filter((m) => m.k === 'found').length === 8)
  const before = got.filter((m) => m.k === 'ans').length
  await publish(topic, key, { ...guest, k: 'req', id: 'altro', rid: 'r4' })
  await wait(() => got.filter((m) => m.k === 'ans').length === before + 1)
  assert.equal(t.sessionStatus().ended, false)

  // la risposta è una sola, per tutti quelli che l'avevano chiesto
  const r = t.answerRequest(song.id, true)
  assert.equal(r.track?.id, song.id)
  assert.equal(r.by, 'Giulia, Luca')
  await wait(() => got.some((m) => m.k === 'ans' && m.ok === true && !m.to && m.id === song.id))
  assert.equal((t.sessionStatus() as any).requests.length, 0)

  sub.close()
  t.leaveSession()
  relay.close()
})
