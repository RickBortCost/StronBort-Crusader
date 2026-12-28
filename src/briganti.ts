/** Covi di briganti: gente senza signore che si annida tra i regni e assale le carovane di tutti. Chi li stana si prende il bottino. */
import { BOUNTY, DEN, INN, MAP, UKind, UNITS } from './data'
import type { Game, Unit } from './game'
import { idx, inside, findPath } from './path'
import { RAIDERS } from './state'
import { renown } from './fame'
import { policed } from './strade'
import { appoint, chiefOf, seize, spared } from './taglie'
import { mood, note } from './world'

export interface Den {
  id: number; x: number; y: number
  /** Quel che hanno rubato finora. */
  gold: number; since: number
  /** Quando ne arriva un altro; chi sta prendendo il covo e a che punto è. */
  next: number; by: number; grip: number
  /** Il capo; oro delle carovane prese, che alza la taglia; chi li paga e fino a quando. */
  chief?: number; robbed?: number; pay?: { p: number; until: number }
}
type At = { x: number; y: number }
const gap = (a: At, b: At) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = (d: At) => ({ x: d.x + .5, y: d.y + .5 })
/** Un numero sempre uguale per la stessa casella: il caso della partita non si tocca. */
const roll = (x: number, y: number, n: number) => { let h = Math.imul(x * 374761393 + y * 668265263 + n * 2147483647 | 0, 1274126177); h ^= h >>> 15; return ((Math.imul(h, 2246822519) ^ h >>> 13) >>> 0) / 4294967296 }
export const lawless = (g: Game) => !!g.s.rules?.world && !g.s.training && !g.s.quick && g.s.mission === undefined
export const gang = (g: Pick<Game, 's'>, d: Den) => g.s.units.filter(u => u.den === d.id && u.hp > 0)
const KINDS: UKind[] = ['predone', 'fromboliere', 'predone', 'predone', 'fromboliere', 'incursore']
/** Quanti sono al completo: col tempo la banda cresce. */
export const full = (g: Pick<Game, 's'>, d: Den) => Math.min(DEN.most, DEN.men + Math.floor((g.s.time - d.since) / DEN.grow))

/** Un posto fuori mano ma non troppo: lontano dalle rocche, dai luoghi contesi e dalle case, e raggiungibile. */
export function lair(g: Game): [number, number] | null {
  const s = g.s, keeps = s.buildings.filter(b => b.kind === 'rocca'), spots: [number, number, number][] = []
  if (!keeps.length) return null
  const free = (x: number, y: number) => {
    for (let j = -1; j < 4; j++) for (let i = -1; i < 3; i++) if (!inside(x + i, y + j) || g.terrain[idx(x + i, y + j)] !== 'erba' || g.occ.has(idx(x + i, y + j)) || g.landmarks.has(idx(x + i, y + j))) return false
    return true
  }
  for (let y = 8; y < MAP - 9; y += 3) for (let x = 8; x < MAP - 9; x += 3) {
    const at = { x, y }, near = Math.min(...keeps.map(k => gap(k, at)))
    if (near < DEN.away || near > DEN.far || s.sites?.some(w => gap(w, at) < DEN.site) || s.dens?.some(d => gap(d, at) < DEN.apart) || !free(x, y)) continue
    spots.push([Math.abs(near - DEN.best) + roll(x, y, s.nextId) * 16, x, y])
  }
  spots.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1])
  let tries = 0
  for (const [, x, y] of spots) {
    if (s.buildings.some(b => gap(b, { x, y }) < DEN.town) || s.units.some(u => u.owner >= 0 && gap(u, { x, y }) < 8)) continue
    if (++tries > 4) break
    const from = g.freeNear(keeps[0].x + 1, keeps[0].y + 4, new Set()), to = idx(x, y + 2)
    if (findPath(from, to, (_, i) => g.blockedTerrain(i) ? Infinity : 1).at(-1) === to) return [x, y]
  }
  return null
}
function join(g: Game, d: Den) {
  const kind = KINDS[(d.id + gang(g, d).length) % KINDS.length], at = g.freeNear(d.x + (gang(g, d).length % 3), d.y + 2, new Set(g.s.units.map(u => u.tile))), u = g.spawn(kind, at % MAP, (at / MAP) | 0, RAIDERS)
  u.hunt = true; u.den = d.id
}
export function settle(g: Game, x: number, y: number): Den {
  const s = g.s, d: Den = { id: s.nextId++, x, y, gold: DEN.gold, since: s.time, next: s.time + DEN.recruit, by: -2, grip: 0 }
  ;(s.dens ??= []).push(d)
  g.reindex()
  for (let i = 0; i < DEN.men - 1; i++) join(g, d)
  appoint(g, d)
  if (d.chief === undefined) join(g, d)
  return d
}
/** Una locanda aperta lì vicino: attorno non si ruba. */
export const guarded = (g: Pick<Game, 's'>, at: At) => g.s.buildings.some(b => b.kind === 'locanda' && b.active && !b.fire && gap(b, at) < INN.safe)
/** La preda: una carovana di chiunque a portata del covo, non sotto le mura di qualcuno né vicino a una locanda. */
const prey = (g: Game, d: Den, reach: number) => g.s.units.filter(u => u.kind === 'carovana' && u.hp > 0 && u.owner >= 0 && gap(u, d) < reach && !guarded(g, u) && !policed(g, u) && !spared(g, d, u.owner) && !g.s.buildings.some(b => b.kind === 'rocca' && gap(b, u) < DEN.walls))
  .sort((a, b) => gap(a, d) - gap(b, d))[0]

