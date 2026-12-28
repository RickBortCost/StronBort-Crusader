import type { Vassal, VassalAct } from './vassalli'
import type { Boon, DeedId, RuleId } from './bylaws'
import { Folk } from './folk'
import type { Beast } from './fauna'
import { People, BUILDINGS, WORKS, RANKS, MAP, SMALL, BIG, onMap, Difficulty, LordId, BKind, UKind, Res, ChoiceId, SiteKind, Ammo, Doctrine, Aim, RefitId, WareId } from './data'
import type { PlanItem } from './plan'
import type { Talk } from './world'
import type { SkillId } from './skills'
import type { QuickState } from './quick'
import type { Drill } from './manoeuvres'
import type { Duel } from './duel'
import type { Feast, FeastId } from './feasts'
import type { Bazaar } from './fiere'
import type { Trip } from './carovane'
import type { Wounded } from './ospedale'
import type { Den } from './briganti'
import type { Captive, Verdict } from './taglie'
import type { Contest, GameId, Move } from './gara'
import type { Bond } from './intrigue'
import type { Aim3 } from './joust'
import type { Flood } from './acque'
import { idx } from './path'

export const SHOT_TIME = 0.3
/** guado: acqua bassa, ci si passa a rilento. arcata: il fiume sotto un ponte di pietra. rupe: roccia a picco, le pareti dei canyon. */
export type Terrain = 'erba' | 'oasi' | 'acqua' | 'bosco' | 'roccia' | 'rupe' | 'guado' | 'arcata'
export interface Building { /** Casello: quanto è sicura la strada, da 0 a 1, e quanto ha reso. */ safe?: number; took?: number; /** Segnale di fuoco: da quando a quando. */ signal?: Spot; id: number; kind: BKind; x: number; y: number; hp: number; active: boolean; /** Catena tesa davanti al porto: quanto regge ancora. */ chain?: number; ramp?: boolean; /** La via è una corda: fin quando regge. */ ropes?: number; /** Balista montata sulla torre: ricarica e direzione. */ ballista?: { cd: number; aim: number }; /** Calderoni d'olio bollente sulla porta. */ oil?: { left: number; cd: number }; /** Ponte alzato. */ raised?: boolean; /** Tratto da cui l'acqua se ne va, fino a quando; quanto manca a richiudere l'argine. */ leak?: number; mend?: number; /** Pozzo avvelenato, fino a quando. */ foul?: number; /** Porta di un barbacane: verso dove guarda (0 ovest, 1 nord, 2 est, 3 sud), e se fa da trappola. */ out?: number; trap?: boolean; /** Migliorie fatte: 1 merli, 2 beccatelli. */ up?: number; /** Fossato col ghiaccio rotto, fino a quando. */ thaw?: number; /** Fossato in scavo, da 0 a 1; senza, è finito. */ dig?: number; /** Colmato di fascine dal nemico: ci si passa finché non lo si riscava. */ full?: boolean; /** Ponte che si alza da sé quando arriva il nemico; giù fino a quando, se passano i nostri. */ auto?: boolean; hold?: number; /** Secondi di incendio rimasti. */ fire?: number; owner: number; /** Secondi di fuoco rimasti (fosse di pece). */ burn?: number; /** Massi pronti a cadere. */ rocks?: { left: number; cd: number }; /** Porta aperta da un sabotatore, fino a quando. */ ajar?: number; /** Squadre che hanno scoperto la trappola. */ seen?: number[] }
export interface Unit {
  id: number; kind: UKind; x: number; y: number; hp: number; cd: number; goal: number | null; owner: number
  /** Casella occupata: mai due unità sulla stessa. */
  tile: number
  /** Dove torna quando non ha più nemici in vista. */
  post: number
  /** Da quanto è bloccata. */
  wait: number
  /** Nemici abbattuti: fanno i veterani. */
  kills?: number
  /** Avanza attaccando chi avvista. */
  amove?: boolean
  /** Passo del più lento del gruppo, fino all'arrivo o, all'attacco, finché non si vede il nemico. */
  march?: number
  /** Le due caselle tra cui fa la ronda: prima quella a cui tornare. */
  patrol?: [number, number]
  /** Paura, da 0 a 100; oltre si fugge fino a `rout`. */
  fear?: number
  rout?: number
  /** Razziatore che dà la caccia a chi vede, invece di puntare alla rocca. */
  hunt?: boolean
  /** Tappe di un accerchiamento, l'ultima è il suo posto. */
  route?: number[]
  /** La tappa in corso. */
  leg?: number
  /** Mercenario: vuole oro, non abitanti. */
  hired?: boolean
  /** Ultimo colpo dato o ricevuto. */
  fought?: number
  /** Stanchezza da 0 a 100, ultimo pasto, e se ha fame. */
  tired?: number
  fed?: number
  hungry?: boolean
  /** Pane sul carro. */
  load?: number
  /** Munizioni delle macchine a parabola. */
  ammo?: Ammo
  /** Mina in corso: edificio sopra la galleria e secondi di scavo. */
  dig?: { to: number; t: number; /** Un catino li ha sentiti; ora si combatte là sotto. */ heard?: boolean; fight?: boolean }
  /** Sta andando a fermare uno scavo, o è già sotto terra: chi scava. */
  counter?: number
  under?: { to: number; t: number }
  /** Il fossato di cui rompe l'argine. */
  breach?: number
  /** Porta una fascina da gettare nel fossato. */
  bundle?: boolean
  /** Secondi di sabotaggio. */
  work?: number
  /** Manovra in corso: quando ci si volta (finta fuga), e chi sta sulle ali. */
  drill?: { v: Drill; until: number; turn?: number; back?: boolean; wing?: boolean }
  /** Carovana in viaggio verso un altro paese. */
  trip?: Trip
  /** Fa la scorta a quella carovana; dov'era prima. */
  guard?: { to: number; home: number }
  /** Brigante di quel covo. */
  den?: number
  /** Capobanda: quale. */
  boss?: number
  /** Fa la ronda per quel casello. */
  beat?: number
  /** Cammina piano e senza lumi. */
  sneak?: boolean
  /** Frecce piantate addosso. */
  stuck?: number
}
/** Le parti che si possono spegnere: guerra (signori, coraggio, accerchiamenti), mondo (luoghi ed eventi), nebbia,
 * tattica (notte, meteo, rilievo) e viveri (rifornimenti e stanchezza). */
