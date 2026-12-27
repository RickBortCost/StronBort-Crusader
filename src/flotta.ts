/** La guerra sull'acqua: galee che danno la caccia, brulotti, e la catena che chiude l'imbocco del porto. */
import { FIRE, FLEET, MAP, PORT, UNITS } from './data'
import type { Boat, Building, Game } from './game'
import { SHOT_TIME } from './state'
import { basins } from './fiumi'
import { idx } from './path'
import { berth, launch, row, shore } from './porti'
import { note } from './world'

type Dot = { x: number; y: number }
const far = (a: Dot, b: Dot) => Math.hypot(a.x - b.x, a.y - b.y)
const tileOf = (b: Dot) => idx(Math.round(b.x), Math.round(b.y))
const spot = (i: number) => ({ x: i % MAP, y: (i / MAP) | 0 })
/** Il disegno di ogni barca. */
export const HULLS = { mercante: 'nave', sbarco: 'barca', guerra: 'galea', brulotto: 'brulotto' } as const
export const warship = (b: Boat) => b.kind === 'guerra' || b.kind === 'brulotto'
/** Quanto regge lo scafo. */
export const hullOf = (b: Boat) => b.kind === 'guerra' ? FLEET.hp : PORT.hp
const mine = (g: Game, p: number, kind: Boat['kind']) => g.s.boats?.filter(b => b.owner === p && b.kind === kind) ?? []

export type Craft = 'galea' | 'brulotto' | 'catena'
export function craftError(g: Game, p: number, v: Craft, b: Building): string | null {
  if (!g.s.rules?.tactics) return 'Qui non si combatte sull’acqua'
  if (v === 'catena') return (b.chain ?? 0) >= FLEET.chain ? 'La catena è già tesa' : null
  if (g.s.sky === 'inverno') return 'Il ghiaccio tiene le barche a riva'
  if (!b.active) return 'Al porto non lavora nessuno'
  if (berth(g, b) === null) return 'Non c’è un attracco'
  return mine(g, p, v === 'galea' ? 'guerra' : 'brulotto').length >= FLEET.most ? 'Più di così non se ne armano' : null
}
/** Il pagamento lo ha già fatto chi chiama. */
export function craftIt(g: Game, p: number, v: Craft, b: Building) {
  if (v === 'catena') { b.chain = FLEET.chain; return }
  launch(g, { owner: p, kind: v === 'galea' ? 'guerra' : 'brulotto', path: [], home: b.id }, berth(g, b)!, v === 'galea' ? FLEET.hp : undefined)
}
/** Le galee vanno dove si indica, e lì restano di guardia. */
export function courseError(g: Game, p: number, x: number, y: number): string | null {
  const ships = mine(g, p, 'guerra')
  if (!ships.length) return 'Nessuna galea in mare'
  const at = shore(g, x, y)
  if (at === null) return 'Indicate un punto d’acqua'
  const { of } = basins(g.terrain)
  return ships.some(b => of[tileOf(b)] === of[at]) ? null : 'Da qui non ci si arriva per acqua'
}
export function course(g: Game, p: number, x: number, y: number): string | null {
  const err = courseError(g, p, x, y)
  if (err) return err
  const at = shore(g, x, y)!, { of } = basins(g.terrain)
  for (const b of mine(g, p, 'guerra')) if (of[tileOf(b)] === of[at]) { b.post = at; b.path = row(g, tileOf(b), at) }
  return null
}

// --- la catena ---

/** Il porto che sbarra il passo a quella barca, se la casella è di là dalla catena. */
export function chained(g: Game, b: Boat, to: number): Building | undefined {
  if (b.kind === 'mercante') return
  const p = spot(to)
  return g.s.buildings.find(o => o.kind === 'porto' && (o.chain ?? 0) > 0 && g.hostile(b.owner, o.owner) && far(p, o) < FLEET.reach && far(b, o) >= FLEET.reach - .5)
}
const booms = new WeakMap<object, Map<number, [number, number, number][]>>()
/** Dove galleggia la catena: un arco sull'acqua davanti al porto; x, y e verso di ogni pezzo. */
export function boom(g: Game, b: Building): [number, number, number][] {
  let all = booms.get(g.terrain)
  if (!all) booms.set(g.terrain, all = new Map())
  let out = all.get(b.id)
  if (!out) {
    const n = g.basin(b.x, b.y), { of } = basins(g.terrain), r = FLEET.reach, many = Math.round(Math.PI * 2 * r / 1.08)
    out = []
    for (let i = 0; i < many; i++) { const a = i / many * Math.PI * 2, x = b.x + .5 + Math.cos(a) * r, y = b.y + .5 + Math.sin(a) * r; if (of[idx(Math.round(x), Math.round(y))] === n && g.terrain[idx(Math.round(x), Math.round(y))] === 'acqua' && x > 0 && y > 0 && x < MAP - 1 && y < MAP - 1) out.push([x, y, a + Math.PI / 2]) }
    all.set(b.id, out)
  }
  return out
}
function cut(g: Game, b: Building, dmg: number, by: number) {
  if ((b.chain = (b.chain ?? 0) - dmg) > 0) return
  delete b.chain
  note(g, b.owner, 'Hanno spezzato la catena del porto'); note(g, by, 'La catena è spezzata: il porto è aperto')
}

// --- in mare ---

