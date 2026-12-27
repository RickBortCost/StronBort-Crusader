/** La giostra: il torneo giocato. Si sceglie chi scende in lizza, contro chi e quanto si scommette; poi tre corse, e a ogni corsa si decide dove puntare la lancia. */
import { RANKS, UNITS } from './data'
import { renown } from './fame'
import { celebrate, feastError } from './feasts'
import type { Game, Unit } from './game'
import { idx, inside } from './path'
import type { Spot } from './state'
import { mood, note } from './world'

export type Aim3 = 'scudo' | 'elmo' | 'petto'
/** Come si copre chi sta di fronte: a ogni guardia corrisponde un punto scoperto. */
export type Guard = 'alta' | 'bassa' | 'larga'
export const AIMS3: Record<Aim3, { name: string; about: string; points: number; ease: number; bare: Guard }> = {
  scudo: { name: 'Scudo', about: '1 punto, sicuro', points: 1, ease: .12, bare: 'larga' },
  elmo: { name: 'Elmo', about: '2 punti', points: 2, ease: -.1, bare: 'bassa' },
  petto: { name: 'Petto', about: 'lo getta a terra', points: 9, ease: -.46, bare: 'alta' },
}
export const GUARDS: Record<Guard, string> = {
  alta: 'scudo alto, petto scoperto', bassa: 'scudo basso, elmo scoperto', larga: 'scudo largo, bersaglio facile',
}
export interface Rival { name: string; about: string; /** Quanto è bravo, quanto paga la scommessa e quanto spesso gli scudieri leggono giusto la sua guardia. */ skill: number; pays: number; read: number }
export const RIVALS: Rival[] = [
  { name: 'Ser Baldo del Guado', about: 'giovane, si legge come un libro aperto', skill: .55, pays: .5, read: .85 },
  { name: 'Gualtiero Senzaterra', about: 'vive di tornei da vent’anni', skill: .68, pays: 1, read: .75 },
  { name: 'Il Cavaliere Muto', about: 'nessuno gli ha mai visto toccare terra', skill: .8, pays: 2, read: .65 },
]
export const STAKES = [0, 25, 50, 100]
export const JOUST = { think: 25, run: 3.4, /** Quando le lance si toccano. */ hit: 1.35, rest: 8, runs: 3, most: 5, open: .3, shut: -.22, hurt: .3, half: 4.2 }

export interface Joust {
  hero: number; to: number; bet: number
  step: 'mira' | 'corsa' | 'fine'; until: number; run: number; mine: number; theirs: number
  /** Come sta il rivale, e che cosa ne dicono gli scudieri. */ guard: Guard; hint: Guard
  /** L'ultima corsa: i punti dell'uno e dell'altro. */ last?: [number, number]; won?: boolean | null
}

/** I più esperti per primi, uno solo per mestiere finché ce ne sono di diversi. */
export function champions(g: Game, p: number): Unit[] {
  const men = g.soldiers(p).filter(u => !UNITS[u.kind].machine && u.kind !== 'signore' && UNITS[u.kind].dmg > 0 && u.hp > UNITS[u.kind].hp * .5).sort((a, b) => worth(g, b) - worth(g, a))
  const seen = new Set<string>(), first = men.filter(u => !seen.has(u.kind) && seen.add(u.kind))
  return [...first, ...men.filter(u => !first.includes(u))].slice(0, 4)
}
/** Quanto vale in lizza, tra 0 e 1: conta l'esperienza, saper stare a cavallo, e la mano. */
export const worth = (g: Game, u: Unit) => Math.min(.75, .28 + g.rank(u) * .09 + (UNITS[u.kind].mounted ? .12 : 0) + Math.min(.12, UNITS[u.kind].dmg / 220))
const chance = (skill: number, foe: number, aim: Aim3, guard: Guard) => Math.max(.05, Math.min(.95, .5 + (skill - foe) * .9 + AIMS3[aim].ease + (AIMS3[aim].bare === guard ? JOUST.open : guard === 'alta' && aim === 'elmo' || guard === 'bassa' && aim === 'petto' ? JOUST.shut : 0)))