export interface Rules { /** I gradi del castello sbloccano gli edifici. */ ages?: boolean; war?: boolean; world?: boolean; fog?: boolean; tactics?: boolean; supply?: boolean }
export interface Site { x: number; y: number; kind: SiteKind; /** -2: di nessuno. */ owner: number; by: number; grip: number }
export interface Offer { id: number; from: number; to: number; kind: 'tregua' | 'resa' | 'duello' | 'lega' | 'vassallo'; oro: number; until: number }
/** Una barca. mercante: va e torna con l'oro. sbarco: aspetta chi è chiamato a bordo, poi lo porta all'altra riva. guerra: caccia le barche nemiche attorno a `post`. brulotto: va contro la prima e brucia. */
export interface Boat { /** Chiamata dai segnali di fuoco, fino a quando. */ rush?: number; id: number; owner: number; kind: 'mercante' | 'sbarco' | 'guerra' | 'brulotto'; /** Dove sta di guardia; fino a quando brucia. */ post?: number; burn?: number; /** Quando può tirare di nuovo la catapulta di prora. */ sling?: number; /** Scale già appoggiate da chi sbarca. */ ladders?: number; /** Rientra in cantiere, finché non è rimessa a nuovo. */ dock?: boolean; /** Equipaggio di una galea; la barca a cui è agganciata. */ crew?: number; grip?: number; /** Verso delle due barche affiancate. */ bow?: number; x: number; y: number; hp: number; path: number[]; home: number; back?: boolean; gold?: number; /** Chi deve salire, fin quando si aspetta, chi è a bordo. */ call?: number[]; until?: number; men?: Unit[]; to?: number }
/** Un tributo a rate: finché si paga vale la tregua. */
export interface Due { from: number; to: number; oro: number; next: number; until: number }
/** Assedio congiunto: contro chi, di quale squadra, quando si parte e fino a quando. */
export interface Joint { on: number; by: number; who: number[]; team: number; at: number; until: number }
export interface Shot { x1: number; y1: number; x2: number; y2: number; t: number; max: number; kind: UKind; /** Freccia accesa. */ hot?: boolean }

