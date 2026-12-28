/** Porti e barche: la nave mercantile che va e torna, e gli uomini sbarcati sull'altra riva. */
import { FARO, SEASIEGE, ARROWS, BUILDINGS, YARD, BOARD, FLEET, KEEP_BONUS, MAP, PORT, UNITS } from './data'
import { fitted } from './cantiere'
import { beacon, guided } from './faro'
import { light, tarred } from './tactics'
import type { Boat, Building, Game, Unit } from './game'
import { gunSpot, SHOT_TIME } from './state'
import { afloat, basins } from './fiumi'
import { findPath, idx, inside } from './path'
import { allies } from './leghe'
import { note } from './world'
import { chained, cruise, gripped, warship } from './flotta'

const FOUR = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
/** Dove attraccano le barche di quel porto: la casella d'acqua aperta più vicina. */
export function berth(g: Game, b: { x: number; y: number }): number | null {
  const n = g.basin(b.x, b.y), { of } = basins(g.terrain)
  let best: number | null = null, near = Infinity
  if (n) for (let j = -4; j < 6; j++) for (let i = -4; i < 6; i++) {
    const x = Math.floor(b.x) + i, y = Math.floor(b.y) + j
    if (!inside(x, y) || of[idx(x, y)] !== n) continue
    const open = FOUR.filter(([a, c]) => inside(x + a, y + c) && of[idx(x + a, y + c)] === n).length
    const d = Math.hypot(x - b.x - .5, y - b.y - .5) + (4 - open) * .6
    if (d < near) { near = d; best = idx(x, y) }
  }
  return best
}
/** C'è una riva a portata di porto attorno alla rocca? */
const shores = new WeakMap<object, Map<number, boolean>>()
export function shoreNear(g: Game, p: number, reach = 26) {
  const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
  if (!keep) return false
  let all = shores.get(g.terrain)
  if (!all) shores.set(g.terrain, all = new Map())
  const key = idx(keep.x, keep.y)
  if (!all.has(key)) {
    const { of, size } = basins(g.terrain)
    let near = false
    for (let y = keep.y - reach; y <= keep.y + reach && !near; y++) for (let x = keep.x - reach; x <= keep.x + reach && !near; x++) near = inside(x, y) && size[of[idx(x, y)]] >= PORT.least
    all.set(key, near)
  }
  return all.get(key)!
}
export const harbours = (g: Game, p: number) => g.s.buildings.filter(b => b.kind === 'porto' && b.owner === p)
export const row = (g: Game, from: number, to: number) => { const { of } = basins(g.terrain), n = of[from]; return findPath(from, to, (_, i) => of[i] === n ? 1 : Infinity) }
export const launch = (g: Game, b: Omit<Boat, 'id' | 'hp' | 'x' | 'y'>, at: number, hp = PORT.hp) => { const boat: Boat = { ...b, id: g.s.nextId++, hp, x: at % MAP, y: (at / MAP) | 0 }; g.s.boats = [...(g.s.boats ?? []), boat]; return boat }

// --- commercio ---

export function tradeError(g: Game, p: number, b: Building): string | null {
  if (g.s.sky === 'inverno') return 'Il ghiaccio tiene le barche a riva'
  if (!b.active) return 'Al porto non lavora nessuno'
  return g.s.boats?.some(o => o.owner === p && o.kind === 'mercante' && o.home === b.id) ? 'La nave è ancora in mare' : null
}
/** La nave va nel porto di un alleato, o fin dove arriva l'acqua: più è lungo il viaggio, più rende. */
export function trade(g: Game, p: number, b: Building) {
  const from = berth(g, b)
  if (from === null) return
  const { of } = basins(g.terrain), n = of[from], x = from % MAP, y = (from / MAP) | 0
  const friend = allies(g, p).flatMap(q => harbours(g, q)).map(o => ({ o, at: berth(g, o) })).filter(o => o.at !== null && of[o.at] === n).sort((a, c) => far(c.o, b) - far(a.o, b))[0]
  let to = friend?.at ?? from, most = 0
  if (!friend) for (let i = 0; i < of.length; i++) if (of[i] === n && g.terrain[i] === 'acqua') { const d = Math.min(90, Math.hypot(i % MAP - x, ((i / MAP) | 0) - y)); if (d > most) { most = d; to = i } }
  const path = row(g, from, to)
  launch(g, { owner: p, kind: 'mercante', path, home: b.id, gold: Math.round(Math.min(PORT.most, PORT.base + path.length * PORT.mile) * (guided(g, p, n) ? FARO.guide : 1)), to: friend?.o.owner }, from)
}

// --- sbarchi ---

