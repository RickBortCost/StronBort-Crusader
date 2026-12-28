/** La guerra di notte: chi cammina piano e senza lumi, chi vegghia sulle mura, le torce, e le sortite silenziose. */
import { BUILDINGS, FLAMMABLE, MAP, NIGHT, UKind, UNITS, WORD } from './data'
import type { Building, Game, Unit } from './game'
import { idx, inside } from './path'
import { keepOf, note } from './world'

type At = { x: number; y: number }
const gap = (a: At, b: At) => Math.hypot(a.x - b.x, a.y - b.y)
export const dark = (g: Pick<Game, 'sky'>) => g.sky.dark > NIGHT.from
export const quiet = (kind: UKind) => !UNITS[kind].machine && !UNITS[kind].mounted && UNITS[kind].dmg > 0 && kind !== 'signore' && kind !== 'carovana'

/** Torce accese sulle mura di quel regno. */
export const lit = (g: Pick<Game, 's' | 'sky'>, p: number) => !!g.s.players[p]?.lights && dark(g)
/** Fin dove una sentinella sente chi striscia: di più dalle mura, e ancora di più con le torce. */
export const ear = (g: Game, u: Unit, by = -1) => { const wall = g.wallAt(u.tile, u.owner), w = by < 0 ? undefined : g.s.players[by]?.word; return (w && w.to === u.owner && w.until > g.s.time ? WORD.ease : 1) * (wall ? lit(g, u.owner) ? NIGHT.torch : NIGHT.wall : u.goal === null && u.sneak === undefined ? NIGHT.post : NIGHT.walk) }