/** solo: assedio a ondate. conquista: contro uno o più signori. coop: alleati contro il computer. sfida: tutti contro tutti. */
export type SpyJob = 'spia' | 'sabota' | 'parola'
export type Stance = 'attacca' | 'pattuglia'
export type Formation = 'blocco' | 'linea' | 'largo'
export type Mode = 'solo' | 'conquista' | 'coop' | 'sfida'
export interface Stats { recruited: number; lost: number; razed: number; /** Tornati dall'ospedale. */ healed?: number; /** Covi distrutti e gare vinte. */ dens?: number; contests?: number; /** Macchine catturate e prigionieri presi. */ seized?: number; jailed?: number; /** Mine riuscite, e gallerie nemiche prese. */ mines?: number; tunnels?: number }
/** Un avversario comandato dal computer: `said` è l'ultima battuta. */
export interface Bot { /** Di notte, sotto un muro poco guardato: chi, dove, fino a quando; e quando riprovare. */ creep?: { ids: number[]; at: number; until: number; /** Si va a una porta con la parola d'ordine. */ door?: boolean }; creepAt?: number; /** Contro un covo; quando cerca posto per la locanda. */ rid?: { ids: number[]; den: number }; ridAt?: number; innAt?: number; /** Quando cerca posto per canile e casello. */ roadAt?: number; /** In agguato per una carovana: chi, quale, e quando riguardare. */ prowl?: { ids: number[]; cart: number }; prowlAt?: number; /** Dove le mura di quel regno hanno già ceduto: si torna lì. */ hole?: { of: number; at: Spot }; /** Quando cerca di nuovo un posto per il porto. */ quay?: number; /** Quando riguarda il fossato. */ moat?: number; /** Dove gli assedi sono falliti. */ lost?: Spot[]; /** Quanto è forte rispetto al solito; se sta in un campo senza mura. */ force?: number; open?: boolean; p: number; lord: LordId; think: number; attack: number; /** Assedi falliti: la volta dopo si parte in più. */ beaten?: number; said?: string; /** Quando può partire la prossima razzia. */ raid?: number; /** Quando l'accerchiamento diventa assalto, e quanti erano a partire. */ ring?: number; sent?: number; /** L'ultima battuta di ogni gruppo, e quando fa due chiacchiere. */ told?: Record<string, number>; chat?: number; prey?: number; /** Assedio in corso: campo, muro da aprire, momento (0 raduno, 1 breccia, 2 assalto) e scadenza. */ camp?: Camp }
export interface Camp { /** La breccia ha già avuto il suo tempo in più. */ long?: boolean; x: number; y: number; wall?: number; at: Spot; step: 0 | 1 | 2; until: number; /** Uomini al via. */ men: number; /** Assalti già respinti. */ tries?: number }
export type Spot = [number, number]
/** `done` su `n`; `t`: secondi alla prossima; `wait`: cosa manca. */
export interface Order { kind: UKind; n: number; done: number; t: number; wait?: string }
export interface Player { /** Il popolo che si è scelto di guidare. */ people?: People; res: Record<Res, number>; pop: number; morale: number; tax: number; /** Rocca caduta: è fuori dalla partita. */ out?: boolean; prisoners?: number; /** Dove vanno le reclute; altrimenti al campo di Marte. */ rally?: [number, number]
  /** Secondi di accerchiamento, fine dell'ultima sortita. */
  siege?: number; sortie?: number
  /** Il siniscalco costruisce da sé: quando guarda la prossima volta. */
  steward?: number
  /** Le galee vanno all'abbordaggio invece di tirare. */
  board?: boolean
  /** La campana suona da allora; suona da sé quando il nemico si avvicina; da quando è tornata la calma. */
  bell?: number; toll?: boolean; lull?: number
  /** Migliorie delle galee, e quella in corso. */
  refits?: RefitId[]; refit?: { v: RefitId; left: number }
  /** Borghi nati attorno a taverne, cappelle e mercati; navi già avvistate dal faro. */
  boroughs?: number[]; spied?: number[]
  /** Il mercante di stagione, e l'ultima stagione in cui è venuto. */
  bazaar?: Bazaar; fairTurn?: number
  /** Quando si potrà ripetere: manovra, sfida, festa; prossimo giorno di mercato; festa in corso. */
  drillBack?: number; duelBack?: number; feastBack?: number; fair?: number; feast?: Feast
  /** La gara della fiera; torce sulle mura; uomini usciti di notte, e quando si potrà rifare. */
  contest?: Contest; lights?: boolean; foray?: { ids: number[]; until: number; to?: number }; forayBack?: number
  /** Capobanda preso; fino a quando i briganti hanno giurato; parola d'ordine rubata; quando si può ricambiare la propria. */
  captive?: Captive; oath?: number; word?: { to: number; until: number }; wordBack?: number
  /** Ordini agli edifici: regole, tetti di magazzino e vendite del di più, attese delle azioni, effetti in corso. */
  rules?: Partial<Record<RuleId, number>>; caps?: Partial<Record<Res, number>>; sells?: Partial<Record<Res, boolean>>
  /** Da crudele (−100) a giusto (100). */ fame?: number
  acts?: Record<string, number>; boons?: Partial<Record<Boon, number>>
  /** Il grado più alto raggiunto dal castello. */
  grade?: number
  /** Quando torna il signore caduto. */
  lordBack?: number
  moods?: { name: string; v: number; until: number }[]
  event?: { id: ChoiceId; until: number }; eventAt?: number; lastEvent?: ChoiceId
  /** Avviso solo per questo giocatore. */
  note?: { n: number; text: string }
  /** Prima di quando non si tratta ancora; chi ci ha traditi. */
  talk?: number; grudge?: number[]
  unpaid?: number
  /** Doti del signore. */
  skills?: SkillId[]
  /** L'erede del signore caduto, con una dote sua. */
  heir?: { name: string; skill: SkillId }
  doctrine?: Doctrine
  /** Spia in viaggio, e regno di cui si sa tutto per un po'. */
  spy?: { to: number; v: SpyJob; until: number }
  spyBack?: number
  news?: { to: number; until: number }
  /** Quando arrivano i soccorsi, e quando si potranno richiedere. */
  relief?: number
  reliefBack?: number
  /** Fino a quando dura il rancore verso ogni regno. */
  resent?: Record<number, number>
  /** Reclute ordinate: una fila per edificio, si pagano quando escono. */
  queue?: Order[]
  /** Costruzioni ancora annullabili: `g` è il gesto che le ha fatte. */
  recent?: Recent[]
  /** Pianta in costruzione. */
  plan?: PlanItem[]
  /** Cerchie di mura ancora chiuse attorno alla rocca; si ripiega da soli; quando è caduta l'ultima. */
  rings?: number; fall?: boolean; fell?: number
}
export interface Recent { id: number; g: number; until: number; cost: Partial<Record<Res, number>>; /** Pezzi di muro che c'erano prima. */ walls?: { kind?: BKind; id: number; x: number; y: number; hp: number; up?: number }[] }
/** Proprietario delle unità dei razziatori. */
export const RAIDERS = -1
export interface State {
  /** Versione del formato: la mappa di prima non è compatibile. */
  v: 5
  /** Lato della mappa; senza, 128. */
  size?: number
  mode: Mode
  /** I signori comandati dal computer vengono dopo i giocatori. */
  bots?: Bot[]
  /** A terra, o a letto in ospedale. */
  wounded?: Wounded[]
  /** Covi di briganti, e quando può nascerne un altro. */
  dens?: Den[]; denAt?: number
  humans?: number
  /** Angoli delle rocche, se non sono quelli soliti della modalità. */
  keeps?: Spot[]
  /** I fossati vanno riempiti d'acqua: le partite di prima non lo sapevano. */
  springs?: boolean
  /** Campi allagati dalle chiuse. */
  floods?: Flood[]
  /** Partita di addestramento: l'avversario non attacca. */
  training?: boolean
  /** La lezione di governo, che ha il borgo già pronto. */
  lesson?: number
  /** Macerie delle mura: casella e scadenza. */
  rubble?: { i: number; t: number }[]
  /** Aiuto a chi ha già perso questa missione. */
  ease?: number
  /** Edifici distrutti dal fuoco: restano i muri neri finché non si ricostruisce lì. */
  ruins?: { kind: BKind; x: number; y: number; n: number; owner: number; t: number }[]
  rules?: Rules
  /** L'episodio storico della missione, dopo che è accaduto: quando e dove. */
  episode?: { at: number; x: number; y: number }
  sites?: Site[]
  duel?: Duel
  /** Missione giocata dall'altra parte, e fino a quando resistere. */
  other?: number; stand?: number
  /** Barche in acqua; tributi a rate; l'assedio che gli alleati fanno insieme. */
  boats?: Boat[]
  /** Barche che bruciano sull'acqua. */
  pyres?: { x: number; y: number; until: number }[]
  vassals?: Vassal[]
  dues?: Due[]
  joint?: Joint
  /** Tregue, offerte e signori passati per un po' dall'altra parte. */
  pacts?: { a: number; b: number; until: number }[]
  offers?: Offer[]
  /** Come stanno tra loro i signori rivali. */
  bonds?: Bond[]
  sides?: Record<number, { team: number; until: number }>
  /** Pianta del castello del primo signore. */
  fort?: string
  /** Soldati portati da fuori, provincia in palio e ondate da reggere. */
  arrivals?: { kind: UKind; kills: number }[]
  province?: string
  waves?: number
  /** Partita rapida, e settimana della sfida. */
  quick?: QuickState
  week?: number
  /** Con un seme il caso è uguale per tutti. */
  seed?: number
  /** Il signore principale, per i primati. */
  lord?: LordId
  /** Terreno scelto o disegnato, in forma compatta (vedi maps.ts). */
  map?: string
  /** Indice della missione della campagna. */
  mission?: number
  /** Edizione della campagna (TALE). */
  tale?: number
  /** Cielo fisso, voluto dalla missione. */
  sky?: 'notte' | 'inverno'
  desert?: boolean
  /** L'ultimo messaggio del signore avversario. */
  /** Fino a quando i signori non fanno chiacchiere. */
  hushed?: number
  say?: { n: number; text: string; lord?: LordId; horn?: boolean }
  stats: Stats[]
  time: number
  players: Player[]
  buildings: Building[]; units: Unit[]
  wave: number; timer: number; nextId: number
  over: 'vittoria' | 'sconfitta' | null
  /** La squadra che ha abbattuto la rocca avversaria. */
  winner?: number
  /** Condizione di vittoria, secondi di possesso dei luoghi per squadra, e com'è finita. */
  aim?: Aim
  reign?: Record<number, number>
  won?: Aim
  /** Quando i signori potranno di nuovo coalizzarsi. */
  league?: number
  difficulty?: Difficulty
  folk?: Folk[]
  /** Animali selvatici. */
  herd?: Beast[]
  /** Fine della carestia, e prossima carovana. */
  famine?: number
  caravan?: number
}

