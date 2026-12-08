/**
 * Playlist con gli amici. Ogni telefono ha la sua copia della playlist e
 * pubblica sul relay (cifrate, via bridge/src/sharedlist.ts) le modifiche
 * fatte qui; riceve quelle degli altri e le unisce: per ogni brano vince
 * l'operazione più recente tra «aggiunto» e «tolto».
 *
 * Il relay tiene i messaggi solo per qualche ora: per questo chi apre la
 * playlist ripubblica ogni tanto l'intera copia, e subito quando arriva
 * qualcuno di nuovo («hello»).
 */
import { watch } from 'vue-lynx'

import type { Track } from '../../../shared/music'
import { api } from '../api/client'
import { useLibraryStore, type LocalPlaylist, type SharedState } from '../stores/library'
import { usePrefsStore } from '../stores/prefs'
import { artistNames } from '../utils/format'
import { deepLink } from './share'

type Op =
  | { t: 'add'; at: number; id: string; n: string; s?: string; al?: string; w?: string; d?: number; by?: string }
  | { t: 'rm'; at: number; id: string; by?: string }
  | { t: 'name'; at: number; name: string; by?: string }
  | { t: 'hello'; at: number; by?: string }

const SNAP_EVERY = 6 * 3600_000

function myName() {
  const p = usePrefsStore().state
  return (p.displayName || p.togetherName || 'Un amico').slice(0, 24)
}

const addOp = (t: Track, at: number, by?: string): Op => ({
  t: 'add',
  at,
  id: t.id,
  n: t.title.slice(0, 80),
  s: artistNames(t.artists, '').slice(0, 60) || undefined,
  al: t.album?.name?.slice(0, 60),
  w: t.artwork,
  d: t.duration,
  by,
})
const trackOf = (o: Extract<Op, { t: 'add' }>): Track => ({
  id: o.id,
  title: o.n,
  artists: o.s ? o.s.split(', ').map((name) => ({ name })) : [],
  album: o.al ? { name: o.al } : undefined,
  artwork: o.w,
  duration: o.d,
})
const alive = (e: { a: number; r?: number }) => e.a > (e.r ?? 0)

/** brani aggiunti o tolti qui dall'ultima sincronizzazione */
function localDiff(pl: LocalPlaylist, sh: SharedState): Op[] {
  const now = Date.now()
  const by = myName()
  const ops: Op[] = []
  const here = new Set(pl.tracks.map((t) => t.id))
  for (const t of pl.tracks) {
    const e = sh.entries[t.id]
    if (!e || !alive(e)) {
      sh.entries[t.id] = { ...(e ?? {}), a: now, by }
      ops.push(addOp(t, now, by))
    }
  }
  for (const [id, e] of Object.entries(sh.entries)) {
    if (alive(e) && !here.has(id)) {
      e.r = now
      ops.push({ t: 'rm', at: now, id, by })
    }
  }
  return ops
}

function snapshot(pl: LocalPlaylist, sh: SharedState): Op[] {
  const byId = new Map(pl.tracks.map((t) => [t.id, t]))
  const ops: Op[] = [{ t: 'name', at: sh.nameAt, name: pl.name, by: myName() }]
  for (const [id, e] of Object.entries(sh.entries)) {
    const t = byId.get(id)
    if (alive(e) && t) ops.push(addOp(t, e.a, e.by))
    else if (e.r) ops.push({ t: 'rm', at: e.r, id })
  }
  return ops
}

/** unisce le operazioni ricevute; @returns se è arrivato qualcuno di nuovo da salutare */
function merge(pl: LocalPlaylist, sh: SharedState, ops: Op[]): boolean {
  const meta = new Map<string, Track>()
  const members = new Set(sh.members)
  let hello = false
  for (const o of ops) {
    if (o.by) members.add(o.by)
    if (o.t === 'add') {
      const e = (sh.entries[o.id] ??= { a: 0 })
      if (o.at > e.a) {
        e.a = o.at
        e.by = o.by
      }
      meta.set(o.id, trackOf(o))
    } else if (o.t === 'rm') {
      const e = (sh.entries[o.id] ??= { a: 0 })
      e.r = Math.max(e.r ?? 0, o.at)
    } else if (o.t === 'name') {
      if (o.at > sh.nameAt && o.name.trim()) {
        sh.nameAt = o.at
        pl.name = o.name.trim().slice(0, 80)
      }
    } else if (o.t === 'hello' && o.at > sh.lastSnap && o.by !== myName()) hello = true
  }
  sh.members = [...members].slice(0, 30)
  // si ricostruisce l'elenco: ordine attuale, poi i nuovi in ordine di aggiunta
  const kept = pl.tracks.filter((t) => sh.entries[t.id] && alive(sh.entries[t.id]))
  const have = new Set(kept.map((t) => t.id))
  const added = Object.entries(sh.entries)
    .filter(([id, e]) => alive(e) && !have.has(id) && meta.has(id))
    .sort((a, b) => a[1].a - b[1].a)
    .map(([id]) => meta.get(id)!)
  if (added.length || kept.length !== pl.tracks.length) {
    pl.tracks = [...kept, ...added]
    pl.updatedAt = Date.now()
  }
  return hello
}