export function creep(g: Game, ids: number[], on: boolean, p: number): string | null {
  const who = new Set(ids), men = g.s.units.filter(u => u.owner === p && who.has(u.id) && quiet(u.kind))
  if (!men.length) return 'Solo chi è a piedi sa muoversi in silenzio'
  if (!on) { for (const u of men) delete u.sneak; return null }
  if (!dark(g)) return 'Serve il buio: di giorno vi vedrebbero'
  for (const u of men) if ((u.fought ?? -9) < g.s.time - NIGHT.calm) u.sneak = true
  return men.some(u => u.sneak) ? null : 'Stanno ancora combattendo'
}
export function lights(g: Game, on: boolean, p: number): string | null {
  const me = g.s.players[p]
  if (!on) { delete me.lights; return null }
  if (!g.owned(p).some(b => b.kind === 'muro' || b.kind === 'torre' || b.kind === 'porta')) return 'Servono delle mura'
  if (me.res.legno < 10) return 'Legno insufficiente'
  me.lights = true
  return null
}
/** Che cosa colpire di notte: le macchine nemiche vicine alla rocca, poi le tende. */
export function targets(g: Game, p: number): (Unit | Building)[] {
  const keep = keepOf(g, p)
  if (!keep) return []
  const near = (o: At) => gap(o, keep) < NIGHT.reach
  return [...g.s.units.filter(u => u.hp > 0 && UNITS[u.kind].machine && u.kind !== 'carovana' && g.hostile(p, u.owner) && near(u)).sort((a, b) => gap(a, keep) - gap(b, keep)),
    ...g.s.buildings.filter(b => b.kind === 'tenda' && g.hostile(p, b.owner) && near(b))]
}
export function forayError(g: Game, p: number): string | null {
  const me = g.s.players[p]
  if (!dark(g)) return 'Si esce col buio'
  if (me.foray) return 'Sono già fuori'
  if ((me.forayBack ?? 0) > g.s.time) return 'Gli uomini devono riprendere fiato'
  if (!targets(g, p).length) return 'Nessuna macchina e nessun campo nemico qui attorno'
  return raiders(g, p).length < 3 ? 'Servono almeno tre uomini a piedi nel castello' : null
}
const raiders = (g: Game, p: number) => { const keep = keepOf(g, p)!; return g.soldiers(p).filter(u => u.hp > UNITS[u.kind].hp * .4 && quiet(u.kind) && UNITS[u.kind].range < 2 && u.rout === undefined && !u.guard && gap(u, keep) < 24).sort((a, b) => UNITS[b.kind].speed - UNITS[a.kind].speed || gap(a, keep) - gap(b, keep)).slice(0, NIGHT.men) }
/** Una manciata d'uomini esce in silenzio, guasta le macchine e rientra. */
export function foray(g: Game, p: number): string | null {
  const err = forayError(g, p)
  if (err) return err
  const men = raiders(g, p), me = g.s.players[p]
  me.foray = { ids: men.map(u => u.id), until: g.s.time + NIGHT.time }
  me.forayBack = g.s.time + NIGHT.again
  for (const u of men) { delete u.rout; delete u.fear; u.sneak = true }
  lead(g, p)
  note(g, p, `Escono in ${men.length}, senza lumi`)
  return null
}
function lead(g: Game, p: number) {
  const me = g.s.players[p], f = me.foray!, men = g.s.units.filter(u => f.ids.includes(u.id) && u.owner === p && u.hp > 0), keep = keepOf(g, p), prey = targets(g, p)[0]
  if (!keep || !men.length) { delete me.foray; return }
  if (!prey || f.until < g.s.time || !dark(g)) {
    g.order(men.map(u => u.id), keep.x + 1, keep.y + 5, p)
    if (!prey) for (const u of men) delete u.sneak
    delete me.foray
    note(g, p, prey ? 'La sortita rientra' : 'Fatto: la sortita rientra')
    return
  }
  const tile = 'tile' in prey ? prey.tile : idx(Math.floor(prey.x), Math.floor(prey.y))
  if (f.to !== prey.id || men.some(u => u.goal === null)) { f.to = prey.id; g.order(men.map(u => u.id), tile % MAP, (tile / MAP) | 0, p, 'attacca') }
}
/** Corde e rampini: chi striscia fin sotto un muro ci lascia una via per salire. Falso se lì non si può. */
export function climb(g: Game, u: Unit, b: Building, dt: number): boolean {
  if (!u.sneak) return false
  if (b.kind === 'muro') {
    if ((u.work = (u.work ?? 0) + dt) < NIGHT.climb) return true
    delete u.work
    b.ramp = true; b.ropes = g.s.time + NIGHT.ropes
    note(g, u.owner, 'I rampini hanno preso: per un po’ da lì si passa')
    g.rethink()
    return true
  }
  if (!FLAMMABLE.includes(b.kind) || g.sky.rain > .4) return false
  if ((u.work = (u.work ?? 0) + dt) < NIGHT.kindle) return true
  delete u.work; delete u.sneak
  u.goal = null; u.post = u.tile
  g.ignite(b)
  note(g, u.owner, `${BUILDINGS[b.kind].name}: il fuoco è appiccato`)
  return true
}
/** Il tratto di mura nemiche meno guardato, per chi vuole salirci di notte. */
export function blind(g: Game, p: number, foe: number, from: At): Building | undefined {
  const men = g.s.units.filter(u => u.hp > 0 && !g.foes(u.owner, foe)), score = (b: Building) => gap(b, from) + men.reduce((n, u) => n + Math.max(0, 9 - gap(u, b)) * 3, 0)
  return g.s.buildings.filter(b => b.owner === foe && b.kind === 'muro' && !b.ramp && gap(b, from) < 34 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => inside(b.x + x, b.y + y) && g.walkCost(idx(b.x + x, b.y + y)) === 1)).sort((a, b) => score(a) - score(b))[0]
}
/** Ogni due secondi: le torce consumano, le corde cedono, e chi è scoperto smette di nascondersi. */
export function tickNight(g: Game) {
  const s = g.s, night = dark(g)
  for (const b of s.buildings) if (b.ropes !== undefined && b.ropes <= s.time) { delete b.ropes; delete b.ramp; g.rethink() }
  s.players.forEach((me, p) => {
    if (me.out) return
    if (me.lights && night) {
      const walls = s.buildings.reduce((n, b) => n + +(b.owner === p && (b.kind === 'muro' || b.kind === 'torre')), 0)
      me.res.legno -= Math.min(NIGHT.most, walls * NIGHT.wood) * 2
      if (me.res.legno <= 0) { me.res.legno = 0; delete me.lights; note(g, p, 'Finito il legno: le torce si spengono') }
    }
    if (me.foray) lead(g, p)
  })
  const told = new Set<number>()
  for (const u of s.units) {
    if (!u.sneak) continue
    if (!night) { delete u.sneak; continue }
    if ((u.fought ?? -9) > s.time - 2) { delete u.sneak; if (!told.has(u.owner)) { told.add(u.owner); note(g, u.owner, 'Vi hanno scoperti: le sentinelle danno l’allarme') } continue }
    const eyes = new Set(s.units.filter(o => o.hp > 0 && o.kind !== 'carovana' && o.owner >= 0 && g.hostile(u.owner, o.owner) && gap(o, u) < NIGHT.torch).map(o => o.owner))
    for (const q of eyes) if (!g.hidden(u, q)) {
      delete u.sneak; delete u.work
      if (!told.has(u.owner)) { told.add(u.owner); note(g, u.owner, 'Vi hanno scoperti: le sentinelle danno l’allarme') }
      if (!told.has(q)) { told.add(q); note(g, q, 'All’erta! Qualcuno striscia sotto le mura') }
    }
  }
}
