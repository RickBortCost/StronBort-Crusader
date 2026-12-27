/** Vassalli: il signore battuto può giurare fedeltà. Tiene la rocca, governa da sé, paga la decima e manda uomini; se lo si tratta male, si ribella. */
import { BUILDINGS, LEAGUE, UNITS, VASSAL } from './data'
import type { Game } from './game'
import { fameOf, renown } from './fame'
import { join } from './leghe'
import { agree, might, note, offer, realmName } from './world'

export interface Vassal { p: number; liege: number; /** Da 0 a 100. */ faith: number; /** Decima: 0 niente, 1 giusta, 2 pesante. */ tithe: number; next: number; /** Quando si può richiamare la leva, e donare di nuovo. */ levy?: number; gift?: number }
export type VassalAct = 'decima' | 'leva' | 'dono' | 'libera'
export const TITHES = ['Nessuna', 'Giusta', 'Pesante']
const keepOf = (g: Game, p: number) => g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
export const vassalOf = (g: Game, p: number) => g.s.vassals?.find(v => v.p === p)
export const vassals = (g: Game, liege: number) => g.s.vassals?.filter(v => v.liege === liege) ?? []

/** Perché quel signore non giura; null se è pronto a farlo. */
export function oathError(g: Game, p: number, to: number): string | null {
  const s = g.s, keep = keepOf(g, to)
  if (!s.bots?.some(b => b.p === to) || !keep || s.training || s.quick || s.other !== undefined) return 'Giurano solo i signori'
  if (vassalOf(g, to)) return 'Ha già giurato'
  if (!g.foes(p, to)) return 'È già dalla vostra parte'
  if (s.players[to].grudge?.includes(p)) return 'Non si fida più di voi'
  const low = keep.hp < BUILDINGS.rocca.hp * VASSAL.hp, shut = s.players[to].siege !== undefined && might(g, p) > might(g, to) * VASSAL.fear
  // dopo mezz'ora di guerra non serve più la fame: basta contare gli uomini
  const spent = g.worn() === 1 && might(g, p) > Math.max(6, might(g, to) * VASSAL.tired)
  return low || shut || spent ? null : 'Giura solo chi è alle strette: rocca in pezzi, o accerchiato e senza uomini'
}
export function swear(g: Game, p: number, to: number): string | null {
  const err = oathError(g, p, to), s = g.s
  if (err) return err
  const keep = keepOf(g, to)!, bot = s.bots!.find(b => b.p === to)!
  join(g, p, to, VASSAL.ever)
  s.vassals = [...(s.vassals ?? []), { p: to, liege: p, faith: Math.max(30, Math.min(80, VASSAL.faith + Math.round(fameOf(g, p) / 5))), tithe: 1, next: s.time + VASSAL.every }]
  keep.hp = Math.max(keep.hp, BUILDINGS.rocca.hp * VASSAL.mend)
  delete keep.fire
  s.offers = s.offers?.filter(o => o.from !== to)
  // si posano le armi: chi gli marciava addosso si ferma
  for (const u of s.units) if (u.goal !== null && ((u.owner === p && g.occ.get(u.goal)?.owner === to) || (u.owner === to && g.occ.get(u.goal)?.owner === p))) u.goal = null
  renown(g, p, 'resa')
  g.speak(bot, VOWS[bot.lord] ?? 'Mi inginocchio. Una volta sola.')
  note(g, p, `${realmName(g, to)} vi giura fedeltà`)
  // se non resta nessun altro, la guerra è finita
  const left = new Set(s.buildings.filter(o => o.kind === 'rocca').map(o => g.team(o.owner)))
  if (left.size <= 1) { s.over = 'vittoria'; s.winner = [...left][0] }
  return null
}
const VOWS: Partial<Record<string, string>> = {
  fango: 'In ginocchio nel fango ci sono nato. Mi alzerò quando lo direte voi.', ferro: 'La spada è vostra. Il braccio, vedremo se lo meritate.', corvo: 'Anche il corvo mangia dalla mano di chi vince.', visir: 'Il saggio piega il capo e conserva il collo. Sono vostro servitore.',
  cenere: 'Ho giurato una volta soltanto, e davanti a Dio. Questa è la seconda.', volpe: 'Giuro, giuro. Non mi guardate così: questa volta è vero.', pascia: 'Governerò in nome vostro. I registri saranno in ordine, vedrete.', jarl: 'Un anello, un corno di birra, e sono dei vostri. Così si fa da noi.', khan: 'L’erba si piega sotto il cavallo più forte. Le mie tende seguono le vostre.',
}

