/** Il duello: due signori davanti alle mura, e gli eserciti a guardare. */
import { renown } from './fame'
import { LordId, MAP, UNITS } from './data'
import type { Bot, Game, Unit } from './game'
import { idx } from './path'
import { keepOf, mood, note, offer, realmName } from './world'

export interface Duel { a: number; b: number; x: number; y: number; /** 0: si raggiungono, 1: si battono, 2: è finita. */ step: 0 | 1 | 2; until: number; won?: number }
export const DUEL = { /** Quanto vicini devono essere signore e mura (o signore) dell'altro. */ near: 30, walk: 50, fight: 90, rest: 7, again: 240, beaten: .25, fear: 35, prize: 60, shame: -12, pride: 10 }
/** Quanto volentieri un signore scende in campo. */
export const DARING: Record<LordId, number> = { fango: .3, ferro: .85, corvo: .4, visir: .45, cenere: .15, volpe: .12, pascia: .6, jarl: 1, khan: .75 }

const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
export const lordOf = (g: Game, p: number) => g.s.units.find(u => u.owner === p && u.kind === 'signore' && u.hp > 0)
/** Sta combattendo un duello, o ne esce. */
export const duelling = (g: Game, u: Unit) => { const d = g.s.duel; return !!d && u.kind === 'signore' && (u.owner === d.a || u.owner === d.b) }
/** Nessuno s'intromette: `u` può colpire `o`? */
export function mayStrike(g: Game, u: Unit, o: Unit) {
  if (!g.s.duel) return true
  const a = duelling(g, u), b = duelling(g, o)
  return a || b ? a && b && g.s.duel.step === 1 : true
}

