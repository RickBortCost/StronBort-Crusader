/** Fiere di stagione: a ogni cambio di stagione un mercante di passaggio si ferma in un borgo, con merci che al mercato non si trovano. */
import { FAIR, MAP, RANKS, SEASON_TIME, UNITS, WARES, WareId } from './data'
import type { Building, Game } from './game'
import { boroughs } from './borghi'
import { bless, rival } from './bylaws'
import { clearing, gather } from './feasts'
import { hostContest, visitors } from './gara'
import { rouse } from './ospedale'
import type { Spot } from './state'
import { mood, note } from './world'

export interface Bazaar { /** La taverna, la cappella o il mercato del borgo. */ at: number; spot: Spot; season: number; until: number; sold: WareId[]; /** La gara di questa fiera è già stata fatta. */ played?: boolean }
export const seasonOf = (g: Pick<Game, 's'>) => g.s.sky === 'inverno' ? 3 : Math.floor(g.s.time / SEASON_TIME) % 4
export const fairName = (season: number) => ['Fiera di primavera', 'Fiera d’estate', 'Fiera d’autunno', 'Fiera d’inverno'][season]
export const stock = (z: Bazaar) => (Object.keys(WARES) as WareId[]).filter(k => WARES[k].season === z.season)
const WHERE: Partial<Record<Building['kind'], string>> = { taverna: 'della taverna', cappella: 'del campanile', mercato: 'dei mercanti' }

export function wareError(g: Game, p: number, v: WareId): string | null {
  const z = g.s.players[p].bazaar, w = WARES[v]
  if (!w || !z || w.season !== z.season) return 'Il mercante non c’è'
  if (z.sold.includes(v)) return 'Già comprato'
  if (v === 'falcone' && rival(g, p) === undefined) return 'Nessun nemico da spiare'
  return g.s.players[p].res.oro < w.oro ? 'Oro insufficiente' : null
}
export function buyWare(g: Game, p: number, v: WareId): string | null {
  const err = wareError(g, p, v), me = g.s.players[p], z = me.bazaar
  if (err || !z) return err
  me.res.oro -= WARES[v].oro
  z.sold.push(v)
  if (v === 'sementi' || v === 'damasco' || v === 'pellicce') bless(g, p, v, FAIR.lasts)
  else if (v === 'spezie') mood(g, p, 'Spezie d’Oriente', FAIR.cheer, FAIR.lasts)
  else if (v === 'reliquia') { bless(g, p, 'veglia', FAIR.lasts); mood(g, p, 'Reliquia', 6, FAIR.lasts); for (const u of g.soldiers(p)) delete u.fear }
  else if (v === 'falcone') me.news = { to: rival(g, p)!, until: g.s.time + FAIR.lasts }
  else if (v === 'teriaca') { for (const u of g.soldiers(p)) if (!UNITS[u.kind].machine) u.hp = Math.min(UNITS[u.kind].hp, u.hp + UNITS[u.kind].hp * FAIR.cure); rouse(g, p) }
  else {
    const at = g.freeNear(z.spot[0], z.spot[1] + 2, new Set(g.s.units.map(u => u.tile))), u = g.spawn('cavaliere', at % MAP, (at / MAP) | 0, p)
    u.hired = true; u.kills = RANKS[0]
  }
  return null
}
export function tickFairs(g: Game) {
  if (!g.s.rules?.world || g.s.training || g.s.quick) return
  const turn = Math.floor(g.s.time / SEASON_TIME), into = g.s.time % SEASON_TIME
  g.s.players.forEach((me, p) => {
    if (me.bazaar && (me.out || me.bazaar.until <= g.s.time || !g.s.buildings.some(b => b.id === me.bazaar!.at))) delete me.bazaar
    if (me.out) return
    const bot = g.isBot(p)
    if (me.bazaar) {
      if (bot) for (const v of stock(me.bazaar)) if (me.res.oro > WARES[v].oro + 120 && !wareError(g, p, v)) buyWare(g, p, v)
      return
    }
    // la prima stagione non viene nessuno: i borghi devono ancora nascere
    if (!turn || (me.fairTurn ?? 0) >= turn || into < FAIR.after || into > SEASON_TIME - FAIR.time || me.siege !== undefined) return
    const all = boroughs(g, p).map(o => o.hub).filter(b => (me.boroughs ?? []).includes(b.id)), hub = all[turn % (all.length || 1)], spot = hub && clearing(g, hub)
    if (!hub || !spot) return
    me.fairTurn = turn
    me.bazaar = { at: hub.id, spot, season: seasonOf(g), until: g.s.time + FAIR.time, sold: [] }
    if (bot && g.random() < .7) hostContest(g, p)
    if (!me.feast) { gather(g, p, 'fiera', hub.id); me.feast!.spot = spot }
    note(g, p, `${fairName(me.bazaar.season)} nel borgo ${WHERE[hub.kind] ?? ''}: ${stock(me.bazaar).map(v => WARES[v].name.toLowerCase()).join(' e ')}${!bot && visitors(g, p, 'arco').length ? '. Per la gara arriva anche il campione di un vostro vicino' : ''}`)
  })
}
