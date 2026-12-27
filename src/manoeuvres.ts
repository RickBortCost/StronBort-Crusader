/** Le manovre: ogni popolo ne ha una sua, da ordinare al gruppo scelto. E l'urto dei cavalli, che spostano chi colpiscono. */
import { LORDS, MAP, People, UNITS } from './data'
import type { Game, Unit } from './game'
import { idx, inside } from './path'
import { note } from './world'

export type Drill = 'carica' | 'scudi' | 'fuga' | 'mezzaluna'
export interface Manoeuvre { name: string; about: string; /** Uomini necessari, e quali. */ least: number; who: 'cavallo' | 'piedi' | 'tutti'; /** Quanto dura, e dopo quanto si ripete. */ time: number; again: number }
export const DRILLS: Record<Drill, Manoeuvre> = {
  carica: { name: 'Carica', about: 'il primo colpo vale doppio e travolge', least: 3, who: 'cavallo', time: 9, again: 40 },
  scudi: { name: 'Muro di scudi', about: 'lenti, ma le frecce rimbalzano', least: 4, who: 'piedi', time: 25, again: 45 },
  fuga: { name: 'Finta fuga', about: 'li attirate, poi vi voltate', least: 3, who: 'tutti', time: 14, again: 45 },
  mezzaluna: { name: 'Mezzaluna', about: 'il centro tiene, le ali aggirano', least: 9, who: 'tutti', time: 24, again: 50 },
}
const OF: Record<People, Drill> = { ottomani: 'mezzaluna', nord: 'scudi', steppa: 'fuga' }
/** Danni: colpo di carica, frecce e colpi sugli scudi, ritorno dalla fuga, ali alle spalle. */
export const FORCE = { charge: 2, arrows: .3, blows: .75, turn: 1.5, wing: 1.3, dread: 30, /** Secondi in cui si finge di scappare. */ feign: 5, /** Quanto corre chi carica, quanto rallenta chi fa muro. */ gallop: 1.4, shuffle: .45 }

export const peopleOf = (g: Game, p: number): People | undefined => { const bot = g.s.bots?.find(b => b.p === p); return bot ? LORDS[bot.lord].people : g.s.players[p]?.people }
export const drillOf = (g: Game, p: number): Drill => { const folk = peopleOf(g, p); return folk ? OF[folk] : 'carica' }

const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
const centre = (men: Unit[]) => ({ x: men.reduce((n, u) => n + u.x, 0) / men.length, y: men.reduce((n, u) => n + u.y, 0) / men.length })
export const inDrill = (g: Game, u: Unit, v: Drill) => u.drill?.v === v && u.drill.until > g.s.time

