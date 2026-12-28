/** Dalla simulazione al disegno viaggia solo ciò che è cambiato: la mappa mai, edifici, uomini e animali uno per uno.
 *  Chi disegna tiene gli oggetti che non sono cambiati, così non deve buttarne e rifarne centinaia venti volte al secondo. */
import type { State } from './state'

/** Elenchi in cui si guarda voce per voce, e come si chiama ognuna. */
const LISTS = { buildings: 'id', units: 'id', folk: 'key', herd: 'id' } as const
type ListKey = keyof typeof LISTS
type Name = string | number
export interface Patch {
  /** Numero progressivo: se ne manca uno si richiede tutto. */
  n: number
  /** Voci di primo livello cambiate, e quelle sparite. */
  top: Record<string, unknown>; gone?: string[]
  /** Per ogni elenco cambiato: l'ordine, se è cambiato, e le voci nuove o diverse. */
  lists: { [k in ListKey]?: { order?: Name[]; fresh: unknown[] } }
}

export function packer() {
  let n = 0, top = new Map<string, string>(), lists = new Map<ListKey, { order: string; items: Map<Name, string> }>()
  return {
    reset() { n = 0; top = new Map(); lists = new Map() },
    pack(s: State): Patch {
      const out: Patch = { n: n++, top: {}, lists: {} }, all = s as unknown as Record<string, unknown>
      for (const k of Object.keys(all)) {
        const v = all[k]
        if (k === 'map' || v === undefined) continue
        if (k in LISTS) {
          const name = LISTS[k as ListKey], was = lists.get(k as ListKey), items = new Map<Name, string>(), fresh: unknown[] = [], order: Name[] = []
          for (const o of v as Record<string, Name>[]) {
            const id = o[name], text = JSON.stringify(o)
            order.push(id); items.set(id, text)
            if (was?.items.get(id) !== text) fresh.push(o)
          }
          const line = order.join()
          if (fresh.length || was?.order !== line) out.lists[k as ListKey] = { fresh, ...was?.order !== line && { order } }
          lists.set(k as ListKey, { order: line, items })
          continue
        }
        const text = typeof v === 'object' ? JSON.stringify(v) : String(v)
        if (top.get(k) === text) continue
        top.set(k, text); out.top[k] = v
      }
      const gone = [...top.keys(), ...lists.keys()].filter(k => all[k] === undefined)
      if (gone.length) { out.gone = gone; for (const k of gone) { top.delete(k); lists.delete(k as ListKey) } }
      return out
    },
  }
}

/** Lo stato nuovo, dal vecchio e da ciò che è cambiato. */
export function unpack(was: State, p: Patch): State {
  // il primo invio porta tutto: del vecchio resta solo la mappa
  const old = was as unknown as Record<string, unknown>, out: Record<string, unknown> = p.n ? { ...old, ...p.top } : { map: old.map, ...p.top }
  for (const k of p.gone ?? []) delete out[k]
  for (const k of Object.keys(p.lists) as ListKey[]) {
    const { order, fresh } = p.lists[k]!, name = LISTS[k], items = new Map<Name, unknown>()
    const before = (p.n ? old[k] ?? [] : []) as Record<string, Name>[]
    for (const o of before) items.set(o[name], o)
    for (const o of fresh as Record<string, Name>[]) items.set(o[name], o)
    out[k] = (order ?? before.map(o => o[name])).map(id => items.get(id))
  }
  return out as unknown as State
}