export type Command =
  /** Fossato attorno a tutte le mura: `wide` file, coi ponti davanti alle porte. */
  | { k: 'giro'; wide: number; g?: number }
  | { k: 'build'; kind: BKind; x: number; y: number; /** Numero del gesto: si annullano insieme. */ g?: number }
  | { k: 'undo' }
  | { k: 'joint'; on: number }
  | { k: 'sail'; ids: number[]; x: number; y: number }
  | { k: 'fleet'; x: number; y: number }
  | { k: 'board'; on: boolean }
  | { k: 'escort'; ids: number[]; to: number }
  | { k: 'ware'; v: WareId }
  | { k: 'match'; v: GameId; hero: number; to: number }
  | { k: 'move'; v: Move }
  | { k: 'sneak'; ids: number[]; on: boolean }
  | { k: 'lights'; on: boolean }
  | { k: 'foray' }
  | { k: 'bribe'; den: number }
  | { k: 'judge'; v: Verdict }
  | { k: 'watch'; x: number; y: number }
  | { k: 'word' }
  | { k: 'speak'; ids: number[] }
  | { k: 'bait'; ids: number[] }
  | { k: 'bell'; on: boolean; auto?: boolean }
  | { k: 'vassal'; to: number; v: VassalAct; n?: number }
  | { k: 'fallback'; auto?: boolean }
  | { k: 'steward'; on: boolean }
  | { k: 'posts' }
  | { k: 'drill'; ids: number[] }
  | { k: 'duel'; to: number }
  | { k: 'feast'; v: FeastId }
  | { k: 'joust'; hero: number; to: number; bet: number }
  | { k: 'lance'; v: Aim3 }
  | { k: 'rule'; id: RuleId; v: number }
  | { k: 'cap'; res: Res; v: number; sell?: boolean }
  | { k: 'deed'; v: DeedId; x: number; y: number }
  | { k: 'surround'; ids: number[]; to: number }
  | { k: 'arm'; x: number; y: number }
  | { k: 'oil'; x: number; y: number }
  | { k: 'rocks'; x: number; y: number }
  | { k: 'ammo'; ids: number[]; v: Ammo }
  | { k: 'mine'; ids: number[]; x: number; y: number }
  | { k: 'doctrine'; v: Doctrine }
  | { k: 'spy'; to: number; v: SpyJob }
  | { k: 'relief' }
  | { k: 'lift'; x: number; y: number; /** Che si regoli da solo, o no; senza, lo si muove a mano. */ auto?: boolean; /** Tutti i propri ponti insieme: come diventa questo. */ all?: boolean }
  /** La cerchia di mura attorno alla rocca. */
  | { k: 'cinta'; size: number; /** Segue colline e rive invece di fare un quadrato. */ land?: boolean; g?: number }
  | { k: 'sluice'; x: number; y: number }
  | { k: 'breach'; ids: number[]; x: number; y: number }
  | { k: 'torch'; x: number; y: number }
  | { k: 'counter'; ids: number[]; to: number }
  | { k: 'barbacane'; x: number; y: number; g?: number }
  | { k: 'snare'; x: number; y: number }
  | { k: 'repair'; x: number; y: number }
  | { k: 'improve'; x: number; y: number; all?: boolean }
  | { k: 'stair'; x: number; y: number } | { k: 'thaw'; x: number; y: number }
  | { k: 'rally'; x: number; y: number }
  | { k: 'demolish'; x: number; y: number }
  | { k: 'prisoners'; v: 'riscatto' | 'accogli' }
  | { k: 'recruit'; kind: UKind }
  | { k: 'queue'; kind: UKind; /** Quanti in coda; zero la annulla. */ n: number }
  | { k: 'hire'; kind: UKind }
  | { k: 'choice'; v: number }
  | { k: 'talk'; to: number; v: Talk }
  | { k: 'reply'; id: number; yes: boolean }
  | { k: 'sortie' }
  | { k: 'plan'; code: string }
  | { k: 'order'; ids: number[]; x: number; y: number; stance?: Stance; form?: Formation }
  | { k: 'stop'; ids: number[] }
  | { k: 'tax'; v: number }
  | { k: 'trade'; res: Res; sell: boolean }

