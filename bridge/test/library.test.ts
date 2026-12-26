import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import { deflateRawSync } from 'node:zlib'

import type { Track } from '../../shared/music.js'

const dir = mkdtempSync(path.join(tmpdir(), 'deep-lib-'))
process.env.DATA_DIR = dir
const { parseLibrary, readCsv } = await import('../src/libraryfile.js')
const { score } = await import('../src/import.js')
const { runQueue } = await import('../src/importall.js')
const { BLOCK, isWhole, keep, kept, readKept, recentInfo, setRecentLimit, storeKept } = await import('../src/audiocache.js')
const { backupInfo, makeBackup, parseBackup, restoreBackup } = await import('../src/backup.js')
const { readState, writeState } = await import('../src/store.js')

after(() => rmSync(dir, { recursive: true, force: true }))

/** ZIP minimo ma vero: intestazioni locali, indice e chiusura */
function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = []
  const index: Buffer[] = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name)
    const raw = Buffer.from(text)
    const data = deflateRawSync(raw)
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0)
    h.writeUInt16LE(8, 8)
    h.writeUInt32LE(data.length, 18)
    h.writeUInt32LE(raw.length, 22)
    h.writeUInt16LE(n.length, 26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(8, 10)
    c.writeUInt32LE(data.length, 20)
    c.writeUInt32LE(raw.length, 24)
    c.writeUInt16LE(n.length, 28)
    c.writeUInt32LE(at, 42)
    parts.push(h, n, data)
    index.push(c, n)
    at += 30 + n.length + data.length
  }
  const dirBuf = Buffer.concat(index)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 8)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(dirBuf.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, dirBuf, end])
}

describe('file della libreria', () => {
  it('legge lo ZIP di Spotify: playlist, preferiti, album e artisti', () => {
    const lib = parseLibrary(
      'my_spotify_data.zip',
      zip({
        'Spotify Account Data/Playlist1.json': JSON.stringify({
          playlists: [
            {
              name: 'Estate',
              items: [
                { track: { trackName: 'Azzurro', artistName: 'Adriano Celentano', albumName: 'Azzurro' }, episode: null },
                { track: null, episode: { episodeName: 'Un podcast' } },
              ],
            },
          ],
        }),
        'Spotify Account Data/YourLibrary.json': JSON.stringify({
          tracks: [{ artist: 'Mina', album: 'Mina', track: 'Se telefonando', uri: 'x' }],
          albums: [{ artist: 'Lucio Dalla', album: 'Dalla' }],
          artists: [{ name: 'Pino Daniele' }],
        }),
        'Spotify Account Data/StreamingHistory_music_0.json': 'non va letta',
      }),
    )
    assert.deepEqual(lib.playlists.map((p) => [p.name, p.tracks.length]), [['Estate', 1]])
    assert.equal(lib.liked[0]!.title, 'Se telefonando')
    assert.deepEqual(lib.albums, [{ artist: 'Lucio Dalla', album: 'Dalla' }])
    assert.deepEqual(lib.artists, ['Pino Daniele'])
  })

  it('legge i CSV, uno per playlist, con i preferiti a parte', () => {
    const head = 'Track Name,Album Name,Artist Name(s),Duration (ms)\n'
    const lib = parseLibrary('x.zip', zip({ 'liked_songs.csv': `${head}"Ciao, ciao",Disco,"A;B",200000\n`, 'viaggio.csv': `${head}Uno,Due,Tre,100000\n` }))
    assert.deepEqual(lib.liked[0], { title: 'Ciao, ciao', artist: 'A, B', album: 'Disco', duration: 200, sure: true })
    assert.equal(lib.playlists[0]!.name, 'viaggio')
  })

  it('CSV con virgolette, a capo e punto e virgola', () => {
    assert.deepEqual(readCsv('a;b\r\n"x ""y""";"riga\n due"\r\n'), [['a', 'b'], ['x "y"', 'riga\n due']])
  })

  it('un file che non c’entra dà un errore chiaro', () => {
    assert.throws(() => parseLibrary('foto.txt', Buffer.from('ciao')), /non ci sono playlist/)
    assert.throws(() => parseLibrary('rotto.zip', Buffer.from('PK\u0003\u0004 a metà')), /incompleto/)
  })
})

