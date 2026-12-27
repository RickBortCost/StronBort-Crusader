/** La diplomazia tra i signori rivali: si aiutano, si raffreddano, si tradiscono. Vale dove i nemici sono almeno due e la storia non è già scritta. */
import type { Bot, Game } from './game'
import { fameOf, FAME, renown } from './fame'
import { foesOf, summon } from './leghe'
import { keepOf, might, note, realmName } from './world'

export const BOND = {
  /** Ogni quanto ci si ripensa, durata di una guerra e di una lega, e che cosa serve per arrivarci. */
  every: 10, war: 240, pact: 200, rupture: -50, league: 60,
  envy: -4, fear: 5, theft: -22, forge: 40, sown: -38, caught: 14, risk: .3, first: 240, side: 20,
}
/** Un legame va da −100 a 100. */
export interface Bond { a: number; b: number; v: number; /** Come si trattavano all'inizio: col tempo si torna lì. */ base: number; state?: 'lega' | 'guerra'; until?: number }

export const plotting = (g: Pick<Game, 's'>) => {
  const s = g.s
  return s.mode === 'conquista' && (s.bots?.length ?? 0) > 1 && !!s.rules?.tactics && !s.training && s.mission === undefined && s.other === undefined && !s.quick && s.week === undefined
}
export const bondOf = (g: Pick<Game, 's'>, a: number, b: number) => g.s.bonds?.find(o => (o.a === a && o.b === b) || (o.a === b && o.b === a))
/** Come si legge un legame. */
export function bondText(b: Bond) {
  return b.state === 'guerra' ? 'in guerra tra loro' : b.state === 'lega' ? 'alleati: attaccano insieme' : b.v >= 25 ? 'in buoni rapporti' : b.v > -10 ? 'si sopportano' : b.v > -35 ? 'si guardano male' : 'a un passo dalla guerra'
}

const human = (g: Game) => g.s.players.map((_, p) => p).filter(p => !g.isBot(p) && !g.s.players[p].out)
const tell = (g: Game, text: string) => { for (const p of human(g)) note(g, p, text) }
const botOf = (g: Game, p: number) => g.s.bots!.find(b => b.p === p)!
const shift = (b: Bond, v: number) => { b.v = Math.max(-100, Math.min(100, b.v + v)) }

function rupture(g: Game, b: Bond) {
  const s = g.s, until = s.time + BOND.war
  b.state = 'guerra'; b.until = until
  // chi già combatte per il giocatore resta con lui
  for (const p of [b.a, b.b]) if (!s.sides?.[p]) s.sides = { ...s.sides, [p]: { team: BOND.side + p, until: until + 5 } }
  for (const p of [b.a, b.b]) { const bot = botOf(g, p); delete bot.camp; bot.attack = Math.min(bot.attack, 25) }
  tell(g, `${realmName(g, b.a)} e ${realmName(g, b.b)} sono in guerra tra loro`)
  const hot = g.temper(botOf(g, b.a)).betray >= g.temper(botOf(g, b.b)).betray ? b.a : b.b
  g.speak(botOf(g, hot), `Con ${realmName(g, hot === b.a ? b.b : b.a)} ho diviso il pane. Ora divido le sue terre.`)
}
function peace(g: Game, b: Bond) {
  const s = g.s
  delete b.state; delete b.until; b.v = 0
  for (const p of [b.a, b.b]) if (s.sides?.[p]?.team === BOND.side + p && !s.bonds!.some(o => o.state === 'guerra' && (o.a === p || o.b === p))) delete s.sides[p]
  tell(g, `Pace fatta tra ${realmName(g, b.a)} e ${realmName(g, b.b)}`)
}
function join(g: Game, b: Bond) {
  const s = g.s, [rich, poor] = s.players[b.a].res.oro > s.players[b.b].res.oro ? [b.a, b.b] : [b.b, b.a], gift = Math.floor(s.players[rich].res.oro / 4)
  b.state = 'lega'; b.until = s.time + BOND.pact
  s.players[rich].res.oro -= gift; s.players[poor].res.oro += gift
  const pair = [b.a, b.b].map(p => botOf(g, p)), when = Math.max(20, Math.min(...pair.map(o => o.attack)))
  for (const o of pair) o.attack = when
  tell(g, `${realmName(g, b.a)} e ${realmName(g, b.b)} hanno stretto un’alleanza`)
  // la suggellano andando insieme contro il più forte
  const foe = foesOf(g, b.a).filter(p => g.hostile(b.b, p)).sort((x, y) => might(g, y) - might(g, x))[0]
  if (foe !== undefined && !s.joint) summon(g, b.a, foe, [b.b])
}

