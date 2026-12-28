/** I popolani delle case: lavorano, si fermano a parlare, scappano dai nemici e possono morire. */
import { lay, nextWounded, open, tickSick } from './ospedale'
import { HOSPITAL, HUNT, WARD, BUILDINGS, BKind, SQUAD, FIRE, DOG, MAP, UNITS } from './data'
import { hunt, type BeastKind } from './fauna'
import type { Building, Game } from './game'
import { round } from './cani'
import { pits } from './moat'
import { findPath, idx, inside, stony } from './path'

export interface Folk {
  /** `casa:posto`, due per casa. */
  key: string; home: number; owner: number; woman: boolean
  x: number; y: number; dir: number; path: number[]; hp: number
  mode: 'giro' | 'lavoro' | 'secchi' | 'fuga' | 'riparo' | 'barella' | 'caccia' | 'osso' | 'posta'
  /** Edificio in cui sta lavorando, o verso cui va. */
  job?: number
  rest: number; chat: number; shy: number; say: string
  /** Quando ne nasce un altro al suo posto. */
  back?: number
  /** Il secchio è pieno; quando ha gettato l'acqua l'ultima volta; prima di quando non riprova a spegnere. */
  full?: boolean; toss?: number; tired?: number
  /** Corre alla rocca, o ci sta dentro: suona la campana. */
  keep?: boolean
  /** Della squadra antincendio di quel pozzo. */
  squad?: boolean
  /** Cacciatore: segue `job`, o porta a casa la preda. */
  hunter?: boolean; game?: BeastKind
  /** Monaco dell'ospedale, e il ferito di cui si occupa; `full`: lo ha sulla carretta. */
  monk?: boolean; care?: number
  /** Cane del canile: a caccia di chi (`job`) o dietro alla carne (`job`: la casella), e fino a quando abbaia. */
  dog?: boolean; bark?: number
}

export const FOLK_HP = 20
/** Secondi prima che una casa torni ad avere due abitanti. */
const REBIRTH = 60
const MEET: BKind[] = ['rocca', 'mercato', 'taverna', 'cappella', 'giardino', 'casa']