/** Angolo delle rocche; l'ultima, in conquista e coop, è del computer. */
const SEATS: Record<'small' | 'big', Record<Mode, Spot[]>> = {
  small: { solo: [[62, 62]], conquista: [[32, 62], [93, 62]], coop: [[32, 46], [32, 78], [93, 62]], sfida: [[32, 62], [93, 62]] },
  big: { solo: [[126, 126]], conquista: [[78, 126], [175, 126]], coop: [[76, 100], [76, 152], [175, 126]], sfida: [[78, 126], [175, 126]] },
}
export let KEEPS = SEATS.small
/** Nella mappa più grande chi è in pochi sta al centro, alle distanze di sempre. */
const inward = (l: Spot[]) => l.map(([x, y]): Spot => [x + (MAP - BIG) / 2, y + (MAP - BIG) / 2])
onMap(() => { KEEPS = MAP > BIG ? Object.fromEntries(Object.entries(SEATS.big).map(([k, l]) => [k, inward(l)])) as typeof SEATS.big : MAP > SMALL ? SEATS.big : SEATS.small })

/** Quanti regni al massimo in una partita. */
export const MAX_REALMS = 6
/** Le rocche per `n` regni: gli alleati, che vengono prima, stanno a sinistra. */
export function layout(mode: Mode, n: number): Spot[] {
  if (n === KEEPS[mode].length) return KEEPS[mode]
  // in cinque o sei stanno in cerchio, alla distanza di chi gioca in quattro
  if (MAP > BIG && n > 4) return (n === 5 ? [180, 108, 252, 36, 324] : [180, 120, 240, 60, 300, 0]).map((a): Spot => {
    const r = n === 5 ? 112 : 122, at = (v: number) => Math.round((MAP - 3) / 2 + v * r)
    return [at(Math.cos(a / 180 * Math.PI)), at(Math.sin(a / 180 * Math.PI))]
  })
  const grid: Spot[] = MAP > SMALL ? n <= 4 ? [[66, 66], [66, 187], [187, 66], [187, 187]] : [[52, 66], [52, 187], [126, 66], [126, 187], [201, 66], [201, 187]]
    : n <= 4 ? [[32, 32], [32, 93], [93, 32], [93, 93]] : [[24, 32], [24, 93], [63, 32], [63, 93], [102, 32], [102, 93]]
  return (MAP > BIG ? inward(grid) : grid).slice(0, n)
}
export const keepsOf = (s: State) => s.keeps ?? KEEPS[s.mode]

