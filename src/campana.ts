/** La campana a martello: la gente lascia il lavoro e si chiude nella rocca, da dove tira sassi, finché il nemico non se ne va. */
import { BELL, UNITS } from './data'
import type { Building, Game } from './game'
import { SHOT_TIME } from './state'
import { note } from './world'

const keepOf = (g: Game, p: number) => g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
/** Un nemico a ridosso di quel che è nostro. */
export function menaced(g: Game, p: number) {
  const foes = g.s.units.filter(u => u.hp > 0 && !u.under && u.kind !== 'carovana' && g.hostile(p, u.owner) && !g.hidden(u, p))
  return foes.length > 0 && g.s.buildings.some(b => b.owner === p && b.kind !== 'fossato' && b.kind !== 'campo' && foes.some(u => Math.abs(u.x - b.x) < BELL.near && Math.abs(u.y - b.y) < BELL.near))
}
/** Quanti sono al sicuro dentro la rocca. */
export const sheltered = (g: Game, p: number) => (g.s.folk ?? []).filter(f => f.owner === p && f.keep && f.mode === 'riparo').length

export function toll(g: Game, p: number, on: boolean): string | null {
  const me = g.s.players[p]
  if (me.out || !keepOf(g, p)) return 'Serve la rocca'
  delete me.lull
  if (on) me.bell ??= g.s.time; else delete me.bell
  return null
}
/** La campana suona da sola quando il nemico si avvicina. */
export function tollSelf(g: Game, p: number, on: boolean): string | null {
  if (on) g.s.players[p].toll = true; else delete g.s.players[p].toll
  return null
}

function stones(g: Game, p: number, keep: Building, dt: number) {
  const n = sheltered(g, p), x = keep.x + 1, y = keep.y + 1
  if (!n) return
  const near = g.s.units.filter(u => u.hp > 0 && !u.under && g.hostile(p, u.owner) && Math.hypot(u.x - x, u.y - y) < BELL.range).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, 3)
  for (const u of near) {
    u.hp -= Math.min(BELL.most, n * BELL.stone) * dt / near.length * (UNITS[u.kind].machine ? .3 : 1)
    if (g.random() < .5) g.shots.push({ x1: x, y1: y, x2: u.x, y2: u.y, t: SHOT_TIME, max: SHOT_TIME, kind: 'fromboliere' })
  }
}

export function tickBell(g: Game, dt: number) {
  g.s.players.forEach((me, p) => {
    if (me.out || (me.bell === undefined && !me.toll && !g.isBot(p))) return
    const keep = keepOf(g, p)
    if (!keep) return
    if (me.bell === undefined) {
      if (g.beat % 2 || g.s.training) return
      if (g.isBot(p)) {
        // un signore la suona quando in casa non ha abbastanza uomini
        const foes = g.s.units.filter(u => g.hostile(p, u.owner) && Math.hypot(u.x - keep.x, u.y - keep.y) < BELL.near).length
        if (foes >= BELL.bots && foes > 1.6 * g.soldiers(p).filter(u => Math.hypot(u.x - keep.x, u.y - keep.y) < BELL.near * 1.5).length) toll(g, p, true)
      } else if (menaced(g, p)) { toll(g, p, true); note(g, p, 'Suona la campana: tutti nella rocca') }
      return
    }
    stones(g, p, keep, dt)
    if (g.beat % 2) return
    if (menaced(g, p)) { delete me.lull; return }
    if (g.s.time - (me.lull ??= g.s.time) < BELL.calm) return
    toll(g, p, false)
    note(g, p, 'Pericolo passato: si torna al lavoro')
  })
}
