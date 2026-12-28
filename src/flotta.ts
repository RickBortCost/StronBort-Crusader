/** La guerra sull'acqua: galee che danno la caccia, brulotti, e la catena che chiude l'imbocco del porto. */
import { BKind, BUILDINGS, SEASIEGE, BOARD, FIRE, FLEET, MAP, PORT, UNITS, YARD } from './data'
import { fitted, yardOf } from './cantiere'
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
export const hullOf = (g: Game, b: Boat) => b.kind === 'guerra' ? galley(g, b.owner) : PORT.hp
const galley = (g: Game, p: number) => FLEET.hp * (fitted(g, p, 'scafo') ? YARD.hull : 1)
/** Le galee ferrate hanno un disegno loro. */
export const hullName = (g: Game, b: Boat) => b.kind === 'guerra' && fitted(g, b.owner, 'scafo') ? 'galeaF' : HULLS[b.kind]
const mine = (g: Game, p: number, kind: Boat['kind']) => g.s.boats?.filter(b => b.owner === p && b.kind === kind) ?? []

export type Craft = 'galea' | 'brulotto' | 'catena'
export function craftError(g: Game, p: number, v: Craft, b: Building): string | null {
  if (!g.s.rules?.tactics) return 'Qui non si combatte sull’acqua'
  if (v === 'catena') return (b.chain ?? 0) >= FLEET.chain ? 'La catena è già tesa' : null
  if (g.s.sky === 'inverno') return 'Il ghiaccio tiene le barche a riva'
  if (!b.active) return 'Al porto non lavora nessuno'
  if (berth(g, b) === null) return 'Non c’è un attracco'
  return mine(g, p, v === 'galea' ? 'guerra' : 'brulotto').length >= FLEET.most + (v === 'galea' && yardOf(g, p) ? YARD.more : 0) ? 'Più di così non se ne armano' : null
}
/** Il pagamento lo ha già fatto chi chiama. */
export function craftIt(g: Game, p: number, v: Craft, b: Building) {
  if (v === 'catena') { b.chain = FLEET.chain; return }
  launch(g, { owner: p, kind: v === 'galea' ? 'guerra' : 'brulotto', path: [], home: b.id }, berth(g, b)!, v === 'galea' ? galley(g, p) : undefined)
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
  for (const b of mine(g, p, 'guerra')) if (of[tileOf(b)] === of[at]) { delete b.rush; b.post = at; b.path = row(g, tileOf(b), at) }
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
  return g.s.boats!.filter(o => o.hp > 0 && o.until === undefined && g.hostile(b.owner, o.owner) && !(o.grip !== undefined && g.s.boats!.some(w => w.id === o.grip && w.owner === b.owner)) && of[tileOf(o)] === n && far(o, from) < reach).sort((a, c) => far(a, b) - far(c, b))[0]
}
/** Quanti possono menare le mani su quella barca. */
export const crewOf = (b: Boat) => b.kind === 'brulotto' ? 0 : b.crew ?? (b.kind === 'guerra' ? BOARD.crew : b.kind === 'mercante' ? BOARD.sailors : (b.men?.length ?? 0) * BOARD.soldier)
export function boarding(g: Game, p: number, on: boolean): string | null {
  if (!g.s.rules?.tactics) return 'Qui non si combatte sull’acqua'
  if (on) g.s.players[p].board = true; else delete g.s.players[p].board
  return null
}
const loose = (b: Boat) => { delete b.grip; delete b.bow }
/** Si lanciano i rampini: le due barche restano affiancate finché una non ha più uomini. */
function hook(g: Game, b: Boat, foe: Boat) {
  const next = foe.path[1] ?? foe.path[0], bow = next === undefined ? Math.atan2(foe.y - b.y, foe.x - b.x) + Math.PI / 2 : Math.atan2(((next / MAP) | 0) - foe.y, next % MAP - foe.x)
  const { of } = basins(g.terrain), n = of[tileOf(foe)], side = (b.x - foe.x) * -Math.sin(bow) + (b.y - foe.y) * Math.cos(bow) < 0 ? -1 : 1
  const at = [side, -side].map(k => ({ x: foe.x - Math.sin(bow) * k * BOARD.side, y: foe.y + Math.cos(bow) * k * BOARD.side })).find(p => of[tileOf(p)] === n)
  if (at) Object.assign(b, at)
  b.path = []; b.bow = foe.bow = bow; b.grip = foe.id; foe.grip = b.id
  for (const o of [b, foe]) o.crew = crewOf(o)
  note(g, foe.owner, 'Ci hanno lanciato i rampini: si combatte sul ponte'); note(g, b.owner, 'All’abbordaggio!')
}
/** Un momento di mischia sul ponte. */
function melee(g: Game, a: Boat, b: Boat) {
  const [n, m] = [a.crew!, b.crew!], blow = () => BOARD.blow * (.6 + g.random() * .8)
  a.crew = n - m * blow(); b.crew = m - n * blow()
  for (const o of [a, b]) if (o.kind === 'sbarco') {
    // chi doveva sbarcare cade sul ponte
    const at = tileOf(o)
    while (o.men!.length > Math.max(0, Math.ceil(o.crew! / BOARD.soldier))) g.s.units.push({ ...o.men!.pop()!, x: o.x, y: o.y, tile: at, post: at, goal: null, hp: 0 })
  }
  if (a.crew >= 1 && b.crew >= 1) return
  const [won, lost] = a.crew >= b.crew ? [a, b] : [b, a], from = lost.owner, name = { guerra: 'galea', mercante: 'nave mercantile', sbarco: 'barca', brulotto: 'barca' }[lost.kind]
  loose(a); loose(b)
  won.crew = Math.max(1, won.crew!)
  note(g, from, `Ci hanno preso una ${name}`); note(g, won.owner, `Presa una ${name} nemica${lost.kind === 'mercante' ? `: porta ${lost.gold ?? 0} oro` : ''}`)
  if (won.kind === 'sbarco') delete won.crew
  if (lost.kind === 'sbarco' || (won.kind !== 'guerra' && lost.kind !== 'guerra')) { lost.hp = 0; return }
  // la preda cambia bandiera, con metà dei vincitori a bordo
  lost.owner = won.owner; lost.home = won.home; lost.path = []; lost.crew = Math.max(1, won.crew! / 2)
  if (won.kind === 'guerra') won.crew = Math.max(1, won.crew! / 2)
  if (won.post !== undefined) lost.post = won.post; else delete lost.post
  if (lost.kind !== 'mercante') return
  const port = g.s.buildings.find(o => o.id === lost.home), home = port && berth(g, port)
  delete lost.to; delete lost.crew; lost.back = true
  if (typeof home === 'number') lost.path = row(g, tileOf(lost), home)
}
/** Le barche agganciate: chi non ha più la compagna riprende la rotta. Torna vero se resta ferma. */
export function gripped(g: Game, b: Boat, beat: boolean) {
  if (b.grip === undefined) return false
  const o = g.s.boats!.find(o => o.id === b.grip)
  if (!o || o.hp <= 0 || o.grip !== b.id || !g.hostile(b.owner, o.owner)) { loose(b); return false }
  if (beat && b.id < o.id) melee(g, b, o)
  return true
}
const steer = (g: Game, b: Boat, to: number) => { if (b.path[b.path.length - 1] !== to && tileOf(b) !== to) b.path = row(g, tileOf(b), to) }