/** Lo stesso ZIP in formato ZIP64, come lo scrive chi crea l'archivio al volo */
function zip64(name: string, text: string): Buffer {
  const n = Buffer.from(name)
  const data = deflateRawSync(Buffer.from(text))
  const h = Buffer.alloc(30)
  h.writeUInt32LE(0x04034b50, 0)
  h.writeUInt16LE(8, 8)
  h.writeUInt16LE(n.length, 26)
  const c = Buffer.alloc(46)
  c.writeUInt32LE(0x02014b50, 0)
  c.writeUInt16LE(8, 10)
  for (const at of [20, 24, 42]) c.writeUInt32LE(0xffffffff, at)
  c.writeUInt16LE(n.length, 28)
  c.writeUInt16LE(28, 30)
  const extra = Buffer.alloc(28)
  extra.writeUInt16LE(1, 0)
  extra.writeUInt16LE(24, 2)
  extra.writeBigUInt64LE(BigInt(Buffer.byteLength(text)), 4)
  extra.writeBigUInt64LE(BigInt(data.length), 12)
  const cdAt = 30 + n.length + data.length
  const big = Buffer.alloc(56)
  big.writeUInt32LE(0x06064b50, 0)
  big.writeBigUInt64LE(1n, 32)
  big.writeBigUInt64LE(BigInt(cdAt), 48)
  const loc = Buffer.alloc(20)
  loc.writeUInt32LE(0x07064b50, 0)
  loc.writeBigUInt64LE(BigInt(cdAt + 46 + n.length + 28), 8)
  const end = Buffer.alloc(22, 0xff)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 20)
  return Buffer.concat([h, n, data, c, n, extra, big, loc, end])
}

