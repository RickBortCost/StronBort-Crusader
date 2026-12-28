/** Fossati: si scavano casella per casella, chi è fuori dal lavoro impugna la pala, e a fossa finita entra l'acqua. */
import { BKind, BRIDGE, BUILDINGS, Cost, DITCH, DRENCH, MAP, Res } from './data'
import type { Building, Game } from './game'
import { yard } from './barbacane'
import { idx, inside, stony } from './path'
import { keepsOf, type Terrain } from './state'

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
  // passato il pericolo si tolgono le passerelle del nemico
  for (const b of g.s.buildings) if (b.ramp && b.kind === 'fossato' && !g.pressed(b.x, b.y, b.owner)) { delete b.ramp; g.rethink() }
  if (!g.s.buildings.some(b => b.dig !== undefined)) return
  const busy = new Set(g.s.units.map(u => u.tile))
  let done = false
  g.s.players.forEach((_, p) => {
    for (const b of pits(g, p)) {
      b.dig = Math.min(1, b.dig! + dt / DIG.time)
      if (b.dig > .4) delete b.full
      // l'acqua aspetta che chi ci sta dentro ne esca
      if (b.dig >= 1 && !busy.has(idx(b.x, b.y))) { delete b.dig; done = true }
    }
  })
  if (done) g.rethink()
}

/** I ponti automatici: su quando arriva il nemico, giù quando se n'è andato o quando passano i nostri. */
export function tickBridges(g: Game) {
  let moved = false
  for (const b of g.s.buildings) if (b.kind === 'ponte' && b.auto) {
    let foe = Infinity, own = false
    for (const u of g.s.units) {
      if (u.hp <= 0) continue
      const d = Math.hypot(u.x - b.x, u.y - b.y)
      if (d > BRIDGE.down) continue
      if (g.hostile(b.owner, u.owner)) { if (u.kind !== 'sabotatore' && !g.hidden(u, b.owner)) foe = Math.min(foe, d); if (d < .8) own = true }
      else if (d < 1 || (d < 3 && u.goal !== null)) own = true
    }
    const up = !own && (b.hold ?? 0) <= g.s.time && foe < (b.raised ? BRIDGE.down : BRIDGE.up)
    if (up !== !!b.raised && (up || foe >= BRIDGE.down)) { if (up) b.raised = true; else delete b.raised; moved = true }
  }
  if (moved) g.rethink()
}

/** Dove l'acqua non arriva: i canali si riempiono da un fiume, da un lago o da un pozzo lì accanto. */
export function dryDitches(buildings: Building[], occ: Map<number, Building>, terrain: Terrain[], time = 0): Set<number> {
  const canal = new Set<number>(), dry = new Set<number>(), wells = buildings.filter(b => b.kind === 'pozzo' && (b.foul ?? 0) <= time)
  for (const b of buildings) if ((b.kind === 'fossato' && b.dig === undefined) || b.kind === 'ponte' || b.kind === 'chiusa') canal.add(idx(b.x, b.y))
  for (const i of canal) dry.add(i)
  const flow = (from: number[], most: number) => {
    const queue: number[] = []
    const wet = (i: number) => { if (dry.has(i) && queue.length < most) { dry.delete(i); queue.push(i) } }
    from.forEach(wet)
    for (let n = 0; n < queue.length; n++) for (const [dx, dy] of EIGHT.slice(0, 4)) {
      const x = queue[n] % MAP + dx, y = ((queue[n] / MAP) | 0) + dy
      if (inside(x, y) && canal.has(idx(x, y))) wet(idx(x, y))
    }
  }
  flow([...canal].filter(i => EIGHT.some(([dx, dy]) => { const x = i % MAP + dx, y = ((i / MAP) | 0) + dy; return inside(x, y) && terrain[idx(x, y)] === 'acqua' })), Infinity)
  for (const w of wells) {
    const near: number[] = []
    for (let j = -DITCH.near; j <= DITCH.near; j++) for (let i = -DITCH.near; i <= DITCH.near; i++) if (inside(w.x + i, w.y + j) && occ.get(idx(w.x + i, w.y + j))?.owner === w.owner) near.push(idx(w.x + i, w.y + j))
    // un pozzo in un canale già pieno spinge l'acqua più in là
    const edge = near.some(i => dry.has(i)) ? near : near.some(i => canal.has(i)) ? [...dry].filter(i => EIGHT.slice(0, 4).some(([dx, dy]) => { const x = i % MAP + dx, y = ((i / MAP) | 0) + dy; return inside(x, y) && canal.has(idx(x, y)) && !dry.has(idx(x, y)) })).slice(0, 1) : []
    flow(edge, DITCH.feeds)
  }
  // da una chiusa aperta o da un argine rotto se ne va l'acqua del tratto attorno
  for (const b of buildings) if ((b.leak ?? 0) > time) {
    const line = [idx(b.x, b.y)], met = new Set(line)
    for (let n = 0; n < line.length; n++) {
      dry.add(line[n])
      for (const [dx, dy] of EIGHT.slice(0, 4)) { const x = line[n] % MAP + dx, y = ((line[n] / MAP) | 0) + dy, i = idx(x, y); if (met.size < DRENCH.drain && inside(x, y) && canal.has(i) && !met.has(i)) { met.add(i); line.push(i) } }
    }
  }
  return dry
}

