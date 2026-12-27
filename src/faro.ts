/** Il faro: avvista le navi, tira pece accesa sull'acqua, guida i mercanti e allunga il tiro delle torri vicine. */
import { FARO } from './data'
import type { Building, Game } from './game'
import { note } from './world'

const lamps = (g: Game, p: number) => g.s.buildings.filter(b => b.kind === 'faro' && b.owner === p && b.active && !b.fire)
/** Un faro acceso sullo stesso specchio d'acqua. */
export const guided = (g: Game, p: number, n: number) => lamps(g, p).some(b => g.basin(b.x, b.y) === n)
/** La torre ha un faro vicino che le segna le barche. */
export const beacon = (g: Game, t: Building) => lamps(g, t.owner).some(b => Math.hypot(b.x - t.x, b.y - t.y) < FARO.near)

export function tickBeacons(g: Game) {
  g.s.players.forEach((me, p) => {
    const boats = g.s.boats ?? [], all = me.out || (!boats.length && !me.spied) ? [] : lamps(g, p)
    const spied = (me.spied ?? []).filter(id => boats.some(b => b.id === id)), seen = new Set(spied)
    const fresh = all.length ? boats.filter(b => !seen.has(b.id) && g.hostile(p, b.owner) && all.some(l => Math.hypot(l.x - b.x, l.y - b.y) < FARO.sight)) : []
    if (fresh.length) {
      const men = fresh.reduce((n, b) => n + (b.kind === 'sbarco' ? b.men?.length ?? 0 : 0), 0), war = fresh.filter(b => b.kind === 'guerra').length
      note(g, p, `Dal faro: ${men ? `barche con ${men} uomini` : war ? war > 1 ? `${war} galee nemiche` : 'una galea nemica' : fresh.some(b => b.kind === 'brulotto') ? 'un brulotto' : 'una nave mercantile nemica'} in vista`)
      spied.push(...fresh.map(b => b.id))
    }
    if (spied.length) me.spied = spied; else delete me.spied
  })
}
