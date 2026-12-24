/**
 * Popolani: portano le merci dai luoghi di lavoro ai depositi e passeggiano attorno alla rocca.
 * Solo scena: non stanno nello stato della partita e non pesano sulla simulazione.
 */
import { BUILDINGS, BKind, MAP } from './data'
import { Building, Game, corner, isFlat } from './game'
import { findPath, idx, inside } from './path'
import { hash, P, toWorld } from './draw'

/** Chi lavora dove: cosa porta e a chi. */
const ROUTES: Partial<Record<BKind, { load: string; to: BKind[] }>> = {
  boscaiolo: { load: 'legno', to: ['arcaio', 'lanciaio', 'rocca'] },
  cava: { load: 'pietra', to: ['rocca'] },
  miniera: { load: 'pietra', to: ['fabbro', 'rocca'] },
  orto: { load: 'cesto', to: ['rocca'] },
  fattoria: { load: 'sacco', to: ['mulino', 'rocca'] },
  mulino: { load: 'sacco', to: ['forno', 'rocca'] },
  forno: { load: 'cesto', to: ['rocca'] },
  arcaio: { load: 'armi', to: ['caserma', 'rocca'] },
  lanciaio: { load: 'armi', to: ['caserma', 'rocca'] },
  fabbro: { load: 'armi', to: ['caserma', 'rocca'] },
  mercato: { load: 'cesto', to: ['rocca'] },
}

export interface Route { points: P[]; length: number; load: string; seed: number }
export interface Walker { x: number; y: number; name: string }

/** La casella libera più vicina alla porta di un edificio. */
function doorstep(g: Game, b: Building) {
  const n = BUILDINGS[b.kind].size, [x, y] = corner(b)
  for (let r = 1; r < 3; r++)
    for (let j = n - 1 + r; j >= -r; j--)
      for (let i = -r; i < n + r; i++) {
        const cx = x + i, cy = y + j
        if (inside(cx, cy) && !g.occ.has(idx(cx, cy)) && g.terrain[idx(cx, cy)] !== 'acqua' && g.terrain[idx(cx, cy)] !== 'roccia')
          return idx(cx, cy)
      }
  return null
}

let known = ''
const routes = new Map<number, Route | null>()

/** I percorsi dei portatori; se ne calcolano pochi per fotogramma. */
export function carriers(g: Game): Route[] {
  // un edificio in più o in meno può cambiare strada a tutti
  const layout = g.s.buildings.map(b => b.id).join()
  if (layout !== known) { routes.clear(); known = layout }
  const pending = g.s.buildings.filter(b => ROUTES[b.kind] && !routes.has(b.id))
  for (const b of pending.slice(0, 3)) {
    const route = ROUTES[b.kind]!
    const target = route.to.map(kind => g.s.buildings.filter(o => o.kind === kind && o.owner === b.owner)
      .sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0]).find(Boolean)
    const from = doorstep(g, b), to = target && doorstep(g, target)
    if (from === null || to === null || to === undefined) { routes.set(b.id, null); continue }
    const cost = (_: number, i: number) => {
      const t = g.terrain[i], o = g.occ.get(i)
      return t === 'acqua' || t === 'roccia' || (o && o.kind !== 'porta' && !isFlat(o.kind)) ? Infinity : 1
    }
    const path = [from, ...findPath(from, to, cost)]
    const points = path.map(i => toWorld(i % MAP, (i / MAP) | 0))
    let length = 0
    for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    routes.set(b.id, length > 20 && path.at(-1) === to ? { points, length, load: route.load, seed: hash(b.x, b.y, 3) } : null)
  }
  return g.s.buildings.flatMap(b => b.active && routes.get(b.id) ? [routes.get(b.id)!] : [])
}

/** Direzione 0..7 dello sprite, da uno spostamento sullo schermo. */
function facing(dx: number, dy: number) {
  const gx = dx / 64 + dy / 32, gy = dy / 32 - dx / 64
  return (Math.round(Math.atan2(gy, gx) / (Math.PI / 4)) + 8) % 8
}

/** Dov'è il portatore adesso: all'andata carico, al ritorno a mani vuote. */
export function walkerOn(r: Route, t: number): Walker {
  const phase = (t * 26 / r.length + r.seed * 2) % 2
  const back = phase > 1
  let left = (back ? 2 - phase : phase) * r.length, i = 1
  let seg = 0
  for (; i < r.points.length; i++) {
    seg = Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1])
    if (left <= seg || i === r.points.length - 1) break
    left -= seg
  }
  const a = r.points[i - 1], b = r.points[i], f = Math.min(1, left / (seg || 1))
  const load = back ? (r.seed > .65 ? 'donna' : 'uomo') : r.load
  return {
    x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f,
    name: `popolo_${load}_${facing((b[0] - a[0]) * (back ? -1 : 1), (b[1] - a[1]) * (back ? -1 : 1))}_w${Math.floor(t * 6 + r.seed * 4) % 4}`,
  }
}

/** Sfaccendati che girano attorno alla rocca: di più se il borgo è popoloso. */
export function idlers(g: Game, keep: Building, pop: number, t: number): Walker[] {
  const [kx, ky] = corner(keep)
  return Array.from({ length: Math.min(8, Math.floor(pop / 5)) }, (_, i) => {
    const seed = hash(keep.id, i, 9)
    const r = 3 + seed * 3, a = t * (.09 + seed * .06) * (i % 2 ? 1 : -1) + i * 2.4
    const gx = kx + 1 + Math.cos(a) * r, gy = ky + 1 + Math.sin(a) * r
    const [x, y] = toWorld(gx, gy)
    const tx = -Math.sin(a) * (i % 2 ? 1 : -1), ty = Math.cos(a) * (i % 2 ? 1 : -1)
    const dir = (Math.round(Math.atan2(ty, tx) / (Math.PI / 4)) + 8) % 8
    return { x, y, name: `popolo_${i % 2 ? 'donna' : 'uomo'}_${dir}_w${Math.floor(t * 5 + i) % 4}`, gx, gy }
  }).filter(w => !g.occ.has(idx(Math.round(w.gx), Math.round(w.gy))))
}
