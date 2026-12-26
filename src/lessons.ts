/** Le lezioni di fine partita: dalla cronaca si ricava che cosa è andato storto, coi numeri di questa partita. */

import { UNITS } from './data'
import type { Game } from './game'

/** Una riga di cronaca vista da chi gioca. */
export interface Moment { t: number; men: number; foes: number; gold: number; bread: number; morale: number; /** Case piene. */ full: boolean; walls: number; shots: number; engines: number }
export interface Tally { won: boolean; /** Si doveva abbattere un avversario. */ conquest: boolean; lost: number; killed: number; /** Volte che il signore è caduto. */ falls: number }

const LEAST = 10, FROM = 60
const minutes = (s: number) => s < 90 ? 'circa un minuto' : `${Math.round(s / 60)} minuti`

/** Al massimo tre, dalla più pesante. */
export function lessons(log: Moment[], sum: Tally): string[] {
  const seen = log.filter(m => m.t > FROM)
  if (seen.length < LEAST) return []
  const out: [number, string][] = [], add = (weight: number, text: string) => out.push([weight, text])
  const share = (f: (m: Moment) => boolean) => seen.filter(f).length / seen.length, long = seen[seen.length - 1].t - seen[0].t
  const most = (f: (m: Moment) => number) => Math.max(...seen.map(f)), mean = (f: (m: Moment) => number) => seen.reduce((n, m) => n + f(m), 0) / seen.length

  const hungry = share(m => m.bread < 5)
  if (hungry > .1) add(1 + hungry * 2, `Senza pane per ${minutes(hungry * long)}: la gente se ne va e i soldati rendono meno. Un orto ogni due case, prima della caserma.`)
  const outdone = seen.find(m => m.foes >= 10 && m.foes >= m.men * 2)
  if (outdone && !sum.won) add(1.6, `Dal minuto ${Math.max(1, Math.round(outdone.t / 60))} il nemico aveva almeno il doppio dei vostri soldati (${outdone.foes} contro ${outdone.men}). Le reclute si ordinano a dieci per volta, dalla caserma.`)
  const idle = mean(m => m.gold)
  if (idle > 350) add(.8 + Math.min(1, idle / 1500), `In cassa c’erano in media ${Math.round(idle / 10) * 10} monete ferme: mercenari dalla rocca, armi al mercato o merli sulle mura.`)
  const low = share(m => m.morale < 45)
  if (low > .25) add(.7 + low, `Animo sotto 45 per ${minutes(low * long)}: così non arriva nessuno. Tasse più basse, una taverna o una cappella.`)
  const packed = share(m => m.full)
  if (packed > .4) add(.6 + packed / 2, `Case piene per ${minutes(packed * long)}: senza posto non ci sono né braccia né reclute. Costruite case prima che servano.`)
  if (!sum.won && most(m => m.walls) < 8) add(1.3, 'Quasi nessun muro: anche un solo tratto davanti alla rocca, con arcieri sopra, dimezza le perdite.')
  if (most(m => m.men) >= 8 && most(m => m.shots) < 4) add(1, `Mai più di ${most(m => m.shots)} tiratori: arcieri e balestrieri sulle mura o sulle torri colpiscono prima dello scontro.`)
  if (sum.falls > 1) add(.9 + sum.falls * .1, `Il signore è caduto ${sum.falls} volte, e ogni volta l’animo è crollato: tenetelo in mezzo ai suoi, non davanti.`)
  if (sum.lost >= 15 && sum.lost > sum.killed * 1.5) add(1.2, `${sum.lost} uomini persi contro ${sum.killed} nemici: radunateli prima di attaccare, a gruppi si arriva e si muore uno alla volta.`)
  if (sum.conquest && most(m => m.engines) === 0 && (!sum.won || long > 1500)) add(1.1, 'Nessuna macchina d’assedio: contro le mura servono catapulte e genieri, dall’officina.')
  return out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(o => o[1])
}

export function moment(g: Game, me: number): Moment {
  const men = g.soldiers(me).filter(u => u.kind !== 'signore'), p = g.s.players[me]
  return { t: g.s.time, men: men.length, foes: g.s.units.filter(u => g.hostile(me, u.owner) && u.kind !== 'signore' && u.kind !== 'carovana').length,
    gold: p.res.oro, bread: p.res.pane, morale: p.morale, full: p.pop >= g.housing(me) - 1, walls: g.s.buildings.filter(b => b.owner === me && b.kind === 'muro').length,
    shots: men.filter(u => !UNITS[u.kind].machine && UNITS[u.kind].range > 2).length, engines: men.filter(u => UNITS[u.kind].machine || u.kind === 'geniere').length }
}
export function tally(g: Game, me: number, won: boolean, falls: number): Tally {
  const s = g.s, killed = [...s.players.keys(), -1].filter(p => g.hostile(me, p)).reduce((n, p) => n + (s.stats[p]?.lost ?? 0), 0)
  return { won, conquest: s.mode !== 'solo', lost: s.stats[me].lost, killed, falls }
}
