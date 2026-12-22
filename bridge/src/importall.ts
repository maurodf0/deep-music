/**
 * Importazione di una libreria intera (vedi libraryfile.ts).
 *
 * Migliaia di brani da cercare uno per uno su YouTube Music: il lavoro va
 * avanti in disparte mentre si usa l'app, si salva man mano e, se l'app si
 * chiude, riprende da dov'era alla prossima apertura. Se YouTube comincia a
 * rifiutare le ricerche si aspetta, invece di segnare i brani come mancanti.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import type { CollectionCard, Track } from '../../shared/music.js'
import { fixArtworks } from './artwork.js'
import { matchTrack, overlap, type ForeignTrack } from './import.js'
import type { ForeignLibrary } from './libraryfile.js'
import { toCollection } from './normalize.js'
import { getYT } from './yt.js'

const DIR = path.join(process.env.DATA_DIR ?? path.resolve('data'), 'import')
const FILE = path.join(DIR, 'job.json')
/*
 * Con calma: troppe ricerche ravvicinate e YouTube blocca per un po' tutto
 * l'indirizzo di casa, anche «Cerca» nell'app. Circa tre brani al secondo; se
 * comincia a rifiutare ci si ferma, ogni volta più a lungo.
 */
const PARALLEL = 2
const GAP_MS = 350
const PAUSE_MS = 60_000
const PAUSE_MAX = 15 * 60_000
/** non è colpa del brano: YouTube rifiuta o manca la rete */
const BLOCKED = /status code (403|429|5\d\d)|fetch failed|ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|network/i

interface Job {
  id: string
  at: number
  library: ForeignLibrary
  /** risultati per chiave (vedi keyOf); null = cercato e non trovato */
  found: Record<string, Track | CollectionCard | null>
  state: 'running' | 'done'
}
type Task = { key: string; run: () => Promise<Track | CollectionCard | null> }

const keyOf = (t: ForeignTrack) => `t|${t.artist}|${t.title}`.toLowerCase()
const albumKey = (a: { artist: string; album: string }) => `a|${a.artist}|${a.album}`.toLowerCase()
const artistKey = (n: string) => `r|${n}`.toLowerCase()

let job: Job | null = null
let working = false
let waiting = false
let total = 0

function save() {
  if (!job) return
  mkdirSync(DIR, { recursive: true })
  writeFileSync(`${FILE}.tmp`, JSON.stringify(job))
  renameSync(`${FILE}.tmp`, FILE)
}

/** Il primo risultato che è davvero quell'album o quell'artista. */
async function findCard(query: string, kind: 'album' | 'artist', title: string, by = ''): Promise<CollectionCard | null> {
  const yt = await getYT()
  const res: any = await yt.music.search(query, { type: kind })
  for (const sec of (res?.contents ?? []) as any[]) {
    for (const n of (sec.contents ?? []) as any[]) {
      const c = toCollection(n)
      if (!c || c.kind !== kind || overlap(title, c.title) < 0.99) continue
      if (by && !overlap(by, c.subtitle ?? '')) continue
      return c
    }
  }
  return null
}

function tasksOf(j: Job): Task[] {
  const out = new Map<string, Task>()
  const lib = j.library
  const track = (t: ForeignTrack) => out.set(keyOf(t), { key: keyOf(t), run: () => matchTrack(t) })
  // prima i preferiti, poi le playlist: se ci si ferma a metà c'è già il meglio
  lib.liked.forEach(track)
  for (const p of lib.playlists) p.tracks.forEach(track)
  for (const a of lib.albums) out.set(albumKey(a), { key: albumKey(a), run: () => findCard(`${a.album} ${a.artist}`, 'album', a.album, a.artist) })
  for (const n of lib.artists) out.set(artistKey(n), { key: artistKey(n), run: () => findCard(n, 'artist', n) })
  return [...out.values()]
}

const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))