/** L'acqua navigabile più vicina al punto indicato. */
export function shore(g: Game, x: number, y: number) {
  const { of, size } = basins(g.terrain)
  let best: number | null = null, near = Infinity
  for (let j = -PORT.reach; j <= PORT.reach; j++) for (let i = -PORT.reach; i <= PORT.reach; i++) {
    if (!inside(x + i, y + j)) continue
    const k = idx(x + i, y + j), d = Math.hypot(i, j)
    if (of[k] && size[of[k]] >= PORT.least && d < near) { near = d; best = k }
  }
  return best
}
export const canBoard = (u: Unit) => u.hp > 0 && !UNITS[u.kind].machine && !UNITS[u.kind].mounted && u.kind !== 'signore' && u.kind !== 'carovana' && !u.under && u.rout === undefined
/** Da quale porto si parte, con chi, e in quante barche; o il motivo per cui non si può. */
export function voyage(g: Game, ids: number[], x: number, y: number, p: number): { port: Building; at: number; men: Unit[]; boats: number } | string {
  if (g.s.sky === 'inverno') return 'Il ghiaccio tiene le barche a riva'
  const at = shore(g, x, y)
  if (at === null) return 'Indicate una riva: serve acqua navigabile'
  const { of } = basins(g.terrain), chosen = new Set(ids), all = g.soldiers(p).filter(u => chosen.has(u.id)), men = all.filter(canBoard)
  if (!men.length) return 'In barca salgono solo uomini a piedi'
  const mid = { x: men.reduce((n, u) => n + u.x, 0) / men.length, y: men.reduce((n, u) => n + u.y, 0) / men.length }
  const port = harbours(g, p).filter(b => g.basin(b.x, b.y) === of[at]).sort((a, b) => far(a, mid) - far(b, mid))[0]
  if (!port) return harbours(g, p).length ? 'Da nessun vostro porto si arriva a quella riva' : 'Serve un porto'
  const near = men.filter(u => far(u, port) < PORT.near)
  if (!near.length) return 'Troppo lontani dal porto'
  const free = PORT.fleet - (g.s.boats?.filter(b => b.owner === p && b.kind === 'sbarco').length ?? 0)
  if (free < 1) return 'Tutte le barche sono in mare'
  const boats = Math.min(free, Math.ceil(near.length / PORT.room)), cost = PORT.boat.legno! * boats
  if (g.s.players[p].res.legno < cost) return `Servono ${cost} legno per le barche`
  return { port, at, men: near.sort((a, b) => far(a, port) - far(b, port)).slice(0, boats * PORT.room), boats }
}
export function sail(g: Game, ids: number[], x: number, y: number, p: number): string | null {
  const v = voyage(g, ids, x, y, p)
  if (typeof v === 'string') return v
  const from = berth(g, v.port)!
  g.s.players[p].res.legno -= PORT.boat.legno! * v.boats
  const quay = g.freeNear(Math.floor(v.port.x) + 1, Math.floor(v.port.y) + 2, new Set())
  for (let n = 0; n < v.boats; n++) launch(g, { owner: p, kind: 'sbarco', path: [], home: v.port.id, to: v.at, until: g.s.time + PORT.wait, call: v.men.slice(n * PORT.room, (n + 1) * PORT.room).map(u => u.id), men: [] }, from)
  g.order(v.men.map(u => u.id), quay % MAP, (quay / MAP) | 0, p)
  return null
}

/** Le scale portate a bordo: appoggiate al muro nemico più vicino alla riva, che diventa un passaggio. */
function plant(g: Game, b: Boat) {
  const left = SEASIEGE.ladders - (b.ladders ?? 0)
  const walls = left < 1 ? [] : g.s.buildings.filter(w => w.kind === 'muro' && !w.ramp && g.foes(b.owner, w.owner) && far(w, b) <= SEASIEGE.scale + 1).sort((v, w) => far(v, b) - far(w, b)).slice(0, left)
  if (!walls.length) return
  for (const w of walls) w.ramp = true
  b.ladders = (b.ladders ?? 0) + walls.length
  g.rethink()
  note(g, b.owner, 'Le scale sono sul muro: si sale dalla riva'); note(g, walls[0].owner, 'Dal mare hanno appoggiato le scale alle mura')
}
/** A terra uno alla volta, dalla riva in su: dietro un muro nemico non si arriva. */
function unload(g: Game, b: Boat) {
  if (fitted(g, b.owner, 'scale')) plant(g, b)
  const used = new Set(g.s.units.map(u => u.tile)), start = idx(Math.round(b.x), Math.round(b.y)), queue = [start], seen = new Set(queue)
  for (let n = 0; n < queue.length && n < 260 && b.men!.length; n++) {
    const i = queue[n], x = i % MAP, y = (i / MAP) | 0
    if (!afloat(g.terrain[i]) && !used.has(i)) {
      const u = b.men!.shift()!
      Object.assign(u, { x, y, tile: i, post: i, goal: null, wait: 0 })
      g.s.units.push(u); used.add(i)
    }
    for (const [dx, dy] of FOUR) {
      const j = idx(x + dx, y + dy)
      if (!inside(x + dx, y + dy) || seen.has(j) || Math.hypot(x + dx - b.x, y + dy - b.y) > 9 || !(afloat(g.terrain[j]) || g.walkCost(j) === 1)) continue
      seen.add(j); queue.push(j)
    }
  }
}