/** Chi, tra questi, sa fare la manovra. */
export function able(g: Game, p: number, ids: number[]) {
  const chosen = new Set(ids), who = DRILLS[drillOf(g, p)].who
  return g.s.units.filter(u => u.owner === p && u.hp > 0 && chosen.has(u.id) && u.rout === undefined && u.kind !== 'signore' && !UNITS[u.kind].machine && UNITS[u.kind].dmg > 0 && !g.wallAt(u.tile, p) &&
    (who === 'tutti' || (who === 'cavallo') === !!UNITS[u.kind].mounted) && (who !== 'piedi' || UNITS[u.kind].range < 2))
}
const nearest = (g: Game, p: number, at: { x: number; y: number }, most: number) => {
  let foe: Unit | null = null, best = most
  for (const o of g.s.units) if (o.hp > 0 && g.hostile(p, o.owner) && far(o, at) < best && !g.wallAt(o.tile, o.owner) && !g.hidden(o, p)) { best = far(o, at); foe = o }
  return foe
}
export function drillError(g: Game, p: number, ids: number[]): string | null {
  const v = drillOf(g, p), d = DRILLS[v], men = able(g, p, ids), wait = (g.s.players[p].drillBack ?? 0) - g.s.time
  if (wait > 0) return `${d.name}: ancora ${Math.ceil(wait)} s`
  if (men.length < d.least) return `Servono almeno ${d.least} ${d.who === 'cavallo' ? 'uomini a cavallo' : d.who === 'piedi' ? 'uomini a piedi, da mischia' : 'uomini'}`
  return v === 'scudi' || nearest(g, p, centre(men), v === 'carica' ? 18 : 16) ? null : 'Nessun nemico vicino'
}
export function manoeuvre(g: Game, p: number, ids: number[]): string | null {
  const err = drillError(g, p, ids)
  if (err) return err
  const v = drillOf(g, p), d = DRILLS[v], men = able(g, p, ids), at = centre(men), until = g.s.time + d.time
  g.s.players[p].drillBack = g.s.time + d.again
  if (v === 'scudi') { g.stop(men.map(u => u.id), p); for (const u of men) u.drill = { v, until }; return null }
  const foe = nearest(g, p, at, 18)!
  const len = far(foe, at) || 1, fx = (foe.x - at.x) / len, fy = (foe.y - at.y) / len
  const spot = (x: number, y: number) => { const m = (n: number) => Math.max(2, Math.min(MAP - 3, Math.round(n))); return g.freeNear(m(x), m(y), new Set()) }
  if (v === 'carica') {
    g.order(men.map(u => u.id), foe.tile % MAP, (foe.tile / MAP) | 0, p, 'attacca', 'linea')
    for (const u of men) { u.drill = { v, until }; delete u.march }
  } else if (v === 'fuga') {
    const to = spot(at.x - fx * 11, at.y - fy * 11)
    g.order(men.map(u => u.id), to % MAP, (to / MAP) | 0, p)
    for (const u of men) u.drill = { v, until, turn: g.s.time + FORCE.feign }
    // i soldati del computer abboccano, se non stanno sulle mura
    const lured = g.s.units.filter(o => g.isBot(o.owner) && g.hostile(p, o.owner) && far(o, at) < 13 && !UNITS[o.kind].machine && o.kind !== 'signore' && UNITS[o.kind].range < 2 && !g.wallAt(o.tile, o.owner))
    for (const q of new Set(lured.map(o => o.owner))) g.order(lured.filter(o => o.owner === q).map(o => o.id), to % MAP, (to / MAP) | 0, q, 'attacca')
  } else {
    // un terzo tiene il centro, gli altri girano ai lati e chiudono alle spalle
    const side = (u: Unit) => (u.x - at.x) * -fy + (u.y - at.y) * fx
    men.sort((a, b) => side(a) - side(b))
    const wing = Math.floor(men.length / 3)
    g.order(men.slice(wing, men.length - wing).map(u => u.id), Math.round(at.x), Math.round(at.y), p, 'attacca', 'linea')
    men.forEach((u, i) => {
      u.drill = { v, until }
      const hand = i < wing ? -1 : i >= men.length - wing ? 1 : 0
      if (!hand) return
      u.drill.wing = true
      const step = (a: number, b: number) => spot(foe.x + fx * a - fy * hand * b, foe.y + fy * a + fx * hand * b)
      g.stop([u.id], p)
      u.goal = u.post = step(-2, 7)
      delete u.leg
      u.route = [step(4, 5), step(3, 1)]
    })
  }
  return null
}

