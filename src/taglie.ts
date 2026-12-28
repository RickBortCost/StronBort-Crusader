/** Capibanda e taglie: ogni covo ha un capo con un nome. Lo si può pagare perché derubi gli altri, o prendere e decidere che farne. */
import { BOUNTY, HIRE, MAP, RANKS, UKind } from './data'
import type { Den } from './briganti'
import type { Game, Unit } from './game'
import { RAIDERS } from './state'
import { renown } from './fame'
import { keepOf, mood, note } from './world'

export const CHIEFS: { name: string; about: string; kind: UKind }[] = [
  { name: 'Nello Cordacorta', about: 'tre volte sotto la forca, e tre volte si è rotta la corda', kind: 'bruto' },
  { name: 'La Gazza', about: 'ruba solo quel che luccica, e non lo restituisce mai', kind: 'incursore' },
  { name: 'Fra Tizzone', about: 'lasciò il convento con le candele ancora accese', kind: 'bruto' },
  { name: 'Il Conte di Nessuno', about: 'ebbe davvero un castello, prima di giocarselo', kind: 'spadaccino' },
  { name: 'Mora dei Rovi', about: 'conosce ogni sentiero, e chi ci ha lasciato le ossa', kind: 'incursore' },
  { name: 'Guercio di Valfonda', about: 'con l’occhio che resta conta le vostre guardie', kind: 'bruto' },
  { name: 'Lapo Senzaterra', about: 'gli portarono via il campo; lui ha cominciato dalle strade', kind: 'spadaccino' },
  { name: 'La Badessa', about: 'chiede l’elemosina con otto uomini alle spalle', kind: 'bruto' },
]
export type Verdict = 'taglia' | 'assolda' | 'giura'
export interface Captive { chief: number; price: number; until: number }

/** Il primo capo libero, sempre lo stesso a parità di partita. */
export function appoint(g: Game, d: Den) {
  const busy = new Set([...(g.s.dens ?? []).map(o => o.chief), ...g.s.units.map(u => u.boss), ...g.s.players.map(p => p.captive?.chief)])
  for (let i = 0; i < CHIEFS.length; i++) { const n = (d.id + i) % CHIEFS.length; if (!busy.has(n)) { d.chief = n; break } }
  if (d.chief === undefined) return
  const u = post(g, d.x + 1, d.y + 3, CHIEFS[d.chief].kind, RAIDERS)
  Object.assign(u, { hunt: true, den: d.id, boss: d.chief, kills: RANKS[1] })
}
function post(g: Game, x: number, y: number, kind: UKind, owner: number, hired = false): Unit {
  const at = g.freeNear(x, y, new Set(g.s.units.map(u => u.tile)))
  return g.spawn(kind, at % MAP, (at / MAP) | 0, owner, hired)
}
/** Quanto vale la testa del capo: di più a ogni carovana presa. */
export const bounty = (d: Den) => Math.min(BOUNTY.top, BOUNTY.base + Math.round((d.robbed ?? 0) * BOUNTY.share))
export const bribe = (g: Pick<Game, 's'>, d: Den) => BOUNTY.bribe + g.s.units.filter(u => u.den === d.id).length * BOUNTY.each
export function bribeError(g: Game, p: number, id: number): string | null {
  const d = g.s.dens?.find(d => d.id === id)
  if (!d) return 'Il covo non c’è più'
  if (d.pay && d.pay.until > g.s.time) return d.pay.p === p ? 'Sono già al vostro soldo' : 'Li paga già qualcun altro'
  return g.s.players[p].res.oro < bribe(g, d) ? 'Oro insufficiente' : null
}
/** Al soldo di un regno: le sue carovane passano, e di quel che si ruba agli altri metà è sua. */
export function pay(g: Game, p: number, id: number): string | null {
  const err = bribeError(g, p, id)
  if (err) return err
  const d = g.s.dens!.find(d => d.id === id)!
  g.s.players[p].res.oro -= bribe(g, d)
  d.pay = { p, until: g.s.time + BOUNTY.paid }
  renown(g, p, 'briganti')
  note(g, p, `${chiefOf(d)}: le vostre carovane passano, e metà del bottino è vostra`)
  return null
}
export const chiefOf = (d: Den) => d.chief === undefined ? 'La banda' : CHIEFS[d.chief].name
/** Quel regno non lo toccano: li paga, o il capo gli ha giurato. */
export const spared = (g: Pick<Game, 's'> & { foes(a: number, b: number): boolean }, d: Den, p: number) => (g.s.players[p]?.oath ?? 0) > g.s.time || (!!d.pay && d.pay.until > g.s.time && !g.foes(p, d.pay.p))

/** Il covo è caduto: il capo è nelle mani di chi l'ha preso. */
export function seize(g: Game, p: number, d: Den) {
  if (d.chief === undefined) return
  g.s.players[p].captive = { chief: d.chief, price: bounty(d), until: g.s.time + BOUNTY.wait }
}
export function verdictError(g: Game, p: number, v: Verdict): string | null {
  const me = g.s.players[p]
  if (!me.captive) return 'Nessun capobanda prigioniero'
  return v === 'assolda' && me.res.oro < BOUNTY.hire ? 'Oro insufficiente' : null
}
export function judge(g: Game, p: number, v: Verdict): string | null {
  const err = verdictError(g, p, v)
  if (err) return err
  const me = g.s.players[p], { chief, price } = me.captive!, c = CHIEFS[chief], keep = keepOf(g, p)
  delete me.captive
  if (v === 'taglia') { me.res.oro += price; mood(g, p, 'Giustizia sulle strade', 4, 120); note(g, p, `${c.name} è consegnato ai giudici: +${price} oro di taglia`) }
  else if (v === 'giura') { me.oath = g.s.time + BOUNTY.oath; renown(g, p, 'grazia'); note(g, p, `${c.name} giura sulla vostra spada: per ${BOUNTY.oath / 60} minuti nessun brigante tocca i vostri carri`) }
  else if (keep) {
    me.res.oro -= BOUNTY.hire
    const boss = post(g, keep.x + 1, keep.y + 4, c.kind, p, true)
    Object.assign(boss, { boss: chief, kills: RANKS[1] })
    for (let i = 0; i < BOUNTY.men; i++) post(g, keep.x + 1, keep.y + 4, 'predone', p, true)
    g.s.stats[p].recruited += 1 + BOUNTY.men
    renown(g, p, 'briganti')
    note(g, p, `${c.name} è dei vostri, con ${BOUNTY.men} compagni. Vogliono ${HIRE.wage} oro al secondo a testa`)
  }
  return null
}
/** Ogni due secondi: chi non decide consegna il prigioniero. */
export function tickCaptives(g: Game) {
  g.s.players.forEach((me, p) => {
    if (me.oath && me.oath <= g.s.time) delete me.oath
    if (!me.captive || me.out) return
    if (g.isBot(p)) { const free = g.soldiers(p).length < 40; judge(g, p, free && me.res.oro > 260 ? 'assolda' : (me.fame ?? 0) > 30 && g.s.units.some(u => u.owner === p && u.trip) ? 'giura' : 'taglia'); return }
    if (me.captive.until <= g.s.time) judge(g, p, 'taglia')
  })
}
