/** Alleanze fra regni: patti che durano, tributi a rate, e l'assedio fatto insieme alla stessa rocca. */
import { LEAGUE, PACT } from './data'
import type { Bot, Game } from './game'
import { fameOf, FAME } from './fame'
import { keepOf, agree, might, note, offer, realmName, truce } from './world'
import { resent } from './tactics'

const alive = (g: Game) => g.s.players.map((_, p) => p).filter(p => !g.s.players[p].out && keepOf(g, p))
/** Chi combatte dalla stessa parte. */
export const allies = (g: Game, p: number) => alive(g).filter(q => q !== p && !g.foes(p, q))
export const foesOf = (g: Game, p: number) => alive(g).filter(q => g.hostile(p, q))
/** Gli alleati di pari grado: i vassalli non contano. */
const sworn = (g: Game, p: number) => allies(g, p).filter(q => !g.s.vassals?.some(v => v.p === q))
/** In quanti si può stare dalla stessa parte: mai più della metà dei regni. */
const room = (g: Game) => Math.max(1, Math.floor(g.s.players.length / 2) - 1)
const strongest = (g: Game, not: number[]) => alive(g).filter(q => !not.includes(q)).sort((a, b) => might(g, b) - might(g, a))[0]

/** Perché quel signore non si allea; null se accetta. */
export function allyError(g: Game, p: number, to: number): string | null {
  const s = g.s, bot = s.bots?.find(b => b.p === to), me = s.players[p]
  if (!bot || s.training || (s.bots?.length ?? 0) < 2 || s.quick || s.other !== undefined) return 'Nessuno con cui allearsi'
  if (s.vassals?.some(v => v.p === to)) return 'Vi ha già giurato fedeltà'
  if (s.sides?.[to]?.team === g.team(p)) return me.res.oro < LEAGUE.renew ? 'Oro insufficiente' : null
  if (!g.foes(p, to)) return 'Siete già dalla stessa parte'
  if (s.players[to].grudge?.includes(p)) return 'Non si fida più di voi'
  if (sworn(g, p).length >= room(g)) return 'Più alleati di così non si può'
  if (!alive(g).some(q => q !== p && q !== to && g.foes(p, q))) return 'Non resterebbe nessuno da combattere'
  if (me.res.oro < LEAGUE.gift) return 'Oro insufficiente'
  const big = strongest(g, [p, to])
  // ci si allea con chi è già in tregua, con chi ha buona fama, o contro chi fa paura a tutti e due
  if (!truce(g, p, to) && fameOf(g, p) < FAME.most / 2 && !(big !== undefined && might(g, big) > Math.max(5, might(g, to)) * LEAGUE.fear)) return 'Serve prima una tregua, o un nemico che faccia paura a entrambi'
  return null
}
/** `to` passa dalla parte di `p` per un po'. */
export function join(g: Game, p: number, to: number, time = LEAGUE.time) {
  const s = g.s, bot = s.bots?.find(b => b.p === to)
  s.sides = { ...s.sides, [to]: { team: g.team(p), until: s.time + time } }
  s.pacts = s.pacts?.filter(t => !((t.a === p && t.b === to) || (t.a === to && t.b === p)))
  s.dues = s.dues?.filter(d => !((d.from === p && d.to === to) || (d.from === to && d.to === p)))
  s.offers = s.offers?.filter(o => !(o.from === to && o.to === p))
  // chi marciava contro il nuovo amico torna indietro
  agree(g, p, to, 0)
  s.pacts = s.pacts?.filter(t => t.until > s.time)
  if (bot) { delete bot.camp; delete bot.prey }
  for (const b of s.bonds ?? []) if ((b.a === to || b.b === to) && b.state === 'lega') { delete b.state; delete b.until }
}
export function bind(g: Game, p: number, to: number): string | null {
  const err = allyError(g, p, to), s = g.s
  if (err) return err
  const renew = s.sides?.[to]?.team === g.team(p), pay = renew ? LEAGUE.renew : LEAGUE.gift, bot = s.bots!.find(b => b.p === to)!
  s.players[p].res.oro -= pay; s.players[to].res.oro += pay
  if (renew) { s.sides![to].until = Math.max(s.time, s.sides![to].until) + LEAGUE.time / 2; g.speak(bot, 'Il patto regge. Finché regge l’oro.') } else {
    join(g, p, to)
    g.speak(bot, `Le mie insegne accanto alle vostre. Ditemi quale rocca, e quando.`)
  }
  return null
}

