/** Consigli per costruire: quel che serve adesso, visto quel che c'è, le scorte e quanto è cresciuto il castello. */
import { quarry } from './fauna'
import { gatherings } from './borghi'
import { shoreNear } from './porti'
import { heard } from './gallerie'
import { BASE, capped, ration, ruleOf } from './bylaws'
import { idx } from './path'
import { PEOPLES, BUILDINGS, BKind, Cost, MAP, Res, UKind, UNITS } from './data'
import type { Building, Game, Unit } from './game'
import { fullHp } from './state'
import { ENOUGH, odds, realmName, times } from './world'

export interface Advice {
  /** L'edificio da posare o la truppa da reclutare. */
  kind: BKind | UKind
  why: string
  urgent: boolean
  /** Quel che manca per pagarlo. */
  lacks: [Res, number][]
  /** Invece di costruire: apre il riquadro di un edificio che c'è già, o sceglie l'esercito. */
  instead?: 'riquadro' | 'esercito' | 'ripara' | 'mura'
  /** Dove, se conta. */
  at?: [number, number]
}
export interface Growth { name: string; n: number; next: string | null; /** Passi fatti e da fare per il grado successivo. */ done: number; of: number }

type Step = [what: BKind | 'soldati', n: number, why: string]
/** I gradi del castello, e cosa serve per arrivare al successivo. */
export const GROWTH: { name: string; steps: Step[] }[] = [
  { name: 'Accampamento', steps: [['boscaiolo', 1, 'Il legno serve a tutto: è il primo passo'], ['orto', 2, 'Pane subito, senza lavorazione'], ['casa', 1, 'Più abitanti, più braccia']] },
  { name: 'Villaggio', steps: [['cava', 1, 'La pietra diventa mura e torri'], ['casa', 3, 'Operai e soldati vengono dagli abitanti'], ['caserma', 1, 'Senza, niente soldati'], ['soldati', 4, 'Una prima guardia per la rocca']] },
  { name: 'Borgo', steps: [['muro', 8, 'Ferma chi arriva a piedi'], ['porta', 1, 'Da qui passano solo i vostri'], ['scala', 1, 'Sulle mura si sale solo da una scala'], ['mercato', 1, 'Vende il troppo, compra quel che manca'], ['cappella', 1, 'Alza l’animo, senza consumi'], ['soldati', 8, 'Le mura vuote non fermano nessuno']] },
  { name: 'Fortezza', steps: [['torre', 2, 'Gittata maggiore e posto per una balista'], ['miniera', 1, 'Il ferro per le spade'], ['fabbro', 1, 'Spade per spadaccini e cavalieri'], ['forno', 1, 'Con fattoria e mulino rende più di molti orti'], ['soldati', 14, 'Abbastanza per tenere le mura e uscire']] },
  { name: 'Roccaforte', steps: [['officina', 1, 'Macchine d’assedio e genieri'], ['granaio', 1, 'Sotto assedio il pane dura di più'], ['casa', 7, 'Un esercito grande chiede molta gente'], ['soldati', 24, 'Un esercito che può assediare']] },
]

const count = (g: Game, p: number, kind: BKind) => g.owned(p).filter(b => b.kind === kind).length
const men = (g: Game, p: number) => g.soldiers(p).filter(u => u.kind !== 'signore' && !UNITS[u.kind].machine).length
const have = (g: Game, p: number, what: Step[0]) => what === 'soldati' ? men(g, p) : count(g, p, what)

/** A che punto è il castello. */
export function growth(g: Game, p: number): Growth {
  const n = GROWTH.findIndex(s => s.steps.some(([k, need]) => have(g, p, k) < need))
  if (n < 0) return { name: 'Cittadella', n: GROWTH.length, next: null, done: 1, of: 1 }
  const steps = GROWTH[n].steps
  return { name: GROWTH[n].name, n, next: GROWTH[n + 1]?.name ?? 'Cittadella', done: steps.filter(([k, need]) => have(g, p, k) >= need).length, of: steps.length }
}