/** Le galee dello stesso regno che vanno nello stesso posto non si accavallano: ognuna getta l'ancora un po' più in là. */
function anchorage(g: Game, b: Boat, at: Dot): Dot {
  const k = mine(g, b.owner, 'guerra').filter(o => o.id < b.id && o.post === b.post && (b.post !== undefined || o.home === b.home)).length
  if (!k) return at
  const { of } = basins(g.terrain), n = of[idx(Math.round(at.x), Math.round(at.y))]
  let best = at, near = Infinity
  for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) {
    const p = { x: Math.round(at.x) + i, y: Math.round(at.y) + j }, d = far(p, at), off = Math.abs(d - k * 2.6)
    if (d >= k * 2.4 && off < near && p.x >= 0 && p.y >= 0 && p.x < MAP && p.y < MAP && of[idx(p.x, p.y)] === n) { near = off; best = p }
  }
  return best
}
/** Un passo di galea o di brulotto; torna vero se la barca non c'è più. */
export function cruise(g: Game, b: Boat, beat: boolean): boolean {
  if (!beat) return false
  const yard = yardOf(g, b.owner, g.basin(b.x, b.y, 1))
  if (b.kind === 'guerra') {
    // malconcia, rientra da sola; rimessa a nuovo, torna al suo posto
    if (yard && b.hp < galley(g, b.owner) * YARD.limp && b.grip === undefined) b.dock = true
    if (b.dock && (!yard || (b.hp >= galley(g, b.owner) && crewOf(b) >= BOARD.crew))) { delete b.dock; if (yard) note(g, b.owner, 'Una galea esce dal cantiere, rimessa a nuovo') }
  }
  const home = b.dock ? yard : g.s.buildings.find(o => o.id === b.home && o.owner === b.owner) ?? yard, base = home && berth(g, home), reach = FLEET.range + (fitted(g, b.owner, 'balistone') ? YARD.reach : 0), might = fitted(g, b.owner, 'balistone') ? YARD.shot : 1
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
  const at = anchorage(g, b, b.post !== undefined && !b.dock ? spot(b.post) : base !== undefined && base !== null ? spot(base) : b), foe = (b.dock ? undefined : prey(g, b, FLEET.hunt, at)) ?? prey(g, b, reach)
  if (foe && !b.dock && g.s.players[b.owner].board && foe.kind !== 'brulotto' && foe.grip === undefined && foe.burn === undefined && b.burn === undefined && crewOf(b) >= 2) {
    if (far(foe, b) > BOARD.grip) steer(g, b, tileOf(foe)); else { hook(g, b, foe); return false }
    if (b.path.length) return false
  }
  // chi rientra si difende senza fermarsi
  if (b.dock && far(b, at) > 1.2) { steer(g, b, idx(Math.round(at.x), Math.round(at.y))); if (foe) { shoot(g, b, foe); foe.hp -= FLEET.dmg * might * .6 } return false }
  if (foe) {
    if (!b.dock && far(foe, b) > reach * .7) steer(g, b, tileOf(foe)); else b.path = []
    if (far(foe, b) <= reach) { shoot(g, b, foe); foe.hp -= FLEET.dmg * might * (foe.kind === 'guerra' ? 1 : 1.4); return false }
  } else if (base !== undefined && base !== null && far(b, spot(base)) < 9) {
    // in porto si rifanno uomini e scafo
    const hands = yard ? YARD.mend : 1
    if (crewOf(b) < BOARD.crew) b.crew = Math.min(BOARD.crew, crewOf(b) + BOARD.rest * hands)
    b.hp = Math.min(hullOf(g, b), b.hp + BOARD.mend * hands)
    if (far(b, at) > 1.2) steer(g, b, idx(Math.round(at.x), Math.round(at.y)))
  } else if (far(b, at) > 1.2) steer(g, b, idx(Math.round(at.x), Math.round(at.y)))
  bombard(g, b)
  // senza barche a tiro si tira su chi sta a riva, poi sul porto
  const men = g.s.units.filter(u => u.hp > 0 && !u.under && g.hostile(b.owner, u.owner) && far(u, b) < reach && !g.hidden(u, b.owner)).sort((a, c) => far(a, b) - far(c, b)).slice(0, 2)
  for (const u of men) { shoot(g, b, u); u.hp -= FLEET.men * might * (UNITS[u.kind].machine ? .4 : g.wallAt(u.tile, u.owner) ? .5 : 1) }
  const port = men.length ? undefined : g.s.buildings.find(o => o.kind === 'porto' && g.hostile(b.owner, o.owner) && far(o, b) < FLEET.near)
  if (port) { shoot(g, b, { x: port.x + .5, y: port.y + .5 }); port.hp -= FLEET.sack * might; if (port.hp <= 0) g.remove(port) }
  return false
}
const SHORE: BKind[] = ['muro', 'porta', 'torre', 'faro', 'porto', 'cantiere', 'palizzata']
/** La catapulta di prora: batte le mura e le opere in riva, la più vicina per prima. */
export function shoreWork(g: Game, b: Boat, reach = SEASIEGE.range) {
  let best: Building | undefined, near = reach
  for (const o of g.s.buildings) if (SHORE.includes(o.kind) && g.hostile(b.owner, o.owner)) { const d = far(o, b); if (d < near) { near = d; best = o } }
  return best
}
function bombard(g: Game, b: Boat) {
  if (!fitted(g, b.owner, 'mangano') || b.path.length || (b.sling ?? 0) > g.s.time) return
  const o = shoreWork(g, b)
  if (!o) return
  const c = (BUILDINGS[o.kind].size - 1) / 2
  b.sling = g.s.time + SEASIEGE.every
  g.shots.push({ x1: b.x, y1: b.y, x2: o.x + c, y2: o.y + c, t: SHOT_TIME * 3, max: SHOT_TIME * 3, kind: 'catapulta' })
  o.hp -= SEASIEGE.dmg
  if (o.hp <= 0) g.remove(o)
}
/** Il punto d'acqua da cui battere le mura di un nemico. */
export function siegePost(g: Game, p: number, n: number): number | null {
  const { of } = basins(g.terrain)
  let best: number | null = null, near = SEASIEGE.range - 1.5
  for (const o of g.s.buildings) if ((o.kind === 'muro' || o.kind === 'torre' || o.kind === 'porta') && g.hostile(p, o.owner)) for (let j = -7; j <= 7; j += 2) for (let i = -7; i <= 7; i += 2) {
    const x = o.x + i, y = o.y + j, d = Math.hypot(i, j)
    if (d < near && d > 4 && x >= 0 && y >= 0 && x < MAP && y < MAP && of[idx(x, y)] === n) { near = d; best = idx(x, y) }
  }
  return best
}
/** Il brulotto prende fuoco e lo passa a chi ha intorno. */
function flare(g: Game, b: Boat) {
  for (const o of g.s.boats!) if (o !== b && far(o, b) < FLEET.spread && (g.hostile(b.owner, o.owner) || o.kind === 'brulotto')) { const wet = o.kind === 'guerra' && fitted(g, o.owner, 'pelli'); o.hp -= FLEET.blast * (wet ? YARD.soak : 1); o.burn = g.s.time + FLEET.burn * (wet ? YARD.wet : 1) }
  g.s.pyres = [...(g.s.pyres ?? []).filter(o => o.until > g.s.time), { x: b.x, y: b.y, until: g.s.time + FLEET.burn }]
}
function singe(g: Game, port: Building, by: number) {
  port.hp -= FLEET.blast * (port.up ? .2 : .4)
  if (port.hp <= 0) { g.remove(port); return }
  // la pietra non prende
  if (port.up) { note(g, port.owner, 'Un brulotto si è schiantato contro il molo di pietra'); return }
  if (g.sky.rain < .4) port.fire = FIRE.time
  note(g, port.owner, 'Un brulotto ha incendiato il porto'); note(g, by, 'Il porto nemico è in fiamme')
}

