/** Costruire col dito: un'anteprima da spostare e confermare, le mura come linee con un angolo. */
import { BUILDINGS, MAP, BKind, Cost, Res } from './data'
import { Building, Game, onGrid } from './game'
import { afford, around, thicken, type Work } from './moat'
import { enclosure } from './cinta'
import { idx, inside } from './path'
import { keepsOf } from './state'
import type { Ghost } from './render'

type Spot = [number, number]
/** Quante file si scavano insieme. */
export const moat = { wide: 1 as 1 | 2 }
/** Quanto è larga la cerchia di mura. */
export const ring = { size: 1, land: false }
let surveyed: { g: Game; at: number; n: number; wide: number; works: Work[]; gaps: number } | null = null
/** Il giro da scavare, ricontato un paio di volte al secondo. */
function survey(g: Game, me: number, walls: boolean) {
  const at = Math.floor(performance.now() / 500), n = g.s.nextId * 1e5 + g.s.buildings.length, wide = walls ? 10 + ring.size + (ring.land ? 10 : 0) : moat.wide
  if (!surveyed || surveyed.g !== g || surveyed.at !== at || surveyed.n !== n || surveyed.wide !== wide) {
    const gaps: number[] = []
    surveyed = { g, at, n, wide, works: walls ? enclosure(g, me, ring.size, gaps, ring.land) : around(g, me, moat.wide, gaps), gaps: gaps.length }
  }
  return surveyed
}
export type Draft =
  | { mode: 'uno'; kind: BKind; x: number; y: number }
  | { mode: 'linea'; kind: BKind; from: Spot; to: Spot; bend: boolean }
  /** Il fossato attorno a tutte le mura. */
  | { mode: 'giro'; kind: 'fossato' }
  /** Le mura attorno alla rocca. */
  | { mode: 'cinta'; kind: 'muro' }
  | { mode: 'demolisci'; ids: Set<number> }

/** Questi si tracciano; gli altri si posano uno alla volta. */
export const isLine = (k: BKind) => k === 'muro' || k === 'fossato' || k === 'pece' || k === 'palizzata' || k === 'pali'
const joins = (b: Building | undefined, me: number) => !!b && b.owner === me && ['muro', 'torre', 'porta', 'fossato', 'ponte', 'palizzata', 'pali'].includes(b.kind)

/** Caselle da un capo all'altro: dritte se quasi allineate, altrimenti ad angolo retto. */
export function trace([x0, y0]: Spot, [x1, y1]: Spot, bend: boolean): Spot[] {
  const [dx, dy] = [Math.abs(x1 - x0), Math.abs(y1 - y0)]
  if (dx && dy && Math.min(dx, dy) <= Math.max(dx, dy) / 6) { if (dx > dy) y1 = y0; else x1 = x0 }
  const corner: Spot = (dx >= dy) !== bend ? [x1, y0] : [x0, y1]
  const out: Spot[] = [[x0, y0]]
  for (const [tx, ty] of [corner, [x1, y1]]) {
    let [x, y] = out[out.length - 1]
    while (x !== tx || y !== ty) { x += Math.sign(tx - x); y += Math.sign(ty - y); out.push([x, y]) }
  }
  return out
}

/** Un capo vicino a una propria difesa ci si aggancia. */
export function hook(g: Game, me: number, [x, y]: Spot): Spot {
  const near: Spot[] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]
  const d = near.find(([i, j]) => inside(x + i, y + j) && joins(g.occ.get(idx(x + i, y + j)), me))
  return d ? [x + d[0], y + d[1]] : [x, y]
}

/** Porte e torri vicino a un proprio muro ci si infilano, invece di fermarsi accanto. */
const WALL_PULL = 1.5
/** Il posto valido più vicino, entro `reach` caselle; `avoid` è quello appena occupato. */
export function nearest(g: Game, me: number, kind: BKind, x: number, y: number, reach: number, avoid?: { x: number; y: number }): Spot | null {
  const step = onGrid(kind) ? 1 : .5, n = BUILDINGS[kind].size, edge = Math.ceil(reach)
  let best: Spot | null = null, far = Infinity
  for (let j = -edge; j <= edge; j += step)
    for (let i = -edge; i <= edge; i += step) {
      const off = Math.hypot(i, j), cx = x + i, cy = y + j
      const d = off <= WALL_PULL && inside(cx, cy) && g.swapped(kind, cx, cy, me).length ? off - 2 * WALL_PULL : off
      if (d >= far || off > reach || (avoid && Math.abs(cx - avoid.x) < n && Math.abs(cy - avoid.y) < n)) continue
      const err = g.buildError(kind, cx, cy, me)
      // la mancanza di risorse non dipende dal posto
      if (err && err !== 'Risorse insufficienti') continue
      best = [cx, cy]; far = d
    }
  return best
}

export interface Preview { /** Il conto, quando i pezzi non sono tutti uguali. */ cost?: Cost; ghosts: Ghost[]; /** Quel che si può davvero costruire. */ good: Spot[]; error: string | null }
export function preview(g: Game, me: number, d: Draft): Preview {
  if (d.mode === 'demolisci') {
    const marked = g.s.buildings.filter(b => d.ids.has(b.id))
    return { ghosts: marked.map(b => ({ kind: b.kind, x: b.x, y: b.y, ok: false })), good: marked.map(b => [Math.floor(b.x), Math.floor(b.y)]), error: null }
  }
  if (d.mode === 'giro' || d.mode === 'cinta') {
    const { works, gaps } = survey(g, me, d.mode === 'cinta'), { good, cost } = afford(g, me, works), paid = new Set(good)
    return { ghosts: works.map(w => ({ kind: w.kind, x: w.x, y: w.y, ok: paid.has(w) })), good: good.map(w => [w.x, w.y]), cost,
      error: !works.length ? d.mode === 'cinta' ? 'La cerchia è già chiusa' : g.s.buildings.some(b => b.owner === me && b.kind === 'muro') ? 'Il giro è già scavato' : 'Servono prima delle mura' : good.length < works.length ? `Risorse per ${good.length} pezzi su ${works.length}` : gaps ? `${gaps} ${gaps === 1 ? 'casella resta aperta' : 'caselle restano aperte'}` : null }
  }
  if (d.mode === 'uno') {
    const error = g.buildError(d.kind, d.x, d.y, me)
    return { ghosts: [{ kind: d.kind, x: d.x, y: d.y, ok: !error }], good: error ? [] : [[d.x, d.y]], error }
  }
  const wallet = g.s.players[me].res
  let left = Math.min(...Object.entries(BUILDINGS[d.kind].cost).map(([r, n]) => Math.floor(wallet[r as Res] / n)))
  const ghosts: Ghost[] = [], good: Spot[] = []
  let error: string | null = null
  const line = trace(d.from, d.to, d.bend), keep = keepsOf(g.s)[me]
  for (const [x, y] of d.kind === 'fossato' && moat.wide > 1 && keep ? thicken(line, [keep[0] + 1, keep[1] + 1]) : line) {
    // dove c'è già una difesa la linea passa oltre
    if (x < 0 || y < 0 || x >= MAP || y >= MAP || joins(g.occ.get(idx(x, y)), me)) continue
    const err = g.buildError(d.kind, x, y, me) ?? (left <= 0 ? 'Risorse insufficienti' : null)
    ghosts.push({ kind: d.kind, x, y, ok: !err })
    if (err) error ??= err
    else { good.push([x, y]); left-- }
  }
  if (ghosts.length) ghosts[0].end = ghosts[ghosts.length - 1].end = true
  return { ghosts, good, error }
}
