/** Ordini agli edifici: regole che restano finché non si cambiano, e azioni che costano e poi si aspettano. */
import { BKind, BUILDINGS, CHASE, Cost, LORDS, LOT, MAP, PRICES, RANKS, REFITS, RefitId, Res, UNITS, TRADE, FAIR } from './data'
import type { Building, Game } from './game'
import { trade, tradeError } from './porti'
import { dock, dockError, refitError, refitNext } from './cantiere'
import { admiral, craftError, craftIt, type Craft } from './flotta'
import { celebrate, clearing } from './feasts'
import { caravanError, depart } from './carovane'
import { rouse } from './ospedale'
import { resent } from './tactics'
import { DEEDS_OF, renown, tickFame } from './fame'
import { mood, note } from './world'

export type RuleId = 'razioni' | 'scorta' | 'farina' | 'mescita' | 'dazio' | 'lavori' | 'scuola' | 'pedaggio'
export interface Rule { at: BKind; name: string; /** Scelta di partenza. */ base: number; options: { name: string; about: string }[] }
export const RULES: Record<RuleId, Rule> = {
  razioni: { at: 'granaio', name: 'Razioni', base: 2, options: [
    { name: 'Nessuna', about: 'non si mangia: animo −30' }, { name: 'Mezze', about: 'metà del pane: animo −10' },
    { name: 'Piene', about: 'il solito pane' }, { name: 'Doppie', about: 'il doppio del pane: animo +10' }] },
  scorta: { at: 'granaio', name: 'Scorta intoccabile', base: 0, options: [
    { name: 'No', about: 'si consuma tutto' }, ...[50, 100, 200].map(n => ({ name: String(n), about: `sotto ${n} pani: mezze razioni, taverne chiuse, niente reclute che costano pane` }))] },
  farina: { at: 'forno', name: 'Che pane', base: 1, options: [
    { name: 'Nero', about: 'rende un terzo in più: animo −5' }, { name: 'Comune', about: 'il pane di sempre' }, { name: 'Bianco', about: 'rende un terzo in meno: animo +6' }] },
  mescita: { at: 'taverna', name: 'Mescita', base: 1, options: [
    { name: 'Annacquata', about: 'metà consumo, animo +4 a taverna' }, { name: 'Normale', about: 'animo +8 a taverna' }, { name: 'Botti aperte', about: 'triplo consumo, animo +12, ma si lavora il 5% in meno' }] },
  dazio: { at: 'mercato', name: 'Dazio', base: 1, options: [
    { name: 'Franco', about: 'la fiera non rende, animo +5' }, { name: 'Giusto', about: 'la fiera rende 25 oro' }, { name: 'Pesante', about: 'la fiera rende 60 oro, animo −7' }] },
  lavori: { at: 'prigione', name: 'Prigionieri', base: 1, options: [
    { name: 'In cella', about: 'metà pane, nessun lavoro' }, { name: 'Al lavoro', about: '+2% di produzione ciascuno' }, { name: 'Alle cave', about: '+4% ciascuno, ma ogni tanto uno scappa' }] },
  pedaggio: { at: 'casello', name: 'Pedaggio', base: 1, options: [
    { name: 'Franco', about: 'non rende, ma dove la strada è sicura la fama cresce' }, { name: 'Equo', about: 'fino a 0,4 oro al secondo; 8 oro da ogni carovana straniera' }, { name: 'Esoso', about: 'fino a 0,75 oro al secondo e 18 a carovana, animo −4' }] },
  scuola: { at: 'caserma', name: 'Addestramento', base: 1, options: [
    { name: 'Svelto', about: 'reclute più rapide, ma escono stanche e ferite' }, { name: 'Solito', about: 'una recluta ogni secondo e mezzo' }, { name: 'Severo', about: 'il triplo del tempo: escono già veterane' }] },
}
export const LIMITS = [0, 50, 100, 200, 400]
export const BASE = { hunger: [-30, -10, 0, 10], eat: [0, .5, 1, 2], loaf: [1.33, 1, .67], loafMood: [-5, 0, 6], ale: [.5, 1, 3], cheer: [-4, 0, 4], fair: [0, 25, 60], fairMood: [5, 0, -7], zeal: [0, 1, 2], pace: [.55, 1, 3], sell: 10, flee: .004, weak: .7 }

