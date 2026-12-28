/** Il faro: avvista le navi, tira pece accesa sull'acqua, guida i mercanti, allunga il tiro delle torri vicine e passa i segnali di fuoco agli altri fari. */
import { FARO } from './data'
import type { Boat, Building, Game } from './game'
import { allies } from './leghe'
import { idx } from './path'
import { note, realmName } from './world'

const lamps = (g: Game, p: number) => g.s.buildings.filter(b => b.kind === 'faro' && b.owner === p && b.active && !b.fire)
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
/** Un faro acceso sullo stesso specchio d'acqua. */
export const guided = (g: Game, p: number, n: number) => lamps(g, p).some(b => g.basin(b.x, b.y) === n)
/** La torre ha un faro vicino che le segna le barche. */
export const beacon = (g: Game, t: Building) => lamps(g, t.owner).some(b => gap(b, t) < FARO.near)

/** I fari che si vedono l'un l'altro, propri e degli alleati, dal primo in poi. */
export function chainOf(g: Game, from: Building): Building[] {
  const all = [from.owner, ...allies(g, from.owner)].flatMap(p => lamps(g, p)), out = [from]
  for (let n = 0; n < out.length; n++) for (const o of all) if (!out.some(k => k.id === o.id) && gap(o, out[n]) < FARO.relay) out.push(o)
  return out
}
/** Di faro in faro: chi li tiene sa delle navi, e le galee libere vanno incontro. */
function relay(g: Game, from: Building, ships: Boat[]) {
  const chain = chainOf(g, from), told = new Set([from.owner]), n = g.basin(ships[0].x, ships[0].y, 1)
  chain.forEach((b, i) => { b.signal = [g.s.time + i * 1.5, g.s.time + i * 1.5 + FARO.flare] })
  for (const { owner: p } of chain) if (!told.has(p)) {
    told.add(p)
    const me = g.s.players[p]
    me.spied = [...new Set([...me.spied ?? [], ...ships.map(b => b.id)])]
    note(g, p, `Segnali di fuoco dai fari di ${realmName(g, from.owner)}: navi nemiche in arrivo`)
  }
  for (const b of g.s.boats ?? []) if (b.kind === 'guerra' && told.has(b.owner) && b.post === undefined && !b.dock && b.grip === undefined && g.basin(b.x, b.y, 1) === n) b.rush = g.s.time + FARO.rush
}
/** Le galee chiamate inseguono la nave avvistata più vicina, poi tornano a casa. */
function answer(g: Game) {
  for (const b of g.s.boats ?? []) if (b.rush !== undefined) {
    const spied = new Set(g.s.players[b.owner].spied), prey = b.rush > g.s.time && !b.dock ? g.s.boats!.filter(o => spied.has(o.id) && o.hp > 0 && g.hostile(b.owner, o.owner)).sort((o, k) => gap(o, b) - gap(k, b))[0] : undefined
    if (prey) b.post = idx(Math.round(prey.x), Math.round(prey.y)); else { delete b.rush; delete b.post }
  }
}

export function tickBeacons(g: Game) {
  for (const b of g.s.buildings) if (b.signal && b.signal[1] < g.s.time) delete b.signal
  g.s.players.forEach((me, p) => {
    const boats = g.s.boats ?? [], all = me.out || (!boats.length && !me.spied) ? [] : lamps(g, p)
    const spied = (me.spied ?? []).filter(id => boats.some(b => b.id === id)), seen = new Set(spied)
    const sees = (b: Boat) => all.find(l => gap(l, b) < FARO.sight), fresh = all.length ? boats.filter(b => !seen.has(b.id) && g.hostile(p, b.owner) && sees(b)) : []
    if (fresh.length) {
      const men = fresh.reduce((n, b) => n + (b.kind === 'sbarco' ? b.men?.length ?? 0 : 0), 0), war = fresh.filter(b => b.kind === 'guerra').length
      note(g, p, `Dal faro: ${men ? `barche con ${men} uomini` : war ? war > 1 ? `${war} galee nemiche` : 'una galea nemica' : fresh.some(b => b.kind === 'brulotto') ? 'un brulotto' : 'una nave mercantile nemica'} in vista`)
      spied.push(...fresh.map(b => b.id))
    }
    if (spied.length) me.spied = spied; else delete me.spied
    if (fresh.length) relay(g, sees(fresh[0])!, fresh)
  })
  answer(g)
}
