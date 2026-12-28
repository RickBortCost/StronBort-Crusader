/** Strade e pedaggi: il casello rende secondo quanto la strada è sicura, e a renderla sicura sono le pattuglie. */
import { ROADS, UNITS } from './data'
import { ruleOf } from './bylaws'
import type { Building, Game, Unit } from './game'
import { allies } from './leghe'
import { renown } from './fame'
import { note, realmName } from './world'

type At = { x: number; y: number }
const gap = (a: At, b: At) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = (b: At) => ({ x: b.x + .5, y: b.y + .5 })
export const gates = (g: Pick<Game, 's'>, p: number) => g.s.buildings.filter(b => b.kind === 'casello' && b.owner === p)
/** Chi fa la ronda per quel casello. */
export const watch = (g: Pick<Game, 's'>, b: Building) => g.s.units.filter(u => u.beat === b.id && u.hp > 0)
/** Quanti viandanti ci passano: molti sul primo, meno sui successivi. */
const rank = (g: Pick<Game, 's'>, b: Building) => gates(g, b.owner).filter(o => o.active && !o.fire).findIndex(o => o.id === b.id)
export const trust = (b: Building) => b.safe ?? ROADS.start
/** Oro al secondo, adesso. */
export function takings(g: Pick<Game, 's'>, b: Building) {
  const n = rank(g, b), rate = ruleOf(g.s.players[b.owner], 'pedaggio')
  return n < 0 || g.s.players[b.owner].siege !== undefined ? 0 : ROADS.rate[rate] * (.15 + .85 * trust(b)) * (ROADS.many[n] ?? 0)
}
const spare = (g: Game, p: number, b: Building) => g.soldiers(p).filter(u => u.hp > UNITS[u.kind].hp * .4 && !UNITS[u.kind].machine && UNITS[u.kind].dmg > 0 && u.kind !== 'signore' && u.goal === null && !u.patrol && !u.guard && !u.under && !g.wallAt(u.tile, p) && gap(u, b) < ROADS.call).sort((a, c) => gap(a, b) - gap(c, b))
export function watchError(g: Game, p: number, b?: Building): string | null {
  if (!b || b.kind !== 'casello' || b.owner !== p) return 'Serve un casello'
  if (watch(g, b).length) return null
  return spare(g, p, b).length ? null : 'Nessun soldato libero qui attorno'
}
/** Tre uomini avanti e indietro fra il casello e casa; se ci sono già, rientrano. */
export function patrol(g: Game, p: number, b?: Building): string | null {
  const err = watchError(g, p, b)
  if (err || !b) return err
  const on = watch(g, b), keep = g.s.buildings.find(o => o.owner === p && o.kind === 'mercato') ?? g.s.buildings.find(o => o.owner === p && o.kind === 'rocca')!
  if (on.length) {
    for (const u of on) delete u.beat
    g.order(on.map(u => u.id), Math.floor(keep.x) + 1, Math.floor(keep.y) + 4, p)
    return null
  }
  const far = gap(keep, b) || 1, k = Math.min(.8, ROADS.round / far), used = new Set<number>()
  for (const u of spare(g, p, b).slice(0, ROADS.men)) {
    const here = g.freeNear(Math.floor(b.x), Math.floor(b.y) + 3, used); used.add(here)
    const there = g.freeNear(Math.round(b.x + (keep.x - b.x) * k), Math.round(b.y + (keep.y - b.y) * k) + 1, used); used.add(there)
    g.stop([u.id], p)
    u.beat = b.id; u.patrol = [here, there]; u.goal = u.post = here
  }
  note(g, p, 'La pattuglia va sulla strada')
  return null
}
/** Una carovana straniera paga una volta per viaggio. */
function toll(g: Game, u: Unit, b: Building) {
  const t = u.trip!, due = Math.min(t.gold, ROADS.toll[ruleOf(g.s.players[b.owner], 'pedaggio')])
  ;(t.paid ??= []).push(b.id)
  if (!due) return
  t.gold -= due
  g.s.players[b.owner].res.oro += due
  note(g, b.owner, `Una carovana di ${realmName(g, u.owner)} paga il pedaggio: +${due} oro`)
  note(g, u.owner, `Pedaggio a ${realmName(g, b.owner)}: −${due} oro`)
}
/** Sicura la strada, i briganti non toccano i carri del padrone. */
export const policed = (g: Pick<Game, 's'>, u: At & { owner: number }) => g.s.buildings.some(b => b.kind === 'casello' && b.owner === u.owner && b.active && trust(b) >= ROADS.calm && gap(b, u) < ROADS.near * 2)
/** Ogni due secondi. */
export function tickRoads(g: Game) {
  const all = g.s.buildings.filter(b => b.kind === 'casello'), ids = new Set(all.map(b => b.id))
  for (const u of g.s.units) if (u.beat !== undefined && (!u.patrol || !ids.has(u.beat))) delete u.beat
  for (const b of all) {
    const me = g.s.players[b.owner]
    if (!me || me.out) continue
    const at = mid(b), men = g.s.units.filter(u => u.hp > 0 && u.owner === b.owner && u.kind !== 'carovana' && !UNITS[u.kind].machine && UNITS[u.kind].dmg > 0 && gap(u, at) < ROADS.watch).length
    const peril = g.s.units.some(u => u.hp > 0 && u.kind !== 'carovana' && !u.sneak && g.hostile(b.owner, u.owner) && gap(u, at) < ROADS.watch)
    b.safe = Math.max(0, Math.min(1, trust(b) + (peril ? -ROADS.fear : men ? ROADS.gain * Math.min(ROADS.men, men) : -ROADS.fade)))
    if (!b.active || b.fire) continue
    const oro = takings(g, b) * 2
    me.res.oro += oro; b.took = (b.took ?? 0) + oro
    const friends = new Set([b.owner, ...allies(g, b.owner)])
    for (const u of g.s.units) if (u.kind === 'carovana' && u.trip && u.hp > 0 && !friends.has(u.owner) && gap(u, at) < ROADS.near && !u.trip.paid?.includes(b.id)) toll(g, u, b)
    // franco e sicuro: se ne parla bene
    if (ruleOf(me, 'pedaggio') === 0 && trust(b) > ROADS.calm && Math.floor(g.s.time / 60) !== Math.floor((g.s.time - 2) / 60)) renown(g, b.owner, 'strada')
  }
}
