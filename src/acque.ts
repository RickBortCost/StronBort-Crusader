/** Acqua e fuoco attorno alle mura: chiuse, campi allagati, argini rotti, pozzi avvelenati, fascine che bruciano. */
import { DRENCH, KINDLE, MAP, MINE, OIL, UNITS } from './data'
import { HILL } from './climate'
import type { Building, Game, Unit } from './game'
import { idx, inside, stony } from './path'
import { corner, fullHp, isFlat, keepsOf } from './state'
import { flaming } from './tactics'
import { mood, note } from './world'

/** Finché chi difende non ci mette le mani. */
export const FOREVER = 1e9
export interface Flood { tiles: number[]; at: number; owner: number }
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

/** Quanta acqua c'è su un campo allagato, da 0 a 1: sale in fretta e se ne va piano. */
export const depth = (f: Flood, t: number) => Math.max(0, Math.min(1, (t - f.at) / 3, (f.at + DRENCH.time - t) / 6))
/** Il campo che una chiusa allagherebbe: verso l'esterno, mai le colline. */
export function basin(g: Game, b: Building): number[] {
  const keep = keepsOf(g.s)[b.owner], home = { x: keep[0] + 1, y: keep[1] + 1 }, edge = far(b, home), relief = g.relief
  const len = edge || 1, mid = { x: b.x + (b.x - home.x) / len * DRENCH.reach * .6, y: b.y + (b.y - home.y) / len * DRENCH.reach * .6 }
  const line = [idx(b.x, b.y)], met = new Set(line), out: number[] = []
  for (let n = 0; n < line.length && out.length < DRENCH.most; n++) {
    const x0 = line[n] % MAP, y0 = (line[n] / MAP) | 0
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = x0 + dx, y = y0 + dy, i = idx(x, y), at = { x, y }
      if (!inside(x, y) || met.has(i) || far(at, mid) > DRENCH.reach || far(at, home) < edge - 1 || stony(g.terrain[i]) || g.terrain[i] === 'acqua' || relief?.[i] === HILL) continue
      const there = g.occ.get(i), canal = there?.kind === 'fossato'
      // lungo il canale l'acqua trabocca solo lì vicino
      if (canal && far(at, b) > 4) continue
      if (there && !canal && !isFlat(there.kind) && there.kind !== 'pali') continue
      met.add(i); line.push(i)
      if (!canal) out.push(i)
    }
  }
  return out
}
export function sluiceError(g: Game, x: number, y: number, p: number): string | null {
  const b = g.occ.get(idx(x, y))
  if (g.s.over) return 'Partita finita'
  if (b?.kind !== 'chiusa' || b.owner !== p) return 'Serve una tua chiusa'
  if (b.leak) return b.leak >= FOREVER ? 'L’argine è rotto' : 'L’acqua deve risalire'
  if (g.sky.ice) return 'L’acqua è gelata'
  return g.dry.has(idx(x, y)) ? 'Il fossato è asciutto' : null
}
/** Si apre la chiusa: il campo davanti si allaga, e il fossato resta basso finché non si riempie. */
export function openSluice(g: Game, x: number, y: number, p: number): string | null {
  const err = sluiceError(g, x, y, p)
  if (err) return err
  const b = g.occ.get(idx(x, y))!, tiles = basin(g, b), under = new Set(tiles)
  if (!tiles.length) return 'Davanti alla chiusa non c’è campo da allagare'
  g.s.floods = [...(g.s.floods ?? []), { tiles, at: g.s.time, owner: p }]
  b.leak = g.s.time + DRENCH.refill
  let caved = 0
  for (const u of g.s.units) if (u.dig && under.has(u.tile)) { delete u.dig; u.hp -= MINE.hurt; caved++; note(g, u.owner, 'L’acqua ha invaso la galleria') }
  for (const o of g.s.buildings) if (under.has(idx(...corner(o)))) { delete o.fire; delete o.burn }
  note(g, p, caved ? 'Il campo è allagato, e la galleria nemica con lui' : 'Il campo davanti alle mura è allagato')
  g.rethink()
  return null
}

/** Chi può rompere un argine. */
export const wrecker = (u: Unit) => !UNITS[u.kind].machine && !UNITS[u.kind].mounted && u.kind !== 'signore' && u.kind !== 'sabotatore'
export function breachError(g: Game, x: number, y: number, p: number): string | null {
  const b = g.occ.get(idx(x, y))
  if (!b || (b.kind !== 'fossato' && b.kind !== 'chiusa') || !g.hostile(p, b.owner)) return 'Scegliete un fossato nemico'
  if (!g.s.springs) return 'Qui i fossati non si svuotano'
  if (g.dry.has(idx(x, y)) || b.dig !== undefined) return 'È già asciutto'
  return null
}
/** Rompere l'argine: l'acqua se ne va dal tratto attorno, finché chi difende non lo richiude. */
export function breach(g: Game, ids: number[], x: number, y: number, p: number): string | null {
  const err = breachError(g, x, y, p)
  if (err) return err
  const b = g.occ.get(idx(x, y))!, chosen = new Set(ids)
  const men = g.s.units.filter(u => u.owner === p && chosen.has(u.id) && wrecker(u)).sort((a, c) => +!UNITS[a.kind].digger - +!UNITS[c.kind].digger || far(a, b) - far(c, b)).slice(0, 4)
  if (!men.length) return 'Servono uomini a piedi: i genieri fanno prima'
  g.order(men.map(u => u.id), x, y, p)
  for (const u of men) u.breach = b.id
  return null
}
/** Un poco di lavoro sull'argine. Vero quando ha ceduto. */
export function cut(g: Game, u: Unit, b: Building, dt: number) {
  if (b.leak) return true
  if ((u.work = (u.work ?? 0) + dt) < (UNITS[u.kind].digger ? DRENCH.sapper : DRENCH.cut)) return false
  delete u.work; delete b.mend
  b.leak = FOREVER
  note(g, u.owner, 'L’argine ha ceduto: il fossato si svuota')
  note(g, b.owner, 'Hanno rotto l’argine: il fossato si svuota!')
  g.rethink()
  return true
}
/** Un sabotatore ha guastato il pozzo. */
export function foul(g: Game, b: Building) {
  b.foul = g.s.time + DRENCH.foul
  if (g.s.players[b.owner]) mood(g, b.owner, 'Acqua guasta', -8, DRENCH.foul / 2)
  g.rethink()
}

