// Controlla che lo streaming da YouTube funzioni ancora.
// Per ogni brano di prova e per ogni metodo (client) prova a ottenere l'audio
// e a scaricarne un pezzo a 2 MB (dove i blocchi «a metà» falliscono).
// Esce con errore se per un brano nessun metodo funziona.
//
//   pnpm smoke            (oppure: tsx scripts/smoke-stream.ts [videoId…])
import { CLIENTS, resolveWith } from '../src/stream.ts'

const IDS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['dQw4w9WgXcQ', 'kJQP7kiw5Fk', 'fJ9rUzIMcZQ'] // brani molto noti e stabili

async function probe(id: string, client: (typeof CLIENTS)[number]) {
  const s = await resolveWith(id, client, false)
  if (!s) return 'nessuno stream'
  const at = Math.min(2 * 1024 * 1024, Math.max(0, (s.contentLength ?? 0) - 65536))
  const r = await fetch(s.url, { headers: { Range: `bytes=${at}-${at + 65535}`, 'User-Agent': s.ua } })
  const body = await r.arrayBuffer()
  if (r.status !== 206 || body.byteLength < 1024) return `HTTP ${r.status}`
  return null
}

let broken = 0
const working: Record<string, number> = {}
for (const id of IDS) {
  const ok: string[] = []
  for (const client of CLIENTS) {
    let err: string | null
    try {
      err = await probe(id, client)
    } catch (e) {
      err = String((e as Error)?.message ?? e).slice(0, 90)
    }
    console.log(`${id}  ${client.padEnd(11)} ${err ? `✗ ${err}` : '✓'}`)
    if (!err) {
      ok.push(client)
      working[client] = (working[client] ?? 0) + 1
    }
  }
  if (!ok.length) broken++
}

console.log(`\nmetodi funzionanti: ${Object.keys(working).join(', ') || 'nessuno'}`)
if (broken) {
  console.error(`\n${broken}/${IDS.length} brani senza alcun metodo funzionante`)
  process.exit(1)
}
process.exit(0)
