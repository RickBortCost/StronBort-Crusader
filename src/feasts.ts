/** Vita del castello: banchetti, processioni, tornei e il mercato settimanale. */
import { BKind, BUILDINGS, Cost, RANKS, UNITS } from './data'
import { idx, inside } from './path'
import type { Spot } from './state'
import type { Building, Game } from './game'
import type { Joust } from './joust'
import { mood, note } from './world'
import { renown } from './fame'
import { BASE, ruleOf } from './bylaws'

export type FeastId = 'banchetto' | 'processione' | 'torneo'
export interface Feast { v: FeastId | 'fiera' | 'piazza'; until: number; /** Edificio attorno a cui ci si raduna. */ at: number; /** Lo spiazzo di due caselle per due con il palco o la tavolata. */ spot?: Spot; /** La giostra in corso, se il torneo è giocato. */ joust?: Joust }
/** Uno spiazzo libero lì accanto, dove tutti possano guardare. */
export function clearing(g: Game, b: Building): Spot | undefined {
  const n = BUILDINGS[b.kind].size, free = (x: number, y: number) => inside(x, y) && g.walkCost(idx(x, y)) === 1 && !g.occ.has(idx(x, y))
  for (let r = 1; r < 8; r++) for (let dy = n + r - 1; dy >= -r - 1; dy--) for (let dx = n + r - 1; dx >= -r - 1; dx--) {
    if (dx !== n + r - 1 && dy !== n + r - 1 && dx !== -r - 1 && dy !== -r - 1) continue
    let ok = true
    for (let i = -1; ok && i < 3; i++) for (let j = -1; ok && j < 3; j++) ok = free(b.x + dx + i, b.y + dy + j)
    if (ok) return [b.x + dx, b.y + dy]
  }
}
export const FEASTS: Record<FeastId, { name: string; about: string; at: BKind; cost: Cost; mood: number; /** Quanto dura l'effetto. */ lasts: number }> = {
  banchetto: { name: 'Banchetto', about: 'animo +12', at: 'taverna', cost: { pane: 45, oro: 15 }, mood: 12, lasts: 110 },
  processione: { name: 'Processione', about: 'animo +8, via paura e febbre', at: 'cappella', cost: { oro: 25 }, mood: 8, lasts: 110 },
  torneo: { name: 'Torneo', about: 'animo +6, cinque reclute diventano veterani', at: 'campo', cost: { oro: 45, pane: 15 }, mood: 6, lasts: 90 },
}
/** Durata della festa, attesa per la prossima, ogni quanto il mercato e che cosa rende. */
export const HOLIDAY = { time: 35, again: 150, fair: 240, men: 5 }

export function feastError(g: Game, p: number, v: FeastId): string | null {
  const f = FEASTS[v], me = g.s.players[p]
  if (g.s.over) return 'Partita finita'
  if (!g.owned(p).some(b => b.kind === f.at && (b.active || b.kind === 'campo' || b.kind === 'cappella'))) return `Serve: ${f.at === 'campo' ? 'il campo di Marte' : f.at === 'taverna' ? 'una taverna aperta' : 'una cappella'}`
  if (me.feast) return 'La festa è già in corso'
  if ((me.feastBack ?? 0) > g.s.time) return `Ancora ${Math.ceil(me.feastBack! - g.s.time)} s prima della prossima festa`
  if (me.siege !== undefined && v !== 'processione') return 'Non sotto assedio'
  if (v === 'torneo' && green(g, p).length < 2) return 'Servono almeno due soldati senza gradi'
  return g.canAfford(f.cost, p) ? null : 'Risorse insufficienti'
}
const green = (g: Game, p: number) => g.soldiers(p).filter(u => !UNITS[u.kind].machine && u.kind !== 'signore' && UNITS[u.kind].dmg > 0 && (u.kills ?? 0) < RANKS[0])

export function celebrate(g: Game, p: number, v: FeastId): string | null {
  const err = feastError(g, p, v)
  if (err) return err
  const f = FEASTS[v], me = g.s.players[p]
  g.spend(f.cost, p)
  gather(g, p, v, g.owned(p).find(b => b.kind === f.at)!.id)
  me.feastBack = g.s.time + HOLIDAY.again
  mood(g, p, f.name, f.mood, f.lasts)
  renown(g, p, v)
  if (v === 'processione') {
    for (const u of g.soldiers(p)) delete u.fear
    me.moods = me.moods?.filter(m => m.name !== 'Peste' && m.name !== 'Febbre nel borgo')
  }
  if (v === 'torneo') for (const u of green(g, p).slice(0, HOLIDAY.men)) u.kills = RANKS[0]
  return null
}
export function gather(g: Game, p: number, v: Feast['v'], at: number) {
  const place = g.s.buildings.find(b => b.id === at)
  g.s.players[p].feast = { v, until: g.s.time + HOLIDAY.time, at, spot: place && v !== 'torneo' ? clearing(g, place) : undefined }
  // si lascia quel che si stava facendo
  for (const f of g.s.folk ?? []) if (f.owner === p && f.mode !== 'riparo' && f.mode !== 'fuga') { f.path = []; f.mode = 'giro'; f.rest = Math.min(f.rest, g.random() * 4); delete f.job }
}
export function tickFeasts(g: Game) {
  g.s.players.forEach((me, p) => {
    if (me.out) return
    if (me.feast && (me.feast.until <= g.s.time || !g.s.buildings.some(b => b.id === me.feast!.at))) delete me.feast
    if (!g.s.rules?.world || g.isBot(p) || me.siege !== undefined) return
    if ((me.fair ??= g.s.time + HOLIDAY.fair) > g.s.time || me.feast) return
    me.fair = g.s.time + HOLIDAY.fair
    const market = g.owned(p).find(b => b.kind === 'mercato' && b.active)
    if (!market) return
    gather(g, p, 'fiera', market.id)
    const gold = BASE.fair[ruleOf(me, 'dazio')]
    me.res.oro += gold
    note(g, p, `Giorno di mercato${gold ? `: +${gold} oro` : ': nessun dazio, e il borgo è contento'}`)
  })
}