export function joustError(g: Game, p: number, bet = 0): string | null {
  const err = feastError(g, p, 'torneo')
  if (err) return err
  if (!champions(g, p).length) return 'Nessuno in grado di scendere in lizza'
  return g.s.players[p].res.oro < bet + 45 ? 'Oro insufficiente per la scommessa' : null
}
/** Un tratto libero lungo la lizza, vicino al campo; altrimenti si corre sul campo stesso. */
export function strip(g: Game, at: { x: number; y: number }): Spot {
  const free = (x: number, y: number) => inside(x, y) && g.walkCost(idx(x, y)) === 1 && !g.occ.has(idx(x, y))
  for (let r = 3; r < 9; r++) for (const s of [1, -1]) for (let dx = 0; dx < 6; dx++) for (const e of [1, -1]) {
    const cx = at.x + 2 + dx * e, cy = at.y + 2 + r * s
    let ok = true
    for (let i = -5; ok && i <= 5; i++) for (let j = -1; ok && j <= 1; j++) ok = free(cx + i, cy + j)
    if (ok) return [cx, cy]
  }
  return [at.x + 2, at.y + 2]
}
const guards = Object.keys(GUARDS) as Guard[]
function face(g: Game, j: Joust) {
  j.guard = guards[Math.min(2, Math.floor(g.random() * 3))]
  j.hint = g.random() < RIVALS[j.to].read ? j.guard : guards[(guards.indexOf(j.guard) + 1 + Math.floor(g.random() * 2)) % 3]
  j.step = 'mira'; j.until = g.s.time + JOUST.think
}
export function enter(g: Game, p: number, hero: number, to: number, bet: number): string | null {
  if (!RIVALS[to] || !STAKES.includes(bet)) return 'Comando non valido'
  const err = joustError(g, p, bet)
  if (err) return err
  if (!champions(g, p).some(u => u.id === hero)) return 'Il campione non è più disponibile'
  const no = celebrate(g, p, 'torneo')
  if (no) return no
  const me = g.s.players[p], f = me.feast!
  me.res.oro -= bet
  f.spot = strip(g, g.s.buildings.find(b => b.id === f.at)!)
  f.joust = { hero, to, bet, step: 'mira', until: 0, run: 1, mine: 0, theirs: 0, guard: 'alta', hint: 'alta' }
  face(g, f.joust)
  f.until = g.s.time + JOUST.most * (JOUST.think + JOUST.run) + JOUST.rest
  return null
}
export function strike(g: Game, p: number, aim: Aim3): string | null {
  const j = g.s.players[p].feast?.joust, u = g.s.units.find(o => o.id === j?.hero)
  if (!j || !u || j.step !== 'mira') return 'Non è il momento'
  const me = worth(g, u), foe = RIVALS[j.to].skill, his: Aim3 = g.random() < .12 ? 'petto' : g.random() < .35 ? 'elmo' : 'scudo'
  // chi cerca il colpo grosso si scopre
  const bare = aim === 'petto' ? .1 : aim === 'elmo' ? .05 : 0
  const a = g.random() < chance(me, foe, aim, j.guard) ? AIMS3[aim].points : 0
  // se uno dei due cade, la lancia dell'altro non arriva
  const b = a < 9 && g.random() < chance(foe, me, his, 'alta') + bare - .06 ? AIMS3[his].points : 0
  j.last = [a, b]; j.step = 'corsa'; j.until = g.s.time + JOUST.run
  return null
}
export function tickJoust(g: Game, p: number) {
  const s = g.s, me = s.players[p], f = me.feast, j = f?.joust
  if (!f || !j) return
  const u = s.units.find(o => o.id === j.hero && o.hp > 0)
  if (j.step !== 'fine' && (!u || me.siege !== undefined)) {
    me.res.oro += j.bet
    note(g, p, 'La giostra è sospesa: la scommessa è resa')
    delete me.feast
    return
  }
  if (s.time < j.until) return
  if (j.step === 'mira') { strike(g, p, 'scudo'); return }
  if (j.step === 'fine') { f.until = s.time; return }
  const [a, b] = j.last!
  j.mine += a; j.theirs += b
  const last = a >= 9 || b >= 9 || (j.run >= JOUST.runs && j.mine !== j.theirs) || j.run >= JOUST.most
  if (!last) { j.run++; face(g, j); return }
  j.step = 'fine'; j.until = s.time + JOUST.rest; f.until = j.until + 1
  j.won = j.mine === j.theirs ? null : j.mine > j.theirs
  const r = RIVALS[j.to]
  if (j.won === null) { me.res.oro += j.bet; note(g, p, 'Pari dopo cinque corse: gli araldi rendono la scommessa'); return }
  if (j.won) {
    const gold = Math.round(j.bet * r.pays)
    me.res.oro += j.bet + gold
    u!.kills = Math.max(u!.kills ?? 0, RANKS[Math.min(RANKS.length - 1, g.rank(u!))])
    mood(g, p, 'Campione in lizza', 6, 100)
    renown(g, p, 'torneo')
    note(g, p, `${r.name} è battuto!${gold ? ` La scommessa rende ${gold} monete` : ' Il vostro campione sale di grado'}`)
  } else {
    u!.hp -= UNITS[u!.kind].hp * JOUST.hurt * .9
    mood(g, p, 'Campione battuto', -3, 60)
    note(g, p, `${r.name} vince la giostra${j.bet ? `: perdete ${j.bet} monete` : ''}`)
  }
}
/** Dove sono i due cavalieri: lungo la lizza (da −1 a 1), da che parte guardano, a che punto della corsa, e se uno è a terra. */
export function riders(j: Joust, time: number): { x: number; way: 1 | -1; gallop: number; low: number; fall: number }[] {
  const k = j.step === 'corsa' ? Math.max(0, Math.min(1, 1 - (j.until - time) / JOUST.run)) : 0, hit = JOUST.hit / JOUST.run, even = j.run % 2 === 0
  // si parte piano, ci si incontra a metà, e si rallenta in fondo
  const along = k < hit ? (k / hit) ** 1.6 * .5 : .5 + (1 - (1 - (k - hit) / (1 - hit)) ** 1.8) * .5
  return [0, 1].map(who => {
    const way = ((who === 0) !== even ? 1 : -1) as 1 | -1, beaten = !!j.last && (j.step === 'corsa' ? k > hit : j.step === 'fine') && j.last[1 - who] >= 9
    const far = j.step === 'fine' ? 1 : along, x = way * (far * 2 - 1)
    return { x, way, gallop: j.step === 'corsa' && k > 0 && k < .97 ? far * 2 * JOUST.half : 0, low: j.step === 'corsa' ? Math.min(1, Math.max(0, k * 5)) * (k > hit ? Math.max(0, 1 - (k - hit) * 5) : 1) : 0,
      fall: beaten ? j.step === 'fine' ? 1 : Math.min(1, (k - hit) / (1 - hit) * 2.6) : 0 }
  })
}