export function vassalError(g: Game, p: number, to: number, v: VassalAct): string | null {
  const s = g.s, o = vassalOf(g, to)
  if (!o || o.liege !== p) return 'Non è un vostro vassallo'
  if (v === 'leva') return (o.levy ?? 0) > s.time ? `La leva è già partita: ancora ${Math.ceil(o.levy! - s.time)} s` : recruits(g, to).length < 2 ? 'Non ha uomini da mandare' : null
  if (v === 'dono') return (o.gift ?? 0) > s.time ? `Ha appena ricevuto un dono: ancora ${Math.ceil(o.gift! - s.time)} s` : s.players[p].res.oro < VASSAL.gift ? 'Oro insufficiente' : null
  return null
}
const recruits = (g: Game, p: number) => g.soldiers(p).filter(u => !UNITS[u.kind].machine && u.kind !== 'signore' && u.rout === undefined && !u.dig && !u.under).slice(0, VASSAL.men)
export function command(g: Game, p: number, to: number, v: VassalAct, n = 1): string | null {
  const err = vassalError(g, p, to, v), s = g.s
  if (err) return err
  const o = vassalOf(g, to)!, bot = s.bots!.find(b => b.p === to)!
  if (v === 'decima') { if (!TITHES[n]) return 'Ordine non valido'; o.tithe = n } else if (v === 'leva') {
    const men = recruits(g, to), keep = keepOf(g, p)
    for (const u of men) { u.owner = p; u.goal = null; delete u.patrol }
    if (keep) g.order(men.map(u => u.id), keep.x + 1, keep.y + 5, p)
    o.levy = s.time + VASSAL.again; o.faith -= VASSAL.levy
    g.speak(bot, `${men.length} uomini, come d’accordo. Riportatemeli.`)
  } else if (v === 'dono') { s.players[p].res.oro -= VASSAL.gift; s.players[to].res.oro += VASSAL.gift; o.faith = Math.min(100, o.faith + VASSAL.glad); o.gift = s.time + VASSAL.thanks } else {
    leave(g, to); agree(g, p, to, LEAGUE.years); renown(g, p, 'parola')
    g.speak(bot, 'Libero, e senza catene da portare in giro. Me ne ricorderò.')
  }
  return null
}
function leave(g: Game, to: number) { const s = g.s; s.vassals = s.vassals!.filter(v => v.p !== to); if (!s.vassals.length) delete s.vassals; if (s.sides) delete s.sides[to] }

/** Decime, umore, rivolte; e chi sta per cadere che chiede di giurare. Ogni due secondi. */
export function tickVassals(g: Game) {
  const s = g.s
  for (const v of [...(s.vassals ?? [])]) {
    const me = s.players[v.p], lord = s.players[v.liege], bot = s.bots?.find(b => b.p === v.p)
    if (me.out || !bot) { s.vassals = s.vassals!.filter(o => o !== v); continue }
    if (lord.out) { leave(g, v.p); continue }
    if (v.next > s.time) continue
    v.next += VASSAL.every
    const due = Math.min(Math.floor(me.res.oro), VASSAL.tithe[v.tithe]), keep = keepOf(g, v.p)
    me.res.oro -= due; lord.res.oro += due
    const alone = me.siege !== undefined && keep && !g.soldiers(v.liege).some(u => Math.hypot(u.x - keep.x, u.y - keep.y) < 24)
    v.faith = Math.max(0, Math.min(100, v.faith + VASSAL.mood[v.tithe] + Math.sign(fameOf(g, v.liege)) - (alone ? 6 : 0) - (might(g, v.p) > might(g, v.liege) * 1.2 ? 4 : 0)))
    if (alone) note(g, v.liege, `${realmName(g, v.p)} è assediato e vi aspetta: la sua fedeltà scende`)
    if (v.faith > VASSAL.low) continue
    if (v.faith > VASSAL.revolt) { note(g, v.liege, `${realmName(g, v.p)} mormora: la fedeltà è al ${Math.round(v.faith)}%`); continue }
    leave(g, v.p)
    me.grudge = [...new Set([...(me.grudge ?? []), v.liege])]
    bot.attack = Math.min(bot.attack, 60)
    note(g, v.liege, `${realmName(g, v.p)} si ribella`)
    g.speak(bot, 'Ho contato ogni moneta che mi avete tolto. Adesso vengo a riprenderle.')
  }
  // anche fra loro i signori contano gli uomini: a guerra logora il più debole s'inchina al più forte
  if (g.worn() === 1 && !s.vassals?.some(v => s.time < v.next - VASSAL.every + 90)) {
    const lords = s.bots!.map(b => b.p).filter(p => !s.players[p].out), strong = [...lords].sort((a, b) => might(g, b) - might(g, a))
    const deal = strong.flatMap(p => vassalOf(g, p) ? [] : lords.filter(q => q !== p && g.hostile(p, q) && !s.players[q].grudge?.includes(p) && !oathError(g, p, q)).map(q => [p, q])).pop()
    if (deal && g.random() < .1) swear(g, deal[0], deal[1])
  }
  // con la rocca che cede, meglio in ginocchio che sotto le pietre
  for (const bot of s.bots ?? []) {
    if (bot.told?.giuro !== undefined || s.offers?.some(o => o.from === bot.p)) continue
    const keep = keepOf(g, bot.p), to = s.players.findIndex((_, p) => !g.isBot(p) && !s.players[p].out && oathError(g, p, bot.p) === null && !!keep && g.soldiers(p).some(u => Math.hypot(u.x - keep.x, u.y - keep.y) < 18))
    if (to < 0) continue
    ;(bot.told ??= {}).giuro = s.time
    offer(g, { from: bot.p, to, kind: 'vassallo', oro: 0 })
    g.speak(bot, 'Basta così. Lasciatemi la rocca, e la terrò per voi.')
  }
}
