/** L'ospedale e gli accampamenti: chi cade vicino non sempre muore. Resta a terra, i monaci lo portano dentro, e dopo un po' torna in servizio. */
import { BUILDINGS, HOSPITAL, MAP, WARD, UKind, UNITS } from './data'
import type { Building, Game } from './game'
import { afloat } from './fiumi'
import { note } from './world'

export interface Wounded {
  id: number; kind: UKind; owner: number; x: number; y: number; kills?: number
  /** Fin quando regge, se nessuno lo raccoglie. */
  until: number
  /** Il monaco che lo sta portando, o che sta andando a prenderlo. */
  by?: string; on?: boolean
  /** L'ospedale in cui è a letto, e quando si alza. */
  bed?: number; up?: number
}
const mid = (b: Building) => { const c = (BUILDINGS[b.kind].size - 1) / 2; return { x: b.x + c, y: b.y + c } }
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
/** Dove si curano i feriti: l'ospedale quando ci si lavora, la tenda sempre. */
export const open = (b: Building) => !!WARD[b.kind] && !b.fire && (b.active || !BUILDINGS[b.kind].workers)
export const wards = (g: Pick<Game, 's'>, p: number) => g.s.buildings.filter(b => b.owner === p && open(b))
export const patients = (g: Pick<Game, 's'>, id: number) => (g.s.wounded ?? []).filter(w => w.bed === id)
/** Posti ancora liberi, contando chi è già per strada. */
export const beds = (g: Pick<Game, 's'>, b: Building) => WARD[b.kind]!.beds - (g.s.wounded ?? []).filter(w => w.bed === b.id || w.by?.startsWith(b.id + ':')).length
export const crewWounded = (g: Pick<Game, 's'>, p: number) => (g.s.wounded ?? []).reduce((n, w) => n + (w.owner === p ? UNITS[w.kind].crew ?? 1 : 0), 0)

/** Chi cade: torna vero se è solo ferito. */
export function fell(g: Game, u: { id: number; kind: UKind; owner: number; x: number; y: number; tile: number; kills?: number; hired?: boolean; under?: unknown }): boolean {
  const d = UNITS[u.kind]
  if (!g.s.players[u.owner] || u.hired || u.under || d.machine || u.kind === 'signore' || u.kind === 'carovana' || afloat(g.terrain[u.tile])) return false
  if (!wards(g, u.owner).some(b => gap(mid(b), u) < WARD[b.kind]!.reach) || g.random() > HOSPITAL.odds) return false
  ;(g.s.wounded ??= []).push({ id: u.id, kind: u.kind, owner: u.owner, x: u.x, y: u.y, ...u.kills && { kills: u.kills }, until: g.s.time + HOSPITAL.lie })
  return true
}
function lost(g: Game, w: Wounded) {
  if (g.s.stats[w.owner]) g.s.stats[w.owner].lost++
  const home = g.s.players[w.owner]
  if (home && g.s.rules?.tactics) home.pop = Math.max(8, home.pop - (UNITS[w.kind].crew ?? 1))
}
/** Il più vicino da raccogliere: solo dove non si combatte più, e se c'è posto. */
export function nextWounded(g: Game, b: Building): Wounded | undefined {
  if (beds(g, b) <= 0) return
  const at = mid(b)
  return (g.s.wounded ?? []).filter(w => w.owner === b.owner && w.bed === undefined && !w.by && gap(w, at) < WARD[b.kind]!.reach * 1.3 &&
    !g.s.units.some(u => u.hp > 0 && u.kind !== 'carovana' && g.hostile(w.owner, u.owner) && gap(u, w) < HOSPITAL.calm)).sort((a, c) => gap(a, at) - gap(c, at))[0]
}
export function lay(g: Game, w: Wounded, b: Building) {
  delete w.by; delete w.on
  const at = mid(b)
  Object.assign(w, { bed: b.id, x: at.x, y: at.y, up: g.s.time + WARD[b.kind]!.heal })
}
export function tickSick(g: Game) {
  const s = g.s
  if (!s.wounded) return
  const gone = new Set<Wounded>()
  for (const w of s.wounded) {
    const b = w.bed === undefined ? undefined : s.buildings.find(o => o.id === w.bed)
    if (s.players[w.owner].out) gone.add(w)
    else if (w.bed !== undefined) {
      if (!b) { gone.add(w); lost(g, w); continue }
      if (w.up! > s.time) continue
      const at = g.freeNear(b.x + 1, b.y + 3, new Set(s.units.map(u => u.tile))), u = g.spawn(w.kind, at % MAP, (at / MAP) | 0, w.owner)
      u.hp = UNITS[w.kind].hp * WARD[b.kind]!.back
      if (w.kills) u.kills = w.kills
      s.stats[w.owner].healed = (s.stats[w.owner].healed ?? 0) + 1
      note(g, w.owner, `${b.kind === 'tenda' ? 'Dal campo' : 'Dall’ospedale'} torna in servizio: ${UNITS[w.kind].name.toLowerCase()}`)
      gone.add(w)
    } else {
      // chi lo portava è caduto o è fuggito: resta dov'è, in attesa di un altro
      if (w.by && !s.folk?.some(p => p.key === w.by && p.care === w.id && p.back === undefined)) { delete w.by; delete w.on }
      const by = w.on ? s.folk?.find(p => p.key === w.by) : undefined
      if (by) { w.x = by.x; w.y = by.y }
      if (!w.on && w.until < s.time) { gone.add(w); lost(g, w) }
    }
  }
  if (gone.size) s.wounded = s.wounded.filter(w => !gone.has(w))
  if (!s.wounded.length) delete s.wounded
}
/** Le erbe, o la teriaca della fiera: chi è a letto si alza subito. */
export const rouse = (g: Game, p: number) => { for (const w of g.s.wounded ?? []) if (w.owner === p && w.bed !== undefined) w.up = g.s.time }