/** Quanto cambia un colpo, e che cosa succede a chi lo prende. */
export function impact(g: Game, u: Unit, o: Unit): number {
  const d = UNITS[u.kind], t = UNITS[o.kind], wall = inDrill(g, o, 'scudi')
  let k = 1
  if (wall) k *= d.range > 2 ? d.machine ? 1 : FORCE.arrows : FORCE.blows
  if (inDrill(g, u, 'fuga') && g.s.time >= u.drill!.turn!) k *= FORCE.turn
  if (inDrill(g, u, 'mezzaluna') && u.drill!.wing) k *= FORCE.wing
  // le picche e gli scudi serrati spezzano la carica
  const stands = wall || (t.antiCavalry ?? 1) > 1 || !!t.mounted || !!t.machine || o.kind === 'signore'
  if (inDrill(g, u, 'carica')) {
    delete u.drill
    if (!wall && (t.antiCavalry ?? 1) <= 1) {
      k *= FORCE.charge
      if (g.s.rules?.war && !t.machine) o.fear = Math.min(95, (o.fear ?? 0) + FORCE.dread)
    }
    if (!stands) shove(g, u, o)
  } else if (d.mounted && d.range < 2 && !stands && g.s.rules?.tactics && g.random() < .2) shove(g, u, o)
  return k
}
/** L'urto fa arretrare di una casella, se dietro c'è posto. */
export function shove(g: Game, u: Unit, o: Unit) {
  const len = far(u, o) || 1, x = o.tile % MAP + Math.round((o.x - u.x) / len), y = Math.floor(o.tile / MAP) + Math.round((o.y - u.y) / len), to = idx(x, y)
  if (!inside(x, y) || to === o.tile || g.wallAt(o.tile, o.owner) || g.walkCost(to) !== 1 || !g.yieldTo(o, to)) return
  o.x += (x - o.x) * .6; o.y += (y - o.y) * .6
}
/** Il passo cambia con la manovra. */
export const stride = (g: Game, u: Unit) => inDrill(g, u, 'carica') ? FORCE.gallop : inDrill(g, u, 'scudi') ? FORCE.shuffle : 1
/** Sta fingendo di scappare: non si ferma a combattere. */
export const feigning = (g: Game, u: Unit) => inDrill(g, u, 'fuga') && g.s.time < u.drill!.turn!

/** Due volte al secondo: chi fingeva si volta, i signori danno le loro manovre. */
export function tickDrills(g: Game, beat: number) {
  const s = g.s, back = new Map<number, Unit[]>()
  for (const u of s.units) {
    if (!u.drill) continue
    if (u.drill.until <= s.time) { delete u.drill; continue }
    if (u.drill.v === 'fuga' && !u.drill.back && s.time >= u.drill.turn!) { u.drill.back = true; back.set(u.owner, [...(back.get(u.owner) ?? []), u]) }
  }
  for (const [p, men] of back) {
    const foe = nearest(g, p, centre(men), 20)
    if (foe) g.order(men.map(u => u.id), foe.tile % MAP, (foe.tile / MAP) | 0, p, 'attacca')
    note(g, p, 'Voltatevi! Adesso!')
  }
  if (beat || !s.rules?.tactics || g.training() || s.difficulty === 'facilissimo') return
  for (const bot of s.bots ?? []) {
    const p = bot.p, me = s.players[p]
    if (me.out || LORDS[bot.lord].level === 'facile' || (me.drillBack ?? 0) > s.time) continue
    // solo chi sta già per scontrarsi, e nello stesso punto
    const lead = s.units.find(u => u.owner === p && u.hp > 0 && u.kind !== 'signore' && !UNITS[u.kind].machine && !g.wallAt(u.tile, p) && nearest(g, p, u, 7))
    const men = lead && s.units.filter(u => u.owner === p && far(u, lead) < 8)
    if (men && manoeuvre(g, p, men.map(u => u.id)) === null) me.drillBack = s.time + DRILLS[drillOf(g, p)].again * 1.6
  }
}
/** Le frecce restano piantate per un po' in chi ha scudo o corazza. */
export function stick(g: Game, u: Unit, o: Unit) {
  const d = UNITS[u.kind], t = UNITS[o.kind]
  if (d.range > 2 && !d.machine && u.kind !== 'fromboliere' && !t.machine && ((t.armor ?? 0) >= .1 || inDrill(g, o, 'scudi'))) o.stuck = Math.min(4, (o.stuck ?? 0) + 1)
}