/** Questi stanno solo su caselle intere; gli altri edifici anche a mezza casella. */
export const onGrid = (k: BKind) => k === 'fossato' || k === 'ponte' || k === 'muro' || k === 'porta' || k === 'torre' || k === 'scala' || k === 'pece' || k === 'rocca' || k === 'palizzata' || k === 'pali' || k === 'trappola' || k === 'braciere' || k === 'stendardo' || k === 'pozzo' || k === 'chiusa' || k === 'catino'
/** Casella d'angolo occupata da un edificio. */
export const corner = (b: { x: number; y: number }): [number, number] => [Math.floor(b.x), Math.floor(b.y)]

/** Edifici a filo di terra: ci si cammina sopra. */
export const rankOf = (u: Unit) => RANKS.filter(n => (u.kills ?? 0) >= n).length

export const isFlat = (k: BKind) => k === 'campo' || k === 'pece' || k === 'trappola'
/** Ci si passa sopra: gli edifici a filo di terra e i ponti abbassati. */
/** Resistenza piena, con le migliorie. */
/** Dove sta la balista: al centro della torre, o sul bastione del molo. */
export const gunSpot = (b: Pick<Building, 'kind' | 'x' | 'y'>): Spot => b.kind === 'porto' ? [b.x + 1.12, b.y + .04] : [b.x + .5, b.y + .5]
export const fullHp = (b: Pick<Building, 'kind' | 'up'>) => Math.round(BUILDINGS[b.kind].hp * (b.up ? WORKS[b.kind]?.[b.up - 1]?.hp ?? 1 : 1))
export const isOpen = (b: Building) => isFlat(b.kind) || (b.kind === 'ponte' && !b.raised)

