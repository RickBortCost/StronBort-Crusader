/** Cani da guardia: girano attorno alle mura e sentono chi striscia, torce o non torce. La carne li distrae. */
import { DOG, MAP } from './data'
import type { Folk } from './folk'
import type { Building, Game, Unit } from './game'
import { idx, inside } from './path'
import { quiet } from './notte'
import { note } from './world'

type At = { x: number; y: number }
const gap = (a: At, b: At) => Math.hypot(a.x - b.x, a.y - b.y)
export const dogs = (g: Pick<Game, 's'>) => (g.s.folk ?? []).filter(p => p.dog && p.back === undefined)
export const alert = (g: Pick<Game, 's'>, p: Folk) => (p.tired ?? 0) <= g.s.time
/** Il prossimo giro: ai piedi di un muro, a una porta, o due passi attorno al canile. */
export function round(g: Game, home: Building, free: (i: number) => boolean): number | null {
  const walls = g.s.buildings.filter(b => b.owner === home.owner && (b.kind === 'muro' || b.kind === 'porta' || b.kind === 'torre' || b.kind === 'rocca') && gap(b, home) < DOG.round)
  const by = walls.length && g.random() < .75 ? walls[Math.floor(g.random() * walls.length)] : home, r = by === home ? 5 : 2, keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === home.owner) ?? home
  let best: number | null = null, near = Infinity
  for (let i = 0; i < 7; i++) {
    const x = Math.round(by.x - r + g.random() * r * 2), y = Math.round(by.y - r + g.random() * r * 2)
    if (!inside(x, y) || !free(idx(x, y))) continue
    // dalla parte di dentro
    const d = gap({ x, y }, keep) * (by === home ? 0 : 1)
    if (d < near) { near = d; best = idx(x, y) }
  }
  return best
}
/** Chi c'è da stanare: chi striscia, e i sabotatori. */
const thief = (g: Game, p: Folk) => g.s.units.filter(u => u.hp > 0 && (u.sneak || u.kind === 'sabotatore') && g.hostile(p.owner, u.owner) && gap(u, p) < DOG.hear).sort((a, b) => gap(a, p) - gap(b, p))[0]
/** Ogni due secondi: chi hanno sentito. */
export function tickDogs(g: Game) {
  const told = new Set<number>()
  for (const p of dogs(g)) {
    if (p.mode === 'osso' && alert(g, p)) { p.mode = 'giro'; p.path = []; p.rest = 1 }
    if (!alert(g, p)) continue
    const u = thief(g, p)
    if (!u) { if (p.mode === 'caccia') { p.mode = 'giro'; delete p.job; p.rest = 2 } continue }
    // abbaia: per un po' lo vedono tutti
    p.mode = 'caccia'; p.job = u.id; p.rest = 0; p.say = '!'; p.bark = g.s.time + 2.5
    const was = u.sneak || (u.fought ?? -9) < g.s.time - 6
    delete u.sneak; delete u.work
    u.fought = g.s.time
    if (was && !told.has(p.owner)) { told.add(p.owner); note(g, p.owner, 'I cani abbaiano: c’è qualcuno sotto le mura') }
    if (was && !told.has(u.owner)) { told.add(u.owner); note(g, u.owner, 'I cani vi hanno sentiti') }
  }
}
const scent = (g: Game, men: Unit[]) => dogs(g).filter(d => alert(g, d) && men.some(u => g.hostile(u.owner, d.owner) && gap(u, d) < DOG.range))
export function baitError(g: Game, p: number, ids: number[]): string | null {
  const who = new Set(ids), men = g.s.units.filter(u => u.owner === p && who.has(u.id) && u.hp > 0 && quiet(u.kind))
  if (!scent(g, men).length) return 'Nessun cane qui vicino'
  return g.s.players[p].res.pane < DOG.meat ? 'Pane insufficiente' : null
}
/** Un pezzo di carne nella direzione buona: i cani ci corrono e per un po' non sentono altro. */
export function bait(g: Game, p: number, ids: number[]): string | null {
  const err = baitError(g, p, ids)
  if (err) return err
  const who = new Set(ids), men = g.s.units.filter(u => u.owner === p && who.has(u.id) && u.hp > 0 && quiet(u.kind))
  g.s.players[p].res.pane -= DOG.meat
  for (const d of scent(g, men)) {
    // lontano dai soldati, dalla parte da cui il cane è venuto
    const u = men.sort((a, b) => gap(a, d) - gap(b, d))[0], n = gap(u, d) || 1, x = Math.round(d.x + (d.x - u.x) / n * 3), y = Math.round(d.y + (d.y - u.y) / n * 3)
    const to = inside(x, y) ? g.freeNear(x, y, new Set()) : idx(Math.round(d.x), Math.round(d.y))
    d.mode = 'osso'; d.job = to; d.path = []; d.rest = 0; d.tired = g.s.time + DOG.calm; delete d.bark
  }
  note(g, p, `I cani mangiano: avete ${DOG.calm} secondi`)
  return null
}
export const meatAt = (p: Folk) => p.mode === 'osso' && p.job !== undefined ? [p.job % MAP, (p.job / MAP) | 0] : null