export function tickIntrigue(g: Game, dt: number) {
  const s = g.s
  if (!plotting(g)) return
  const live = s.bots!.filter(b => !s.players[b.p].out && keepOf(g, b.p))
  if (!s.bonds) {
    s.bonds = []
    s.bots!.forEach((a, i) => { for (const b of s.bots!.slice(i + 1)) { const v = Math.round(5 + g.random() * 35 - (g.temper(a).betray + g.temper(b).betray) * 110); s.bonds!.push({ a: a.p, b: b.p, v, base: v }) } })
  }
  // chi è caduto lascia i suoi patti, e chi resta solo torna quello di prima
  for (const b of s.bonds) if (!live.some(o => o.p === b.a) || !live.some(o => o.p === b.b)) { if (b.state === 'guerra') for (const p of [b.a, b.b]) if (s.sides?.[p]?.team === BOND.side + p) delete s.sides[p]; delete b.state }
  s.bonds = s.bonds.filter(b => live.some(o => o.p === b.a) && live.some(o => o.p === b.b))
  if (Math.floor(s.time / BOND.every) === Math.floor((s.time - dt) / BOND.every)) return
  const strongest = Math.max(0, ...human(g).map(p => might(g, p)))
  for (const b of s.bonds) {
    const mine = might(g, b.a), theirs = might(g, b.b), big = Math.max(mine, theirs), low = Math.min(mine, theirs)
    if (b.state === 'guerra') {
      // davanti a un nemico comune troppo grande si fa pace prima
      if (s.time >= b.until! || (strongest > 20 && strongest > (mine + theirs) * 1.4)) peace(g, b)
      continue
    }
    if (b.state === 'lega' && s.time >= b.until!) { delete b.state; delete b.until; shift(b, -25) }
    shift(b, Math.sign(b.base - b.v))
    if (big > 12 && big > low * 2) shift(b, BOND.envy)
    if (strongest > 15 && strongest > big * 1.5) shift(b, BOND.fear)
    const sly = g.temper(botOf(g, b.a)).betray + g.temper(botOf(g, b.b)).betray
    if (g.random() < sly * .22) shift(b, BOND.theft)
    if (s.time < BOND.first || s.sides?.[b.a] || s.sides?.[b.b]) continue
    if (b.v <= BOND.rupture) rupture(g, b)
    else if (b.v >= BOND.league && !b.state) join(g, b)
  }
}

/** Lettere false tra due signori: di solito funziona, ma se si scopre chi le ha scritte si ritrovano amici. */
export function sowError(g: Game, p: number, to: number): string | null {
  const s = g.s, bond = closest(g, to)
  if (!plotting(g) || !g.isBot(to) || !bond) return 'Nessuno da metterle contro'
  if (bond.state === 'guerra') return 'Sono già in guerra'
  if ((s.players[p].talk ?? 0) > s.time) return 'Aspettate il ritorno dei messi'
  return s.players[p].res.oro < BOND.forge ? 'Oro insufficiente' : null
}
/** Il legame più stretto di quel signore: è lì che conviene colpire. */
export const closest = (g: Pick<Game, 's'>, p: number) => g.s.bonds?.filter(b => b.a === p || b.b === p).sort((x, y) => y.v - x.v)[0]
export function sow(g: Game, p: number, to: number): string | null {
  const err = sowError(g, p, to)
  if (err) return err
  const me = g.s.players[p], b = closest(g, to)!, other = b.a === to ? b.b : b.a
  me.res.oro -= BOND.forge; me.talk = g.s.time + 45
  renown(g, p, 'dicerie')
  // a chi ha fama di giusto si crede di più, e si sospetta di meno
  if (g.random() < BOND.risk - fameOf(g, p) / FAME.most * .15) {
    shift(b, BOND.caught)
    g.speak(botOf(g, to), `Bella grafia, la vostra. ${realmName(g, other)} e io ne abbiamo riso insieme.`)
    note(g, p, 'La lettera falsa è stata scoperta')
    return null
  }
  if (b.state === 'lega') { delete b.state; delete b.until }
  shift(b, BOND.sown)
  note(g, p, `${realmName(g, to)} ora sospetta di ${realmName(g, other)}`)
  return null
}
/** Contro chi combatte questo signore, tra i suoi pari. */
export const rivalOf = (g: Pick<Game, 's'>, bot: Bot) => { const b = g.s.bonds?.find(o => o.state === 'guerra' && (o.a === bot.p || o.b === bot.p)); return b ? b.a === bot.p ? b.b : b.a : null }