// --- fascine in fiamme ---

/** Fascine e passerelle: tutto legno secco. */
const fuel = (b?: Building): b is Building => b?.kind === 'fossato' && !!(b.full || b.ramp) && b.burn === undefined
export function kindle(g: Game, b?: Building) {
  if (!fuel(b) || g.sky.rain >= .4 || g.flooded.get(idx(b.x, b.y)) === 1) return false
  b.burn = KINDLE.time
  g.stale()
  return true
}
export function torchError(g: Game, x: number, y: number, p: number): string | null {
  const b = g.occ.get(idx(x, y))
  if (b?.kind !== 'porta' || b.owner !== p) return 'Serve una tua porta'
  if (!b.oil?.left) return 'Serve l’olio bollente sulla porta'
  if (g.sky.rain >= .4) return 'Piove: non prende'
  return g.s.buildings.some(o => fuel(o) && far(o, b) <= KINDLE.pour) ? null : 'Nessuna fascina qui davanti'
}
/** Pece accesa giù dalla porta: prendono tutte le fascine a tiro. */
export function torch(g: Game, x: number, y: number, p: number): string | null {
  const err = torchError(g, x, y, p)
  if (err) return err
  const b = g.occ.get(idx(x, y))!
  for (const o of g.s.buildings) if (far(o, b) <= KINDLE.pour) kindle(g, o)
  b.oil!.left--
  if (!b.oil!.left) delete b.oil
  b.burn = 1.5
  return null
}
function flames(g: Game, step: number) {
  const pits = g.s.buildings.filter(b => b.kind === 'fossato' && (b.full || b.ramp || b.burn !== undefined))
  if (!pits.length) return
  const bows = g.sky.rain < .4 ? g.s.units.filter(u => u.hp > 0 && !u.under && flaming(g, u)) : []
  const busy = new Set(g.s.units.map(u => u.tile))
  let done = false
  for (const b of pits) {
    if (b.burn === undefined) {
      const near = Math.min(5, bows.filter(u => !g.foes(u.owner, b.owner) && far(u, b) <= KINDLE.shot).length)
      if (near && g.random() < near * KINDLE.chance) kindle(g, b)
      continue
    }
    for (const u of g.s.units) if (g.hostile(b.owner, u.owner) && far(u, b) <= 1.1) u.hp -= KINDLE.hurt * step
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inside(b.x + dx, b.y + dy) && g.random() < KINDLE.spread * step) kindle(g, g.occ.get(idx(b.x + dx, b.y + dy)))
    if ((b.burn -= step) > 0) continue
    // bruciate le fascine torna l'acqua, appena chi c'è sopra ne esce
    if (b.full && busy.has(idx(b.x, b.y))) { b.burn = step; continue }
    delete b.burn; delete b.ramp
    if (b.full) { delete b.full; delete b.dig; b.hp = fullHp(b) }
    done = true
  }
  if (done) g.rethink()
}
/** L'olio che cade accende anche le fascine lì sotto, se c'è un braciere vicino. */
export const splashed = (g: Game, b: Building) => {
  if (g.s.buildings.some(o => o.kind === 'braciere' && o.owner === b.owner && far(o, b) < 5)) for (const o of g.s.buildings) if (far(o, b) <= OIL.radius + .5) kindle(g, o)
}

export function tickWaters(g: Game, step: number) {
  const s = g.s, t = s.time
  let turned = false
  if (s.floods) {
    const left = s.floods.filter(f => f.at + DRENCH.time + DRENCH.mud > t)
    if (left.length < s.floods.length || s.floods.some(f => { const e = f.at + DRENCH.time; return e <= t && e > t - step })) turned = true
    if (left.length) s.floods = left; else delete s.floods
  }
  for (const b of s.buildings) {
    if (b.foul !== undefined && b.foul <= t) { delete b.foul; turned = true }
    if (b.leak === undefined) continue
    if (b.leak < FOREVER) { if (b.leak <= t) { delete b.leak; turned = true } continue }
    if (g.pressed(b.x, b.y, b.owner)) continue
    if ((b.mend = (b.mend ?? 0) + step) < DRENCH.mend) continue
    delete b.leak; delete b.mend
    note(g, b.owner, 'L’argine è richiuso: il fossato si riempie')
    turned = true
  }
  if (turned) g.rethink()
  if (s.rules?.tactics) flames(g, step)
}
/** Le caselle sott'acqua (1) e quelle rimaste fradice (2). */
export function soaked(floods: Flood[] | undefined, t: number) {
  const out = new Map<number, 1 | 2>()
  for (const f of floods ?? []) for (const i of f.tiles) if (t < f.at + DRENCH.time) out.set(i, 1); else if (!out.has(i)) out.set(i, 2)
  return out
}
/** Quanto si rallenta nell'acqua e nel fango. */
export const wade = (u: Unit, how: 1 | 2) => { const d = UNITS[u.kind]; return (d.machine ? DRENCH.cart : d.mounted ? DRENCH.ride : DRENCH.foot)[how - 1] }