/** Pane al secondo, in più o in meno. */
export function breadFlow(g: Game, p: number) {
  const s = g.s.players[p], zeal = g.zeal(p)
  let flow = -s.pop * .08 * BASE.eat[ration(g, p)]
  for (const b of g.owned(p)) {
    if (!b.active) continue
    if (b.kind === 'orto') flow += BUILDINGS.orto.rate! * zeal * g.season()[1]
    if (b.kind === 'forno' && s.res.farina > 1) flow += BUILDINGS.forno.rate! * zeal * BASE.loaf[ruleOf(s, 'farina')]
    if (b.kind === 'cacciatore') flow += Math.min(.7, quarry(g, b.x, b.y) * .1)
    if (b.kind === 'taverna') flow -= .2 * BASE.ale[ruleOf(s, 'mescita')]
  }
  return flow
}

/** Selvaggina abbastanza vicina alla rocca da valere una capanna. */
const wild = (g: Game, p: number) => { const k = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p); return !!k && quarry(g, k.x, k.y) >= 4 }
/** L'anello che manca alla catena del pane; con pochi orti si comincia da quelli. */
function food(g: Game, p: number): [BKind, string] {
  const r = g.s.players[p].res, n = (k: BKind) => count(g, p, k)
  if (n('orto') < 4 && !n('forno')) return ['orto', '']
  if (!n('fattoria')) return ['fattoria', ': il grano è il primo anello del forno']
  if (!n('mulino')) return ['mulino', ': macina il grano che avete']
  if (!n('forno')) return ['forno', ': la farina aspetta']
  if (r.farina > 20) return ['forno', ': la farina avanza']
  if (r.grano > 20) return ['mulino', ': il grano avanza']
  return ['fattoria', ': ai mulini manca grano']
}

/** La truppa che si può armare con quel che c'è, o la bottega che manca per armarla. */
function muster(g: Game, p: number): BKind | UKind {
  const r = g.s.players[p].res, bows = g.soldiers(p).filter(u => u.kind === 'arciere').length
  if (r.spade >= 1 && r.oro >= UNITS.spadaccino.cost.oro!) return 'spadaccino'
  if (r.archi >= 1 && (r.lance < 1 || bows * 2 < men(g, p))) return 'arciere'
  if (r.lance >= 1) return 'lanciere'
  return count(g, p, 'arcaio') <= count(g, p, 'lanciaio') ? 'arcaio' : 'lanciaio'
}

