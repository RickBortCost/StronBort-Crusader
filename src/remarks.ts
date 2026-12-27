/** I signori guardano come si gioca, e lo dicono: ogni osservazione una volta sola per partita. */
import { LORDS, UNITS } from './data'
import type { Mood } from './boasts'
import type { Bot, Game } from './game'
import { FAME, fameOf } from './fame'
import { keepOf } from './world'

const STONE = ['muro', 'porta', 'torre']
/** Un lato intero senza mura, mentre gli altri le hanno. */
export function bareSide(g: Game, p: number) {
  const keep = keepOf(g, p)
  if (!keep) return false
  const sides = [0, 0, 0, 0]
  for (const b of g.owned(p)) if (STONE.includes(b.kind)) { const dx = b.x - keep.x - 1, dy = b.y - keep.y - 1; sides[Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 0 : 1 : dy > 0 ? 2 : 3]++ }
  return sides.some(n => n === 0) && sides.filter(n => n >= 4).length >= 2
}
/** Che cosa c'è da dire a quel giocatore, adesso. */
export function remark(g: Game, p: number): Mood | null {
  const me = g.s.players[p], men = g.soldiers(p).filter(u => !UNITS[u.kind].machine && u.kind !== 'signore').length
  if (me.res.pane <= 0 && me.pop > 12) return 'fame'
  if (g.s.time > 300 && bareSide(g, p)) return 'nudo'
  if (me.res.oro > 900 && men < 15) return 'forziere'
  if (fameOf(g, p) >= FAME.kind) return 'giusto'
  if (fameOf(g, p) <= FAME.crude - 10) return 'crudele'
  return null
}
export function tickRemarks(g: Game, bot: Bot) {
  if (g.training() || (g.s.hushed ?? 0) > g.s.time || g.s.time < 120) return
  const p = g.s.players.findIndex((o, q) => !o.out && !g.isBot(q) && g.hostile(bot.p, q))
  const what = p < 0 ? null : remark(g, p)
  if (!what || g.s.bots!.some(b => b.told?.[what] !== undefined) || !LORDS[bot.lord]) return
  g.s.hushed = g.s.time + 45
  g.say(bot, what)
}