/** I bordi della mappa davanti a una rocca, dal più vicino; nella mappa grande chi arriva da fuori parte più vicino. */
export function edges(keep: { x: number; y: number }, far = 62): Spot[] {
  const list: Spot[] = [[Math.max(1, keep.x - far), keep.y], [Math.min(MAP - 2, keep.x + far), keep.y], [keep.x, Math.max(1, keep.y - far)], [keep.x, Math.min(MAP - 2, keep.y + far)]]
  return list.sort((a, b) => Math.hypot(a[0] - keep.x, a[1] - keep.y) - Math.hypot(b[0] - keep.x, b[1] - keep.y))
}

/** I salvataggi della mappa da 96 si spostano al centro di quella nuova. */
export function enlarge(s: State) {
  const tile = (i: number) => idx(i % 96 + 16, Math.floor(i / 96) + 16)
  for (const b of s.buildings) { b.x += 16; b.y += 16 }
  for (const u of s.units) {
    u.x += 16; u.y += 16
    u.tile = tile(u.tile); u.post = tile(u.post)
    if (u.goal !== null) u.goal = tile(u.goal)
  }
  ;(s as { v: number }).v = 3
}

/** Numero stabile tra 0 e 1. */
const dice = (x: number, y: number, k: number) => { const n = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return n - Math.floor(n) }