/** I nemici in vista vicino ai nostri edifici. */
export function threat(g: Game, p: number): Unit[] {
  const own = g.owned(p)
  return g.s.units.filter(u => u.hp > 0 && u.kind !== 'esploratore' && u.kind !== 'carovana' && g.hostile(p, u.owner) && !g.hidden(u, p) && own.some(b => Math.abs(b.x - u.x) < 15 && Math.abs(b.y - u.y) < 15))
}
const STONE: BKind[] = ['porta', 'torre', 'muro', 'rocca']
/** Che cosa fare durante uno scontro, guardando chi arriva. */
function battle(g: Game, p: number, foes: Unit[], say: (kind: BKind | UKind, score: number, why: string, instead?: Advice['instead'], at?: [number, number]) => void) {
  const own = g.soldiers(p).filter(u => !UNITS[u.kind].machine), part = (f: (u: Unit) => boolean) => foes.filter(f).length / foes.length
  const horse = part(u => !!UNITS[u.kind].mounted), engines = part(u => !!UNITS[u.kind].machine), heavy = part(u => (UNITS[u.kind].armor ?? 0) >= .3), shots = part(u => UNITS[u.kind].range > 2 && !UNITS[u.kind].machine)
  if (g.owned(p).some(b => b.kind === 'caserma')) {
    // chi li ferma meglio, e perché; se manca il necessario si passa al seguente
    const picks: [UKind, number, string][] = [
      ['picchiere', horse * 1.6, 'Arriva cavalleria: le picche le fanno il triplo dei danni'],
      ['cavaliere', engines * 1.5, 'Arrivano macchine: i cavalieri le raggiungono prima che tirino'],
      ['balestriere', heavy * 1.4, 'Arrivano corazzati: i dardi passano le armature'],
      ['cavaliere', shots * 1.1, 'Arrivano tiratori: la cavalleria li travolge'],
      ['arciere', .35, 'Fanteria leggera: gli arcieri la fermano da lontano'],
    ]
    const fit = picks.filter(o => o[1] >= .35).sort((a, b) => b[1] - a[1]), ready = fit.find(([k]) => g.canAfford(UNITS[k].cost, p))
    if (own.length < foes.length * 1.5 || horse + heavy + engines > .5) {
      const [kind, , why] = ready ?? fit[0]
      if (ready || own.length >= foes.length) say(kind, 95, why)
      else { const k = muster(g, p); if (isUnit(k)) say(k, 95, `${own.length} soldati contro ${foes.length}: servono rinforzi`) }
    }
  }
  const archers = own.filter(u => UNITS[u.kind].range > 2 && !UNITS[u.kind].mounted), low = archers.filter(u => !['muro', 'torre', 'porta'].includes(g.occ.get(u.tile)?.kind ?? ''))
  if (low.length >= 2 && g.owned(p).some(b => b.kind === 'scala')) say('arciere', 89, `${low.length} tiratori a terra: dalle mura tirano più lontano, al riparo`, 'mura')
  const hurt = g.owned(p).filter(b => STONE.includes(b.kind) && b.hp < fullHp(b) * .6)
  if (!hurt.length) return
  // prima il pezzo più malconcio tra quelli che si possono toccare adesso
  const worst = (list: Building[]) => list.sort((a, b) => a.hp / fullHp(a) - b.hp / fullHp(b))[0]
  const free = worst(hurt.filter(b => !g.repairError(b.x, b.y, p))), b = free ?? worst(hurt), left = Math.round(b.hp / fullHp(b) * 100)
  say(b.kind, free ? 93 : 81, free ? `Resistenza al ${left}%: rialzatela ora, prima che ceda` : `Resistenza al ${left}%: allontanate i nemici, poi si ripara`, 'ripara', [b.x, b.y])
}