export type DeedId = 'granai' | 'dicerie' | 'reclutatore' | 'decima' | 'veglia' | 'piazza' | 'interroga' | 'esempio' | 'erbe' | 'leva' | 'filo' | 'turno' | 'nave' | 'rientro' | 'carovana' | 'scorta' | 'battuta' | RefitId | Craft
interface Act { name: string; about: string; at: BKind[]; cost: Cost; again: number; war?: boolean }
export const ACTS: Record<DeedId, Act> = {
  granai: { name: 'Aprite i granai', about: 'animo +12', at: ['granaio'], cost: { pane: 70 }, again: 150 },
  dicerie: { name: 'Dicerie', about: 'il nemico più vicino perde 8 di animo', at: ['taverna'], cost: { oro: 30 }, again: 150, war: true },
  reclutatore: { name: 'Giro di bevute', about: 'arrivano tre abitanti', at: ['taverna'], cost: { oro: 20, pane: 20 }, again: 120 },
  decima: { name: 'Decima', about: 'un oro per abitante, animo −9', at: ['cappella'], cost: {}, again: 180 },
  veglia: { name: 'Veglia d’armi', about: 'per un minuto nessuno ha paura', at: ['cappella'], cost: { oro: 25 }, again: 150 },
  piazza: { name: 'Esecuzione in piazza', about: 'un prigioniero: odio per il nemico, i vostri colpiscono il 15% più forte', at: ['prigione'], cost: {}, again: 120, war: true },
  interroga: { name: 'Fate parlare', about: 'un pasto caldo a un prigioniero: racconta tutto del suo regno', at: ['prigione'], cost: { pane: 15 }, again: 120, war: true },
  esempio: { name: 'Ladro alla gogna', about: 'produzione +12%, animo −6', at: ['gogna'], cost: {}, again: 150 },
  erbe: { name: 'Raccogliete le erbe', about: 'cura chi è vicino alla rocca, e fa alzare chi è a letto', at: ['giardino', 'ospedale'], cost: {}, again: 100 },
  leva: { name: 'Leva contadina', about: 'tre lancieri subito, animo −10', at: ['casa'], cost: { pane: 20 }, again: 180 },
  filo: { name: 'Affilate le lame', about: 'in mischia +12% per due minuti', at: ['fabbro'], cost: { ferro: 10 }, again: 180 },
  turno: { name: 'Doppio turno', about: 'questa risorsa rende il doppio per un minuto, animo −5', at: ['boscaiolo', 'cava', 'orto', 'fattoria', 'mulino', 'forno', 'miniera', 'arcaio', 'lanciaio', 'fabbro', 'porto'], cost: { pane: 12 }, again: 150 },
  galea: { name: 'Galea da guerra', about: 'dà la caccia alle barche nemiche e tira su chi sta a riva', at: ['porto'], cost: { legno: 60, oro: 40 }, again: 20 },
  brulotto: { name: 'Brulotto', about: 'una barca in fiamme: va da sola contro la nave o il porto nemico più vicino', at: ['porto'], cost: { legno: 30, oro: 25 }, again: 20, war: true },
  catena: { name: 'Catena del porto', about: 'chiude l’imbocco: chi vuole entrare deve prima spezzarla', at: ['porto'], cost: { legno: 20, ferro: 15 }, again: 30 },
  nave: { name: 'Nave mercantile', about: 'porta il pane lontano e torna con l’oro: più è lungo il viaggio, più rende', at: ['porto'], cost: { pane: 40 }, again: 20 },
  battuta: { name: 'Battuta col signore', about: 'il signore guida la caccia: per un po’ si va più lontano, non si sbaglia un colpo e l’animo sale di 6', at: ['cacciatore'], cost: { pane: CHASE.cost }, again: CHASE.again },
  carovana: { name: 'Carovana', about: 'va in un altro paese e torna con l’oro: più strada, più guadagno. Il nemico può assalirla', at: ['mercato'], cost: { legno: 10, pane: 20 }, again: 60 },
  scorta: { name: 'Carovana con scorta', about: `partono anche i ${TRADE.guard} soldati liberi più vicini`, at: ['mercato'], cost: { legno: 10, pane: 20 }, again: 60 },
  scafo: { name: REFITS.scafo.name, about: 'le galee reggono il 40% in più', at: ['cantiere'], cost: { legno: 80, ferro: 20 }, again: 0 },
  remi: { name: REFITS.remi.name, about: 'le galee vanno un quarto più veloci', at: ['cantiere'], cost: { legno: 50, oro: 40 }, again: 0 },
  balistone: { name: REFITS.balistone.name, about: 'colpisce un terzo più forte, e più lontano', at: ['cantiere'], cost: { legno: 40, ferro: 25 }, again: 0 },
  pelli: { name: REFITS.pelli.name, about: 'brulotti e frecce incendiarie fanno molto meno', at: ['cantiere'], cost: { pane: 40, oro: 30 }, again: 0 },
  mangano: { name: REFITS.mangano.name, about: 'le galee ferme battono mura, torri e porti in riva', at: ['cantiere'], cost: { legno: 60, ferro: 15 }, again: 0 },
  scale: { name: REFITS.scale.name, about: 'chi sbarca sotto un muro ci appoggia le scale e sale', at: ['cantiere'], cost: { legno: 50 }, again: 0 },
  rientro: { name: 'Galee in cantiere', about: 'quelle malconce rientrano e si rifanno, poi tornano al loro posto', at: ['cantiere'], cost: {}, again: 10 },
}
/** Effetti che passano da soli. */
export type Boon = 'battuta' | 'odio' | 'filo' | 'veglia' | 'esempio' | 'sementi' | 'damasco' | 'pellicce' | Res
export const BOON = { odio: 120, filo: 120, veglia: 60, esempio: 90, turno: 60, hate: 1.15, edge: 1.12, zeal: .12 }