/** Le barche a tiro prendono frecce: chi affonda porta giù anche gli uomini. */
function harass(g: Game, b: Boat) {
  let hurt = 0, shown = 0
  const hit = (x: number, y: number, range: number, dmg: number, every: number, kind: Unit['kind'], bow?: Unit, lit = false) => {
    if (Math.hypot(x - b.x, y - b.y) > range) return
    hurt += dmg / every * .5 * (b.kind === 'guerra' ? PORT.soak * .6 : PORT.soak)
    const hot = lit || (!!bow && tarred(g, bow) && light(g, bow))
    // la stoppa accesa prende sulle vele, meno sulle pelli bagnate
    if (hot && g.random() < ARROWS.boat * (b.kind === 'guerra' && fitted(g, b.owner, 'pelli') ? YARD.wet : 1)) b.burn = Math.max(b.burn ?? 0, g.s.time + ARROWS.burn)
    if (shown++ < 3) g.shots.push({ x1: x, y1: y, x2: b.x, y2: b.y, t: SHOT_TIME, max: SHOT_TIME, kind, ...hot && { hot } })
  }
  for (const u of g.s.units) { const d = UNITS[u.kind]; if (d.range > 2 && u.hp > 0 && !u.under && u.goal === null && g.hostile(u.owner, b.owner)) hit(u.x, u.y, d.range + (g.wallAt(u.tile, u.owner) ? KEEP_BONUS : 0), d.dmg, d.cooldown, u.kind, u) }
  for (const t of g.s.buildings) if (t.ballista && g.hostile(t.owner, b.owner)) {
    const [tx, ty] = gunSpot(t), reach = UNITS.balista.range + KEEP_BONUS + (beacon(g, t) ? FARO.reach : 0)
    if (t.ballista.cd <= 0 && Math.hypot(tx - b.x, ty - b.y) <= reach) t.ballista = { cd: UNITS.balista.cooldown, aim: (Math.round(Math.atan2(b.y - ty, b.x - tx) / (Math.PI / 4)) + 8) % 8 }
    hit(tx, ty, reach, UNITS.balista.dmg, UNITS.balista.cooldown, 'balista')
  }
  // dal faro scendono dardi di pece accesa; sotto la pioggia, solo il ferro
  for (const t of g.s.buildings) if (t.kind === 'faro' && t.active && !t.fire && g.hostile(t.owner, b.owner)) hit(t.x + .5, t.y + .5, FARO.range, FARO.dmg, FARO.every, 'balista', undefined, g.sky.rain < .4)
  b.hp -= hurt
}

