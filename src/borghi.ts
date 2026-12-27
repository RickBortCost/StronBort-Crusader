/** Borghi: tre case attorno a una taverna, a una cappella o a un mercato fanno un quartiere, e il quartiere rende qualcosa. */
import { BOROUGH, BOROUGHS, BoroughKind, BUILDINGS } from './data'
import type { Realm } from './realm'
import type { Building, Game } from './game'
import { note } from './world'

export const isHub = (k: string): k is BoroughKind => k in BOROUGHS
export interface Borough { hub: Building; kind: BoroughKind; homes: Building[] }
const middle = (b: Building) => { const c = (BUILDINGS[b.kind].size - 1) / 2; return { x: b.x + c, y: b.y + c } }
const gap = (a: Building, b: Building) => { const p = middle(a), q = middle(b); return Math.hypot(p.x - q.x, p.y - q.y) }
const books = new WeakMap<object, { at: number; n: number; of: Map<number, Borough[]> }>()

/** Ogni luogo di ritrovo con le case che gli stanno attorno, anche se sono ancora poche. Si riguarda ogni due secondi, o se cambia un edificio. */
export function gatherings(g: Realm, p: number): Borough[] {
  const at = Math.floor(g.s.time / 2), n = g.s.buildings.length
  let book = books.get(g)
  if (!book || book.at !== at || book.n !== n) books.set(g, book = { at, n, of: new Map() })
  let out = book.of.get(p)
  if (out) return out
  const own = g.s.buildings.filter(b => b.owner === p)
  out = own.filter(b => isHub(b.kind) && !b.fire && (!BUILDINGS[b.kind].workers || b.active)).map(hub => ({ hub, kind: hub.kind as BoroughKind, homes: [] }))
  // una casa sta con il ritrovo più vicino
  if (out.length) for (const b of own) if (b.kind === 'casa') {
    let best: Borough | undefined, near = BOROUGH.near
    for (const o of out) { const d = gap(o.hub, b); if (d <= near && (d < near || !best)) { near = d; best = o } }
    best?.homes.push(b)
  }
  book.of.set(p, out)
  return out
}
export const boroughs = (g: Realm, p: number) => gatherings(g, p).filter(o => o.homes.length >= BOROUGH.homes)
/** Quelli che contano: al massimo due per tipo, i più popolosi. */
const best = (g: Realm, p: number, kind: BoroughKind) => boroughs(g, p).filter(o => o.kind === kind).sort((a, b) => b.homes.length - a.homes.length).slice(0, BOROUGH.most)
export const boroughCount = (g: Realm, p: number, kind: BoroughKind) => best(g, p, kind).length
export const boroughHomes = (g: Realm, p: number, kind: BoroughKind) => best(g, p, kind).reduce((n, o) => n + o.homes.length, 0)
/** Di quale borgo è quella casa. */
export const boroughOf = (g: Realm, b: Building) => boroughs(g, b.owner).find(o => o.homes.some(h => h.id === b.id))?.kind ?? null

export function tickBoroughs(g: Game) {
  g.s.players.forEach((me, p) => {
    if (me.out) return
    const now = boroughs(g, p), old = new Set(me.boroughs ?? [])
    for (const o of now) if (!old.has(o.hub.id)) { note(g, p, `È nato il ${BOROUGHS[o.kind].name}: ${BOROUGHS[o.kind].about}`); old.add(o.hub.id) }
    // chi non c'è più può rinascere; una taverna chiusa per un momento non fa notizia
    const kept = [...old].filter(id => g.s.buildings.some(b => b.id === id))
    if (kept.length) me.boroughs = kept; else delete me.boroughs
  })
}