const facing = (dx: number, dy: number) => (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8

function passable(g: Game, i: number) {
  const t = g.terrain[i], o = g.occ.get(i)
  return t !== 'acqua' && !stony(t) && (!o || o.kind === 'porta' || o.kind === 'campo' || o.kind === 'pece' || o.dig !== undefined || (o.kind === 'ponte' && !o.raised))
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
  if (p.dog) { p.mode = 'giro'; delete p.job; const to = round(g, home, i => passable(g, i)); if (to !== null) go(g, p, to); return }
  if (p.hunter) {
    const to = hunt(g, p, home)
    if (to === true) return
    if (to !== null) {
      const at = to < 0 ? doorstep(g, home) : passable(g, to) ? to : g.freeNear(to % MAP, (to / MAP) | 0, new Set())
      if (at !== null) go(g, p, at)
      // la preda si sposta: si va avanti a tratti
      if (to >= 0 && p.path.length > 6) p.path = p.path.slice(0, 5)
      if (p.path.length) return
      // di là non si arriva: se ne cerca un'altra, fra un po'
      delete p.job; if (to >= 0) { p.rest = 4; return }
    }
    p.mode = 'giro'
  }
  if (p.squad || p.monk || p.hunter) {
    // di guardia: due passi attorno al pozzo, o di ritorno
    p.mode = 'giro'; delete p.job
    if (Math.hypot(p.x - home.x, p.y - home.y) < SQUAD.idle && g.random() < .7) return
    for (let i = 0; i < 6; i++) {
      const x = Math.round(home.x - SQUAD.idle + .5 + g.random() * (SQUAD.idle * 2 - 1)), y = Math.round(home.y - SQUAD.idle + .5 + g.random() * (SQUAD.idle * 2 - 1))
      if (inside(x, y) && passable(g, idx(x, y))) return go(g, p, idx(x, y))
    }
    return
  }
  const own = g.s.buildings.filter(b => b.owner === p.owner && b !== home)
  // giorno di festa: si va tutti nello stesso posto, e si gira lì attorno
  const feast = g.s.players[p.owner]?.feast, place = feast && own.find(b => b.id === feast.at)
  if (place) {
    p.mode = 'giro'
    delete p.job
    // attorno al palco o alla tavolata: chi può, in cerchio
    // alla giostra si sta di qua e di là della lizza
    if (feast.joust || g.s.players[p.owner].contest) for (let i = 0; i < 6; i++) {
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

const springs = new WeakMap<Building, { at: number | null; until: number }>()
/** L'acqua più vicina a un incendio: un pozzo del regno, o la riva. Si riguarda ogni due secondi. */
function source(g: Game, b: Building): number | null {
  const old = springs.get(b)
  if (old && old.until > g.s.time) return old.at
  const at = seek(g, b)
  springs.set(b, { at, until: g.s.time + 2 })
  return at
}
function seek(g: Game, b: Building): number | null {
  const well = g.s.buildings.filter(w => w.kind === 'pozzo' && !g.hostile(w.owner, b.owner) && Math.hypot(w.x - b.x, w.y - b.y) < FIRE.near).sort((v, w) => Math.hypot(v.x - b.x, v.y - b.y) - Math.hypot(w.x - b.x, w.y - b.y))[0]
  let best = well ? doorstep(g, well) : null, near = best === null ? 14 : Math.min(14, Math.hypot(well.x - b.x, well.y - b.y))
  if (!g.sky.ice && g.s.sky !== 'inverno') for (let j = -13; j < 15; j++) for (let i = -13; i < 15; i++) {
    const x = Math.floor(b.x) + i, y = Math.floor(b.y) + j, d = Math.hypot(i, j)
    if (d >= near || !inside(x, y) || !passable(g, idx(x, y)) || ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, c]) => inside(x + a, y + c) && g.terrain[idx(x + a, y + c)] === 'acqua')) continue
    near = d; best = idx(x, y)
  }
  return best
}
/** Un posto qualsiasi attorno alle fiamme: non tutti davanti alla porta. */
function brink(g: Game, b: Building) {
  const n = BUILDINGS[b.kind].size, x = Math.floor(b.x), y = Math.floor(b.y)
  for (let i = 0; i < 8; i++) {
    const k = Math.floor(g.random() * n), [a, c] = [[k, -1], [n, k], [k, n], [-1, k]][Math.floor(g.random() * 4)]
    if (inside(x + a, y + c) && passable(g, idx(x + a, y + c))) return idx(x + a, y + c)
  }
  return doorstep(g, b)
}
const relieve = (p: Folk) => { p.mode = 'giro'; p.path = []; p.rest = 1; delete p.job; delete p.full; delete p.care; delete p.game }
/** Col secchio: dal pozzo alle fiamme e ritorno, finché bruciano. */
function haul(g: Game, p: Folk, water: Map<number, number | null>) {
  const b = g.s.buildings.find(b => b.id === p.job), at = b?.fire ? water.get(b.id) : null
  if (!b?.fire || at === null || at === undefined) return relieve(p)
  const n = BUILDINGS[b.kind].size, close = p.x > b.x - 2.1 && p.y > b.y - 2.1 && p.x < b.x + n + 1.1 && p.y < b.y + n + 1.1
  const wet = Math.hypot(at % MAP - p.x, ((at / MAP) | 0) - p.y) < 1.5
  if (p.full && close) {
    b.fire = Math.max(.01, b.fire - (p.squad ? SQUAD.bucket : FIRE.bucket))
    p.full = false; p.toss = g.s.time; p.rest = .7
    p.dir = facing(b.x + (n - 1) / 2 - p.x, b.y + (n - 1) / 2 - p.y)
    return
  }
  if (!p.full && wet) p.full = true
  const to = p.full ? brink(g, b) : at
  if (to !== null) go(g, p, to)
  if (!p.path.length && !(p.full ? close : wet)) { relieve(p); p.tired = g.s.time + 10 }
}

/** Un cane corre da chi ha sentito, o alla carne. */
function chase(g: Game, p: Folk) {
  p.rest = .5
  const u = p.mode === 'caccia' ? g.s.units.find(u => u.id === p.job && u.hp > 0) : undefined, to = p.mode === 'osso' ? p.job! : u?.tile
  if (to === undefined) { relieve(p); return }
  if (Math.hypot(to % MAP - p.x, ((to / MAP) | 0) - p.y) < (u ? 1.8 : .6)) { if (u) p.dir = facing(u.x - p.x, u.y - p.y); return }
  go(g, p, to)
  // si insegue a tratti: chi scappa cambia strada
  if (u) p.path = p.path.slice(0, 5)
}

/** Con la carretta: fino al ferito, e poi al letto. */
function tend(g: Game, p: Folk, home: Building) {
  const w = g.s.wounded?.find(w => w.id === p.care)
  if (!w || (w.by && w.by !== p.key)) return relieve(p)
  if (p.full) {
    if (Math.hypot(p.x - home.x - .5, p.y - home.y - .5) < 3.2) { lay(g, w, home); return relieve(p) }
    const to = doorstep(g, home)
    if (to !== null) go(g, p, to)
  } else {
    if (Math.hypot(p.x - w.x, p.y - w.y) < 1.6) { p.full = true; w.on = true; w.x = p.x; w.y = p.y; p.rest = .1; return }
    const at = idx(Math.round(w.x), Math.round(w.y)), to = passable(g, at) ? at : g.freeNear(Math.round(w.x), Math.round(w.y), new Set())
    go(g, p, to)
    if (p.path.length && Math.hypot(to % MAP - w.x, ((to / MAP) | 0) - w.y) > 1.5) w.x = to % MAP, w.y = (to / MAP) | 0
  }
  // da lì non si passa: ci penserà un altro, o nessuno
  if (!p.path.length) { delete w.by; delete w.on; relieve(p); p.tired = g.s.time + 8 }
}

/** Scavava una casella ormai finita: si passa subito alla prossima. */
function spent(g: Game, p: Folk) {
  const b = p.mode === 'lavoro' && p.job !== undefined ? g.s.buildings.find(b => b.id === p.job) : undefined
  return !!b && b.kind === 'fossato' && b.dig === undefined
}

/** Un popolano è morto: manca un abitante, l'animo cala, e dopo un po' ne nasce un altro. */
export function perish(g: Game, p: Folk) {
  const pl = g.s.players[p.owner]
  pl.pop = Math.max(g.crewUsed(p.owner), pl.pop - 1)
  pl.morale = Math.max(0, pl.morale - 3)
  p.back = g.s.time + REBIRTH; p.path = []; p.chat = 0
  delete p.game; delete p.job
}

export function tickFolk(g: Game, dt: number) {
  const s = g.s, wolves = (s.herd ?? []).filter(b => b.raid !== undefined)
  tickSick(g)
  const all = s.folk ??= []
  const houses = new Map(s.buildings.filter(b => b.kind === 'casa' || (b.kind === 'pozzo' && b.up) || ((b.kind === 'canile' || b.kind === 'cacciatore') && b.active) || open(b)).map(b => [b.id, b]))
  // case nuove: due abitanti; case perse: se ne vanno
  for (let i = all.length - 1; i >= 0; i--) if (!houses.has(all[i].home)) all.splice(i, 1)
  const keys = new Set(all.map(p => p.key))
  for (const home of houses.values())
    for (let n = 0; n < (home.kind === 'pozzo' ? SQUAD.men : home.kind === 'canile' ? DOG.men : WARD[home.kind]?.men ?? 2); n++) {
      const key = `${home.id}:${n}`
      if (keys.has(key)) continue
      const door = doorstep(g, home)
      if (door === null) continue
      all.push({ key, home: home.id, owner: home.owner, woman: n === 1 && home.kind === 'casa', ...home.kind === 'pozzo' && { squad: true }, ...WARD[home.kind] && { monk: true }, ...home.kind === 'canile' && { dog: true }, ...home.kind === 'cacciatore' && { hunter: true }, x: door % MAP, y: (door / MAP) | 0, dir: 2, path: [],
        hp: FOLK_HP, mode: 'giro', rest: g.random() * 3, chat: 0, shy: 3, say: '' })
    }

  // al fuoco: i più vicini corrono coi secchi
  const water = new Map<number, number | null>()
  for (const b of s.buildings) if (b.fire) {
    // la squadra per prima, da più lontano, e anche mentre suona la campana
    const crew = all.filter(p => p.squad && p.owner === b.owner && p.back === undefined), busy = crew.filter(p => p.mode === 'secchi' && p.job === b.id).length
    const ready = busy < SQUAD.men ? crew.filter(p => (p.mode === 'giro' || p.mode === 'lavoro') && (p.tired ?? 0) < s.time && Math.hypot(p.x - b.x, p.y - b.y) < SQUAD.near) : []
    const at = source(g, b) ?? (ready.length || busy ? doorstep(g, houses.get((ready[0] ?? crew[0]).home)!) : null)
    if (at !== null) for (const p of ready.slice(0, SQUAD.men - busy)) { relieve(p); p.mode = 'secchi'; p.job = b.id; p.chat = 0; p.rest = 0; p.full = true }
    water.set(b.id, at)
    if (at === null || s.players[b.owner]?.bell !== undefined) continue
    const here = all.filter(p => !p.squad && p.mode === 'secchi' && p.job === b.id).length
    if (here >= FIRE.hands) continue
    const next = all.filter(p => !p.squad && !p.monk && !p.dog && !p.hunter && p.owner === b.owner && p.back === undefined && (p.mode === 'giro' || p.mode === 'lavoro') && (p.tired ?? 0) < s.time && Math.hypot(p.x - b.x, p.y - b.y) < FIRE.near).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0]
    if (next) { relieve(next); next.mode = 'secchi'; next.job = b.id; next.chat = 0; next.rest = 0 }
  }

  // i feriti: a ognuno il monaco libero più vicino
  for (const b of houses.values()) if (WARD[b.kind] && s.wounded) {
    const free = all.filter(p => p.home === b.id && p.back === undefined && p.mode === 'giro' && p.care === undefined && (p.tired ?? 0) < s.time)
    const w = free.length ? nextWounded(g, b) : undefined
    if (!w) continue
    const p = free.sort((a, c) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(c.x - w.x, c.y - w.y))[0]
    relieve(p); p.mode = 'barella'; p.care = w.id; p.chat = 0; p.rest = 0; w.by = p.key
  }

  // dove suona la campana si corre tutti alla rocca
  const keeps = new Map(s.buildings.filter(b => b.kind === 'rocca' && s.players[b.owner]?.bell !== undefined).map(b => [b.owner, b]))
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
      if (u.sneak || !g.hostile(p.owner, u.owner)) continue
      const dist = Math.hypot(u.x - cx, u.y - cy)
      danger = Math.min(danger, dist)
      if (dist < 1.2 && !UNITS[u.kind].machine) hurt += UNITS[u.kind].dmg
    }
    const keep = p.squad || p.monk || p.dog ? undefined : keeps.get(p.owner)
    if (p.mode === 'riparo' && p.keep) {
      if (keep) continue
      delete p.keep; p.mode = 'giro'; p.path = []; p.rest = g.random() * 2; p.hp = FOLK_HP
    }
    if (p.mode === 'riparo') {
      if (danger > 9) { p.mode = 'giro'; p.rest = 1 }
      continue
    }
    for (const b of wolves) danger = Math.min(danger, Math.hypot(b.x - cx, b.y - cy) + 1)
    if (hurt && (p.hp -= hurt * dt) <= 0) {
      if (p.dog) { Object.assign(p, { back: s.time + REBIRTH, path: [], chat: 0, mode: 'giro' }); delete p.job; continue }
      perish(g, p)
      continue
    }
    if (keep) {
      if (!p.keep) { relieve(p); p.keep = true; p.mode = 'fuga'; p.chat = 0; p.rest = 0 }
      if (Math.max(Math.abs(p.x - keep.x - 1), Math.abs(p.y - keep.y - 1)) < 3.6 && p.path.length < 2) { p.mode = 'riparo'; p.path = []; continue }
      if (!p.path.length && (p.rest -= dt) <= 0 && planned < 6) { planned++; p.rest = 2; const at = doorstep(g, keep); if (at !== null) go(g, p, at) }
    } else if (p.keep) { delete p.keep; p.mode = 'giro'; p.path = []; p.rest = g.random() * 2 }
    if (!p.dog && danger < (p.monk ? HOSPITAL.brave : 7) && !p.keep) {
      if (p.mode !== 'fuga') {
        const door = doorstep(g, home)
        p.mode = 'fuga'
        p.chat = 0
        delete p.job; delete p.full; delete p.care; delete p.game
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
    if (p.mode === 'giro' && p.shy === 0 && !p.dog) {
      const o = all.find(o => o !== p && out(o) && !o.dog && o.mode === 'giro' && o.chat <= 0 && o.shy === 0 && o.owner === p.owner &&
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
    if (p.mode === 'secchi' && !water.has(p.job!)) relieve(p)
    if (p.path.length) {
      const next = p.path[0]
      if (!passable(g, next)) { p.path = []; continue }
      const dx = next % MAP - p.x, dy = ((next / MAP) | 0) - p.y, len = Math.hypot(dx, dy)
      const step = (p.dog ? p.mode === 'giro' ? DOG.pace : DOG.run : p.mode === 'fuga' ? 1.8 : p.mode === 'barella' ? p.full ? HOSPITAL.laden : HOSPITAL.speed : p.mode === 'secchi' ? p.squad ? SQUAD.speed : 1.6 : p.mode === 'posta' ? p.game ? 1.1 : HUNT.pace : .9) * dt
      if (len > .01) p.dir = facing(dx, dy)
      if (len > step) { p.x += dx / len * step; p.y += dy / len * step; continue }
      p.x += dx; p.y += dy
      p.path.shift()
      if (p.path.length) continue
      if (p.mode === 'barella') { p.rest = p.full ? .3 : 1.4; continue }
      if (p.mode === 'secchi') { p.rest = p.full ? .2 : FIRE.fill; continue }
      if (p.job !== undefined && p.mode === 'giro') { p.mode = 'lavoro'; p.rest = 8 + g.random() * 6 }
      else p.rest = p.mode === 'posta' ? .1 : 1 + g.random() * 4
    } else if (p.mode === 'secchi') { if ((p.rest -= dt) <= 0) haul(g, p, water) }
    else if (p.mode === 'caccia' || p.mode === 'osso') { if ((p.rest -= dt) <= 0) chase(g, p) }
    else if (p.mode === 'barella') { if ((p.rest -= dt) <= 0) tend(g, p, home) }
    else if (p.mode === 'lavoro' && (p.rest -= dt) > 0 && !spent(g, p)) continue
    else if (p.mode !== 'fuga' && ((p.rest -= dt) <= 0 || spent(g, p)) && planned < 2) {
      planned++
      p.rest = 1
      errand(g, p, home)
    } else if (p.mode === 'fuga' && danger >= 9 && !p.keep) p.mode = 'giro'
  }
}