type Me = Game['s']['players'][number]
/** Quel che basta per leggere un regno. */
type Yard = Pick<Game, 's' | 'owned'>
export const ruleOf = (me: Me, id: RuleId) => me.rules?.[id] ?? RULES[id].base
export const boon = (g: Yard, p: number, k: Boon) => (g.s.players[p]?.boons?.[k] ?? 0) > g.s.time
export const bless = (g: Game, p: number, k: Boon, time: number) => { const me = g.s.players[p]; me.boons = { ...me.boons, [k]: g.s.time + time } }
const has = (g: Yard, p: number, k: BKind) => g.s.buildings.some(b => b.owner === p && b.kind === k)

export function decree(g: Game, p: number, id: RuleId, v: number): string | null {
  if (!RULES[id].options[v]) return 'Ordine non valido'
  if (!has(g, p, RULES[id].at)) return `Serve: ${BUILDINGS[RULES[id].at].name}`
  const me = g.s.players[p]
  // le regole più dure si sanno in giro, una volta ogni tanto
  if (((id === 'lavori' && v === 2) || (id === 'razioni' && v === 0)) && ruleOf(me, id) !== v && (me.acts?.voce ?? 0) <= g.s.time) { renown(g, p, id === 'lavori' ? 'cave' : 'fame'); me.acts = { ...me.acts, voce: g.s.time + 60 } }
  me.rules = { ...me.rules, [id]: v }
  return null
}
/** Tetto alla produzione, e se il di più si vende. */
export function cap(g: Game, p: number, res: Res, v: number, sell: boolean): string | null {
  if (!LIMITS.includes(v)) return 'Ordine non valido'
  const me = g.s.players[p]
  me.caps = { ...me.caps, [res]: v }
  me.sells = { ...me.sells, [res]: sell }
  return null
}
/** Il magazzino è pieno: l'edificio si ferma e i suoi operai fanno altro. */
export function capped(me: Me, b: Building) {
  const r = BUILDINGS[b.kind].produces, top = r && me.caps?.[r]
  // chi vende il di più non si ferma
  return !!top && !me.sells?.[r] && me.res[r] >= top
}
export const saving = (me: Me) => { const v = ruleOf(me, 'scorta'); return v > 0 && me.res.pane <= [0, 50, 100, 200][v] }
/** Le razioni di adesso: la scorta, quando è toccata, le dimezza. */
export const ration = (g: Yard, p: number) => { const me = g.s.players[p]; if (!has(g, p, 'granaio')) return 2; const v = ruleOf(me, 'razioni'); return saving(me) ? Math.min(v, 1) : v }
/** Quel che le regole fanno all'animo. */
export function temperOf(g: Yard, p: number): [string, number][] {
  const me = g.s.players[p], out: [string, number][] = []
  if (!me.rules) return out
  const r = ration(g, p)
  if (r !== 2) out.push([`Razioni: ${RULES.razioni.options[r].name.toLowerCase()}`, BASE.hunger[r]])
  if (has(g, p, 'forno') && ruleOf(me, 'farina') !== 1) out.push([`Pane ${RULES.farina.options[ruleOf(me, 'farina')].name.toLowerCase()}`, BASE.loafMood[ruleOf(me, 'farina')]])
  if (has(g, p, 'mercato') && ruleOf(me, 'dazio') !== 1) out.push(['Dazio', BASE.fairMood[ruleOf(me, 'dazio')]])
  if (has(g, p, 'casello') && ruleOf(me, 'pedaggio') === 2) out.push(['Pedaggio esoso', -4])
  const inns = Math.min(2, g.owned(p).filter(b => b.kind === 'taverna' && b.active).length)
  if (inns && ruleOf(me, 'mescita') !== 1) out.push(['Mescita', inns * BASE.cheer[ruleOf(me, 'mescita')]])
  return out
}
/** Quanto pesano sul lavoro. */
export function toil(g: Yard, p: number) {
  const me = g.s.players[p]
  return (boon(g, p, 'esempio') ? BOON.zeal : 0) - (me.rules && ruleOf(me, 'mescita') === 2 && has(g, p, 'taverna') ? .05 : 0)
}
/** Quanto pesano su un colpo. */
export const wrath = (g: Game, p: number, melee: boolean) => (boon(g, p, 'odio') ? BOON.hate : 1) * (melee && boon(g, p, 'filo') ? BOON.edge : 1) * (melee && boon(g, p, 'damasco') ? FAIR.edge : 1)

