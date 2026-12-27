/** Messaggi fra amici (brano del giorno, classifica), con un finto relay. */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'

describe('brano del giorno e classifica sul relay', () => {
  const topics: Record<string, string[]> = {}
  const relay = createServer(async (req, res) => {
    const topic = req.url!.split('/')[1]!.split('?')[0]!
    if (req.method === 'POST') {
      let b = ''
      for await (const c of req) b += c
      ;(topics[topic] ??= []).push(b)
      return void res.end('{}')
    }
    res.end((topics[topic] ?? []).map((message) => JSON.stringify({ event: 'message', message })).join('\n'))
  })
  let f: typeof import('../src/friends.js')
  before(async () => {
    await new Promise<void>((ok) => relay.listen(0, '127.0.0.1', ok))
    process.env.DEEP_RELAY = `http://127.0.0.1:${(relay.address() as AddressInfo).port}`
    f = await import('../src/friends.js')
  })
  after(() => relay.close())

  it('arrivano agli amici, il cuore torna a chi ha scelto, e il relay non legge niente', async () => {
    const [me, luca] = [f.newFriendCode(), f.newFriendCode()]
    const song = { id: 'vid', title: 'Canzone segreta', artist: 'A' }
    assert.ok((await f.shareDay(luca, 'Luca', '2026-12-27', song)).ok)
    const tracks = Array.from({ length: 10 }, (_, i) => ['12345678901', `${i}`.repeat(60), 'à'.repeat(40), 99] as [string, string, string, number])
    const artists = Array.from({ length: 8 }, () => ['è'.repeat(40), 999] as [string, number])
    assert.ok((await f.shareWeek(luca, 'Luca', { minutes: 300, plays: 80, tracks, artists })).ok, 'il messaggio più lungo possibile entra nel limite')
    const seen = await f.friendsStatus([luca], me)
    assert.equal(seen.days[0]!.track.title, 'Canzone segreta')
    assert.equal(seen.weeks[0]!.tracks.length, 10)
    // un messaggio nuovo non cancella lo stato di ascolto né lo inventa
    assert.equal(seen.friends.length, 0)
    assert.ok((await f.sendHeart(luca, me, 'Mauro', '2026-12-27', true)).ok)
    assert.deepEqual((await f.friendsStatus([], luca)).hearts.map((h) => [h.name, h.on]), [['Mauro', true]])
    assert.ok(!JSON.stringify(topics).includes('segreta'))
  })
})
