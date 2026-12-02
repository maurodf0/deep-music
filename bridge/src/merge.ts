/**
 * Unione a tre vie dei dati sincronizzati (libreria, ascolti, preferenze).
 *
 * `base` è l'ultima versione su cui i dispositivi erano d'accordo; `local`
 * e `remote` le versioni attuali dei due lati. Così si capisce chi ha
 * cambiato cosa:
 *  - un elemento aggiunto da una parte si aggiunge;
 *  - un elemento tolto da una parte (era nella base) si toglie;
 *  - un valore cambiato da una parte sola vince; se cambia da entrambe
 *    vince quello locale.
 * Le liste di oggetti con `id` (brani, playlist, ascolti con `at`) si
 * uniscono elemento per elemento, mantenendo l'ordine.
 */
type J = unknown
type Obj = Record<string, J>

const isObj = (v: J): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

export function same(a: J, b: J): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const bb = b as J[]
    return a.length === bb.length && a.every((x, i) => same(x, bb[i]))
  }
  const ka = Object.keys(a as Obj).filter((k) => (a as Obj)[k] !== undefined)
  const kb = Object.keys(b as Obj).filter((k) => (b as Obj)[k] !== undefined)
  return ka.length === kb.length && ka.every((k) => same((a as Obj)[k], (b as Obj)[k]))
}

/** identità di un elemento di lista: id (+ ora d'inizio per gli ascolti) */
function idOf(x: J): string | null {
  if (!isObj(x) || typeof x.id !== 'string') return null
  return typeof x.at === 'number' ? `${x.id}|${x.at}` : x.id
}

export function merge(base: J, local: J, remote: J): J {
  if (remote === undefined) return local
  if (local === undefined) return base === undefined || !same(base, remote) ? remote : undefined
  if (same(local, remote)) return local
  if (Array.isArray(local) && Array.isArray(remote)) {
    if ([...local, ...remote].every((x) => idOf(x) !== null)) return mergeList(Array.isArray(base) ? base : [], local, remote)
    return same(local, base) ? remote : local
  }
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : {}
    const out: Obj = {}
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const v = merge(b[k], local[k], remote[k])
      if (v !== undefined) out[k] = v
    }
    return out
  }
  // valori semplici (o tipi diversi): vince chi ha cambiato rispetto alla base
  return same(local, base) ? remote : local
}

function mergeList(base: J[], local: J[], remote: J[]): J[] {
  const inBase = new Map(base.map((x) => [idOf(x)!, x]))
  const inLocal = new Map(local.map((x) => [idOf(x)!, x]))
  const inRemote = new Map(remote.map((x) => [idOf(x)!, x]))
  const out: J[] = []
  const ids: string[] = []
  for (const x of local) {
    const id = idOf(x)!
    if (inBase.has(id) && !inRemote.has(id)) continue // tolto dall'altra parte
    if (ids.includes(id)) continue
    out.push(inRemote.has(id) ? merge(inBase.get(id), x, inRemote.get(id)) : x)
    ids.push(id)
  }
  // elementi nuovi dall'altra parte: dopo l'elemento che li precede là
  remote.forEach((x, i) => {
    const id = idOf(x)!
    if (inLocal.has(id) || inBase.has(id) || ids.includes(id)) return
    let at = 0
    for (let j = i - 1; j >= 0; j--) {
      const k = ids.indexOf(idOf(remote[j])!)
      if (k >= 0) {
        at = k + 1
        break
      }
    }
    out.splice(at, 0, x)
    ids.splice(at, 0, id)
  })
  // gli ascolti restano in ordine di tempo
  if (out.every((x) => isObj(x) && typeof x.at === 'number' && typeof x.ms === 'number')) out.sort((a, b) => (a as Obj).at as number - ((b as Obj).at as number))
  return out
}
