/** I popolani delle case: lavorano, si fermano a parlare, scappano dai nemici e possono morire. */
import { BUILDINGS, BKind, MAP, UNITS } from './data'
import type { Building, Game } from './game'
import { pits } from './moat'
import { findPath, idx, inside } from './path'

export interface Folk {
  /** `casa:posto`, due per casa. */
  key: string; home: number; owner: number; woman: boolean
  x: number; y: number; dir: number; path: number[]; hp: number
  mode: 'giro' | 'lavoro' | 'fuga' | 'riparo'
  /** Edificio in cui sta lavorando, o verso cui va. */
  job?: number
  rest: number; chat: number; shy: number; say: string
  /** Quando ne nasce un altro al suo posto. */
  back?: number
}

export const FOLK_HP = 20
/** Secondi prima che una casa torni ad avere due abitanti. */
const REBIRTH = 60
const MEET: BKind[] = ['rocca', 'mercato', 'taverna', 'cappella', 'giardino', 'casa']

const facing = (dx: number, dy: number) => (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8

function passable(g: Game, i: number) {
  const t = g.terrain[i], o = g.occ.get(i)
  return t !== 'acqua' && t !== 'roccia' && (!o || o.kind === 'porta' || o.kind === 'campo' || o.kind === 'pece' || o.dig !== undefined || (o.kind === 'ponte' && !o.raised))
}

/** La casella libera più vicina alla porta di un edificio. */
export function doorstep(g: Game, b: Building) {
  const n = BUILDINGS[b.kind].size, x = Math.floor(b.x), y = Math.floor(b.y)
  for (let r = 1; r < 3; r++)
    for (let j = n - 1 + r; j >= -r; j--)
      for (let i = -r; i < n + r; i++)
        if (inside(x + i, y + j) && passable(g, idx(x + i, y + j))) return idx(x + i, y + j)
  return null
}

function go(g: Game, p: Folk, to: number) {
  const from = idx(Math.round(p.x), Math.round(p.y))
  p.path = from === to ? [] : findPath(from, to, (_, i) => passable(g, i) ? 1 : Infinity)
  // meta chiusa: meglio restare che girare a vuoto
  if (p.path.at(-1) !== to) p.path = []
}

/** Al lavoro, a un ritrovo del borgo, oppure due passi vicino a casa. */
function errand(g: Game, p: Folk, home: Building) {
  const own = g.s.buildings.filter(b => b.owner === p.owner && b !== home)
  // giorno di festa: si va tutti nello stesso posto, e si gira lì attorno
  const feast = g.s.players[p.owner]?.feast, place = feast && own.find(b => b.id === feast.at)
  if (place) {
    p.mode = 'giro'
    delete p.job
    // attorno al palco o alla tavolata: chi può, in cerchio
    // alla giostra si sta di qua e di là della lizza
    if (feast.joust) for (let i = 0; i < 6; i++) {
      const x = Math.round(feast.spot![0] - 4 + g.random() * 8), y = feast.spot![1] + (g.random() < .5 ? -2 : 2)
      if (inside(x, y) && passable(g, idx(x, y))) return go(g, p, idx(x, y))
    }
    else if (feast.spot && !(feast.v === 'processione' && g.random() < .4)) for (let i = 0; i < 6; i++) {
      const a = g.random() * Math.PI * 2, r = 1.8 + g.random() * 1.3, x = Math.round(feast.spot[0] + .5 + Math.cos(a) * r), y = Math.round(feast.spot[1] + .5 + Math.sin(a) * r)
      if (inside(x, y) && passable(g, idx(x, y))) return go(g, p, idx(x, y))
    }
    const goal = feast.v === 'processione' && g.random() < .5 ? own.find(b => b.kind === 'rocca') ?? place : place, n = BUILDINGS[goal.kind].size
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(goal.x) - 2 + Math.floor(g.random() * (n + 4)), y = Math.floor(goal.y) - 2 + Math.floor(g.random() * (n + 4))
      if (inside(x, y) && passable(g, idx(x, y))) return go(g, p, idx(x, y))
    }
  }
  // se si scava un fossato, quasi tutti danno una mano
  const holes = pits(g, p.owner)
  if (holes.length && g.random() < .85) {
    const hole = holes[Math.floor(g.random() * holes.length)], to = doorstep(g, hole)
    if (to !== null) { p.mode = 'giro'; p.job = hole.id; return go(g, p, to) }
  }
  const works = own.filter(b => BUILDINGS[b.kind].workers && b.active)
  const meets = own.filter(b => MEET.includes(b.kind))
  const pick = (list: Building[]) => list[Math.floor(g.random() * list.length)]
  const roll = g.random()
  p.mode = 'giro'
  delete p.job
  const target = roll < .45 && works.length ? pick(works) : roll < .8 && meets.length ? pick(meets) : null
  if (target) {
    const to = doorstep(g, target)
    if (to === null) return
    if (BUILDINGS[target.kind].workers) p.job = target.id
    return go(g, p, to)
  }
  const x = Math.round(home.x + g.random() * 12 - 5), y = Math.round(home.y + g.random() * 12 - 5)
  if (inside(x, y) && passable(g, idx(x, y))) go(g, p, idx(x, y))
}