const pay = (g: Game, from: number, to: number) => { g.s.dues = [...(g.s.dues ?? []).filter(d => !(d.from === from && d.to === to) && !(d.from === to && d.to === from)), { from, to, oro: LEAGUE.due, next: g.s.time + LEAGUE.every, until: g.s.time + LEAGUE.years }] }
/** Pretendere un tributo a rate: chi è molto più debole paga, e intanto c'è tregua. */
export function homageError(g: Game, p: number, to: number): string | null {
  const s = g.s, bot = s.bots?.find(b => b.p === to)
  if (!bot || s.training) return 'Si pretende solo dai signori'
  if (s.dues?.some(d => d.from === to && d.to === p)) return 'Vi paga già'
  return (s.players[p].talk ?? 0) > s.time ? 'Aspettate la risposta dei messi' : null
}
export function homage(g: Game, p: number, to: number): string | null {
  const err = homageError(g, p, to), s = g.s
  if (err) return err
  const bot = s.bots!.find(b => b.p === to)!
  s.players[p].talk = s.time + 45
  if (might(g, p) < might(g, to) * PACT.fear * Math.max(.6, 1 + fameOf(g, p) / FAME.tribute) + 5) { g.speak(bot, 'Un tributo a rate? Mandate qualcuno a contarlo. Non tornerà.'); return null }
  agree(g, p, to, LEAGUE.years)
  pay(g, to, p)
  g.speak(bot, 'Venti monete a ogni luna, e i vostri restano di là dal fossato.')
  return null
}
/** Pagare la protezione: tregua finché si paga. */
export function shieldError(g: Game, p: number, to: number): string | null {
  const s = g.s
  if (!s.bots?.some(b => b.p === to) || s.training) return 'Si paga solo ai signori'
  if (s.dues?.some(d => d.from === p && d.to === to)) return 'Pagate già'
  if (s.players[to].grudge?.includes(p)) return 'Non si fida più di voi'
  return s.players[p].res.oro < LEAGUE.due ? 'Oro insufficiente' : null
}
export function shield(g: Game, p: number, to: number): string | null {
  const err = shieldError(g, p, to), s = g.s
  if (err) return err
  s.players[p].res.oro -= LEAGUE.due; s.players[to].res.oro += LEAGUE.due
  agree(g, p, to, LEAGUE.years)
  pay(g, p, to)
  g.speak(s.bots!.find(b => b.p === to)!, 'Puntuali, e nessuno si farà male. Una rata mancata, e riparliamo con le scale.')
  return null
}

/** `only`: fra i signori non sempre vengono tutti. Chiama gli alleati attorno alla stessa rocca, ognuno dal suo lato, tutti alla stessa ora. */
export function summonError(g: Game, p: number, on: number): string | null {
  const s = g.s
  if (!s.players[on] || s.players[on].out || !g.hostile(p, on)) return 'Nessuna rocca da assediare'
  if (!allies(g, p).length) return 'Serve un alleato'
  return s.joint && s.joint.team === g.team(p) && s.joint.on === on && s.joint.until > s.time ? 'L’assedio è già deciso' : null
}
export function summon(g: Game, p: number, on: number, only?: number[]): string | null {
  const err = summonError(g, p, on), s = g.s
  if (err) return err
  const mates = only ?? allies(g, p), bot = s.bots?.find(b => b.p === p) ?? s.bots?.find(b => mates.includes(b.p))
  s.joint = { on, by: p, who: [p, ...mates], team: g.team(p), at: s.time + LEAGUE.joint, until: s.time + LEAGUE.joint + LEAGUE.hold }
  if (bot) g.speak(bot, g.isBot(p) ? `Tutti a ${realmName(g, on)}, ognuno dal suo lato.` : `A ${realmName(g, on)}, allora. Noi apriamo il nostro lato: voi pensate al vostro.`)
  for (const q of [on, ...mates]) if (!g.isBot(q)) note(g, q, q === on ? 'I vostri nemici si accordano: marciano insieme contro di voi' : `Assedio congiunto: ${realmName(g, on)}`)
  for (const b of s.bots ?? []) if (called(g, b) === on) { if (b.camp && b.prey !== on) delete b.camp; b.attack = Math.min(b.attack, LEAGUE.joint * .8) }
  return null
}
/** Contro chi è chiamato questo signore, se c'è un assedio congiunto. */
export const called = (g: Game, bot: Bot) => { const j = g.s.joint; return j && j.until > g.s.time && j.team === g.team(bot.p) && j.who.includes(bot.p) && !g.s.players[j.on].out && g.hostile(bot.p, j.on) ? j.on : undefined }

/** Rate, patti che scadono, e chi in guerra cerca aiuto dal giocatore. */
export function tickLeague(g: Game) {
  const s = g.s
  if (s.joint && (s.joint.until <= s.time || s.players[s.joint.on].out)) delete s.joint
  if (!s.dues?.length) return
  for (const d of [...s.dues]) {
    const from = s.players[d.from], to = s.players[d.to], pact = truce(g, d.from, d.to)
    const drop = () => { s.dues = s.dues!.filter(x => x !== d) }
    if (!pact || from.out || to.out || d.until <= s.time) { drop(); continue }
    if (d.next > s.time) continue
    if (from.res.oro < d.oro) {
      drop()
      s.pacts = s.pacts!.filter(t => t !== pact)
      for (const p of [d.from, d.to]) note(g, p, `${p === d.from ? 'Il vostro tributo' : `Il tributo di ${realmName(g, d.from)}`} non è arrivato: la tregua è rotta`)
      if (g.isBot(d.to)) resent(g, d.to, d.from)
      continue
    }
    from.res.oro -= d.oro; to.res.oro += d.oro
    d.next += LEAGUE.every
  }
}
/** Chi sta perdendo la guerra contro un suo pari offre un'alleanza al giocatore. */
export function plead(g: Game, bot: Bot, rival: number) {
  const s = g.s
  if (might(g, rival) < might(g, bot.p) * 1.15 || (s.players[bot.p].talk ?? 0) > s.time || s.players[bot.p].res.oro < LEAGUE.offer) return
  const to = alive(g).find(p => !g.isBot(p) && g.foes(p, bot.p) && g.hostile(p, rival) && sworn(g, p).length < room(g))
  if (to === undefined || s.players[bot.p].grudge?.includes(to) || s.offers?.some(o => o.from === bot.p)) return
  s.players[bot.p].talk = s.time + 150
  offer(g, { from: bot.p, to, kind: 'lega', oro: LEAGUE.offer })
  g.speak(bot, `${realmName(g, rival)} oggi brucia i miei campi, domani i vostri. Uniamo le insegne.`)
}