/** Il regno ostile con la rocca più vicina. */
export function rival(g: Game, p: number) {
  const mine = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
  const far = (b: Building) => mine ? Math.hypot(b.x - mine.x, b.y - mine.y) : 0
  return g.s.buildings.filter(b => b.kind === 'rocca' && g.s.players[b.owner] && !g.s.players[b.owner].out && g.hostile(p, b.owner)).sort((a, b) => far(a) - far(b))[0]?.owner
}
const actKey = (v: DeedId, b: Building) => v === 'turno' ? `turno-${BUILDINGS[b.kind].produces}` : v === 'scorta' ? 'carovana' : v
export function actWait(g: Game, p: number, v: DeedId, b: Building) { return Math.max(0, Math.ceil((g.s.players[p].acts?.[actKey(v, b)] ?? 0) - g.s.time)) }

export function actError(g: Game, p: number, v: DeedId, b?: Building): string | null {
  const a = ACTS[v], me = g.s.players[p]
  if (!b || b.owner !== p || !a.at.includes(b.kind)) return `Serve: ${BUILDINGS[a.at[0]].name}`
  const wait = actWait(g, p, v, b)
  if (wait) return `${a.name}: ancora ${wait} s`
  if (a.war && !(v === 'piazza' && g.s.mode === 'solo') && rival(g, p) === undefined) return 'Nessun nemico a cui pensare'
  if ((v === 'piazza' || v === 'interroga') && !me.prisoners) return 'Nessun prigioniero'
  if (v === 'piazza' && me.feast) return 'La piazza è occupata dalla festa'
  if (v === 'reclutatore' && me.pop + 1 > g.housing(p)) return 'Mancano case'
  if (v === 'leva' && g.hands(p) < 3) return 'Servono tre abitanti liberi'
  if (v === 'dicerie' && !b.active) return 'La taverna è chiusa'
  if (v === 'carovana' || v === 'scorta') { const err = caravanError(g, p, b, v === 'scorta'); if (err) return err }
  if (v === 'erbe' && !wounded(g, p).length && !g.s.wounded?.some(w => w.owner === p && w.bed !== undefined)) return 'Nessun ferito vicino alla rocca'
  if (v === 'galea' || v === 'brulotto' || v === 'catena') { const err = craftError(g, p, v, b); if (err) return err }
  if (v in REFITS) { const err = refitError(g, p, v as RefitId, b); if (err) return err }
  if (v === 'rientro') { const err = dockError(g, p, b); if (err) return err }
  if (v === 'battuta') { if (!b.active) return 'La capanna è chiusa'; if (me.siege !== undefined) return 'Accerchiati: non si esce'; if (!huntsman(g, p, b)) return 'Il signore è troppo lontano' }
  if (v === 'nave') { const err = tradeError(g, p, b); if (err) return err }
  return g.canAfford(a.cost, p) ? null : 'Risorse insufficienti'
}
const huntsman = (g: Game, p: number, b: Building) => g.s.units.find(u => u.owner === p && u.kind === 'signore' && u.hp > 0 && Math.hypot(u.x - b.x, u.y - b.y) < CHASE.near)
function wounded(g: Game, p: number) {
  const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
  return keep ? g.soldiers(p).filter(u => !UNITS[u.kind].machine && u.hp < UNITS[u.kind].hp && Math.hypot(u.x - keep.x, u.y - keep.y) < 16) : []
}

