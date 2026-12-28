/** La gara della fiera: tiro con l'arco o lotta. Si paga l'iscrizione, si manda un campione, e a ogni prova si decide la mossa. */
import { BOWS, FAIR, RANKS, UKind, UNITS } from './data'
import { gather } from './feasts'
import type { Game, Unit } from './game'
import { strip } from './joust'
import type { Spot } from './state'
import { renown } from './fame'
import { keepOf, mood, note, realmName } from './world'

export type GameId = 'arco' | 'lotta'
export type Move = 'sinistra' | 'dritto' | 'destra' | 'presa' | 'spinta' | 'sgambetto'
interface Play { name: string; about: string; /** Che cosa si vede, e la mossa giusta. */ signs: { text: string; right: Move }[]; moves: Partial<Record<Move, { name: string; about: string }>> }
export const PLAYS: Record<GameId, Play> = {
  arco: { name: 'Tiro con l’arco', about: 'tre frecce a testa: si corregge il tiro secondo il vento',
    signs: [{ text: 'Le bandierine tirano a destra', right: 'sinistra' }, { text: 'Le bandierine pendono immobili', right: 'dritto' }, { text: 'Le bandierine tirano a sinistra', right: 'destra' }],
    moves: { sinistra: { name: 'A sinistra', about: 'se il vento va a destra' }, dritto: { name: 'Dritto', about: 'se non c’è vento' }, destra: { name: 'A destra', about: 'se il vento va a sinistra' } } },
  lotta: { name: 'Lotta', about: 'vince chi atterra l’altro due volte: si risponde alla sua mossa',
    signs: [{ text: 'Carica a testa bassa', right: 'sgambetto' }, { text: 'Allarga le braccia per afferrare', right: 'spinta' }, { text: 'Gira attorno, cerca la gamba', right: 'presa' }],
    moves: { presa: { name: 'Presa', about: 'ferma chi cerca la gamba' }, spinta: { name: 'Spinta', about: 'butta indietro chi afferra' }, sgambetto: { name: 'Sgambetto', about: 'fa cadere chi carica' } } },
}
export interface Rival { name: string; about: string; skill: number; /** Quanto spesso si legge giusto quel che accade. */ read: number; fee: number; prize: number }
export const FIELDERS: Record<GameId, Rival[]> = {
  arco: [
    { name: 'Tebaldo dei Tigli', about: 'tira ai piccioni la domenica', skill: .4, read: .9, fee: 10, prize: 30 },
    { name: 'Oda la Falconiera', about: 'ha l’occhio dei suoi uccelli', skill: .56, read: .78, fee: 20, prize: 70 },
    { name: 'Il Vecchio del Bosco', about: 'nessuno sa quanti anni abbia, né quante coppe', skill: .72, read: .66, fee: 35, prize: 140 }],
  lotta: [
    { name: 'Bruno il mugnaio', about: 'forte come i suoi sacchi, e altrettanto svelto', skill: .4, read: .9, fee: 10, prize: 30 },
    { name: 'Gero il fabbro', about: 'le mani non le ha mai aperte del tutto', skill: .56, read: .78, fee: 20, prize: 70 },
    { name: 'L’Orso di Valdombra', about: 'lo portano di fiera in fiera, e torna sempre coi soldi', skill: .72, read: .66, fee: 35, prize: 140 }],
}
export const MATCH = { think: 22, act: 2.6, rest: 8, runs: 3, most: 5, falls: 2 }
export interface Contest {
  v: GameId; hero: number; to: number; spot: Spot
  step: 'mossa' | 'prova' | 'fine'; until: number; run: number; mine: number; theirs: number
  /** Come stanno le cose, e come sembra che stiano. */ sign: number; hint: number
  /** I punti dell'ultima prova. */ last?: [number, number]; won?: boolean | null
  /** L'avversario; se è il campione di un altro regno, quale e che soldato è. */ r?: Rival; guest?: number; kind?: UKind
}
/** Chi si affronta. */
export const opponent = (c: Contest) => c.r ?? FIELDERS[c.v][c.to]
export const GUEST = { fee: 30, prize: 110, read: .74, most: 2, lose: 40 }
export interface Visitor extends Rival { guest: number; kind: UKind }
/** I campioni che i signori vicini mandano alla fiera: si gareggia anche in guerra, ma non chi ha un torto da vendicare. */
export function visitors(g: Game, p: number, v: GameId): Visitor[] {
  const home = keepOf(g, p), far = (q: number) => { const k = keepOf(g, q); return home && k ? Math.hypot(k.x - home.x, k.y - home.y) : Infinity }
  return (g.s.bots ?? []).map(b => b.p).filter(q => q !== p && !g.s.players[q].out && g.s.players[q].siege === undefined && !(g.foes(p, q) && g.s.players[q].grudge?.includes(p))).sort((a, b) => far(a) - far(b)).slice(0, GUEST.most).flatMap(q => {
    const u = entrants(g, q, v)[0]
    return u ? [{ name: `Il campione di ${realmName(g, q)}`, about: `${UNITS[u.kind].name.toLowerCase()}${'★'.repeat(g.rank(u))}, mandato per farvi sfigurare`, skill: Math.min(.8, talent(g, u, v) + .08), read: GUEST.read, fee: GUEST.fee, prize: GUEST.prize, guest: q, kind: u.kind }] : []
  })
}
export const field = (g: Game, p: number, v: GameId): (Rival & Partial<Visitor>)[] => [...FIELDERS[v], ...visitors(g, p, v)]
/** Quanto vale in quella gara, tra 0 e 1. */
export function talent(g: Game, u: Unit, v: GameId) {
  const d = UNITS[u.kind]
  return Math.min(.85, .3 + g.rank(u) * .1 + (v === 'arco' ? BOWS.includes(u.kind) ? .16 : d.range > 2 ? .08 : 0 : d.range > 2 ? 0 : Math.min(.18, d.hp / 900 + d.dmg / 220)))
}
export function entrants(g: Game, p: number, v: GameId): Unit[] {
  const men = g.soldiers(p).filter(u => !UNITS[u.kind].machine && u.kind !== 'signore' && UNITS[u.kind].dmg > 0 && u.hp > UNITS[u.kind].hp * .5).sort((a, b) => talent(g, b, v) - talent(g, a, v))
  const seen = new Set<string>(), first = men.filter(u => !seen.has(u.kind) && seen.add(u.kind))
  return [...first, ...men.filter(u => !first.includes(u))].slice(0, 4)
}
export function matchError(g: Game, p: number, v: GameId, to: number): string | null {
  const me = g.s.players[p]
  if (!me.bazaar) return 'La gara si fa alla fiera di stagione'
  if (me.contest) return 'La gara è già in corso'
  if (me.bazaar.played) return 'La gara di questa fiera è già stata fatta'
  if (me.feast && me.feast.v !== 'fiera') return 'C’è già un’altra festa'
  if (me.siege !== undefined) return 'Non sotto assedio'
  if (!entrants(g, p, v).length) return 'Nessuno in grado di gareggiare'
  const r = field(g, p, v)[to]
  if (!r) return 'L’avversario è ripartito'
  return me.res.oro < r.fee ? 'Oro insufficiente per l’iscrizione' : null
}
function set(g: Game, c: Contest) {
  c.sign = Math.min(2, Math.floor(g.random() * 3))
  c.hint = g.random() < opponent(c).read ? c.sign : (c.sign + 1 + Math.floor(g.random() * 2)) % 3
  c.step = 'mossa'; c.until = g.s.time + MATCH.think
}
export function compete(g: Game, p: number, v: GameId, hero: number, to: number): string | null {
  if (!PLAYS[v] || to < 0) return 'Comando non valido'
  const err = matchError(g, p, v, to)
  if (err) return err
  if (!entrants(g, p, v).some(u => u.id === hero)) return 'Il campione non è più disponibile'
  const me = g.s.players[p], z = me.bazaar!, hub = g.s.buildings.find(b => b.id === z.at)!
  const { guest, kind, ...r } = field(g, p, v)[to]
  me.res.oro -= r.fee
  z.played = true
  const c: Contest = me.contest = { v, hero, to, spot: strip(g, hub), step: 'mossa', until: 0, run: 1, mine: 0, theirs: 0, sign: 0, hint: 0, r, ...guest !== undefined && { guest, kind } }
  set(g, c)
  // il mercante aspetta di vedere chi vince
  z.until = Math.max(z.until, g.s.time + MATCH.most * (MATCH.think + MATCH.act) + MATCH.rest)
  gather(g, p, 'fiera', hub.id)
  me.feast!.spot = c.spot; me.feast!.until = z.until
  return null
}
/** Una freccia: 3 l'oro, 2, 1, 0 fuori. */
const arrow = (skill: number, fit: number, luck: number) => { const n = skill * .9 + fit + luck * .55; return n > .98 ? 3 : n > .7 ? 2 : n > .42 ? 1 : 0 }
export function move(g: Game, p: number, m: Move): string | null {
  const c = g.s.players[p].contest, u = g.s.units.find(o => o.id === c?.hero)
  if (!c || !u || c.step !== 'mossa') return 'Non è il momento'
  if (!PLAYS[c.v].moves[m]) return 'Comando non valido'
  const me = talent(g, u, c.v), foe = opponent(c).skill, right = PLAYS[c.v].signs[c.sign].right === m
  if (c.v === 'arco') c.last = [arrow(me, right ? .24 : -.16, g.random()), arrow(foe, .1, g.random())]
  else {
    const won = g.random() < Math.max(.06, Math.min(.94, .44 + (me - foe) * .8 + (right ? .32 : -.24)))
    c.last = won ? [1, 0] : [0, 1]
  }
  c.step = 'prova'; c.until = g.s.time + MATCH.act
  return null
}
export function tickContest(g: Game, p: number) {
  const s = g.s, me = s.players[p], c = me.contest
  if (!c) return
  const u = s.units.find(o => o.id === c.hero && o.hp > 0), r = opponent(c)
  if (c.step !== 'fine' && (!u || !me.bazaar || me.siege !== undefined)) {
    me.res.oro += r.fee
    note(g, p, 'La gara è sospesa: l’iscrizione è resa')
    if (me.feast?.spot?.join() === c.spot.join()) delete me.feast.spot
    delete me.contest
    return
  }
  if (s.time < c.until) return
  if (c.step === 'mossa') { move(g, p, c.v === 'arco' ? 'dritto' : 'spinta'); return }
  // finita la gara la gente torna al mercante
  if (c.step === 'fine') { delete me.contest; if (me.feast?.spot?.join() === c.spot.join()) delete me.feast.spot; return }
  c.mine += c.last![0]; c.theirs += c.last![1]
  const over = c.v === 'lotta' ? Math.max(c.mine, c.theirs) >= MATCH.falls : (c.run >= MATCH.runs && c.mine !== c.theirs) || c.run >= MATCH.most
  if (!over) { c.run++; set(g, c); return }
  c.step = 'fine'; c.until = s.time + MATCH.rest
  c.won = c.mine === c.theirs ? null : c.mine > c.theirs
  if (c.won === null) { me.res.oro += r.fee; note(g, p, 'Pari dopo cinque frecce: i giudici rendono l’iscrizione'); return }
  if (c.guest !== undefined) honours(g, p, c.guest, c.won)
  if (!c.won) { note(g, p, `${r.name} vince la gara`); return }
  me.res.oro += r.prize
  u!.kills = Math.max(u!.kills ?? 0, RANKS[Math.min(RANKS.length - 1, g.rank(u!))])
  mood(g, p, 'Campione della fiera', 5, FAIR.lasts)
  s.stats[p].contests = (s.stats[p].contests ?? 0) + 1
  note(g, p, `${r.name} è battuto: la coppa, ${r.prize} oro, e il vostro campione sale di grado`)
}
/** Quel che resta di una gara fra due regni: chi vince si vanta, chi perde paga da bere. */
function honours(g: Game, p: number, q: number, won: boolean) {
  const [w, l] = won ? [p, q] : [q, p]
  if (g.s.players[q].out) return
  mood(g, l, 'Campione battuto', -5, FAIR.lasts)
  if (w === q) { mood(g, w, 'Campione in trionfo', 5, FAIR.lasts); g.s.players[w].res.oro += GUEST.lose }
  else renown(g, w, 'campione')
  // ci si è stretti la mano: i messi possono ripartire subito
  delete g.s.players[p].talk
}
/** Alla fiera di un signore del computer: si gareggia col campione di un vicino, anche col vostro. */
export function hostContest(g: Game, p: number) {
  const v: GameId = g.random() < .5 ? 'arco' : 'lotta', mine = entrants(g, p, v)[0], home = keepOf(g, p)
  const guests = g.s.players.map((_, q) => q).filter(q => q !== p && !g.s.players[q].out && !(g.foes(p, q) && g.s.players[p].grudge?.includes(q)) && entrants(g, q, v).length)
  const q = guests.sort((a, b) => { const d = (n: number) => { const k = keepOf(g, n); return k && home ? Math.hypot(k.x - home.x, k.y - home.y) : 1e9 }; return d(a) - d(b) })[0]
  if (!mine || q === undefined) return
  const u = entrants(g, q, v)[0], won = talent(g, u, v) + g.random() * .5 > talent(g, mine, v) + g.random() * .5, [a, b] = won ? [q, p] : [p, q]
  mood(g, a, 'Campione in trionfo', 5, FAIR.lasts); mood(g, b, 'Campione battuto', -4, FAIR.lasts)
  g.s.players[a].res.oro += GUEST.lose
  if (won) u.kills = Math.max(u.kills ?? 0, RANKS[Math.min(RANKS.length - 1, g.rank(u))])
  note(g, q, `Alla fiera di ${realmName(g, p)}, ${PLAYS[v].name.toLowerCase()}: il vostro ${UNITS[u.kind].name.toLowerCase()} ${won ? `ha vinto, +${GUEST.lose} oro` : 'è stato battuto'}`)
}
/** A che punto è la prova, per chi la disegna: il corpo a corpo, le frecce in volo e chi va a terra; indice 0 il campione, 1 il rivale. */
export function bout(c: Contest, now: number) {
  const k = c.step === 'prova' ? 1 - (c.until - now) / MATCH.act : c.last ? 1 : 0, live = c.step === 'prova', ease = (from: number, long: number) => Math.max(0, Math.min(1, (k - from) / long))
  return {
    clash: live ? Math.sin(Math.PI * Math.min(1, k / .65)) : 0,
    draw: [0, 1].map(i => live ? ease(.02 + .4 * i, .24) : 0), flew: [0, 1].map(i => c.last ? ease(.26 + .4 * i, .12) : 0),
    fall: [0, 1].map(i => c.v === 'lotta' && c.last?.[1 - i] ? c.step === 'mossa' ? 0 : ease(.5, .2) : 0),
  }
}
/** Dove si pianta la freccia nel bersaglio, da che parte e quanto in alto, secondo i punti. */
export const wound = (points: number, run: number, i: number) => { const r = [.36, .22, .14, .04][points], a = run * 2.4 + i * 1.7; return [Math.cos(a) * r, Math.sin(a) * r] }