/** Che cosa fa un signore col suo porto quando c'è un nemico sulla stessa acqua. Torna l'ordine da pagare, o niente. */
export function admiral(g: Game, p: number, port: Building, hard: boolean): Craft | null {
  const n = g.basin(port.x, port.y), me = g.s.players[p], rivals = g.s.buildings.filter(o => o.kind === 'porto' && g.hostile(p, o.owner) && g.basin(o.x, o.y) === n), threats = g.s.boats?.filter(b => g.hostile(p, b.owner) && b.kind !== 'mercante') ?? []
  const fleet = mine(g, p, 'guerra')
  // i più duri, e chi ha lo scafo malconcio, cercano l'abbordaggio
  if (fleet.length) boarding(g, p, hard || fleet.some(b => b.hp < hullOf(g, b) * .5))
  // con due galee si va a trovare il porto nemico
  if (fleet.length >= 2 && rivals.length && !threats.length) { const to = berth(g, rivals.sort((a, b) => far(a, port) - far(b, port))[0]); if (to !== null) for (const b of fleet) b.post = to } else for (const b of fleet) delete b.post
  // con la catapulta a bordo si va a battere le mura in riva
  const wall = fleet.length && !threats.length && !rivals.length && fitted(g, p, 'mangano') ? siegePost(g, p, n) : null
  if (wall !== null) for (const b of fleet) b.post = wall
  if (!rivals.length && !threats.length) return null
  if (hard && threats.some(b => b.kind === 'guerra' && far(b, port) < 40) && me.res.oro > 90 && me.res.legno > 80 && !craftError(g, p, 'brulotto', port)) return 'brulotto'
  if (fleet.length < (hard ? 2 : 1) && me.res.legno > 140 && me.res.oro > 130 && !craftError(g, p, 'galea', port)) return 'galea'
  return me.res.ferro > 25 && me.res.legno > 60 && !port.chain && !craftError(g, p, 'catena', port) ? 'catena' : null
}
