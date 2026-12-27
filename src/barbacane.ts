/** Il barbacane: una seconda porta oltre il ponte, e fra le due un recinto sotto tiro. */
import { BUILDINGS, CAGE, MAP, type Cost, type Res } from './data'
import type { Building, Game } from './game'
import { afford, type Work } from './moat'
import { idx, inside } from './path'
import { keepsOf } from './state'
import { FOREVER } from './acque'
import { note } from './world'

export const SIDES = [[-1, 0], [0, -1], [1, 0], [0, 1]]
const RAMPART = ['muro', 'porta', 'torre', 'palizzata']
/** Le dodici caselle del recinto, dalla porta avanzata verso il castello. */
export function yard(b: { x: number; y: number; out?: number }): number[] {
  if (b.out === undefined) return []
  const [ux, uy] = SIDES[b.out], tiles: number[] = []
  for (let n = 1; n <= CAGE.deep; n++) for (let t = -1; t <= 1; t++) { const x = b.x - ux * n - uy * t, y = b.y - uy * n - ux * t; if (inside(x, y)) tiles.push(idx(x, y)) }
  return tiles
}
/** Da che parte guarda una porta: lontano dalla rocca, di traverso al muro. */
function facing(g: Game, gate: Building) {
  const keep = keepsOf(g.s)[gate.owner], wall = (i: number) => { const x = gate.x + SIDES[i][0], y = gate.y + SIDES[i][1]; return inside(x, y) && RAMPART.includes(g.occ.get(idx(x, y))?.kind ?? '') }
  const along = wall(0) || wall(2) ? [1, 3] : wall(1) || wall(3) ? [0, 2] : [0, 1, 2, 3]
  return along.sort((a, b) => (SIDES[b][0] - SIDES[a][0]) * (gate.x - keep[0] - 1) + (SIDES[b][1] - SIDES[a][1]) * (gate.y - keep[1] - 1))[0]
}
/** I pezzi che servono davanti a quella porta, o il motivo per cui non ci stanno. */
export function outwork(g: Game, gate: Building | undefined, p: number): { works: Work[]; out: number; at: [number, number] } | string {
  if (gate?.kind !== 'porta' || gate.owner !== p) return 'Serve una tua porta'
  if (gate.out !== undefined) return 'È già la porta del barbacane'
  const out = facing(g, gate), [ux, uy] = SIDES[out], spot = (n: number, t: number): [number, number] => [gate.x + ux * n + uy * t, gate.y + uy * n + ux * t]
  let s = 1
  while (s < 4 && inside(...spot(s, 0)) && ['fossato', 'ponte'].includes(g.occ.get(idx(...spot(s, 0)))?.kind ?? '')) s++
  const front = s + CAGE.deep
  const at = spot(front, 0), there = inside(...at) ? g.occ.get(idx(...at)) : undefined
  if (there?.out !== undefined && there.owner === p) return 'Il barbacane c’è già'
  const list: Work[] = [{ kind: 'porta', x: at[0], y: at[1] }]
  for (const e of [-1, 1]) {
    list.push({ kind: 'muro', x: spot(front, e)[0], y: spot(front, e)[1] })
    for (let n = s; n < front - 1; n++) { const [x, y] = spot(n, e * 2); list.push({ kind: 'muro', x, y }) }
    // le torri agli angoli prendono le due caselle in fondo
    const tiles = [spot(front - 1, e * 2), spot(front, e * 2), spot(front - 1, e * 3), spot(front, e * 3)]
    list.push({ kind: 'torre', x: Math.min(...tiles.map(o => o[0])), y: Math.min(...tiles.map(o => o[1])) })
  }
  const works: Work[] = []
  for (const w of list) {
    const err = g.buildError(w.kind, w.x, w.y, p)
    if (!err || err === 'Risorse insufficienti') { works.push(w); continue }
    const b = inside(w.x, w.y) ? g.occ.get(idx(w.x, w.y)) : undefined
    if (b?.owner === p && RAMPART.includes(b.kind)) continue
    return err === 'Nemici troppo vicini' ? err : 'Davanti a questa porta non c’è posto'
  }
  return { works, out, at }
}
/** Quanto costa tutto insieme; null se lì non ci sta. */
export function outworkCost(g: Game, x: number, y: number, p: number): Cost | null {
  const plan = outwork(g, g.occ.get(idx(x, y)), p)
  if (typeof plan === 'string') return null
  const sum: Cost = {}
  for (const w of plan.works) for (const [r, n] of Object.entries(BUILDINGS[w.kind].cost) as [Res, number][]) sum[r] = (sum[r] ?? 0) + n
  return sum
}
export function outworkError(g: Game, x: number, y: number, p: number): string | null {
  const plan = outwork(g, g.occ.get(idx(x, y)), p)
  if (typeof plan === 'string') return plan
  return afford(g, p, plan.works).good.length < plan.works.length ? 'Risorse insufficienti' : null
}
export function raiseOutwork(g: Game, x: number, y: number, p: number, gesture: number): string | null {
  const err = outworkError(g, x, y, p)
  if (err) return err
  const plan = outwork(g, g.occ.get(idx(x, y)), p) as { works: Work[]; out: number; at: [number, number] }
  for (const w of plan.works) g.raiseBy(gesture, w.kind, w.x, w.y, p)
  const gate = g.occ.get(idx(...plan.at))
  if (gate?.kind === 'porta') gate.out = plan.out
  // la scala sta dentro il recinto, contro un fianco
  const [ux, uy] = SIDES[plan.out]
  for (const e of [1, -1]) { const sx = plan.at[0] - ux * CAGE.deep + uy * e, sy = plan.at[1] - uy * CAGE.deep + ux * e; if (g.raiseBy(gesture, 'scala', sx, sy, p)) break }
  g.rethink()
  return null
}
/** Porta avanzata socchiusa: chi entra ci resta. */
export function snare(g: Game, x: number, y: number, p: number): string | null {
  const b = g.occ.get(idx(x, y))
  if (b?.kind !== 'porta' || b.owner !== p || b.out === undefined) return 'Serve la porta di un barbacane'
  if (b.trap) { delete b.trap; delete b.ajar } else { b.trap = true; b.ajar = FOREVER }
  g.stale()
  return null
}
/** Le trappole scattano da sole, e si riaprono a pericolo passato. */
export function tickSnares(g: Game) {
  g.pinned.clear()
  for (const b of g.s.buildings) {
    if (b.out === undefined) continue
    const tiles = new Set(yard(b)), foes = g.s.units.filter(u => u.hp > 0 && g.hostile(b.owner, u.owner) && u.kind !== 'sabotatore'), caught = foes.filter(u => tiles.has(u.tile))
    const shut = (b.ajar ?? 0) <= g.s.time
    if (b.trap && !shut && !g.s.units.some(u => u.tile === b.y * MAP + b.x) && (caught.length >= CAGE.least || caught.some(u => Math.abs(u.x - b.x) + Math.abs(u.y - b.y) >= CAGE.deep - .5))) {
      delete b.ajar; g.stale()
      for (const u of caught) g.pinned.add(u.id)
      note(g, b.owner, `La trappola è scattata: ${caught.length === 1 ? 'un nemico chiuso' : `${caught.length} nemici chiusi`} fra le due porte`)
      continue
    }
    if (b.trap && shut && !foes.some(u => Math.hypot(u.x - b.x, u.y - b.y) < CAGE.calm)) { b.ajar = FOREVER; g.stale(); continue }
    if (shut) for (const u of caught) g.pinned.add(u.id)
  }
}