export function makeTerrain(where: Mode | Spot[] = 'solo', desert = false): Terrain[] {
  const keeps = typeof where === 'string' ? KEEPS[where] : where
  const t: Terrain[] = Array(MAP * MAP).fill('erba')
  const blob = (cx: number, cy: number, r: number, kind: Terrain) => {
    for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(MAP - 1, cy + r); y++)
      for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(MAP - 1, cx + r); x++)
        if (Math.hypot(x - cx, y - cy) + ((x * 7 + y * 13) % 3) * 0.5 < r) t[idx(x, y)] = kind
  }
  if (MAP > SMALL) {
    // la mappa grande si riempie a coppie speculari rispetto al centro: nessun regno è favorito
    const lots: [Terrain, number, number, number][] = [['bosco', 26, 5, 5], ['roccia', 11, 3, 2.5], ['acqua', 8, 3.5, 4]]
    lots.forEach(([kind, few, least, more], k) => {
      const n = Math.round(few * (MAP / BIG) ** 2)
      for (let i = 0; i < n; i++) {
        const x = 6 + dice(i, k, 1) * (MAP - 12), y = 6 + dice(i, k, 2) * (MAP - 12), r = least + dice(i, k, 3) * more
        for (const [cx, cy] of [[x, y], [MAP - 1 - x, MAP - 1 - y]])
          if (keeps.every(([kx, ky]) => Math.hypot(cx - kx - 1, cy - ky - 1) > r + 24)) blob(cx, cy, r, kind)
      }
    })
  } else {
  // boschi, rocce e laghi sparsi: quelli di mezzo e la corona esterna
  for (const [x, y, r] of [[64, 24, 7], [46, 34, 4], [82, 96, 5], [64, 104, 7], [24, 24, 6], [104, 102, 6], [102, 26, 5], [26, 102, 5],
    [20, 7, 5], [64, 6, 6], [110, 9, 5], [6, 66, 5], [122, 60, 5], [18, 120, 5], [62, 122, 6], [112, 118, 5]]) blob(x, y, r, 'bosco')
  for (const [x, y, r] of [[78, 32, 4], [50, 96, 4], [10, 40, 3], [116, 88, 3], [92, 7, 3], [36, 120, 3]]) blob(x, y, r, 'roccia')
  for (const [x, y, r] of [[64, 40, 5], [64, 86, 5], [42, 9, 3], [86, 116, 3]]) blob(x, y, r, 'acqua')
  }
  // con più regni del solito boschi e laghi possono cadere sulle rocche
  if (typeof where !== 'string')
    for (const [kx, ky] of keeps)
      for (let y = ky - 13; y <= ky + 15; y++) for (let x = kx - 13; x <= kx + 15; x++) t[idx(x, y)] = 'erba'
  // legno e pietra di ogni rocca, speculari sui due lati e oltre lo spazio delle mura
  for (const [kx, ky] of keeps) {
    const s = kx > MAP / 2 ? -1 : 1
    blob(kx + 1 - s * 18, ky - 8, 4.5, 'bosco')
    blob(kx + 1 + s * 3, ky + 21, 3.5, 'bosco')
    blob(kx + 1 + s * 6, ky - 19, 3.5, 'roccia')
  }
  if (!desert) return t
  // oasi: il solo terreno dove crescono gli orti
  const oasis = (cx: number, cy: number, r: number) => {
    for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(MAP - 1, cy + r); y++)
      for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(MAP - 1, cx + r); x++)
        if (t[idx(x, y)] === 'erba' && Math.hypot(x - cx, y - cy) + ((x * 5 + y * 3) % 4) * 0.4 < r) t[idx(x, y)] = 'oasi'
  }
  for (const [kx, ky] of keeps) {
    const s = kx > MAP / 2 ? -1 : 1
    blob(kx + 1 - s * 19, ky + 11, 2.2, 'acqua')
    oasis(kx + 1 - s * 15, ky + 11, 8)
  }
  const mid = MAP / 2
  oasis(mid, mid - 18, 9); oasis(mid, mid + 16, 9)
  if (MAP > SMALL) for (const [x, y] of [[60, 40], [40, 90], [100, 30]]) { oasis(x, y, 10); oasis(MAP - 1 - x, MAP - 1 - y, 10) }
  if (MAP > BIG) for (const [x, y] of [[30, 30], [190, 36], [40, 290]]) { oasis(x, y, 10); oasis(MAP - 1 - x, MAP - 1 - y, 10) }
  return t
}

/** Le rocche per tanti regni: con quelli soliti basta la modalità. */
export const layoutFor = (mode: Mode, n: number) => {
  const spots = layout(mode, n)
  return spots === layout(mode, mode === 'coop' ? 3 : mode === 'solo' ? 1 : 2) ? mode : spots
}