export function perform(g: Game, p: number, v: DeedId, b?: Building): string | null {
  const err = actError(g, p, v, b)
  let err2: string | null = null
  if (err || !b) return err
  // senza strada non si spende niente
  if ((v === 'carovana' || v === 'scorta') && (err2 = depart(g, p, b, v === 'scorta'))) return err2
  const a = ACTS[v], me = g.s.players[p], foe = rival(g, p), now = g.s.time
  g.spend(a.cost, p)
  me.acts = { ...me.acts, [actKey(v, b)]: now + a.again }
  if (v in DEEDS_OF) renown(g, p, v as keyof typeof DEEDS_OF)
  if (v === 'granai') mood(g, p, 'Granai aperti', 12, 100)
  else if (v === 'dicerie') { mood(g, foe!, 'Dicerie', -8, 110); note(g, foe!, 'Nelle taverne girano brutte voci: animo −8') }
  else if (v === 'nave') trade(g, p, b)
  else if (v in REFITS) me.refit = { v: v as RefitId, left: REFITS[v as RefitId].time }
  else if (v === 'rientro') dock(g, p, b)
  else if (v === 'galea' || v === 'brulotto' || v === 'catena') craftIt(g, p, v, b)
  else if (v === 'reclutatore') me.pop = Math.min(g.housing(p), me.pop + 3)
  else if (v === 'decima') { me.res.oro += Math.floor(me.pop); mood(g, p, 'Decima', -9, 110) }
  else if (v === 'veglia') { bless(g, p, 'veglia', BOON.veglia); for (const u of g.soldiers(p)) delete u.fear }
  else if (v === 'piazza') {
    me.prisoners!--
    bless(g, p, 'odio', BOON.odio)
    mood(g, p, 'Odio per il nemico', 4, BOON.odio)
    me.feast = { v: 'piazza', until: now + 18, at: b.id, spot: clearing(g, b) }
    for (const f of g.s.folk ?? []) if (f.owner === p && f.mode !== 'riparo' && f.mode !== 'fuga') { f.path = []; f.mode = 'giro'; f.rest = g.random(); delete f.job }
    // dall'altra parte si trema, ma non si dimentica
    if (foe === undefined) return null
    mood(g, foe, 'I nostri in piazza', -5, 90)
    for (const u of g.soldiers(foe)) if (g.s.rules?.war && !UNITS[u.kind].machine && u.kind !== 'signore') u.fear = Math.min(60, (u.fear ?? 0) + 12)
    resent(g, foe, p)
    note(g, foe, 'Un vostro uomo è stato giustiziato in piazza')
    if (g.isBot(foe)) g.say(g.s.bots!.find(o => o.p === foe)!, 'piazza')
  } else if (v === 'interroga') { me.news = { to: foe!, until: now + 90 }; note(g, p, 'Il prigioniero ha parlato: per un minuto e mezzo si vede tutto') }
  else if (v === 'esempio') { bless(g, p, 'esempio', BOON.esempio); mood(g, p, 'Gogna', -6, BOON.esempio) }
  else if (v === 'erbe') { rouse(g, p); for (const u of wounded(g, p)) u.hp = Math.min(UNITS[u.kind].hp, u.hp + UNITS[u.kind].hp * .35) }
  else if (v === 'leva') {
    const near = g.freeNear(Math.floor(b.x), Math.floor(b.y) + 3, new Set(g.s.units.map(u => u.tile)))
    for (let i = 0; i < 3; i++) { const at = i ? g.freeNear(near % MAP, Math.floor(near / MAP), new Set(g.s.units.map(u => u.tile))) : near; g.spawn('lanciere', at % MAP, Math.floor(at / MAP), p) }
    g.s.stats[p].recruited += 3
    mood(g, p, 'Leva', -10, 120)
  } else if (v === 'filo') bless(g, p, 'filo', BOON.filo)
  else if (v === 'battuta') { bless(g, p, 'battuta', CHASE.time); mood(g, p, 'Battuta di caccia', CHASE.mood, CHASE.time + 45); const lord = huntsman(g, p, b)!; g.order([lord.id], Math.floor(b.x), Math.floor(b.y) + 3, p) }
  else if (v === 'turno') { bless(g, p, BUILDINGS[b.kind].produces!, BOON.turno); mood(g, p, 'Doppio turno', -5, BOON.turno) }
  return null
}

