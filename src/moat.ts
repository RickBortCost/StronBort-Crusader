/** Fossati: si scavano casella per casella, chi è fuori dal lavoro impugna la pala, e a fossa finita entra l'acqua. */
import { BKind, BUILDINGS, Cost, MAP, Res } from './data'
import type { Building, Game } from './game'
import { idx, inside } from './path'
import { keepsOf } from './state'

/** Secondi di pala per casella; quante caselle insieme (al minimo, al massimo, una in più ogni tanti abitanti liberi, e per ogni geniere vicino). */
export const DIG = { time: 4, least: 3, most: 10, per: 5, sapper: 2, reach: 8 }
const RAMPART: BKind[] = ['muro', 'porta', 'torre', 'palizzata']

/** Le caselle su cui si lavora adesso: le prime tracciate, tranne quelle col nemico addosso. */
export function pits(g: Game, p: number): Building[] {
  const open = g.s.buildings.filter(b => b.dig !== undefined && b.owner === p)
  if (!open.length) return open
  const sappers = g.s.units.filter(u => u.owner === p && u.kind === 'geniere' && open.some(b => Math.hypot(b.x - u.x, b.y - u.y) < DIG.reach)).length
  const men = Math.min(DIG.most, DIG.least + Math.floor(Math.max(0, g.hands(p)) / DIG.per)) + sappers * DIG.sapper
  return open.filter(b => !g.pressed(b.x, b.y, p)).slice(0, men)
}
/** Quanto manca, in secondi, alla fine degli scavi. */
export function digLeft(g: Game, p: number) {
  const men = pits(g, p).length, left = g.s.buildings.reduce((sum, b) => sum + (b.dig !== undefined && b.owner === p ? 1 - b.dig : 0), 0)
  return men ? Math.ceil(left * DIG.time / men) : 0
}
export function tickMoats(g: Game, dt: number) {
  if (!g.s.buildings.some(b => b.dig !== undefined)) return
  const busy = new Set(g.s.units.map(u => u.tile))
  let done = false
  g.s.players.forEach((_, p) => {
    for (const b of pits(g, p)) {
      b.dig = Math.min(1, b.dig! + dt / DIG.time)
      // l'acqua aspetta che chi ci sta dentro ne esca
      if (b.dig >= 1 && !busy.has(idx(b.x, b.y))) { delete b.dig; done = true }
    }
  })
  if (done) g.rethink()
}