const busy = new Set<string>()
/** Sincronizza una playlist condivisa: manda le modifiche fatte qui, riceve quelle degli altri. */
export async function syncShared(plId: string, opts: { forceSnap?: boolean } = {}): Promise<string | null> {
  const lib = useLibraryStore()
  const pl = lib.getPlaylist(plId)
  const sh = pl?.shared
  if (!pl || !sh || busy.has(plId)) return null
  busy.add(plId)
  try {
    const out = localDiff(pl, sh)
    // nome cambiato qui dall'ultima volta
    if (sh.nameAt > sh.lastSync) out.push({ t: 'name', at: sh.nameAt, name: pl.name, by: myName() })
    const res = await api.shared.pull(sh.code)
    const hello = merge(pl, sh, res.ops as Op[])
    // dopo l'unione: quello che è cambiato qui va mandato agli altri
    const extra = localDiff(pl, sh)
    let ops = [...out, ...extra]
    if (opts.forceSnap || hello || Date.now() - sh.lastSnap > SNAP_EVERY) {
      ops = snapshot(pl, sh)
      sh.lastSnap = Date.now()
    }
    if (ops.length) await api.shared.push(sh.code, ops)
    sh.lastSync = Date.now()
    return null
  } catch (e) {
    return (e as Error).message
  } finally {
    busy.delete(plId)
  }
}

/** Rende condivisa una tua playlist; @returns il link d'invito */
export async function sharePlaylist(plId: string): Promise<string> {
  const lib = useLibraryStore()
  const pl = lib.getPlaylist(plId)
  if (!pl) throw new Error('Playlist non trovata')
  if (!pl.shared) {
    const { code } = await api.shared.new()
    const now = Date.now()
    const by = myName()
    pl.shared = {
      code,
      entries: Object.fromEntries(pl.tracks.map((t) => [t.id, { a: now, by }])),
      nameAt: now,
      lastSnap: 0,
      lastSync: 0,
      members: [by],
    }
    await syncShared(plId, { forceSnap: true })
  }
  return inviteLink(pl)
}

export const inviteLink = (pl: LocalPlaylist) => deepLink('lista', pl.shared?.code ?? '', { n: pl.name }, 40)

/** Entra in una playlist di un amico dal codice; @returns l'id della playlist locale */
export async function joinShared(code: string, name = ''): Promise<string> {
  const lib = useLibraryStore()
  const existing = lib.state.playlists.find((p) => p.shared?.code === code)
  if (existing) {
    void syncShared(existing.id)
    return existing.id
  }
  // la copia reattiva (quella nello stato), non l'oggetto appena creato
  const pl = lib.getPlaylist(lib.createPlaylist(name || 'Playlist con gli amici').id)!
  pl.shared = { code, entries: {}, nameAt: 0, lastSnap: Date.now(), lastSync: 0, members: [] }
  const res = await api.shared.pull(code)
  merge(pl, pl.shared, res.ops as Op[])
  // ci si presenta: chi ha la playlist aperta ripubblica la copia intera
  await api.shared.push(code, [{ t: 'hello', at: Date.now(), by: myName() }])
  pl.shared.lastSync = Date.now()
  return pl.id
}

/** Sincronizzazione automatica: all'avvio, ogni 3 minuti e poco dopo ogni modifica. */
let started = false
export function startSharedSync() {
  if (started) return
  started = true
  const lib = useLibraryStore()
  const all = () => lib.state.playlists.filter((p) => p.shared).map((p) => p.id)
  setTimeout(() => all().forEach((id) => void syncShared(id)), 4000)
  setInterval(() => all().forEach((id) => void syncShared(id)), 3 * 60_000)
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  watch(
    () => lib.state.playlists.filter((p) => p.shared).map((p) => `${p.id}:${p.name}:${p.tracks.map((t) => t.id).join(',')}`),
    (now, before) => {
      const prev = new Set(before ?? [])
      for (const sig of now) {
        if (prev.has(sig)) continue
        const id = sig.slice(0, sig.indexOf(':'))
        clearTimeout(timers.get(id))
        timers.set(id, setTimeout(() => void syncShared(id), 2500))
      }
    },
  )
}