export function tickBoats(g: Game, dt: number) {
  const s = g.s, beat = Math.floor(s.time * 2) !== Math.floor((s.time - dt) * 2), gone = new Set<Boat>()
  for (const b of s.boats!) {
    if (s.players[b.owner].out) { gone.add(b); continue }
    if (beat && b.until === undefined) harass(g, b)
    if (b.burn !== undefined) { if (b.burn < s.time) delete b.burn; else b.hp -= dt * 8 }
    if (b.hp <= 0) {
      gone.add(b)
      // chi annega conta fra i caduti, come gli altri
      const at = idx(Math.round(b.x), Math.round(b.y))
      for (const u of b.men ?? []) s.units.push({ ...u, x: b.x, y: b.y, tile: at, post: at, goal: null, hp: 0 })
      note(g, b.owner, b.kind === 'mercante' ? 'La nave mercantile è stata affondata' : b.kind === 'guerra' ? 'Una galea è affondata' : b.kind === 'brulotto' ? 'Il brulotto è affondato prima di arrivare' : `Una barca è affondata con ${b.men?.length ?? 0} uomini`)
      continue
    }
    if (b.until !== undefined) {
      const port = s.buildings.find(o => o.id === b.home), wait = new Set(b.call)
      const here = s.units.filter(u => wait.has(u.id) && u.hp > 0), aboard = here.filter(u => u.owner === b.owner && canBoard(u) && (far(u, b) < 4 || (port && far(u, { x: port.x + .5, y: port.y + .5 }) < 4)))
      if (aboard.length) {
        const ids = new Set(aboard.map(u => u.id))
        s.units = s.units.filter(u => !ids.has(u.id))
        b.men!.push(...aboard); b.call = b.call!.filter(i => !ids.has(i))
      }
      if (here.length > aboard.length && s.time < b.until) continue
      if (!b.men!.length) { gone.add(b); note(g, b.owner, 'Nessuno è salito a bordo: la barca resta in porto'); continue }
      delete b.until; delete b.call
      b.path = row(g, idx(Math.round(b.x), Math.round(b.y)), b.to!)
    }
    if (gripped(g, b, beat)) continue
    if (warship(b) && cruise(g, b, beat)) { gone.add(b); continue }
    // una catena tesa ferma tutti: chi doveva sbarcare scende prima
    if (b.path.length && chained(g, b, b.path[0])) {
      if (b.kind !== 'sbarco') continue
      note(g, b.owner, 'Una catena chiude il porto: si sbarca prima')
      b.path = []
    }
    for (let go = (b.kind === 'guerra' ? FLEET.speed * (s.players[b.owner].board ? BOARD.oars : 1) * (fitted(g, b.owner, 'remi') ? YARD.oars : 1) : PORT.speed) * dt; go > 0 && b.path.length;) {
      const i = b.path[0], dx = i % MAP - b.x, dy = ((i / MAP) | 0) - b.y, len = Math.hypot(dx, dy)
      if (len <= go) { b.x = i % MAP; b.y = (i / MAP) | 0; go -= len; b.path.shift() } else { b.x += dx / len * go; b.y += dy / len * go; go = 0 }
    }
    if (b.path.length || warship(b)) continue
    if (b.kind === 'sbarco') {
      if (beat) unload(g, b)
      if (!b.men!.length) { gone.add(b); note(g, b.owner, 'Sbarcati') }
    } else if (!b.back) {
      const friend = b.to === undefined ? undefined : s.players[b.to]
      if (friend && !friend.out) { friend.res.oro += PORT.ally; note(g, b.to!, `Una nave alleata al porto: +${PORT.ally} oro`) }
      const port = s.buildings.find(o => o.id === b.home), home = port && berth(g, port)
      if (home === undefined || home === null) { gone.add(b); note(g, b.owner, 'La nave non ha più un porto a cui tornare'); continue }
      b.back = true
      b.path = row(g, idx(Math.round(b.x), Math.round(b.y)), home)
    } else {
      gone.add(b)
      s.players[b.owner].res.oro += b.gold!
      note(g, b.owner, `La nave mercantile è tornata: +${b.gold} oro`)
    }
  }
  if (gone.size) { s.boats = s.boats!.filter(b => !gone.has(b)); if (!s.boats.length) delete s.boats }
}

/** Un signore col porto manda parte degli uomini dal mare, dietro le mura. */
export function landing(g: Game, p: number, prey: Building, free: Unit[]): number {
  const port = harbours(g, p).find(b => b.active)
  if (!port || g.s.sky === 'inverno' || g.s.boats?.some(b => b.owner === p && b.kind === 'sbarco')) return 0
  const { of } = basins(g.terrain), n = g.basin(port.x, port.y), c = { x: prey.x + 1, y: prey.y + 1 }
  let best: [number, number] | null = null, near = 24
  for (let y = Math.max(0, c.y - 24); y <= Math.min(MAP - 1, c.y + 24); y++) for (let x = Math.max(0, c.x - 24); x <= Math.min(MAP - 1, c.x + 24); x++)
    if (of[idx(x, y)] === n) { const d = far({ x, y }, c); if (d < near) { near = d; best = [x, y] } }
  const men = free.filter(u => canBoard(u) && UNITS[u.kind].range < 3 && far(u, port) < PORT.near).slice(0, PORT.room)
  return best && men.length >= 5 && sail(g, men.map(u => u.id), best[0], best[1], p) === null ? men.length : 0
}

/** Il posto migliore per un porto vicino alla rocca. */
export function quaySite(g: Game, keep: { x: number; y: number }, p: number, reserved = new Set<number>(), kind: 'porto' | 'cantiere' | 'faro' = 'porto'): [number, number] | null {
  const { of, size } = basins(g.terrain), reach = 34, n = BUILDINGS[kind].size, feet = Array.from({ length: n * n }, (_, i) => [i % n, (i / n) | 0])
  let best: [number, number] | null = null, near = reach
  for (let y = Math.max(0, keep.y - reach); y < Math.min(MAP - 1, keep.y + reach); y++) for (let x = Math.max(0, keep.x - reach); x < Math.min(MAP - 1, keep.x + reach); x++) {
    const d = Math.hypot(x - keep.x, y - keep.y)
    if (d >= near || of[idx(x, y)] || ![[n, 0], [-1, 0], [0, n], [0, -1]].some(([i, j]) => inside(x + i, y + j) && size[of[idx(x + i, y + j)]] >= PORT.least)) continue
    if (feet.some(([i, j]) => reserved.has(idx(x + i, y + j))) || g.buildError(kind, x, y, p)) continue
    near = d; best = [x, y]
  }
  return best
}
