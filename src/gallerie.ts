/** Gallerie contro gallerie: il catino che trema dice dove scavano, e i vostri scendono a fermarli. */
import { BUILDINGS, MAP, TUNNEL, UNITS } from './data'
import type { Building, Game, Unit } from './game'
import { note } from './world'

const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
const middle = (b: Building) => { const c = (BUILDINGS[b.kind].size - 1) / 2; return { x: b.x + c, y: b.y + c } }
const force = (u: Unit) => UNITS[u.kind].dmg / UNITS[u.kind].cooldown * TUNNEL.hit
const fit = (u: Unit) => !UNITS[u.kind].machine && !UNITS[u.kind].mounted && UNITS[u.kind].dmg > 0 && u.kind !== 'signore' && u.kind !== 'sabotatore' && u.hp > 0 && !u.under && u.counter === undefined

/** Gli scavi nemici già sentiti sotto le mura di quel regno. */
export function heard(g: Game, p: number): { man: Unit; wall: Building }[] {
  return g.s.units.flatMap(man => {
    const wall = man.dig?.heard && g.hostile(p, man.owner) ? g.s.buildings.find(b => b.id === man.dig!.to && !g.foes(b.owner, p)) : undefined
    return wall ? [{ man, wall }] : []
  })
}
/** Quattro uomini sotto terra: quelli scelti, o i più vicini. */
export function counter(g: Game, ids: number[], to: number, p: number): string | null {
  const job = heard(g, p).find(h => h.man.id === to)
  if (!job) return 'Nessuna galleria da raggiungere'
  const at = middle(job.wall), chosen = new Set(ids), room = TUNNEL.men - g.s.units.filter(u => u.owner === p && (u.under?.to === to || u.counter === to)).length
  if (room <= 0) return 'Ci sono già quattro uomini'
  const men = g.s.units.filter(u => u.owner === p && fit(u) && (ids.length ? chosen.has(u.id) : far(u, at) < TUNNEL.call)).sort((a, b) => far(a, at) - far(b, at)).slice(0, room)
  if (!men.length) return 'Servono uomini a piedi qui vicino'
  // si scende dal lato interno del muro
  const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === job.wall.owner), k = keep ? { x: keep.x + 1, y: keep.y + 1 } : at, d = far(k, at) || 1
  const spot = g.freeNear(Math.round(at.x + (k.x - at.x) / d * 2), Math.round(at.y + (k.y - at.y) / d * 2), new Set())
  g.order(men.map(u => u.id), spot % MAP, Math.floor(spot / MAP), p)
  for (const u of men) u.counter = to
  return null
}

export function tickTunnels(g: Game, step: number) {
  const diggers = g.s.units.filter(u => u.dig && u.goal === null && u.hp > 0)
  // il catino sente presto, e da lontano
  for (const u of diggers) if (!u.dig!.heard && u.dig!.t >= TUNNEL.ear) {
    const b = g.s.buildings.find(b => b.id === u.dig!.to)
    if (!b || !g.s.buildings.some(o => o.kind === 'catino' && !g.foes(o.owner, b.owner) && far(o, middle(b)) <= TUNNEL.reach)) continue
    u.dig!.heard = true
    note(g, b.owner, 'L’acqua trema nel catino: scavano sotto le mura!')
  }
  const down = new Map<number, Unit[]>()
  for (const u of g.s.units) {
    if (u.counter === undefined && !u.under) continue
    const to = u.under?.to ?? u.counter!, man = diggers.find(o => o.id === to), wall = man && g.s.buildings.find(b => b.id === man.dig!.to)
    if (!man || !wall) { delete u.counter; delete u.under; continue }
    if (u.counter !== undefined && u.goal === null) {
      delete u.counter
      if (far(u, middle(wall)) < TUNNEL.near) u.under = { to, t: 0 }
      continue
    }
    if (u.under && (u.under.t += step) >= TUNNEL.walk) down.set(to, [...(down.get(to) ?? []), u])
  }
  for (const u of diggers) if (!down.has(u.id)) delete u.dig!.fight
  for (const [to, men] of down) {
    const man = diggers.find(u => u.id === to)!, p = men[0].owner
    if (!man.dig!.fight) { man.dig!.fight = true; note(g, man.owner, 'Li hanno trovati: si combatte in galleria') }
    // chi sta attorno all'imbocco scende ad aiutare
    const side = [man, ...g.s.units.filter(o => o !== man && o.owner === man.owner && fit(o) && far(o, man) < TUNNEL.near).slice(0, TUNNEL.men - 1)]
    const ours = men.reduce((n, u) => n + force(u), 0) * step, theirs = side.reduce((n, u) => n + force(u), 0) * step
    for (const o of side) { o.hp -= ours / side.length; o.fought = g.s.time }
    for (const u of men) { u.hp -= theirs / men.length; u.fought = g.s.time }
    if (man.hp <= 0) {
      for (const u of men) delete u.under
      const tally = g.s.stats[p]
      if (tally) tally.tunnels = (tally.tunnels ?? 0) + 1
      note(g, p, 'Galleria presa: lo scavo nemico è finito')
      note(g, man.owner, 'La galleria è perduta')
    } else if (men.every(u => u.hp <= 0)) note(g, p, 'I vostri sono caduti sotto terra: lo scavo riprende')
  }
}