/** Esegue le ricerche con calma. Un blocco non fa perdere brani: si aspetta e si riprova. */
export async function runQueue<T>(
  todo: { key: string; run: () => Promise<T | null> }[],
  on: { alive: () => boolean; result: (key: string, value: T | null) => void; waiting: (yes: boolean) => void },
  pace = { gap: GAP_MS, pause: PAUSE_MS },
): Promise<void> {
  let next = 0
  let strikes = 0
  let pause: Promise<void> | null = null
  const worker = async () => {
    while (next < todo.length && on.alive()) {
      const task = todo[next++]
      for (let tries = 1; on.alive(); ) {
        if (pause) await pause
        await sleep(pace.gap)
        if (pause) continue
        try {
          on.result(task.key, await task.run())
          strikes = 0
          break
        } catch (e) {
          if (BLOCKED.test(e instanceof Error ? `${e.message} ${(e.cause as Error | undefined)?.message ?? ''}` : String(e))) {
            pause ??= (async () => {
              on.waiting(true)
              const end = Date.now() + Math.min(PAUSE_MAX, pace.pause * 2 ** strikes++)
              // a scatti: annullando non resta niente in attesa
              while (Date.now() < end && on.alive()) await sleep(Math.min(1000, end - Date.now()))
              pause = null
              on.waiting(false)
            })()
          } else if (++tries > 3) {
            on.result(task.key, null)
            break
          }
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, worker))
}

async function work() {
  const j = job
  if (!j || working || j.state === 'done') return
  working = true
  try {
    const all = tasksOf(j)
    total = all.length
    let sinceSave = 0
    await runQueue(all.filter((t) => !(t.key in j.found)), {
      alive: () => job === j,
      waiting: (yes) => (waiting = yes),
      result: (key, value) => {
        j.found[key] = value
        if (++sinceSave >= 25) {
          sinceSave = 0
          save()
        }
      },
    })
    if (job !== j) return
    const tracks = Object.values(j.found).filter((x): x is Track => !!x && 'artists' in x)
    await fixArtworks(tracks, 120).catch(() => {})
    j.state = 'done'
    save()
  } finally {
    working = false
    waiting = false
  }
  // annullato e ripartito con un altro file mentre si finiva
  if (job && job !== j) void work()
}

export function startImport(library: ForeignLibrary) {
  job = { id: Date.now().toString(36), at: Date.now(), library, found: {}, state: 'running' }
  total = tasksOf(job).length
  save()
  void work()
  return importStatus()
}

export function importStatus() {
  if (!job) return { state: 'none' as const }
  const values = Object.values(job.found)
  return {
    state: job.state,
    id: job.id,
    total,
    done: values.length,
    missing: values.filter((v) => v === null).length,
    waiting,
    playlists: job.library.playlists.length,
  }
}

/** Playlist (senza doppioni), brani preferiti, album e artisti: ciò che va in Libreria. */
export function importResult() {
  if (!job || job.state !== 'done') return null
  const j = job
  const list = (from: ForeignTrack[]) => {
    const seen = new Set<string>()
    const tracks: Track[] = []
    for (const f of from) {
      const t = j.found[keyOf(f)] as Track | null | undefined
      if (t && !seen.has(t.id)) {
        seen.add(t.id)
        tracks.push(t)
      }
    }
    return tracks
  }
  const missing = [...new Map([...j.library.liked, ...j.library.playlists.flatMap((p) => p.tracks)].map((t) => [keyOf(t), t])).entries()]
    .filter(([k]) => !j.found[k])
    .map(([, t]) => `${t.artist} - ${t.title}`)
  return {
    id: j.id,
    liked: list(j.library.liked),
    playlists: j.library.playlists.map((p) => ({ name: p.name, total: p.tracks.length, tracks: list(p.tracks) })).filter((p) => p.tracks.length),
    saved: [...j.library.albums.map((a) => j.found[albumKey(a)]), ...j.library.artists.map((n) => j.found[artistKey(n)])].filter((c): c is CollectionCard => !!c),
    missing,
  }
}

/** Importata nella Libreria (o annullata): non serve più. */
export function dropImport() {
  job = null
  rmSync(FILE, { force: true })
  return { ok: true }
}

/** All'avvio: riprende un'importazione lasciata a metà. */
export function resumeImport() {
  try {
    if (!existsSync(FILE)) return
    job = JSON.parse(readFileSync(FILE, 'utf8')) as Job
    total = tasksOf(job).length
    // prima la musica: si riparte quando l'app è già aperta
    if (job.state === 'running') setTimeout(() => void work(), 8000).unref?.()
  } catch {
    job = null
  }
}
