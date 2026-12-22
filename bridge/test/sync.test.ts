/**
 * La sincronizzazione vera contro un finto GitHub: questo processo è un
 * dispositivo, il test fa la parte dell'altro scrivendo nel Gist.
 */
import assert from 'node:assert/strict'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { gunzipSync, gzipSync } from 'node:zlib'

const KEY = randomBytes(32)
const gists: Record<string, Record<string, { content: string }>> = { dati: {} }

const github = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const id = req.url?.match(/^\/gists\/(\w+)/)?.[1] ?? 'live'
  if (req.method === 'POST') gists[id] = {}
  if (req.method === 'PATCH') Object.assign((gists[id] ??= {}), JSON.parse(body).files)
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ id, files: gists[id] ?? {} }))
})

/* stesso formato «deep1:» del motore: se cambia, i dispositivi non aggiornati non leggono più */
function put(name: string, value: unknown) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', KEY, iv)
  const data = Buffer.concat([c.update(gzipSync(JSON.stringify(value))), c.final()])
  gists.dati![`${name}.deep`] = { content: 'deep1:' + Buffer.concat([iv, c.getAuthTag(), data]).toString('base64') }
}
function get<T>(name: string): T {
  const raw = Buffer.from(gists.dati![`${name}.deep`]!.content.slice(6), 'base64')
  const d = createDecipheriv('aes-256-gcm', KEY, raw.subarray(0, 12))
  d.setAuthTag(raw.subarray(12, 28))
  return JSON.parse(gunzipSync(Buffer.concat([d.update(raw.subarray(28)), d.final()])).toString()) as T
}

type Library = { liked: { id: string }[] }
const lib = (...ids: string[]): Library => ({ liked: ids.map((id) => ({ id })) })
const liked = (v: unknown) => (v as Library).liked.map((x) => x.id).sort()

const dir = mkdtempSync(path.join(tmpdir(), 'deep-sync-'))
let sync: typeof import('../src/sync.js')
let store: typeof import('../src/store.js')

/** un giro completo; il secondo copre un giro automatico già in corso */
async function round() {
  await sync.syncNow()
  await sync.syncNow()
  assert.equal(sync.syncStatus().lastError, '')
}

describe('sincronizzazione tra dispositivi', () => {
  before(async () => {
    await new Promise<void>((ok) => github.listen(0, '127.0.0.1', ok))
    process.env.DATA_DIR = dir
    process.env.DEEP_GITHUB_API = `http://127.0.0.1:${(github.address() as AddressInfo).port}`
    // importati dopo: leggono cartella e indirizzo al caricamento
    sync = await import('../src/sync.js')
    store = await import('../src/store.js')
    await store.writeState('library', lib('a', 'b'))
    await store.writeState('prefs', { theme: 'dark', bridgeUrl: 'http://qui' })
    sync.adoptCreds({ token: 'finto', gistId: 'dati', key: KEY.toString('base64'), account: false }, 'Prova')
  })

  after(() => {
    sync.leaveSync()
    github.closeAllConnections()
    github.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('carica i dati cifrati, senza le preferenze del dispositivo', async () => {
    await round()
    assert.deepEqual(liked(get('library')), ['a', 'b'])
    assert.deepEqual(get('prefs'), { theme: 'dark' })
  })

  it('unisce le aggiunte dei due dispositivi', async () => {
    put('library', lib('a', 'b', 'remoto'))
    await store.writeState('library', lib('a', 'b', 'locale'))
    await round()
    assert.deepEqual(liked(await store.readState('library')), ['a', 'b', 'locale', 'remoto'])
    assert.deepEqual(liked(get('library')), ['a', 'b', 'locale', 'remoto'])
  })

  it('un salvataggio dell’app basato sui dati vecchi non cancella quelli appena arrivati', async () => {
    sync.ackSync(Number.MAX_SAFE_INTEGER)
    put('library', lib('a', 'b', 'locale', 'remoto', 'appena-arrivato'))
    await round()
    // l'app non ha ancora ricaricato e salva la sua copia con un brano in più
    const merged = await sync.beforeLocalWrite('library', lib('a', 'b', 'locale', 'remoto', 'nuovo'))
    assert.deepEqual(liked(merged), ['a', 'appena-arrivato', 'b', 'locale', 'nuovo', 'remoto'])
  })

  it('una rimozione arriva e le preferenze locali restano', async () => {
    sync.ackSync(Number.MAX_SAFE_INTEGER)
    put('library', lib('b'))
    put('prefs', { theme: 'light' })
    await round()
    assert.deepEqual(liked(await store.readState('library')), ['b'])
    assert.deepEqual(await store.readState('prefs'), { theme: 'light', bridgeUrl: 'http://qui' })
  })

  it('un file illeggibile ferma il giro senza toccare i dati locali', async () => {
    gists.dati!['library.deep'] = { content: 'deep1:' + randomBytes(64).toString('base64') }
    await sync.syncNow()
    await sync.syncNow()
    assert.notEqual(sync.syncStatus().lastError, '')
    assert.deepEqual(liked(await store.readState('library')), ['b'])
  })
})
