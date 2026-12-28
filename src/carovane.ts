/** Carovane fra i regni: dal mercato a un paese amico e ritorno. Rendono con la strada fatta; chi le ferma si prende il carico. */
import { BUILDINGS, INN, MAP, SITES, TRADE, UNITS } from './data'
import type { Building, Game, Unit } from './game'
import { allies } from './leghe'
import { rob } from './briganti'
import { findPath, idx, inside, stony } from './path'
import { edges } from './state'
import { note, realmName } from './world'

export interface Trip { /** Dove va e da dove è partita. */ to: number; home: number; gold: number; name: string; /** Il regno che la accoglie. */ with?: number; laden?: boolean; /** Ferma a caricare fino ad allora. */ wait?: number; tries?: number; /** La locanda dove si cambiano i cavalli, e se in questa tratta ci si è già passati; fin quando sono freschi. */ via?: number; passed?: boolean; fresh?: number; /** Caselli già pagati. */ paid?: number[] }
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
export const cartOf = (g: Pick<Game, 's'>, p: number) => g.s.units.find(u => u.kind === 'carovana' && u.owner === p && u.trip && u.hp > 0)

const clear = (g: Game, i: number) => {
  const t = g.terrain[i], o = g.occ.get(i)
  return t !== 'acqua' && !stony(t) && t !== 'bosco' && (!o || g.walkCost(i) === 1 || o.kind === 'porta' || (o.kind === 'ponte' && !o.raised))
}
const beside = (g: Game, x: number, y: number) => g.freeNear(Math.floor(x), Math.floor(y), new Set())
/** Dove si può andare: i mercati degli alleati, i luoghi non in mano al nemico, e le terre di là dal confine. */
export function outlets(g: Game, p: number, from: Building): { tile: number; name: string; with?: number }[] {
  const out: { tile: number; name: string; with?: number }[] = [], friends = allies(g, p)
  for (const q of friends) { const m = g.s.buildings.find(b => b.owner === q && b.kind === 'mercato') ?? g.s.buildings.find(b => b.owner === q && b.kind === 'rocca'); if (m) out.push({ tile: beside(g, m.x, m.y + BUILDINGS[m.kind].size + 1), name: realmName(g, q), with: q }) }
  if (out.length) return out
  for (const w of g.s.sites ?? []) if (gap(w, from) > TRADE.near && !(w.owner >= 0 && g.hostile(p, w.owner))) out.push({ tile: beside(g, w.x, w.y + 3), name: SITES[w.kind].name })
  out.sort((a, b) => Math.abs(gap({ x: a.tile % MAP, y: (a.tile / MAP) | 0 }, from) - TRADE.best) - Math.abs(gap({ x: b.tile % MAP, y: (b.tile / MAP) | 0 }, from) - TRADE.best))
  for (const [x, y] of edges(from).slice(0, 2)) out.push({ tile: beside(g, x, y), name: 'le terre di confine' })
  return out.slice(0, 4)
}
/** Le locande amiche aperte. */
export const inns = (g: Game, p: number) => g.s.buildings.filter(b => b.kind === 'locanda' && b.active && !b.fire && !g.foes(p, b.owner))
/** Quella che allunga meno la strada, se ce n'è una lungo la via. */
function stage(g: Game, p: number, from: number, to: number): number | undefined {
  const at = (i: number) => ({ x: i % MAP, y: (i / MAP) | 0 }), a = at(from), b = at(to), way = gap(a, b), over = (c: { x: number; y: number }) => gap(a, c) + gap(c, b)
  const inn = inns(g, p).filter(c => over(c) < way * INN.detour + 4 && gap(a, c) > 8).sort((c, d) => over(c) - over(d))[0]
  return inn && beside(g, inn.x, inn.y + 3)
}
export function caravanError(g: Game, p: number, b: Building, guard = false): string | null {
  if (!b.active) return 'Il mercato è chiuso'
  if (g.s.players[p].siege !== undefined) return 'Non sotto assedio'
  if (cartOf(g, p)) return 'La carovana è già in viaggio'
  return guard && !idle(g, p, b).length ? 'Nessun soldato libero' : null
}
const idle = (g: Game, p: number, b: Building) => g.soldiers(p).filter(u => u.hp > 0 && !UNITS[u.kind].machine && UNITS[u.kind].dmg > 0 && u.kind !== 'signore' && u.goal === null && !u.guard && !u.under && !g.wallAt(u.tile, p) && gap(u, b) < 40).sort((a, c) => gap(a, b) - gap(c, b))