const isUnit = (k: string): k is UKind => k in UNITS
export function advise(g: Game, p: number, most = 6): Advice[] {
  const s = g.s.players[p], r = s.res, n = (k: BKind) => count(g, p, k), f = Math.floor
  if (s.out) return []
  const out: (Advice & { score: number })[] = []
  const say = (kind: BKind | UKind, score: number, why: string, instead?: Advice['instead'], at?: [number, number]) => {
    // chi guida un altro popolo addestra i suoi
    if (isUnit(kind) && s.people) kind = PEOPLES[s.people].instead[kind] ?? kind
    if (out.some(a => a.kind === kind && a.instead === instead)) return
    if (!instead && !isUnit(kind) && g.locked(kind as BKind, p)) return
    const cost: Cost = instead === 'ripara' ? g.repairCost(g.occ.get(at![1] * MAP + at![0])!) : instead ? {} : isUnit(kind) ? UNITS[kind].cost : BUILDINGS[kind as BKind].cost
    const lacks = Object.entries(cost).filter(([k, c]) => r[k as Res] < c).map(([k, c]) => [k as Res, Math.ceil(c - r[k as Res])] as [Res, number])
    out.push({ kind, why, urgent: score >= 80, lacks, instead, at, score })
  }
  const room = g.housing(p), stuck = g.owned(p).filter(b => BUILDINGS[b.kind].workers && !b.active && b.kind !== 'taverna' && !capped(s, b)).length
  const full = s.pop >= room - 1, flow = breadFlow(g, p), left = flow < -.02 ? r.pane / -flow : Infinity

  // prima ciò che ferma il regno
  if (!n('boscaiolo')) say('boscaiolo', 100, GROWTH[0].steps[0][2])
  else if (r.legno < 25 && n('boscaiolo') < 4) say('boscaiolo', 72, `Restano ${f(r.legno)} di legno: ne serve un altro`)
  if (left < 300) {
    const [kind, link] = food(g, p), min = Math.round(left / 60)
    say(kind, left < 150 ? 96 : 82, (min < 1 ? 'Il pane sta finendo' : `Pane per ${min} minut${min === 1 ? 'o' : 'i'}`) + link)
  }
  if (stuck && full) say('casa', 92, stuck === 1 ? 'Un edificio fermo: mancano braccia' : `${stuck} edifici fermi: mancano braccia`)
  else if (full) say('casa', 84, `Case piene: ${f(s.pop)} su ${room}`)
  if (g.moraleTarget(p) < 50) {
    if (s.tax > 1) say('rocca', 90, 'L’animo scende: abbassate le tasse dalla rocca', 'riquadro')
    else if (n('cappella') < 2) say('cappella', 86, 'L’animo scende: senza, la gente non arriva')
    else if (n('taverna') < 2) say('taverna', 86, 'L’animo scende: senza, la gente non arriva')
    else say('giardino', 80, 'L’animo scende: un giardino lo rialza')
  } else if (r.oro < 20 && s.tax === 0) say('rocca', 74, 'Le casse sono vuote: mettete le tasse', 'riquadro')
  if (s.siege !== undefined && n('granaio') < 2) say('granaio', 94, 'Siete accerchiati: il pane dura di più')
  // il nemico è alle porte: la truppa giusta, chi sale sulle mura, che cosa rialzare
  const foes = threat(g, p)
  if (foes.length) battle(g, p, foes, say)

  // poi i passi verso il grado successivo
  const at = growth(g, p), steps = GROWTH[at.n]?.steps ?? []
  steps.forEach(([what, need, why], i) => {
    const now = have(g, p, what)
    if (now >= need) return
    const tally = need > 1 ? ` (${now}/${need})` : '', score = 70 - i * 3
    if (what === 'soldati') { if (n('caserma')) say(muster(g, p), score, why + tally) }
    else if (what === 'forno') { const k = !n('fattoria') ? 'fattoria' : !n('mulino') ? 'mulino' : 'forno'; say(k, score, why) }
    else say(what, score, why + tally)
  })
  // infine ciò che completa
  if (n('torre') && n('muro') >= 8 && g.owned(p).some(b => (b.kind === 'porta' || b.kind === 'torre') && !b.up) && r.pietra > 40) say('porta', 44, 'Pietra d’avanzo: i merli danno un terzo di resistenza in più', 'riquadro')
  if (r.pietra < 15 && n('cava') && n('cava') < 3 && at.n >= 2) say('cava', 52, `Restano ${f(r.pietra)} di pietra`)
  if (n('officina') && g.s.mode !== 'solo' && !g.soldiers(p).some(u => u.kind === 'catapulta')) say('catapulta', 48, 'Apre brecce nelle mura avversarie')
  // si marcia quando le forze bastano davvero, non a un numero fisso di uomini
  const war = g.s.mode !== 'solo' && !g.s.training && men(g, p) >= 13
  const o = war ? odds(g, p, g.soldiers(p).filter(u => u.kind !== 'signore')) : null
  if (o && o.ratio >= ENOUGH) say('signore', 46, `Forze ${times(o.ratio)} su ${realmName(g, o.to)}: è ora di marciare`, 'esercito')
  else if (o && n('caserma')) say(muster(g, p), 45, `Forze ${times(o.ratio)} su ${realmName(g, o.to)}: per un assalto serve almeno ${times(ENOUGH)}`)
  else if (war && !o && men(g, p) >= 40) say('signore', 46, `${men(g, p)} uomini: mandate un esploratore, poi marciate`, 'esercito')
  if (g.s.buildings.some(b => b.owner === p && b.kind === 'fossato' && g.dry.has(idx(b.x, b.y)))) say('pozzo', 43, 'Il fossato è asciutto: un pozzo accanto lo riempie')
  if (g.s.rules?.tactics && heard(g, p).length) say('catino', 90, 'Scavano sotto le mura: dal catino mandate giù quattro uomini', 'riquadro')
  if (g.s.rules?.tactics && at.n >= 2 && n('fossato') >= 12 && !g.dry.size && !n('chiusa')) say('chiusa', 25, 'Allaga il campo davanti alle mura quando il nemico è lì')
  if (g.s.rules?.tactics && at.n >= 2 && n('muro') >= 8 && !n('catino') && g.s.units.some(u => UNITS[u.kind].digger && g.hostile(p, u.owner))) say('catino', 47, 'Il nemico ha genieri: il catino sente dove scavano')
  if (n('muro') >= 8 && !n('fossato')) say('fossato', 30, 'Davanti alle mura rallenta l’assalto')
  if (n('porta') && !n('pece')) say('pece', 28, 'Davanti alla porta: brucia chi ci passa sopra')
  if (at.n >= 1 && !n('porto') && g.s.sky !== 'inverno' && shoreNear(g, p)) say('porto', 26, 'C’è acqua vicina: pesce sicuro, navi mercantili e sbarchi')
  if (at.n >= 1 && !n('ospedale') && (g.s.stats[p]?.lost ?? 0) >= 4) say('ospedale', 38, 'Metà di chi cade vicino torna in servizio')
  if (n('mercato') && !n('locanda') && g.s.rules?.world && (g.s.dens?.length || (g.s.players[p].fame ?? 0) >= 0) && g.s.units.some(u => u.owner === p && u.trip)) say('locanda', 33, g.s.dens?.length ? 'A mezza strada: cavalli freschi, e i briganti stanno alla larga' : 'A mezza strada: le carovane vanno più svelte e rendono di più')
  if (n('mercato') && !n('casello') && at.n >= 1 && g.s.rules?.world && men(g, p) >= 6) say('casello', 31, 'Sulla strada, lontano dalla rocca: i viandanti pagano, più la strada è sicura')
  if (n('orto') >= 2 && !n('cacciatore') && wild(g, p)) say('cacciatore', 44, 'Nei boschi qui vicino c’è selvaggina: carne anche d’inverno')
  if (g.s.rules?.tactics && !n('canile') && n('muro') >= 10 && threat(g, p).length) say('canile', 40, 'Due cani sentono sabotatori e chi striscia di notte')
  if (g.s.rules?.tactics && g.sky.dark > .45 && !g.s.players[p].lights && r.legno > 60 && n('muro') >= 6 && threat(g, p).length) say('porta', 58, 'È notte e il nemico è vicino: accendete le torce sulle mura', 'riquadro')
  if (n('porto') && g.s.boats?.some(b => g.hostile(p, b.owner) && b.kind === 'guerra') && g.owned(p).some(b => b.kind === 'porto' && !b.up) && r.pietra > 45) say('porto', 36, 'Galee nemiche: fortificate il molo dal riquadro del porto')
  if (n('porto') && !n('faro') && g.s.boats?.some(b => g.hostile(p, b.owner))) say('faro', 34, 'Navi nemiche in giro: un faro le avvista e le brucia')
  const young = gatherings(g, p).find(o => o.homes.length === 2)
  if (young) say('casa', 27, `Un’altra casa vicino: ${BUILDINGS[young.hub.kind].name.toLowerCase()} e tre case fanno un borgo`)
  if (g.s.rules?.tactics && n('porto') && !n('cantiere') && g.s.boats?.some(b => b.owner === p && b.kind === 'guerra')) say('cantiere', 29, 'Rifà le galee in fretta, ne arma due in più e le migliora')
  if (g.s.ruins?.some(o => o.owner === p) && n('casa') >= 3 && r.pietra > 30 && r.oro > 30 && g.owned(p).some(b => b.kind === 'casa' && !b.up)) say('casa', 42, 'I tetti di tegole prendono fuoco di rado: dal riquadro, a tutte le case', 'riquadro')
  if (at.n >= 2 && !n('taverna')) say('taverna', 27, 'Alza l’animo, e da qui partono le spie')
  // a parità di bisogno, prima quel che ci si può permettere
  return out.sort((a, b) => (b.score - (b.lacks.length && b.score < 80 ? 6 : 0)) - (a.score - (a.lacks.length && a.score < 80 ? 6 : 0)))
    .slice(0, most).map(({ score: _, ...a }) => a)
}