/** Ogni tanto: vendite del di più, prigionieri che scappano, ordini dei signori del computer. */
export function tickBylaws(g: Game, dt: number) {
  const every = (n: number, p: number) => Math.floor((g.s.time + p) / n) !== Math.floor((g.s.time + p - dt) / n)
  tickFame(g, dt)
  g.s.players.forEach((me, p) => {
    if (me.out) return
    for (const [k, until] of Object.entries(me.boons ?? {})) if (until <= g.s.time) delete me.boons![k as Boon]
    if (every(BASE.sell, p) && me.siege === undefined && g.s.buildings.some(b => b.owner === p && b.kind === 'mercato' && b.active))
      for (const [r, on] of Object.entries(me.sells ?? {}) as [Res, boolean][]) {
        const top = me.caps?.[r]
        if (on && top && r in PRICES && me.res[r] >= top + LOT) g.trade(r, true, p)
      }
    if (me.prisoners && ruleOf(me, 'lavori') === 2 && me.rules && g.random() < BASE.flee * dt * me.prisoners) { me.prisoners--; note(g, p, 'Un prigioniero è scappato dalle cave') }
    const bot = g.s.bots?.find(b => b.p === p)
    if (!bot || g.s.training || !every(5, p)) return
    // anche loro stringono la cinghia, o fanno festa quando il pane avanza
    if (has(g, p, 'mercato')) decree(g, p, 'dazio', me.morale < 45 ? 0 : me.morale > 70 && me.res.oro < 200 ? 2 : 1)
    if (me.morale < 48 && !me.feast) for (const v of ['banchetto', 'processione'] as const) if (!celebrate(g, p, v)) break
    if (has(g, p, 'granaio')) decree(g, p, 'razioni', me.res.pane < 30 ? 1 : me.res.pane > 350 ? 3 : 2)
    // il magazzino pieno non serve: ci si ferma, o si vende se c'è un mercato e manca l'oro
    for (const [r, top] of [['legno', 400], ['pietra', 400], ['grano', 100], ['farina', 100]] as const) if (me.caps?.[r] !== top || !!me.sells?.[r] !== (r in PRICES && me.res.oro < 120)) cap(g, p, r, top, r in PRICES && me.res.oro < 120)
    const quay = me.res.pane > 160 && me.res.oro < 500 && g.s.buildings.find(b => b.owner === p && b.kind === 'porto')
    if (quay) perform(g, p, 'nave', quay)
    // una carovana, se in giro è tranquillo
    const market = g.s.time > 300 && me.siege === undefined && me.res.pane > 90 && g.random() < .12 && g.s.buildings.find(b => b.owner === p && b.kind === 'mercato')
    if (market) perform(g, p, g.soldiers(p).length > 10 ? 'scorta' : 'carovana', market)
    const port = g.s.rules?.tactics && g.s.difficulty !== 'facilissimo' && g.s.time > 300 && g.s.buildings.find(b => b.owner === p && b.kind === 'porto'), arm = port && admiral(g, p, port, LORDS[bot.lord].level === 'difficile')
    if (port && arm) perform(g, p, arm, port)
    const next = port && refitNext(g, p)
    if (next) perform(g, p, next[0], next[1])
    if (g.s.difficulty === 'facilissimo' || g.s.time < 300 || g.random() > .05) return
    const at = (k: BKind) => g.s.buildings.find(b => b.owner === p && b.kind === k)
    if (bot.lord === 'corvo' && me.prisoners) perform(g, p, 'piazza', at('prigione'))
    else if (bot.lord === 'volpe') perform(g, p, 'dicerie', at('taverna'))
    else if (bot.lord === 'cenere') perform(g, p, me.res.oro < 60 ? 'decima' : 'veglia', at('cappella'))
    else if (bot.lord === 'ferro' || bot.lord === 'pascia') perform(g, p, 'filo', at('fabbro'))
  })
}
/** Come escono le reclute, secondo l'addestramento. */
export function schooled(g: Game, p: number, u: { kind: keyof typeof UNITS; hp: number; kills?: number; tired?: number }) {
  if (UNITS[u.kind].from !== 'caserma' || !has(g, p, 'caserma')) return
  const v = ruleOf(g.s.players[p], 'scuola')
  if (v === 0) u.hp *= BASE.weak
  if (v === 2) u.kills = Math.max(u.kills ?? 0, RANKS[0])
}