export interface Work { kind: BKind; x: number; y: number }
const EIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
/** Il giro attorno alle proprie mura, dal lato del nemico in poi, coi ponti davanti alle porte. `wide`: quante file. */
export function around(g: Game, p: number, wide = 1, /** Ci finiscono le caselle occupate da altro, dove il giro resta aperto. */ gaps: number[] = []): Work[] {
  const mine = g.s.buildings.filter(b => b.owner === p && RAMPART.includes(b.kind)), keep = keepsOf(g.s)[p]
  if (!mine.length || !keep) return []
  const wall = new Set<number>()
  for (const b of mine) for (let j = 0; j < BUILDINGS[b.kind].size; j++) for (let i = 0; i < BUILDINGS[b.kind].size; i++) wall.add(idx(b.x + i, b.y + j))
  // il recinto di un barbacane resta all'asciutto
  for (const b of mine) for (const i of yard(b)) if (!g.occ.has(i) || !['fossato', 'ponte'].includes(g.occ.get(i)!.kind)) wall.add(i)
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
  const works: Work[] = [...ring].map(i => ({ kind: gates.has(i) ? 'ponte' as const : 'fossato' as const, x: i % MAP, y: (i / MAP) | 0, turn: turn(i) }))
    .filter(o => { const err = g.buildError(o.kind, o.x, o.y, p)
      if (!err || err === 'Risorse insufficienti') return true
      const there = g.occ.get(idx(o.x, o.y))?.kind, ground = g.terrain[idx(o.x, o.y)]
      if (there !== 'fossato' && there !== 'ponte' && there !== 'chiusa' && ground !== 'acqua' && !stony(ground)) gaps.push(idx(o.x, o.y))
      return false
    })
    .sort((a, b) => +(b.kind === 'ponte') - +(a.kind === 'ponte') || a.turn - b.turn).map(({ kind, x, y }) => ({ kind, x, y }))
  return g.s.springs ? [...works, ...springs(g, p, ring, wall, far)] : works
}
/** I pozzi che servono perché il giro non resti asciutto, dal lato interno delle mura. */
function springs(g: Game, p: number, ring: Set<number>, wall: Set<number>, far: (x: number, y: number) => number): Work[] {
  const list = [...ring]
  if (list.some(i => EIGHT.some(([dx, dy]) => { const x = i % MAP + dx, y = ((i / MAP) | 0) + dy; return inside(x, y) && g.terrain[idx(x, y)] === 'acqua' }))) return []
  const near = (x: number, y: number) => list.some(i => Math.max(Math.abs(i % MAP - x), Math.abs(((i / MAP) | 0) - y)) <= DITCH.near)
  let need = Math.ceil(list.length / DITCH.feeds) - g.s.buildings.filter(b => b.kind === 'pozzo' && b.owner === p && near(b.x, b.y)).length
  const found: Work[] = [], spots = new Set<number>()
  if (need <= 0) return found
  for (const i of list) for (let j = -DITCH.near; j <= DITCH.near; j++) for (let k = -DITCH.near; k <= DITCH.near; k++) {
    const x = i % MAP + k, y = ((i / MAP) | 0) + j, o = idx(x, y)
    if (inside(x, y) && !wall.has(o) && !ring.has(o) && far(x, y) < far(i % MAP, (i / MAP) | 0) - 1) spots.add(o)
  }
  // lontani tra loro, così ognuno riempie il suo tratto
  for (const o of spots) {
    if (need <= 0) break
    const x = o % MAP, y = (o / MAP) | 0, err = g.buildError('pozzo', x, y, p)
    if ((err && err !== 'Risorse insufficienti') || found.some(w => Math.hypot(w.x - x, w.y - y) < 6)) continue
    found.push({ kind: 'pozzo', x, y }); need--
  }
  return found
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
