/** Il cantiere navale: ripara le galee, ne fa armare di più e le migliora tutte insieme. */
import { FLEET, REFITS, RefitId, YARD } from './data'
import type { Building, Game } from './game'
import { crewOf, hullOf } from './flotta'
import { note } from './world'

export const fitted = (g: Game, p: number, v: RefitId) => !!g.s.players[p]?.refits?.includes(v)
/** Il cantiere al lavoro, sullo specchio d'acqua `n` se è dato. */
export const yardOf = (g: Game, p: number, n?: number) => g.s.buildings.find(b => b.kind === 'cantiere' && b.owner === p && b.active && !b.fire && (n === undefined || g.basin(b.x, b.y) === n))

export function refitError(g: Game, p: number, v: RefitId, b: Building): string | null {
  const me = g.s.players[p]
  if (!g.s.rules?.tactics) return 'Qui non si combatte sull’acqua'
  if (fitted(g, p, v)) return 'Già fatto'
  if (me.refit) return me.refit.v === v ? `Al lavoro: ancora ${Math.ceil(me.refit.left)} s` : 'I maestri d’ascia finiscono prima l’altro lavoro'
  return b.active ? null : 'Al cantiere non lavora nessuno'
}
const worn = (g: Game, p: number) => (g.s.boats ?? []).filter(b => b.owner === p && b.kind === 'guerra' && !b.dock && (b.hp < hullOf(g, b) || crewOf(b) < 10))
export function dockError(g: Game, p: number, b: Building): string | null {
  if (!b.active) return 'Al cantiere non lavora nessuno'
  return worn(g, p).length ? null : 'Nessuna galea da rifare'
}
export function dock(g: Game, p: number, yard: Building) {
  const n = g.basin(yard.x, yard.y)
  for (const b of worn(g, p)) if (g.basin(b.x, b.y, 1) === n) b.dock = true
}

/** Che cosa migliora adesso un signore del computer. */
export function refitNext(g: Game, p: number): [RefitId, Building] | null {
  const me = g.s.players[p], yard = me.refit || (me.refits?.length ?? 0) >= Object.keys(REFITS).length ? undefined : yardOf(g, p)
  if (!yard || me.res.legno < 160 || me.res.oro < 120 || !g.s.boats?.some(b => b.owner === p && b.kind === 'guerra')) return null
  const v = (['scafo', 'balistone', 'pelli', 'mangano', 'remi', 'scale'] as const).find(v => !fitted(g, p, v))
  return v ? [v, yard] : null
}

export function tickYard(g: Game, dt: number) {
  g.s.players.forEach((me, p) => {
    if (!me.refit || me.out || !yardOf(g, p)) return
    if ((me.refit.left -= dt) > 0) return
    const { v } = me.refit
    delete me.refit
    me.refits = [...(me.refits ?? []), v]
    // lo scafo nuovo vale anche per chi è già in mare
    if (v === 'scafo') for (const b of g.s.boats ?? []) if (b.owner === p && b.kind === 'guerra') b.hp += FLEET.hp * (YARD.hull - 1)
    note(g, p, `${REFITS[v].name}: le galee sono pronte`)
  })
}