function sally(g: Game, d: Den) {
  const men = gang(g, d), out = men.some(u => u.amove), cart = prey(g, d, out ? DEN.lose : DEN.sight)
  men.forEach((u, i) => {
    if (u.rout !== undefined) return
    if (cart) { u.goal = u.post = cart.tile; u.amove = true; return }
    const home = mid(d)
    if (u.amove || gap(u, home) > 7) { delete u.amove; if (u.goal === null || u.goal === u.post) u.goal = u.post = g.freeNear(d.x + i % 3, d.y + 2 + (i / 3 | 0), new Set(g.s.units.filter(o => o !== u).map(o => o.tile))) }
  })
}
function storm(g: Game, d: Den): boolean {
  const near = g.s.units.filter(u => u.hp > 0 && u.owner >= 0 && u.kind !== 'carovana' && !UNITS[u.kind].machine && gap(u, mid(d)) < 5), first = near[0]
  if (!first || gang(g, d).some(u => gap(u, mid(d)) < 9) || near.some(u => g.hostile(u.owner, first.owner))) { if (!first) d.grip = 0; return false }
  if (d.by !== first.owner) { d.by = first.owner; d.grip = 0 }
  if ((d.grip += 2) < DEN.hold) return false
  const me = g.s.players[first.owner], gold = Math.round(d.gold)
  me.res.oro += gold
  mood(g, first.owner, 'Strade sicure', DEN.cheer, 120)
  renown(g, first.owner, 'covo')
  note(g, first.owner, `Covo distrutto: +${gold} oro di bottino, e le strade tornano sicure`)
  seize(g, first.owner, d)
  g.s.stats[first.owner].dens = (g.s.stats[first.owner].dens ?? 0) + 1
  return true
}
/** Ogni due secondi. */
export function tickDens(g: Game) {
  const s = g.s
  if (!lawless(g)) return
  const gone = (s.dens ?? []).filter(d => storm(g, d))
  if (gone.length) {
    s.dens = s.dens!.filter(d => !gone.includes(d))
    // chi era fuori a rubare si disperde
    s.units = s.units.filter(u => u.den === undefined || !gone.some(d => d.id === u.den))
    s.denAt = s.time + DEN.again
    g.reindex()
  }
  for (const d of s.dens ?? []) {
    d.gold = Math.min(DEN.top, d.gold + DEN.earn * 2)
    if (d.next <= s.time) {
      d.next = s.time + DEN.recruit
      if (gang(g, d).length < full(g, d) && !s.units.some(u => u.owner >= 0 && u.hp > 0 && gap(u, d) < 12)) join(g, d)
    }
    sally(g, d)
  }
  if ((s.denAt ??= DEN.first) > s.time) return
  const want = Math.max(1, Math.ceil(s.players.filter(p => !p.out).length / 2))
  if ((s.dens?.length ?? 0) >= Math.min(DEN.many, want)) return
  s.denAt = s.time + DEN.gap
  const at = lair(g)
  if (!at) return
  settle(g, ...at)
  s.players.forEach((_, p) => { const k = s.buildings.find(b => b.kind === 'rocca' && b.owner === p); if (k && gap(k, { x: at[0], y: at[1] }) < DEN.far) note(g, p, `${chiefOf(s.dens!.at(-1)!)} batte le strade: ha un covo non lontano da qui`) })
}
/** Il bottino di una carovana, se l'hanno presa loro. */
export function rob(g: Game, by: Unit, gold: number): boolean {
  const d = g.s.dens?.find(d => d.id === by.den)
  if (!d) return false
  d.robbed = (d.robbed ?? 0) + gold
  const boss = d.pay && d.pay.until > g.s.time ? d.pay.p : undefined, cut = boss === undefined ? 0 : Math.round(gold * BOUNTY.cut)
  if (boss !== undefined) { g.s.players[boss].res.oro += cut; note(g, boss, `${chiefOf(d)} ha preso una carovana: +${cut} oro per voi`) }
  d.gold = Math.min(DEN.top * 2, d.gold + gold - cut)
  return true
}
/** Dove scappa un brigante in rotta. */
export const refuge = (g: Game, u: Unit) => { const d = g.s.dens?.find(d => d.id === u.den); return d ? g.freeNear(d.x, d.y + 3, new Set()) : null }
/** I ceppi di pietra attorno a cui non si costruisce. */
export const rocks = (dens?: Den[]) => (dens ?? []).flatMap(d => [idx(d.x, d.y), idx(d.x + 1, d.y), idx(d.x, d.y + 1), idx(d.x + 1, d.y + 1)])
