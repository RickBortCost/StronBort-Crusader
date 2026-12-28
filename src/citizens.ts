/**
 * Popolani: portano le merci dai luoghi di lavoro ai depositi e ogni casa ne ha due che girano per il borgo.
 * I portatori sono solo scena; i popolani delle case stanno in folk.ts.
 */
import { BKind, MAP } from './data'
import { Game, isFlat } from './game'
import type { Wounded } from './ospedale'
import { doorstep } from './folk'
import { findPath, stony } from './path'
import { spotOf } from './smooth'
import { flat, hash, P, rise, TH, TW, toWorld } from './draw'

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
export interface Walker { /** Uno della squadra antincendio. */ squad?: boolean; x: number; y: number; /** Dove sta sulla mappa. */ gx: number; gy: number; name: string; say?: string; /** Verso sulla mappa e giri di passo, per la vista 3D. */ face: number; step?: number; /** Porta un secchio, pieno o vuoto; da quanto ha gettato l'acqua. */ pail?: 'pieno' | 'vuoto'; toss?: number; /** Sta scavando. */ digs?: boolean; /** Da 0 a 1: distingue uno dall'altro. */ luck: number; owner?: number }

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
      return t === 'acqua' || stony(t) || (o && o.kind !== 'porta' && !isFlat(o.kind)) ? Infinity : 1
    }
    const path = [from, ...findPath(from, to, cost)]
    const points = path.map(i => flat(i % MAP, (i / MAP) | 0))
    let length = 0
    for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    routes.set(b.id, length > 20 && path.at(-1) === to ? { points, length, load: route.load, seed: hash(b.x, b.y, 3) } : null)
  }
  return g.s.buildings.flatMap(b => b.active && routes.get(b.id) ? [routes.get(b.id)!] : [])
}

/** Verso sulla mappa, da uno spostamento sullo schermo. */
const heading = (dx: number, dy: number) => Math.atan2(dy / 32 - dx / 64, dx / 64 + dy / 32)
/** Direzione 0..7 dello sprite, da uno spostamento sullo schermo. */
function facing(dx: number, dy: number) {
  return (Math.round(heading(dx, dy) / (Math.PI / 4)) + 8) % 8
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
  const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, gx = x / TW + y / TH, gy = y / TH - x / TW
  return {
    x, y: y - rise(gx, gy), gx, gy, face: heading((b[0] - a[0]) * (back ? -1 : 1), (b[1] - a[1]) * (back ? -1 : 1)), step: t * 1.5 + r.seed, luck: r.seed,
    name: `popolo_${load}_${facing((b[0] - a[0]) * (back ? -1 : 1), (b[1] - a[1]) * (back ? -1 : 1))}_w${Math.floor(t * 12 + r.seed * 8) % 8}`,
  }
}

export interface Monk { x: number; y: number; face: number; step?: number; owner: number; luck: number; cart: boolean; man?: Wounded }
/** I monaci dell'ospedale: con la carretta quando vanno a prendere qualcuno. */
export function monksOf(g: Game, t: number): Monk[] {
  return (g.s.folk ?? []).filter(p => p.monk && p.back === undefined && p.mode !== 'riparo').map((p, i) => {
    const at = spotOf(g, p), out = p.mode === 'barella'
    return { x: at.x, y: at.y, face: p.dir * Math.PI / 4, step: p.path.length && p.chat <= 0 ? t * (p.mode === 'fuga' ? 2.2 : out ? 1.6 : 1.1) + i / 8 : undefined, owner: p.owner, luck: i * .37 % 1, cart: out, man: p.full ? g.s.wounded?.find(w => w.id === p.care) : undefined }
  })
}

export interface Hound { x: number; y: number; face: number; /** Passi fatti: si ferma con lui. */ step?: number; run: boolean; owner: number; eats: boolean; bark: boolean; luck: number; hears: boolean }
/** I cani da guardia. */
export function houndsOf(g: Game, t: number): Hound[] {
  return (g.s.folk ?? []).filter(p => p.dog && p.back === undefined).map((p, i) => {
    const at = spotOf(g, p), run = p.mode === 'caccia' || p.mode === 'osso'
    return { x: at.x, y: at.y, face: p.dir * Math.PI / 4, step: p.path.length ? t + i * .3 : undefined, run, owner: p.owner, eats: p.mode === 'osso' && !p.path.length, bark: (p.bark ?? 0) > g.s.time, luck: i * .37 % 1, hears: (p.tired ?? 0) <= g.s.time }
  })
}

/** I popolani delle case, come li vede chi gioca: la loro vita è nella simulazione. */
export function folkWalkers(g: Game, t: number): Walker[] {
  const holes = new Map(g.s.buildings.filter(b => b.dig !== undefined).map(b => [b.id, b]))
  return (g.s.folk ?? []).filter(p => p.back === undefined && !p.monk && !p.dog && p.mode !== 'riparo').map((p, i) => {
    const at = spotOf(g, p), [x, y] = toWorld(at.x, at.y)
    const step = p.path.length && p.chat <= 0 ? t * (p.mode === 'fuga' ? 2.5 : p.mode === 'secchi' ? 2.2 : 1.25) + i / 8 : undefined
    const code = step !== undefined ? `w${Math.floor(t * (p.mode === 'fuga' ? 20 : p.mode === 'secchi' ? 17 : 10) + i) % 8}` : 'i'
    // parlano a turno
    const talking = p.chat > 0 && (Math.floor(p.chat * 1.5) % 2 === 0) === p.woman
    const hole = p.mode === 'lavoro' && !p.path.length && p.job !== undefined ? holes.get(p.job) : undefined, dir = hole && (hole.x !== at.x || hole.y !== at.y) ? (Math.round(Math.atan2(hole.y - at.y, hole.x - at.x) / (Math.PI / 4)) + 8) % 8 : p.dir
    return { x, y, squad: p.squad, gx: at.x, gy: at.y, owner: p.owner, face: dir * Math.PI / 4, step, digs: !!hole, pail: p.squad && p.mode !== 'secchi' && p.mode !== 'fuga' ? 'vuoto' as const : p.mode === 'secchi' ? p.full ? 'pieno' as const : 'vuoto' as const : undefined, toss: p.toss !== undefined && g.s.time - p.toss < .8 ? g.s.time - p.toss : undefined, luck: hash(p.home, i % 2, 9), name: `popolo_${p.woman ? 'donna' : 'uomo'}_${dir}_${code}`, say: talking ? p.say : undefined }
  })
}
