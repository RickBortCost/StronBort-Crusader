/**
 * Popolani: portano le merci dai luoghi di lavoro ai depositi e ogni casa ne ha due che girano per il borgo.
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
export interface Walker { x: number; y: number; name: string; say?: string }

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

/** Un popolano di casa: cammina per il borgo e si ferma a parlare. */
interface Person {
  home: Building; woman: boolean; x: number; y: number; dir: number; path: number[]
  rest: number; chat: number; shy: number; mate?: Person; say: string; steps: number
}

const people = new Map<string, Person>()
let last = 0

/** Dove si ritrovano. */
const MEET: BKind[] = ['rocca', 'mercato', 'taverna', 'cappella', 'giardino', 'casa']

function passable(g: Game, i: number) {
  const t = g.terrain[i], o = g.occ.get(i)
  return t !== 'acqua' && t !== 'roccia' && (!o || o.kind === 'porta' || isFlat(o.kind))
}

/** Verso un ritrovo del borgo, oppure due passi vicino a casa. */
function errand(g: Game, p: Person) {
  const from = idx(Math.round(p.x), Math.round(p.y))
  let to: number | null = null
  const spots = g.s.buildings.filter(b => b.owner === p.home.owner && b !== p.home && MEET.includes(b.kind))
  if (spots.length && Math.random() < .6) to = doorstep(g, spots[Math.floor(Math.random() * spots.length)])
  else {
    const x = Math.round(p.home.x + Math.random() * 12 - 5), y = Math.round(p.home.y + Math.random() * 12 - 5)
    if (inside(x, y) && passable(g, idx(x, y))) to = idx(x, y)
  }
  if (to === null || to === from) return
  p.path = findPath(from, to, (_, i) => passable(g, i) ? 1 : Infinity)
  // meta chiusa: meglio restare che girare a vuoto
  if (p.path.at(-1) !== to) p.path = []
}

/** Due popolani per ogni casa. */
export function folk(g: Game, t: number): Walker[] {
  const dt = Math.min(.1, Math.max(0, t - last))
  last = t
  const alive = new Set<string>()
  let planned = 0
  for (const home of g.s.buildings) {
    if (home.kind !== 'casa') continue
    for (let i = 0; i < 2; i++) {
      const key = `${home.id}:${home.x}:${home.y}:${i}`
      alive.add(key)
      if (people.has(key)) continue
      const door = doorstep(g, home)
      if (door === null) continue
      people.set(key, { home, woman: i === 1, x: door % MAP, y: (door / MAP) | 0, dir: 2, path: [],
        rest: Math.random() * 3, chat: 0, shy: 3, say: '', steps: Math.random() * 4 })
    }
  }
  for (const key of people.keys()) if (!alive.has(key)) people.delete(key)
  const all = [...people.values()]
  for (const p of all) {
    p.shy = Math.max(0, p.shy - dt)
    if (p.chat > 0) {
      if ((p.chat -= dt) <= 0) { p.shy = 12; p.mate = undefined }
      continue
    }
    // due che si incrociano si fermano a parlare, faccia a faccia
    if (dt > 0 && p.shy === 0) {
      const o = all.find(o => o !== p && o.chat <= 0 && o.shy === 0 && o.home.owner === p.home.owner &&
        Math.hypot(o.x - p.x, o.y - p.y) < 1.3)
      if (o) {
        const say = p.woman !== o.woman && Math.random() < .25 ? '♥' : Math.random() < .2 ? '♪' : '…'
        for (const [a, b] of [[p, o], [o, p]]) {
          a.mate = b
          a.chat = 4
          a.say = say
          a.dir = (Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) + 8) % 8
        }
        continue
      }
    }
    if (p.path.length) {
      const next = p.path[0]
      if (!passable(g, next)) { p.path = []; continue }
      const dx = next % MAP - p.x, dy = ((next / MAP) | 0) - p.y, len = Math.hypot(dx, dy), go = .9 * dt
      if (len > .01) p.dir = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8
      if (len <= go) { p.x += dx; p.y += dy; p.path.shift(); if (!p.path.length) p.rest = 1 + Math.random() * 4 }
      else { p.x += dx / len * go; p.y += dy / len * go }
      p.steps += dt * 5
    } else if ((p.rest -= dt) <= 0 && planned < 2) {
      planned++
      p.rest = 1
      errand(g, p)
    }
  }
  return all.map(p => {
    const [x, y] = toWorld(p.x, p.y)
    // parlano a turno
    const talking = p.chat > 0 && p.mate && (Math.floor(p.chat * 1.5) % 2 === 0) === (p.woman || !p.mate.woman && p.x < p.mate.x)
    const code = p.path.length && p.chat <= 0 ? `w${Math.floor(p.steps) % 4}` : 'i'
    return { x, y, name: `popolo_${p.woman ? 'donna' : 'uomo'}_${p.dir}_${code}`, say: talking ? p.say : undefined }
  })
}