/** Parte. Se da qui non c'è una strada torna il perché, e non si è speso niente. */
export function depart(g: Game, p: number, b: Building, guard: boolean): string | null {
  const home = g.freeNear(Math.floor(b.x) + 1, Math.floor(b.y) + 3, new Set(g.s.units.map(u => u.tile)))
  for (const o of outlets(g, p, b)) {
    if (o.tile === home) continue
    const way = findPath(home, o.tile, (_, i) => clear(g, i) ? 1 : Infinity)
    if (way.at(-1) !== o.tile) continue
    const u = g.spawn('carovana', home % MAP, (home / MAP) | 0, p)
    u.trip = { to: o.tile, home, name: o.name, gold: Math.round(Math.min(TRADE.top, TRADE.base + way.length * TRADE.mile) * (o.with === undefined ? 1 : TRADE.friend)), ...o.with !== undefined && { with: o.with } }
    const via = stage(g, p, home, o.tile)
    if (via !== undefined) u.trip.via = via
    u.goal = u.post = via ?? o.tile
    if (guard) escort(g, p, idle(g, p, b).slice(0, TRADE.guard).map(o => o.id), u.id)
    note(g, p, `La carovana parte: ${o.name}, e torna con ${u.trip.gold} oro`)
    return null
  }
  return 'Nessuna strada da qui'
}
export function escort(g: Game, p: number, ids: number[], to: number): string | null {
  const cart = g.s.units.find(u => u.id === to && u.kind === 'carovana' && u.owner === p)
  if (!cart) return 'Nessuna carovana'
  const who = new Set(ids)
  for (const u of g.s.units) if (u.owner === p && who.has(u.id) && u !== cart && !UNITS[u.kind].machine) { g.stop([u.id], p); u.guard = { to, home: u.tile } }
  follow(g)
  return null
}
/** Chi fa la scorta sta attorno al carro; finito il viaggio torna dov'era. */
function follow(g: Game) {
  const n = new Map<number, number>()
  for (const u of g.s.units) if (u.guard) {
    const cart = g.s.units.find(o => o.id === u.guard!.to && o.hp > 0)
    if (!cart) { const { home } = u.guard; delete u.guard; g.order([u.id], home % MAP, (home / MAP) | 0, u.owner); continue }
    const k = n.get(cart.id) ?? 0
    n.set(cart.id, k + 1)
    if ((u.fought ?? -9) > g.s.time - 3) continue
    const a = k * 2.4 + .8, x = Math.round(cart.x + Math.cos(a) * 1.8), y = Math.round(cart.y + Math.sin(a) * 1.8)
    if (Math.hypot(u.x - x, u.y - y) < 1.5 || !inside(x, y)) continue
    u.goal = u.post = g.walkCost(idx(x, y)) === 1 ? idx(x, y) : cart.tile
    u.amove = true
  }
}
/** Ferma: è arrivata, ha caricato, è tornata, o ha trovato la strada chiusa. */
export function halt(g: Game, u: Unit) {
  const t = u.trip!, stop = t.via !== undefined && !t.passed, end = stop ? t.via! : t.laden ? t.home : t.to
  if (t.wait !== undefined) {
    if (t.wait > g.s.time) return
    delete t.wait
    u.goal = u.post = end
    return
  }
  if (Math.hypot(u.x - end % MAP, u.y - ((end / MAP) | 0)) > 3.5) {
    t.tries = (t.tries ?? 0) + 1
    // alla locanda non si arriva: si tira dritto
    if (stop && t.tries > 2) { t.passed = true; delete t.tries; u.goal = u.post = t.laden ? t.home : t.to; return }
    if (t.tries > TRADE.tries) { note(g, u.owner, 'La carovana non trova la strada: si torna a mani vuote'); g.s.units = g.s.units.filter(o => o !== u); return }
    t.wait = g.s.time + 4
    return
  }
  delete t.tries
  if (stop) {
    t.passed = true; t.wait = g.s.time + INN.wait
    const inn = inns(g, u.owner).find(b => gap(b, u) < INN.near + 1)
    if (!inn) return
    t.fresh = g.s.time + INN.wait + INN.lasts
    t.gold += INN.gold
    u.hp = Math.min(UNITS.carovana.hp, u.hp + UNITS.carovana.hp * INN.heal)
    if (inn.owner !== u.owner) { g.s.players[inn.owner].res.oro += INN.host; note(g, inn.owner, `Una carovana di ${realmName(g, u.owner)} alla vostra locanda: +${INN.host} oro`) }
    return
  }
  if (!t.laden) {
    t.laden = true; delete t.passed; delete t.paid; t.wait = g.s.time + TRADE.load
    if (t.with !== undefined && g.s.players[t.with]) { g.s.players[t.with].res.oro += TRADE.gift; note(g, t.with, `Una carovana di ${realmName(g, u.owner)} al vostro mercato: +${TRADE.gift} oro`) }
    return
  }
  g.s.players[u.owner].res.oro += t.gold
  note(g, u.owner, `La carovana è tornata: +${t.gold} oro`)
  g.s.units = g.s.units.filter(o => o !== u)
}
/** Il carico va a chi l'ha fermata. */
export function plunder(g: Game, u: Unit) {
  const by = g.s.units.filter(o => o.hp > 0 && (g.s.players[o.owner] || o.den !== undefined) && g.hostile(u.owner, o.owner)).sort((a, b) => gap(a, u) - gap(b, u))[0]
  const gold = Math.round((u.trip ? u.trip.gold : TRADE.base * 2) * (u.trip && !u.trip.laden ? TRADE.half : TRADE.loot))
  if (by && gap(by, u) < 16 && by.den !== undefined) { rob(g, by, gold); note(g, u.owner, 'I briganti hanno preso la carovana: il carico è nel loro covo'); return }
  if (by && gap(by, u) < 16) { g.s.players[by.owner].res.oro += gold; note(g, by.owner, `Carovana assalita: +${gold} oro di bottino`) }
  note(g, u.owner, 'La carovana è stata assalita: il carico è perduto')
}
export const tickCaravans = follow