const shoot = (g: Game, b: Boat, to: Dot) => g.shots.push({ x1: b.x, y1: b.y, x2: to.x, y2: to.y, t: SHOT_TIME, max: SHOT_TIME, kind: 'balestriere' })
/** La preda più vicina sullo stesso specchio d'acqua. */
function prey(g: Game, b: Boat, reach: number, from: Dot = b): Boat | undefined {
  const { of } = basins(g.terrain), n = of[tileOf(b)]
  return g.s.boats!.filter(o => o.hp > 0 && o.until === undefined && g.hostile(b.owner, o.owner) && of[tileOf(o)] === n && far(o, from) < reach).sort((a, c) => far(a, b) - far(c, b))[0]
}
const steer = (g: Game, b: Boat, to: number) => { if (b.path[b.path.length - 1] !== to && tileOf(b) !== to) b.path = row(g, tileOf(b), to) }

/** Un passo di galea o di brulotto; torna vero se la barca non c'è più. */
export function cruise(g: Game, b: Boat, beat: boolean): boolean {
  if (!beat) return false
  const home = g.s.buildings.find(o => o.id === b.home && o.owner === b.owner), base = home && berth(g, home)
  const wall = b.path.length ? chained(g, b, b.path[0]) : undefined
  if (b.kind === 'brulotto') {
    // va da sé contro la prima barca, o il primo porto
    const { of } = basins(g.terrain), n = of[tileOf(b)]
    const ship = prey(g, b, FLEET.hunt * 2), port = ship ? undefined : g.s.buildings.filter(o => o.kind === 'porto' && g.hostile(b.owner, o.owner) && g.basin(o.x, o.y) === n).sort((a, c) => far(a, b) - far(c, b))[0]
    const goal = ship ? tileOf(ship) : port ? berth(g, port) : null
    if (goal !== null) steer(g, b, goal)
    if (wall) { cut(g, wall, FLEET.blast, b.owner); flare(g, b); return true }
    if ((ship && far(ship, b) < 1.7) || (port && !b.path.length)) { flare(g, b); if (port) singe(g, port, b.owner); return true }
    return false
  }
  if (wall) { shoot(g, b, spot(b.path[0])); cut(g, wall, FLEET.saw, b.owner) }
  const at = b.post !== undefined ? spot(b.post) : base !== undefined && base !== null ? spot(base) : b, foe = prey(g, b, FLEET.hunt, at) ?? prey(g, b, FLEET.range)
  if (foe) {
    if (far(foe, b) > FLEET.range * .7) steer(g, b, tileOf(foe)); else b.path = []
    if (far(foe, b) <= FLEET.range) { shoot(g, b, foe); foe.hp -= FLEET.dmg * (foe.kind === 'guerra' ? 1 : 1.4); return false }
  } else if (far(b, at) > 2) steer(g, b, idx(Math.round(at.x), Math.round(at.y)))
  // senza barche a tiro si tira su chi sta a riva, poi sul porto
  const men = g.s.units.filter(u => u.hp > 0 && !u.under && g.hostile(b.owner, u.owner) && far(u, b) < FLEET.range && !g.hidden(u, b.owner)).sort((a, c) => far(a, b) - far(c, b)).slice(0, 2)
  for (const u of men) { shoot(g, b, u); u.hp -= FLEET.men * (UNITS[u.kind].machine ? .4 : g.wallAt(u.tile, u.owner) ? .5 : 1) }
  const port = men.length ? undefined : g.s.buildings.find(o => o.kind === 'porto' && g.hostile(b.owner, o.owner) && far(o, b) < FLEET.near)
  if (port) { shoot(g, b, { x: port.x + .5, y: port.y + .5 }); port.hp -= FLEET.sack; if (port.hp <= 0) g.remove(port) }
  return false
}
/** Il brulotto prende fuoco e lo passa a chi ha intorno. */
function flare(g: Game, b: Boat) {
  for (const o of g.s.boats!) if (o !== b && far(o, b) < FLEET.spread && (g.hostile(b.owner, o.owner) || o.kind === 'brulotto')) { o.hp -= FLEET.blast; o.burn = g.s.time + FLEET.burn }
  g.s.pyres = [...(g.s.pyres ?? []).filter(o => o.until > g.s.time), { x: b.x, y: b.y, until: g.s.time + FLEET.burn }]
}
function singe(g: Game, port: Building, by: number) {
  port.hp -= FLEET.blast * .4
  if (port.hp <= 0) { g.remove(port); return }
  if (g.sky.rain < .4) port.fire = FIRE.time
  note(g, port.owner, 'Un brulotto ha incendiato il porto'); note(g, by, 'Il porto nemico è in fiamme')
}

/** Che cosa fa un signore col suo porto quando c'è un nemico sulla stessa acqua. Torna l'ordine da pagare, o niente. */
export function admiral(g: Game, p: number, port: Building, hard: boolean): Craft | null {
  const n = g.basin(port.x, port.y), me = g.s.players[p], rivals = g.s.buildings.filter(o => o.kind === 'porto' && g.hostile(p, o.owner) && g.basin(o.x, o.y) === n), threats = g.s.boats?.filter(b => g.hostile(p, b.owner) && b.kind !== 'mercante') ?? []
  const fleet = mine(g, p, 'guerra')
  // con due galee si va a trovare il porto nemico
  if (fleet.length >= 2 && rivals.length && !threats.length) { const to = berth(g, rivals.sort((a, b) => far(a, port) - far(b, port))[0]); if (to !== null) for (const b of fleet) b.post = to } else for (const b of fleet) delete b.post
  if (!rivals.length && !threats.length) return null
  if (hard && threats.some(b => b.kind === 'guerra' && far(b, port) < 40) && me.res.oro > 90 && me.res.legno > 80 && !craftError(g, p, 'brulotto', port)) return 'brulotto'
  if (fleet.length < (hard ? 2 : 1) && me.res.legno > 140 && me.res.oro > 130 && !craftError(g, p, 'galea', port)) return 'galea'
  return me.res.ferro > 25 && me.res.legno > 60 && !port.chain && !craftError(g, p, 'catena', port) ? 'catena' : null
}