/** Scavava una casella ormai finita: si passa subito alla prossima. */
function spent(g: Game, p: Folk) {
  const b = p.mode === 'lavoro' && p.job !== undefined ? g.s.buildings.find(b => b.id === p.job) : undefined
  return !!b && b.kind === 'fossato' && b.dig === undefined
}

export function tickFolk(g: Game, dt: number) {
  const s = g.s
  const all = s.folk ??= []
  const houses = new Map(s.buildings.filter(b => b.kind === 'casa').map(b => [b.id, b]))
  // case nuove: due abitanti; case perse: se ne vanno
  for (let i = all.length - 1; i >= 0; i--) if (!houses.has(all[i].home)) all.splice(i, 1)
  const keys = new Set(all.map(p => p.key))
  for (const home of houses.values())
    for (let n = 0; n < 2; n++) {
      const key = `${home.id}:${n}`
      if (keys.has(key)) continue
      const door = doorstep(g, home)
      if (door === null) continue
      all.push({ key, home: home.id, owner: home.owner, woman: n === 1, x: door % MAP, y: (door / MAP) | 0, dir: 2, path: [],
        hp: FOLK_HP, mode: 'giro', rest: g.random() * 3, chat: 0, shy: 3, say: '' })
    }

  let planned = 0
  const out = (p: Folk) => p.back === undefined && p.mode !== 'riparo'
  for (const p of all) {
    const home = houses.get(p.home)!
    if (p.back !== undefined) {
      if (s.time < p.back) continue
      const door = doorstep(g, home)
      if (door === null) continue
      Object.assign(p, { x: door % MAP, y: (door / MAP) | 0, hp: FOLK_HP, mode: 'giro', path: [], rest: 2 })
      delete p.back
    }
    let danger = Infinity, hurt = 0
    const [cx, cy] = p.mode === 'riparo' ? [home.x, home.y] : [p.x, p.y]
    for (const u of s.units) {
      if (!g.hostile(p.owner, u.owner)) continue
      const dist = Math.hypot(u.x - cx, u.y - cy)
      danger = Math.min(danger, dist)
      if (dist < 1.2 && !UNITS[u.kind].machine) hurt += UNITS[u.kind].dmg
    }
    if (p.mode === 'riparo') {
      if (danger > 9) { p.mode = 'giro'; p.rest = 1 }
      continue
    }
    if (hurt && (p.hp -= hurt * dt) <= 0) {
      const pl = s.players[p.owner]
      pl.pop = Math.max(g.crewUsed(p.owner), pl.pop - 1)
      pl.morale = Math.max(0, pl.morale - 3)
      p.back = s.time + REBIRTH
      p.path = []
      p.chat = 0
      continue
    }
    if (danger < 7) {
      if (p.mode !== 'fuga') {
        const door = doorstep(g, home)
        p.mode = 'fuga'
        p.chat = 0
        delete p.job
        if (door !== null) go(g, p, door)
      }
      // arrivato a casa si chiude dentro
      if (!p.path.length && Math.hypot(p.x - home.x, p.y - home.y) < 4) p.mode = 'riparo'
    }
    p.shy = Math.max(0, p.shy - dt)
    if (p.chat > 0) {
      if ((p.chat -= dt) <= 0) p.shy = 12
      continue
    }
    // due che si incrociano si fermano a parlare, faccia a faccia
    if (p.mode === 'giro' && p.shy === 0) {
      const o = all.find(o => o !== p && out(o) && o.mode === 'giro' && o.chat <= 0 && o.shy === 0 && o.owner === p.owner &&
        Math.hypot(o.x - p.x, o.y - p.y) < 1.3)
      if (o) {
        const say = g.s.players[p.owner]?.feast?.v === 'piazza' ? '!' : g.s.players[p.owner]?.feast && g.random() < .6 ? '♪' : p.woman !== o.woman && g.random() < .25 ? '♥' : g.random() < .2 ? '♪' : '…'
        for (const [a, b] of [[p, o], [o, p]]) {
          a.chat = 4
          a.say = say
          a.dir = facing(b.x - a.x, b.y - a.y)
        }
        continue
      }
    }
    if (p.path.length) {
      const next = p.path[0]
      if (!passable(g, next)) { p.path = []; continue }
      const dx = next % MAP - p.x, dy = ((next / MAP) | 0) - p.y, len = Math.hypot(dx, dy)
      const step = (p.mode === 'fuga' ? 1.8 : .9) * dt
      if (len > .01) p.dir = facing(dx, dy)
      if (len > step) { p.x += dx / len * step; p.y += dy / len * step; continue }
      p.x += dx; p.y += dy
      p.path.shift()
      if (p.path.length) continue
      if (p.job !== undefined && p.mode === 'giro') { p.mode = 'lavoro'; p.rest = 8 + g.random() * 6 }
      else p.rest = 1 + g.random() * 4
    } else if (p.mode === 'lavoro' && (p.rest -= dt) > 0 && !spent(g, p)) continue
    else if (p.mode !== 'fuga' && ((p.rest -= dt) <= 0 || spent(g, p)) && planned < 2) {
      planned++
      p.rest = 1
      errand(g, p, home)
    } else if (p.mode === 'fuga' && danger >= 9) p.mode = 'giro'
  }
}