describe('ZIP di Spotify particolari', () => {
  it('legge il formato ZIP64', () => {
    const lib = parseLibrary('x.zip', zip64('YourLibrary.json', JSON.stringify({ tracks: [{ artist: 'Mina', track: 'Se telefonando' }] })))
    assert.equal(lib.liked[0]!.title, 'Se telefonando')
  })
  it('se è l’archivio della cronologia lo dice', () => {
    for (const f of ['Spotify Extended Streaming History/Streaming_History_Audio_2020_1.json', 'MyData/endsong_0.json']) {
      assert.throws(() => parseLibrary('x.zip', zip({ [f]: '[]' })), /Dati dell'account/)
    }
  })
})

describe('abbinamento dei brani', () => {
  const t = (title: string, artist: string): Track => ({ id: title, title, artists: [{ name: artist }] })
  const want = { title: 'Hello', artist: 'Adele', sure: true }
  it('non accetta lo stesso titolo di un altro artista', () => {
    assert.equal(score(want, t('Hello', 'Lionel Richie')), 0)
    assert.ok(score(want, t('Hello', 'Adele')) >= 1.2)
  })
  it('preferisce l’originale a live e karaoke', () => {
    assert.ok(score(want, t('Hello', 'Adele')) > score(want, t('Hello (Live)', 'Adele')))
  })
  it('funziona con gli alfabeti non latini', () => {
    assert.ok(score({ title: '夜に駆ける', artist: 'YOASOBI', sure: true }, t('夜に駆ける', 'YOASOBI')) >= 1.2)
  })
})

describe('importazione con calma', () => {
  it('se YouTube blocca aspetta e non perde brani; un errore del brano lo salta', async () => {
    const got: Record<string, string | null> = {}
    let blocks = 3
    let waits = 0
    const task = (key: string, run: () => Promise<string | null>) => ({ key, run })
    await runQueue<string>(
      [
        ...Array.from({ length: 6 }, (_, i) =>
          task(`b${i}`, async () => {
            if (blocks-- > 0) throw new Error('Request to https://x failed with status code 403')
            return 'ok'
          }),
        ),
        task('rotto', async () => Promise.reject(new Error('risposta strana'))),
      ],
      { alive: () => true, result: (k, v) => (got[k] = v), waiting: (yes) => (waits += yes ? 1 : 0) },
      { gap: 1, pause: 5 },
    )
    assert.equal(Object.values(got).filter((v) => v === 'ok').length, 6)
    assert.equal(got.rotto, null)
    assert.ok(waits >= 1)
  })
  it('annullata, si ferma', async () => {
    let n = 0
    await runQueue([1, 2, 3, 4, 5].map((k) => ({ key: `${k}`, run: async () => (n++, null) })), { alive: () => n < 2, result: () => {}, waiting: () => {} }, { gap: 1, pause: 5 })
    assert.ok(n <= 3)
  })
})

describe('memoria degli ultimi ascolti', () => {
  const meta = (total: number) => ({ itag: 251, total, mime: 'audio/webm', quality: 'high' })
  const bytes = (n: number, seed: number) => new Uint8Array(n).map((_, i) => (i * 7 + seed) & 255)

  it('si completa a pezzi, anche in disordine, e restituisce gli stessi byte', async () => {
    const all = bytes(BLOCK * 2 + 1000, 1)
    const k = keep('uno', meta(all.length))!
    assert.ok(!isWhole(k))
    await Promise.all([storeKept('uno', k, BLOCK, all.slice(BLOCK)), storeKept('uno', k, 0, all.slice(0, BLOCK))])
    assert.ok(isWhole(kept('uno', 'high')))
    assert.deepEqual(await readKept('uno', k, 0, all.length - 1), all)
    assert.deepEqual(await readKept('uno', k, BLOCK - 5, BLOCK + 5), all.slice(BLOCK - 5, BLOCK + 6))
  })
  it('un pezzo incompleto non conta', async () => {
    const k = keep('due', meta(BLOCK * 2))!
    await storeKept('due', k, 10, bytes(BLOCK, 2))
    assert.equal(k.have, '00')
    assert.equal(await readKept('due', k, 0, 5), null)
  })
  it('cambiando qualità o file si ricomincia', () => {
    assert.equal(kept('uno', 'standard'), null)
    assert.equal(keep('uno', { ...meta(BLOCK), itag: 140 })!.have, '0')
  })
  it('oltre il limite escono i meno recenti; a zero si svuota', async () => {
    setRecentLimit(1)
    for (let i = 0; i < 5; i++) {
      const k = keep(`t${i}`, meta(BLOCK))!
      k.at = 1000 + i
      await storeKept(`t${i}`, k, 0, bytes(BLOCK, i))
    }
    assert.equal(kept('t0', 'high'), null)
    assert.ok(kept('t4', 'high'))
    assert.ok(recentInfo().bytes <= 1048576)
    assert.equal(setRecentLimit(0).bytes, 0)
    assert.equal(keep('x', meta(BLOCK)), null)
  })
})

describe('copia di sicurezza', () => {
  it('si ripristina unendo, senza togliere niente né toccare questo dispositivo', async () => {
    const song = (id: string) => ({ id, title: id, artists: [] })
    await writeState('library', { liked: [song('a')], playlists: [] })
    await writeState('prefs', { theme: 'x', bridgeUrl: 'http://vecchio', friendCode: 'segreto' })
    const text = JSON.stringify(await makeBackup())
    assert.ok(!text.includes('segreto') && !text.includes('vecchio'))
    const b = parseBackup(text)!
    assert.equal(backupInfo(b).liked, 1)
    await writeState('library', { liked: [song('b')], playlists: [] })
    await writeState('prefs', { theme: 'y', bridgeUrl: 'http://nuovo' })
    await restoreBackup(b)
    const lib = (await readState('library')) as { liked: { id: string }[] }
    assert.deepEqual(lib.liked.map((x) => x.id).sort(), ['a', 'b'])
    assert.deepEqual(await readState('prefs'), { theme: 'x', bridgeUrl: 'http://nuovo' })
  })
  it('un altro JSON non è una copia', () => assert.equal(parseBackup('{"a":1}'), null))
})
