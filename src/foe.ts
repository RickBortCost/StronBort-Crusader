/** L'avversario di cui suona il tema: chi ci assedia, o il primo rimasto; per i razziatori, il capo del loro popolo. */
import { LordId, LORDS, MISSIONS, People } from './data'
import type { Game } from './game'

const CHIEF = Object.fromEntries((Object.keys(LORDS) as LordId[]).filter(l => LORDS[l].people).map(l => [LORDS[l].people!, l])) as Record<People, LordId>
export function foeOf(g: Game, me: number): LordId | undefined {
  const s = g.s, left = s.bots?.filter(b => g.hostile(me, b.p) && !s.players[b.p].out) ?? []
  if (left.length) return (left.find(b => b.camp && b.prey === me) ?? left[0]).lord
  const from = s.mission === undefined ? undefined : MISSIONS[s.mission].raiders
  return from && CHIEF[from]
}
