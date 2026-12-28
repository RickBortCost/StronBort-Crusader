/** La parola d'ordine: chi la conosce passa davanti alle sentinelle e si fa aprire una porta. Cambiarla la rende inutile. */
import { WORD } from './data'
import { dark, quiet } from './notte'
import type { Building, Game, Unit } from './game'
import { note, realmName } from './world'

const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
/** La parola di quel regno, se `p` la sa ancora. */
export const knows = (g: Pick<Game, 's'>, p: number, to: number) => { const w = g.s.players[p]?.word; return !!w && w.to === to && w.until > g.s.time }
const near = (g: Game, p: number, ids: number[], b: Building) => g.s.units.filter(u => u.owner === p && u.hp > 0 && ids.includes(u.id) && quiet(u.kind) && gap(u, b) < WORD.near)
/** La porta più vicina a cui si può bussare. */
export function door(g: Game, p: number, men: Pick<Unit, 'x' | 'y'>[]): Building | undefined {
  const w = g.s.players[p].word
  if (!w || !men.length || !knows(g, p, w.to)) return
  return g.s.buildings.filter(b => b.kind === 'porta' && b.owner === w.to && (b.ajar ?? 0) <= g.s.time).map(b => ({ b, d: Math.min(...men.map(u => gap(u, b))) })).sort((a, b) => a.d - b.d)[0]?.b
}
export function openError(g: Game, p: number, ids: number[]): string | null {
  const w = g.s.players[p].word
  if (!w || !knows(g, p, w.to)) return 'Non sapete la parola d’ordine'
  if (!g.hostile(p, w.to)) return 'Siete in tregua'
  if (!dark(g)) return 'Di giorno vi riconoscerebbero'
  const men = g.s.units.filter(u => u.owner === p && u.hp > 0 && ids.includes(u.id) && quiet(u.kind)), b = door(g, p, men)
  if (!b || !near(g, p, ids, b).length) return `Avvicinatevi a una porta di ${realmName(g, w.to)}`
  return near(g, p, ids, b).some(u => (u.fought ?? -9) > g.s.time - 5) ? 'Stanno combattendo: nessuno vi crede' : null
}
export function speak(g: Game, p: number, ids: number[]): string | null {
  const err = openError(g, p, ids)
  if (err) return err
  const me = g.s.players[p], to = me.word!.to, b = door(g, p, g.s.units.filter(u => u.owner === p && ids.includes(u.id) && quiet(u.kind)))!
  b.ajar = g.s.time + WORD.open
  delete me.word
  g.stale(); g.rethink()
  note(g, p, `«Chi va là?» La parola è giusta: la porta resta aperta ${WORD.open} secondi`)
  note(g, to, 'Una porta è stata aperta a chi sapeva la parola d’ordine')
  return null
}
export function wordError(g: Game, p: number): string | null {
  const me = g.s.players[p], wait = Math.ceil((me.wordBack ?? 0) - g.s.time)
  if (wait > 0) return `Appena cambiata: ancora ${wait} s`
  return me.res.oro < WORD.cost ? 'Oro insufficiente' : null
}
/** Una parola nuova: quella rubata non vale più. */
export function change(g: Game, p: number): string | null {
  const err = wordError(g, p)
  if (err) return err
  g.s.players[p].res.oro -= WORD.cost
  g.s.players[p].wordBack = g.s.time + WORD.again
  g.s.players.forEach((o, q) => { if (o.word?.to === p) { delete o.word; note(g, q, `${realmName(g, p)} ha cambiato la parola d’ordine: la vostra non vale più`) } })
  note(g, p, 'Parola d’ordine cambiata: le sentinelle la sanno già')
  return null
}
export function tickWords(g: Game) {
  g.s.players.forEach((me, p) => { if (me.word && me.word.until <= g.s.time) { delete me.word; note(g, p, 'La parola d’ordine rubata è ormai vecchia') } })
}
/** Il lato di fuori di una porta, per chi ci va di notte. */
export const threshold = (g: Game, b: Building, from: { x: number; y: number }) => { const n = gap(b, from) || 1; return g.freeNear(Math.round(b.x + (from.x - b.x) / n * 3), Math.round(b.y + (from.y - b.y) / n * 3), new Set()) }