export function duelError(g: Game, p: number, to: number): string | null {
  const s = g.s, me = s.players[p], you = s.players[to]
  if (!s.rules?.war) return 'Qui non ci si sfida'
  if (!you || you.out || !g.hostile(p, to)) return 'Nessuno da sfidare'
  if (s.duel) return 'Un duello è già in corso'
  const mine = lordOf(g, p), theirs = lordOf(g, to), keep = keepOf(g, to)
  if (!mine) return 'Il vostro signore non è in campo'
  if (!theirs || !keep) return 'Il loro signore non è in campo'
  if ((me.duelBack ?? 0) > s.time) return `Vi siete appena sfidati: ancora ${Math.ceil(me.duelBack! - s.time)} s`
  if (Math.min(far(mine, theirs), far(mine, keep)) > DUEL.near) return 'Portate il vostro signore davanti alle loro mura'
  return mine.hp < UNITS.signore.hp * .5 ? 'Il vostro signore è ferito' : null
}
export function challenge(g: Game, p: number, to: number): string | null {
  const err = duelError(g, p, to)
  if (err) return err
  g.s.players[p].duelBack = g.s.time + DUEL.again
  const bot = g.s.bots?.find(b => b.p === to)
  if (!bot) { offer(g, { from: p, to, kind: 'duello', oro: 0 }); return null }
  const hale = Math.min(1, lordOf(g, to)!.hp / lordOf(g, p)!.hp)
  if (g.random() < DARING[bot.lord] * hale) { g.say(bot, 'sfida'); begin(g, p, to); return null }
  g.say(bot, 'rifiuto')
  refused(g, to, p)
  return null
}
/** Chi si nasconde ci rimette la faccia. */
export function refused(g: Game, who: number, by: number) {
  mood(g, who, 'Sfida rifiutata', -6, 90)
  renown(g, who, 'rifiuto')
  mood(g, by, 'Hanno avuto paura', 5, 90)
  note(g, by, `${realmName(g, who)} non scende in campo: i suoi mormorano`)
}
export function begin(g: Game, a: number, b: number) {
  const A = lordOf(g, a), B = lordOf(g, b)
  if (!A || !B) return
  // ci si batte dalla parte di chi ha sfidato, fuori dal tiro delle mura
  const len = far(A, B) || 1, k = Math.min(3, len / 2) / len
  const spot = g.freeNear(Math.round(A.x + (B.x - A.x) * k), Math.round(A.y + (B.y - A.y) * k), new Set())
  g.s.duel = { a, b, x: spot % MAP, y: Math.floor(spot / MAP), step: 0, until: g.s.time + DUEL.walk }
  for (const p of [a, b]) { g.s.players[p].duelBack = g.s.time + DUEL.again; note(g, p, 'I signori scendono in campo: nessuno s’intrometta') }
}
/** Dove deve andare il duellante, o null se è già di fronte all'altro. */
export function station(g: Game, u: Unit): number | null {
  const d = g.s.duel!, other = lordOf(g, u.owner === d.a ? d.b : d.a)
  if (other && far(u, other) < 1.6) return null
  return u.owner === d.a ? idx(d.x, d.y) : other && far(other, { x: d.x, y: d.y }) < 1 ? other.tile : g.freeNear(d.x, d.y, new Set([idx(d.x, d.y)]))
}
export function tickDuel(g: Game) {
  const s = g.s, d = s.duel
  if (!d) return
  const A = lordOf(g, d.a), B = lordOf(g, d.b)
  const over = () => { delete s.duel; for (const u of [A, B]) if (u) { u.goal = null; u.post = u.tile } }
  if (!A || !B || !g.hostile(d.a, d.b) || (d.step !== 1 && s.time >= d.until)) {
    if (d.step === 0 && A && B) for (const p of [d.a, d.b]) note(g, p, 'I signori non si sono trovati: il duello è rimandato')
    return over()
  }
  if (d.step === 0 && far(A, B) < 1.6) { d.step = 1; d.until = s.time + DUEL.fight }
  if (d.step !== 1) return
  const low = UNITS.signore.hp * DUEL.beaten, loser = A.hp <= low || B.hp <= low || s.time >= d.until ? A.hp <= B.hp ? A : B : null
  if (!loser) return
  const winner = loser === A ? B : A, lost = loser.owner, won = winner.owner
  loser.hp = Math.max(loser.hp, low * .8)
  winner.kills = (winner.kills ?? 0) + 1
  for (const p of [lost, won]) renown(g, p, 'duello')
  d.step = 2; d.won = won; d.until = s.time + DUEL.rest
  mood(g, lost, 'Duello perso', DUEL.shame, 120)
  mood(g, won, 'Duello vinto', DUEL.pride, 120)
  for (const u of g.soldiers(lost)) if (!UNITS[u.kind].machine && u !== loser) u.fear = Math.min(95, (u.fear ?? 0) + DUEL.fear)
  for (const u of g.soldiers(won)) delete u.fear
  const pay = Math.min(DUEL.prize, Math.floor(s.players[lost].res.oro))
  s.players[lost].res.oro -= pay; s.players[won].res.oro += pay
  const keep = keepOf(g, lost)
  if (keep) loser.goal = loser.post = g.freeNear(keep.x + 1, keep.y + 4, new Set())
  note(g, won, `Duello vinto! Riscatto: ${pay} monete`)
  note(g, lost, 'Il vostro signore ha perso il duello: l’animo vacilla')
  const bot = s.bots?.find(b => b.p === lost) ?? s.bots?.find(b => b.p === won)
  if (bot) g.say(bot, bot.p === won ? 'vinto' : 'perso')
}
/** Un signore ardito, con l'altro sotto le mura, fa la prima mossa. */
export function dare(g: Game, bot: Bot) {
  if (g.training() || DARING[bot.lord] < .6 || g.random() > .12) return
  const to = g.s.players.findIndex((_, p) => !g.isBot(p) && !duelError(g, bot.p, p))
  const mine = lordOf(g, bot.p), theirs = to < 0 ? undefined : lordOf(g, to)
  if (!mine || !theirs || mine.hp < theirs.hp * .8 || g.s.offers?.some(o => o.from === bot.p)) return
  g.s.players[bot.p].duelBack = g.s.time + DUEL.again
  offer(g, { from: bot.p, to, kind: 'duello', oro: 0 })
  g.say(bot, 'sfida')
}