export interface Work { kind: 'fossato' | 'ponte'; x: number; y: number }
const EIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
/** Il giro attorno alle proprie mura, dal lato del nemico in poi, coi ponti davanti alle porte. `wide`: quante file. */
export function around(g: Game, p: number, wide = 1, /** Ci finiscono le caselle occupate da altro, dove il giro resta aperto. */ gaps: number[] = []): Work[] {
  const mine = g.s.buildings.filter(b => b.owner === p && RAMPART.includes(b.kind)), keep = keepsOf(g.s)[p]
  if (!mine.length || !keep) return []
  const wall = new Set<number>()
  for (const b of mine) for (let j = 0; j < BUILDINGS[b.kind].size; j++) for (let i = 0; i < BUILDINGS[b.kind].size; i++) wall.add(idx(b.x + i, b.y + j))
  const cx = keep[0] + 1, cy = keep[1] + 1, xs = [...wall].map(i => i % MAP), ys = [...wall].map(i => (i / MAP) | 0)
  const x0 = Math.min(...xs) - 4, x1 = Math.max(...xs) + 4, y0 = Math.min(...ys) - 4, y1 = Math.max(...ys) + 4, w = x1 - x0 + 1
  // l'esterno è ciò che si raggiunge da fuori senza passare le mura
  const out = new Uint8Array(w * (y1 - y0 + 1)), at = (x: number, y: number) => (y - y0) * w + x - x0, queue: [number, number][] = [[x0, y0]]
  out[0] = 1
  for (let n = 0; n < queue.length; n++) for (const [dx, dy] of EIGHT.slice(0, 4)) {
    const x = queue[n][0] + dx, y = queue[n][1] + dy
    if (x < x0 || y < y0 || x > x1 || y > y1 || out[at(x, y)] || (inside(x, y) && wall.has(idx(x, y)))) continue
    out[at(x, y)] = 1; queue.push([x, y])
  }
  // mura ancora aperte: conta fuori solo ciò che sta più lontano dalla rocca del muro che ha accanto
  const open = !!out[at(Math.max(x0, Math.min(x1, cx)), Math.max(y0, Math.min(y1, cy)))], far = (x: number, y: number) => Math.hypot(x - cx, y - cy)
  let edge = wall
  const ring = new Set<number>()
  for (let row = 0; row < wide; row++) {
    const next = new Set<number>()
    for (const i of edge) for (const [dx, dy] of EIGHT) {
      const x = i % MAP + dx, y = ((i / MAP) | 0) + dy, o = idx(x, y)
      if (inside(x, y) && out[at(x, y)] && !wall.has(o) && !ring.has(o) && (!open || far(x, y) > far(i % MAP, (i / MAP) | 0))) next.add(o)
    }
    for (const o of next) ring.add(o)
    edge = next
  }
  const gates = new Set<number>()
  for (const b of mine) if (b.kind === 'porta') for (const [dx, dy] of EIGHT.slice(0, 4)) {
    const o = (x: number, y: number) => wall.has(idx(b.x + x, b.y + y)), along = o(-1, 0) || o(1, 0) || !(o(0, -1) || o(0, 1))
    if (along === !!dy) for (let k = 1; k <= wide; k++) gates.add(idx(b.x + dx * k, b.y + dy * k))
  }
  const foe = keepsOf(g.s).map((k, o) => ({ k, o })).filter(({ k, o }) => k && o !== p && g.foes(p, o)).sort((a, b) => far(...a.k) - far(...b.k))[0]
  const front = foe ? Math.atan2(foe.k[1] - cy, foe.k[0] - cx) : 0, turn = (i: number) => { const a = Math.atan2(((i / MAP) | 0) - cy, i % MAP - cx) - front; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) }
  return [...ring].map(i => ({ kind: gates.has(i) ? 'ponte' as const : 'fossato' as const, x: i % MAP, y: (i / MAP) | 0, turn: turn(i) }))
    .filter(o => { const err = g.buildError(o.kind, o.x, o.y, p)
      if (!err || err === 'Risorse insufficienti') return true
      const there = g.occ.get(idx(o.x, o.y))?.kind, ground = g.terrain[idx(o.x, o.y)]
      if (there !== 'fossato' && there !== 'ponte' && ground !== 'acqua' && ground !== 'roccia') gaps.push(idx(o.x, o.y))
      return false
    })
    .sort((a, b) => +(b.kind === 'ponte') - +(a.kind === 'ponte') || a.turn - b.turn).map(({ kind, x, y }) => ({ kind, x, y }))
}
/** Quanti pezzi ci si può permettere, e quanto costano. */
export function afford(g: Game, p: number, works: Work[]) {
  const left = { ...g.s.players[p].res }, cost: Cost = {}
  const good = works.filter(w => {
    const need = Object.entries(BUILDINGS[w.kind].cost) as [Res, number][]
    if (need.some(([r, n]) => left[r] < n)) return false
    for (const [r, n] of need) { left[r] -= n; cost[r] = (cost[r] ?? 0) + n }
    return true
  })
  return { good, cost }
}
/** Scava tutto il giro, fin dove bastano le scorte. */
export function dig(g: Game, p: number, wide: number, gesture: number): string | null {
  const works = around(g, p, wide)
  if (!works.length) return g.s.buildings.some(b => b.owner === p && RAMPART.includes(b.kind)) ? 'Attorno alle mura non c’è altro da scavare' : 'Servono prima delle mura'
  const { good } = afford(g, p, works)
  if (!good.length) return 'Risorse insufficienti'
  for (const w of good) g.raiseBy(gesture, w.kind, w.x, w.y, p)
  return null
}
/** Una linea larga due: la seconda fila sta dal lato lontano dalla rocca. */
export function thicken(line: [number, number][], from: [number, number]): [number, number][] {
  const has = new Set(line.map(([x, y]) => x + ',' + y)), mx = line.reduce((s, o) => s + o[0], 0) / line.length, my = line.reduce((s, o) => s + o[1], 0) / line.length
  const sx = mx < from[0] ? -1 : 1, sy = my < from[1] ? -1 : 1, out = [...line]
  const push = (x: number, y: number) => { if (!has.has(x + ',' + y)) { has.add(x + ',' + y); out.push([x, y]) } }
  for (const [x, y] of line) {
    const across = has.has(x - 1 + ',' + y) || has.has(x + 1 + ',' + y), down = has.has(x + ',' + (y - 1)) || has.has(x + ',' + (y + 1))
    if (across || !down) push(x, y + sy)
    if (down) push(x + sx, y)
    if (across && down) push(x + sx, y + sy)
  }
  return out
}
