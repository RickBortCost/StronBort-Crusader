export type Res = 'legno' | 'pietra' | 'pane' | 'oro' | 'ferro' | 'grano' | 'farina' | 'archi' | 'lance' | 'spade'
export const RESOURCES: Res[] = ['legno', 'pietra', 'pane', 'oro', 'ferro', 'grano', 'farina', 'archi', 'lance', 'spade']
/** Mercato: oro per comprare e per vendere un lotto. */
export const LOT = 5
export const PRICES: Partial<Record<Res, [buy: number, sell: number]>> = {
  legno: [15, 7], pietra: [20, 10], pane: [18, 8], grano: [10, 4], farina: [16, 7],
  ferro: [35, 17], archi: [50, 25], lance: [40, 20], spade: [90, 45],
}
export type Cost = Partial<Record<Res, number>>
export type BKind = 'rocca' | 'casa' | 'boscaiolo' | 'cava' | 'orto' | 'caserma' | 'muro' | 'porta' | 'torre' | 'scala' | 'fossato' | 'ponte' | 'officina' | 'campo'
  | 'taverna' | 'cappella' | 'giardino' | 'gogna' | 'pece' | 'prigione' | 'granaio'
  | 'fattoria' | 'mulino' | 'forno' | 'miniera' | 'arcaio' | 'lanciaio' | 'fabbro' | 'mercato'
  | 'palizzata' | 'pali' | 'trappola' | 'braciere' | 'stendardo' | 'tenda'
export type UKind =
  | 'arciere' | 'balestriere' | 'lanciere' | 'picchiere' | 'spadaccino' | 'cavaliere'
  | 'balista' | 'catapulta' | 'trabucco'
  | 'predone' | 'fromboliere' | 'incursore' | 'bruto' | 'ariete' | 'torreassedio' | 'mangano' | 'geniere' | 'minatore' | 'scalatore' | 'carovana' | 'signore' | 'esploratore'
  | 'pavese' | 'medico' | 'arcierecavallo' | 'sabotatore' | 'salmeria'

export interface BDef {
  name: string; size: number; hp: number; cost: Cost
  workers?: number; produces?: Res; rate?: number
  /** Materia prima: `per` unità per ogni unità prodotta. */
  needs?: { res: Res; per: number }
  near?: 'bosco' | 'roccia'
}

export const BUILDINGS: Record<BKind, BDef> = {
  rocca: { name: 'Rocca', size: 3, hp: 1500, cost: {} },
  casa: { name: 'Casa', size: 2, hp: 150, cost: { legno: 20 } },
  boscaiolo: { name: 'Boscaiolo', size: 2, hp: 150, cost: { legno: 10 }, workers: 2, produces: 'legno', rate: 1.2, near: 'bosco' },
  cava: { name: 'Cava', size: 2, hp: 200, cost: { legno: 30 }, workers: 3, produces: 'pietra', rate: 0.8, near: 'roccia' },
  orto: { name: 'Orto', size: 2, hp: 100, cost: { legno: 15 }, workers: 2, produces: 'pane', rate: 1 },
  caserma: { name: 'Caserma', size: 2, hp: 300, cost: { legno: 40, pietra: 10 } },
  muro: { name: 'Muro', size: 1, hp: 300, cost: { pietra: 4 } },
  porta: { name: 'Porta', size: 1, hp: 350, cost: { legno: 10, pietra: 10 } },
  officina: { name: 'Officina', size: 2, hp: 300, cost: { legno: 60, pietra: 20 } },
  campo: { name: 'Campo di Marte', size: 5, hp: 200, cost: { legno: 20 } },
  taverna: { name: 'Taverna', size: 2, hp: 150, cost: { legno: 30 }, workers: 1 },
  cappella: { name: 'Cappella', size: 2, hp: 250, cost: { legno: 20, pietra: 25 } },
  giardino: { name: 'Giardino', size: 1, hp: 60, cost: { legno: 6 } },
  gogna: { name: 'Gogna', size: 1, hp: 80, cost: { legno: 8 } },
  prigione: { name: 'Prigione', size: 2, hp: 350, cost: { legno: 15, pietra: 30 } },
  granaio: { name: 'Granaio', size: 2, hp: 250, cost: { legno: 30, pietra: 15 } },
  pece: { name: 'Fossa di pece', size: 1, hp: 50, cost: { legno: 6 } },
  fattoria: { name: 'Fattoria', size: 2, hp: 100, cost: { legno: 15 }, workers: 1, produces: 'grano', rate: 0.8 },
  mulino: { name: 'Mulino', size: 2, hp: 180, cost: { legno: 25, pietra: 10 }, workers: 2, produces: 'farina', rate: 1.2, needs: { res: 'grano', per: 1 } },
  forno: { name: 'Forno', size: 2, hp: 180, cost: { legno: 15, pietra: 15 }, workers: 1, produces: 'pane', rate: 1.8, needs: { res: 'farina', per: 0.34 } },
  miniera: { name: 'Miniera di ferro', size: 2, hp: 200, cost: { legno: 30 }, workers: 3, produces: 'ferro', rate: 0.3, near: 'roccia' },
  arcaio: { name: 'Arcaio', size: 2, hp: 150, cost: { legno: 25 }, workers: 1, produces: 'archi', rate: 0.1, needs: { res: 'legno', per: 4 } },
  lanciaio: { name: 'Lanciaio', size: 2, hp: 150, cost: { legno: 20 }, workers: 1, produces: 'lance', rate: 0.1, needs: { res: 'legno', per: 3 } },
  fabbro: { name: 'Fabbro', size: 2, hp: 200, cost: { legno: 25, pietra: 15 }, workers: 2, produces: 'spade', rate: 0.07, needs: { res: 'ferro', per: 3 } },
  mercato: { name: 'Mercato', size: 2, hp: 150, cost: { legno: 30 }, workers: 1 },
  torre: { name: 'Torre', size: 2, hp: 700, cost: { pietra: 25, legno: 10 } },
  scala: { name: 'Scala', size: 1, hp: 200, cost: { pietra: 6 } },
  fossato: { name: 'Fossato', size: 1, hp: 250, cost: { legno: 4 } },
  ponte: { name: 'Ponte levatoio', size: 1, hp: 300, cost: { legno: 12, pietra: 4 } },
  palizzata: { name: 'Palizzata', size: 1, hp: 130, cost: { legno: 4 } },
  pali: { name: 'Pali appuntiti', size: 1, hp: 90, cost: { legno: 3 } },
  trappola: { name: 'Trappola', size: 1, hp: 40, cost: { legno: 8 } },
  braciere: { name: 'Braciere', size: 1, hp: 80, cost: { legno: 12, oro: 5 } },
  stendardo: { name: 'Stendardo', size: 1, hp: 90, cost: { legno: 8, oro: 25 } },
  tenda: { name: 'Accampamento', size: 2, hp: 180, cost: { legno: 35, pane: 10 } },
}

export interface UDef {
  name: string; hp: number; dmg: number; range: number; speed: number; cooldown: number
  cost: Cost; siege: number; enemy: boolean
  /** Edificio che la produce. */
  from?: BKind
  /** Abitanti necessari (1 se assente). */
  crew?: number
  /** Raggio del danno ad area. */
  splash?: number
  minRange?: number
  /** Quota di danno assorbita. */
  armor?: number
  /** Ignora l'armatura. */
  pierce?: boolean
  mounted?: boolean
  antiCavalry?: number
  machine?: boolean
  /** Ignora i soldati e punta solo alle strutture. */
  structures?: boolean
  /** Passa i fossati senza riempirli. */
  digger?: boolean
  /** Quanto lontano vede nella nebbia (9 se assente). */
  view?: number
}

/** Edifici di legno: prendono fuoco sotto il tiro delle macchine e le fiamme si propagano. */
export const FLAMMABLE: BKind[] = ['casa', 'boscaiolo', 'cava', 'caserma', 'officina', 'taverna', 'arcaio', 'lanciaio',
  'fabbro', 'miniera', 'fattoria', 'forno', 'mercato', 'mulino', 'orto', 'palizzata', 'pali', 'tenda']
export const FIRE = { time: 12, dps: 7, spread: .05, ignite: .3 }

/** Stagioni: quanto rendono campi e orti. */
export const SEASON_TIME = 150
export const SEASONS = [['Primavera', 1], ['Estate', 1.1], ['Autunno', 1.25], ['Inverno', .5]] as const

/** Carovane: ogni tanto, a chi ha un mercato. */
export const CARAVAN = { every: 150, gold: 80 }

/** Uccisioni per salire di grado, e danno in più per grado. */
export const RANKS = [3, 7]
export const RANK_BONUS = .2

/** Olio bollente sulle porte. */
export const OIL = { cost: { legno: 15, oro: 10 }, uses: 3, dmg: 45, radius: 1.8, gap: 6 }

/** Massi ammucchiati su mura e porte. */
export const ROCKS = { cost: { pietra: 8 }, uses: 4, dmg: 38, radius: 1.7, gap: 3 }

/** Regole tattiche: notte, pioggia, rilievo, imboscate. */
export const FIELD = { nightView: .4, nightRange: .2, rainShot: .3, hillRange: 1.5, hillView: 2, hillEdge: 1.1, mud: .6, wet: .85, hide: 3.5, ambush: 1.6, calm: 8 }
/** Viveri e stanchezza: raggio in cui si è riforniti da casa, dal carro e dalla tenda; pane al secondo per uomo; secondi prima della fame. */
export const SUPPLY = { home: 28, cart: 9, camp: 11, eat: .03, grace: 75, load: 60, floor: .4, weak: .75, tired: .3 }
/** Braciere, pavese, stendardo, medico, trappola. */
export const GEAR = { ember: 4.5, burn: .14, scorch: 2, shield: 1.9, cover: .35, wear: .3, banner: 7, nerve: 6, cure: 4, heal: 1, pit: 75, spikes: 20, scout: 6 }
/** Mina: distanza dello scavo, secondi, raggio del crollo e della contromina. */
/** Con nemici entro queste caselle non si alzano mura. */
export const PRESSED = 7
export const STONY: BKind[] = ['muro', 'porta', 'torre', 'palizzata', 'scala']
/** Stanchezza di guerra: da quando, in quanto tempo, fino a quale parte della crescita normale. */
export const WEARY = { from: 900, fade: 900, floor: .12, /** A guerra lunga le pietre cedono prima e i merli riparano meno. */ stone: 1.5, cover: .45 }
export const MINE = { from: 7, time: 30, blast: 1.6, counter: 6, hurt: 45 }
export type Ammo = 'pietra' | 'fuoco' | 'carogne'
export const AMMO: Record<Ammo, { name: string; about: string; cost: Cost }> = {
  pietra: { name: 'Pietre', about: 'contro le mura', cost: {} },
  fuoco: { name: 'Giare di fuoco', about: 'incendiano il legno', cost: { legno: 3, oro: 2 } },
  carogne: { name: 'Carogne', about: 'portano la peste', cost: { pane: 6 } },
}
export type Doctrine = 'assedio' | 'cavalleria' | 'fortezza'
export const DOCTRINE = { after: 240, cost: { oro: 80 } as Cost, siege: 1.25, ride: 1.15, charge: 1.2, wall: .7 }
export const DOCTRINES: Record<Doctrine, { name: string; about: string }> = {
  assedio: { name: 'Assedio', about: 'le macchine colpiscono un quarto più forte' },
  cavalleria: { name: 'Cavalleria', about: 'chi va a cavallo è più veloce e colpisce più forte' },
  fortezza: { name: 'Fortezza', about: 'mura, porte e torri subiscono un terzo di danni in meno' },
}
/** Come si vince, oltre che abbattendo le rocche. */
export type Aim = 'rocche' | 'oro' | 'prestigio' | 'luoghi'
export const AIMS: Record<Aim, { name: string; about: string; need: number }> = {
  rocche: { name: 'Rocche', about: 'abbattere le rocche avversarie', need: 0 },
  oro: { name: 'Oro', about: 'accumulare 1500 oro, o abbattere le rocche', need: 1500 },
  prestigio: { name: 'Prestigio', about: 'arrivare a 120 di prestigio, o abbattere le rocche', need: 120 },
  luoghi: { name: 'Luoghi', about: 'tenere quasi tutti i luoghi contesi per 4 minuti, o abbattere le rocche', need: 240 },
}
/** Spie: oro, attesa, probabilità di essere scoperte per ogni taverna, durata delle notizie. */
export const SPY = { spia: 40, sabota: 70, time: 20, risk: .2, news: 75, again: 60 }
/** Soccorsi per chi è assediato. */
export const RELIEF = { cost: 80, time: 40, men: 8, again: 300 }
export const HEIRS = ['Aldo il Giovane', 'Bertrada', 'Corrado', 'Ermengarda', 'Folco', 'Ginevra', 'Lotario', 'Matilde', 'Oddone', 'Rosalba']

/** Prigionieri: quanti per prigione, probabilità di prenderne uno in mischia, riscatto, pane per accoglierlo. */
export const JAIL = { room: 8, chance: .35, ransom: 12, bread: 5, eat: .05, zeal: .02 }
/** Sotto questa quota di resistenza una macchina presa in mischia cambia padrone. */
export const SEIZE = .4
/** Macerie delle mura abbattute: durata, danno a chi è sotto, lentezza nell'attraversarle. */
export const RUBBLE = { time: 90, dmg: 12, slow: .5 }

const own = { siege: 1, enemy: false, from: 'caserma' as BKind }
const engine = { siege: 1, enemy: false, from: 'officina' as BKind, machine: true }
const foe = { cost: {}, siege: 1, enemy: true }

export const UNITS: Record<UKind, UDef> = {
  arciere: { ...own, name: 'Arciere', hp: 40, dmg: 8, range: 6, speed: 1.8, cooldown: 1.2, cost: { oro: 10, archi: 1 } },
  balestriere: { ...own, name: 'Balestriere', hp: 58, dmg: 21, range: 5.5, speed: 1.4, cooldown: 2.1, cost: { oro: 18, legno: 4, archi: 1 }, pierce: true },
  lanciere: { ...own, name: 'Lanciere', hp: 90, dmg: 14, range: 1.1, speed: 1.6, cooldown: 1, cost: { oro: 12, lance: 1 } },
  picchiere: { ...own, name: 'Picchiere', hp: 125, dmg: 13, range: 1.4, speed: 1.3, cooldown: 1.2, cost: { oro: 14, legno: 6, lance: 1 }, antiCavalry: 3 },
  spadaccino: { ...own, name: 'Spadaccino', hp: 140, dmg: 20, range: 1.1, speed: 1.4, cooldown: 1, cost: { oro: 34, spade: 1 }, armor: 0.3 },
  cavaliere: { ...own, name: 'Cavaliere', hp: 200, dmg: 27, range: 1.2, speed: 3, cooldown: 1.1, cost: { oro: 40, pane: 12, spade: 1 }, armor: 0.25, mounted: true },
  balista: { ...engine, name: 'Balista', hp: 90, dmg: 45, range: 8, speed: 0.8, cooldown: 3, cost: { oro: 35, legno: 30 }, crew: 2, pierce: true },
  catapulta: { ...engine, name: 'Catapulta', hp: 120, dmg: 30, range: 8.5, speed: 0.7, cooldown: 4, cost: { oro: 45, legno: 50, pietra: 10 }, crew: 3, splash: 1.2, minRange: 2, siege: 1.5 },
  trabucco: { ...engine, name: 'Trabucco', hp: 160, dmg: 70, range: 12, speed: 0.4, cooldown: 7, cost: { oro: 80, legno: 80, pietra: 30 }, crew: 4, splash: 1.6, minRange: 3, siege: 2 },
  geniere: { ...own, from: 'officina', name: 'Geniere', hp: 70, dmg: 6, range: 1.1, speed: 1.5, cooldown: 1.2, cost: { oro: 25, legno: 10 }, siege: 10, structures: true, digger: true },
  scalatore: { ...own, name: 'Scalatore', hp: 60, dmg: 5, range: 1.1, speed: 1.4, cooldown: 1.5, cost: { oro: 15, legno: 8 }, crew: 2, structures: true },
  esploratore: { ...own, name: 'Esploratore', hp: 80, dmg: 9, range: 1.1, speed: 3.4, cooldown: 1, cost: { oro: 10, pane: 5 }, mounted: true, view: 17 },
  arcierecavallo: { ...own, name: 'Arciere a cavallo', hp: 85, dmg: 10, range: 5, speed: 2.9, cooldown: 1.4, cost: { oro: 26, pane: 6, archi: 1 }, mounted: true },
  medico: { ...own, name: 'Medico', hp: 50, dmg: 0, range: 1.1, speed: 1.6, cooldown: 1, cost: { oro: 20, pane: 10 }, structures: true },
  sabotatore: { ...own, name: 'Sabotatore', hp: 45, dmg: 6, range: 1.1, speed: 1.8, cooldown: 1, cost: { oro: 35, legno: 5 }, structures: true },
  pavese: { ...engine, name: 'Pavese', hp: 190, dmg: 0, range: 0, speed: 1.4, cooldown: 1, cost: { oro: 12, legno: 25 }, crew: 1, structures: true },
  salmeria: { ...engine, name: 'Salmeria', hp: 110, dmg: 0, range: 0, speed: 1.5, cooldown: 1, cost: { oro: 10, legno: 20 }, crew: 1, structures: true },
  signore: { name: 'Signore', hp: 240, dmg: 26, range: 1.1, speed: 1.6, cooldown: 1, cost: {}, siege: 1, enemy: false, crew: 0, armor: .4, view: 12 },
  carovana: { name: 'Carovana', hp: 120, dmg: 0, range: 0, speed: 1.1, cooldown: 1, cost: {}, siege: 0, enemy: false, crew: 0, machine: true, structures: true },
  predone: { ...foe, name: 'Predone', hp: 55, dmg: 9, range: 1.1, speed: 1.2, cooldown: 1 },
  fromboliere: { ...foe, name: 'Fromboliere', hp: 35, dmg: 6, range: 4.5, speed: 1.3, cooldown: 1.5 },
  incursore: { ...foe, name: 'Incursore', hp: 80, dmg: 11, range: 1.1, speed: 2.6, cooldown: 1, mounted: true },
  bruto: { ...foe, name: 'Bruto', hp: 150, dmg: 20, range: 1.1, speed: 1, cooldown: 1.4, armor: 0.3 },
  ariete: { ...foe, name: 'Ariete', hp: 260, dmg: 20, range: 1.1, speed: 0.7, cooldown: 2, siege: 5, machine: true, structures: true },
  torreassedio: { ...foe, name: "Torre d'assedio", hp: 420, dmg: 10, range: 1.1, speed: 0.6, cooldown: 2, machine: true, structures: true },
  minatore: { ...foe, name: 'Minatore', hp: 70, dmg: 6, range: 1.1, speed: 1.2, cooldown: 1.4, siege: 9, structures: true, digger: true },
  mangano: { ...foe, name: 'Mangano', hp: 130, dmg: 40, range: 8, speed: 0.6, cooldown: 4.5, siege: 2, machine: true, structures: true },
}

/** Nemici dell'ondata n (senza il moltiplicatore di difficoltà). */
export const WAVE_PLAN: [UKind, (n: number) => number][] = [
  ['predone', n => 3 + n * 1.5 + n * n / 8],
  ['fromboliere', n => n >= 2 ? n * 0.5 : 0],
  ['incursore', n => n >= 3 ? n / 3 : 0],
  ['bruto', n => n >= 4 ? (n - 2) / 3 : 0],
  ['ariete', n => n >= 2 ? n / 3 + 0.4 : 0],
  ['torreassedio', n => n >= 5 ? (n - 3) / 3 : 0],
  ['mangano', n => n >= 6 ? (n - 4) / 3 : 0],
  ['minatore', n => n >= 4 ? (n - 2) / 4 : 0],
]

/** Raggio entro cui un soldato fermo avvista il nemico e gli va incontro. */
export const sight = (d: UDef) => d.machine ? d.range : Math.max(9, d.range + 4)

/** Migliorie delle difese di pietra, da costruire in ordine: nome, costo per pezzo e resistenza rispetto alla base. */
export const WORKS: Partial<Record<BKind, { name: string; cost: Cost; hp: number }[]>> = {
  muro: [{ name: 'Merli', cost: { pietra: 2 }, hp: 1.35 }, { name: 'Beccatelli', cost: { pietra: 4 }, hp: 1.8 }],
  porta: [{ name: 'Merli', cost: { pietra: 6 }, hp: 1.35 }, { name: 'Beccatelli', cost: { pietra: 10, ferro: 2 }, hp: 1.8 }],
  torre: [{ name: 'Merli', cost: { pietra: 10 }, hp: 1.35 }, { name: 'Beccatelli', cost: { pietra: 18, legno: 6 }, hp: 1.8 }],
}
/** Ghiaccio rotto a colpi di mazza: legno per casella e secondi prima che richiuda. */
export const THAW = { cost: 1, time: 60 }
/** Lato della mappa in uso: le partite nuove sono grandi, lezioni, missioni e partite vecchie restano piccole. */
export const SMALL = 128, BIG = 256
export let MAP = SMALL
const resized: (() => void)[] = []
/** Chiama subito `f`, e di nuovo a ogni cambio di lato. */
export function onMap(f: () => void) { resized.push(f); f() }
export function setMap(n = SMALL) {
  if (n === MAP) return
  MAP = n
  for (const f of resized) f()
}
export const WAVES = 8
export const FIRST_WAVE = 120
export const WAVE_GAP = 75
export const TOWER_BONUS = 2
/** Gittata in più per chi tira da una torre (dalle mura: TOWER_BONUS). */
export const KEEP_BONUS = 3

export type Difficulty = 'facilissimo' | 'facile' | 'normale' | 'difficile'
export const DIFFICULTY: Record<Difficulty, {
  name: string; about: string; enemies: number; firstWave: number; gap: number; res: number
  /** Tipi di nemico schierati. */
  foes: UKind[]
  /** Di quante ondate sono anticipati i tipi oltre al predone. */
  early: number
}> = {
  facilissimo: { name: 'Contadino', about: 'poche ondate leggere, scorte abbondanti', enemies: 0.35, firstWave: 360, gap: 150, res: 2.2,
    foes: ['predone', 'fromboliere'], early: 0 },
  facile: { name: 'Scudiero', about: 'avversario lento, truppe leggere', enemies: 0.6, firstWave: 240, gap: 105, res: 1.5,
    foes: ['predone', 'fromboliere', 'incursore', 'ariete'], early: 0 },
  normale: { name: 'Cavaliere', about: 'avversario regolare, anche macchine', enemies: 1, firstWave: 150, gap: WAVE_GAP, res: 1,
    foes: ['predone', 'fromboliere', 'incursore', 'bruto', 'ariete', 'torreassedio', 'minatore'], early: 0 },
  difficile: { name: 'Signore della guerra', about: 'avversario aggressivo, tutto l\'esercito', enemies: 1.2, firstWave: 90, gap: 55, res: 0.8,
    foes: ['predone', 'fromboliere', 'incursore', 'bruto', 'ariete', 'torreassedio', 'mangano', 'minatore'], early: 2 },
}

export type LordId = 'fango' | 'ferro' | 'corvo' | 'visir' | 'cenere' | 'volpe'
export interface Lord {
  name: string; about: string
  /** Grado: decide le risorse di partenza del giocatore. */
  level: Difficulty
  think: number; firstAttack: number; gap: number; army: number; income: number
  units: UKind[]
  /** Quanto tradisce, per quanti secondi ricorda un torto, che strada prende. */
  temper: { betray: number; memory: number; way: Doctrine }
  walls: 'nessuno' | 'fronte' | 'quadrato' | 'ottagono'
  /** Fosse di pece davanti alle porte. */
  pits: number
  /** Se accerchia prima di assalire, per quanti secondi. */
  siege?: number
  /** Razzie: ogni quanti secondi manda pochi cavalieri a bruciare i campi. Chi affama non porta macchine finché può aspettare. */
  raids?: number
  /** Vive d'inganni: spie frequenti, sabotatori anche di giorno, mercenari appena ha oro. */
  guile?: boolean
  says: { start: string; attack: string; threatened: string; winning: string; losing: string }
}

/** Gli avversari comandati dal computer. */
export const LORDS: Record<LordId, Lord> = {
  fango: { name: 'Barone Fango', about: 'facile · un fortino e poche lance', level: 'facile',
    think: 6, firstAttack: 540, gap: 150, army: 8, income: 0, units: ['lanciere', 'arciere'], walls: 'fronte', pits: 0, temper: { betray: .01, memory: 200, way: 'fortezza' },
    says: { start: 'Questa terra è mia. Credo. Fatevi da parte!', attack: 'Avanti, miei valorosi! Qualcuno pensi ai cavalli.',
      threatened: 'Come sarebbe a dire che sono già qui?', winning: 'Visto? Ve l’avevo detto. Quasi.', losing: 'Parliamone da buoni vicini…' } },
  ferro: { name: 'Dama di Ferro', about: 'media · mura quadrate, torri e catapulte', level: 'normale',
    think: 4, firstAttack: 420, gap: 130, army: 14, income: 0.5, units: ['balestriere', 'spadaccino', 'arciere', 'picchiere', 'catapulta', 'geniere', 'pavese', 'medico'], walls: 'quadrato', pits: 2, siege: 70, temper: { betray: 0, memory: 1e9, way: 'fortezza' },
    says: { start: 'Le mie mura non sono mai cadute. Non cominceranno oggi.', attack: 'La mia colonna è in marcia. Contate i vostri giorni.',
      threatened: 'Alle torri! Balestre in posizione.', winning: 'La vostra rocca scricchiola.', losing: 'Ben combattuto. Non è finita.' } },
  corvo: { name: 'Conte Corvo', about: 'aggressivo · cavalleria e assalti continui, senza mura', level: 'normale',
    think: 3, firstAttack: 300, gap: 85, army: 8, income: 0.5, units: ['cavaliere', 'lanciere', 'arcierecavallo', 'arciere'], walls: 'nessuno', pits: 0, temper: { betray: .14, memory: 400, way: 'cavalleria' },
    says: { start: 'Non costruite troppo: brucerà tutto.', attack: 'I miei cavalieri hanno fame.',
      threatened: 'Osate venire da me? Bene.', winning: 'Sento odore di cenere. La vostra.', losing: 'Un corvo torna sempre.' } },
  visir: { name: 'Visir delle Sabbie', about: 'difficile · economia ricca, mura ottagonali, trabucchi e pece', level: 'difficile',
    think: 2, firstAttack: 360, gap: 100, army: 18, income: 1.1, units: ['arciere', 'spadaccino', 'lanciere', 'balestriere', 'catapulta', 'cavaliere', 'trabucco', 'geniere', 'scalatore', 'pavese', 'medico'], walls: 'ottagono', pits: 5, siege: 90, temper: { betray: .06, memory: 600, way: 'assedio' },
    says: { start: 'Il deserto ha pazienza. Anch’io.', attack: 'Le mie pietre vi porgono i saluti.',
      threatened: 'Accendete la pece.', winning: 'La sabbia coprirà il vostro nome.', losing: 'Una duna si sposta, non scompare.' } },
  cenere: { name: 'Badessa Cenere', about: 'media · brucia i campi, chiude le strade e aspetta la fame', level: 'normale',
    think: 4, firstAttack: 360, gap: 120, army: 13, income: 0.6, units: ['picchiere', 'arciere', 'lanciere', 'balestriere', 'medico', 'pavese'], walls: 'quadrato', pits: 1, siege: 210, raids: 110, temper: { betray: 0, memory: 900, way: 'fortezza' },
    says: { start: 'Il digiuno purifica. Lo imparerete presto.', attack: 'Le campane suonano per voi.',
      threatened: 'Chiudete il chiostro. Nessuno entra.', winning: 'I vostri granai sono vuoti. Li sento da qui.', losing: 'La cenere non brucia due volte.' } },
  volpe: { name: 'Mastro Volpe', about: 'difficile · spie, sabotatori e mercenari al posto delle mura', level: 'difficile',
    think: 2.5, firstAttack: 420, gap: 130, army: 17, income: 1.5, units: ['arciere', 'spadaccino', 'scalatore', 'lanciere', 'arcierecavallo', 'balestriere'], walls: 'fronte', pits: 2, guile: true, temper: { betray: .2, memory: 150, way: 'cavalleria' },
    says: { start: 'Tutto ha un prezzo. Anche il vostro cuoco.', attack: 'Adesso che sapete dove guardare, guardate altrove.',
      threatened: 'Che maniere. Potevate scrivere.', winning: 'Metà dei vostri uomini è già mia.', losing: 'Una tana ha sempre due uscite.' } },
}

/** Animo: quanto pesano taverne, cappelle, giardini e gogne (contano al massimo `max` edifici). */
export const MOOD = { taverna: { each: 8, max: 2 }, cappella: { each: 8, max: 2 }, giardino: { each: 5, max: 3 }, gogna: { each: -5, max: 3 } }
/** Fattore paura: variazione della produzione per ogni giardino o gogna. */
export const FEAR = { giardino: -0.05, gogna: 0.08 }

/** Accerchiamento: uomini minimi, raggio che ognuno controlla, distanza a cui si è liberi, attesa della resa. */
export const SIEGE = { /** Raggio del cerchio, e quanti uomini servono a chiuderlo. */ ring: 17, wide: 22, full: 13, least: 6, zone: 5, far: 24, grip: 10, mood: -22, granary: 8, ration: .35, harvest: .3,
  hunger: 40, yield: 240, sortie: 25, again: 90, edge: 1.3 }
/** Il signore: raggio e forza della sua presenza, cura alla rocca, ritorno dopo una caduta. */
export const LORD = { aura: 7, edge: 1.1, heal: 5, back: 120, mood: -25, shock: 45 }
/** Per quanti secondi si può annullare una costruzione. */
export const UNDO = 12
/** Coraggio: la paura sale da 0 a 100 quando i nemici vicini superano di troppo i compagni. */
export const NERVE = { near: 5, odds: 1.4, each: 4, most: 16, flank: 4, hurt: 4, calm: 8, lord: 7, vet: 4, wall: 8, time: 7 }
/** Reclute in coda: secondi tra l'una e l'altra, e quante al massimo in tutto. */
export const QUEUE = { each: 1.5, most: 40 }
/** Mercenari: subito e senza abitanti, ma a paga doppia. */
export const HIRE = { most: 12, wage: .1, patience: 8,
  cost: { predone: 16, fromboliere: 18, incursore: 38, bruto: 55, ariete: 90, mangano: 150 } as Partial<Record<UKind, number>> }
/** Trattative: oro, durate e rapporti di forza. */
export const PACT = { gift: 100, help: 150, time: 200, ally: 300, respect: .7, fear: 1.8, shame: -12 }

/** Luoghi contesi: chi li tiene ne riceve i frutti ogni secondo. */
export type SiteKind = 'villaggio' | 'dogana' | 'scavo'
export const SITES: Record<SiteKind, { name: string; gives: Cost }> = {
  villaggio: { name: 'Villaggio', gives: { pane: .6, oro: .25 } },
  dogana: { name: 'Dogana', gives: { oro: .7 } },
  scavo: { name: 'Scavo', gives: { ferro: .12, pietra: .5 } },
}

export type ChoiceId = 'peste' | 'incendio' | 'festa' | 'banditi' | 'mercante' | 'profughi' | 'disertori' | 'raccolto'
export interface Option { label: string; about: string; cost?: Cost; gain?: Cost; /** Abitanti: tra -1 e 0 è una quota. */ pop?: number; mood?: number; fire?: boolean; bandits?: number; men?: number }
/** Eventi del regno. L'ultima scelta è gratuita e vale anche per chi non risponde. */
export const CHOICES: Record<ChoiceId, { title: string; text: string; options: Option[] }> = {
  peste: { title: 'Febbre nel borgo', text: 'I primi malati sono nelle case vicino al pozzo.', options: [
    { label: 'Isolateli e sfamateli', about: 'nessuna perdita', cost: { pane: 50, oro: 25 } },
    { label: 'Lasciate fare al tempo', about: 'muore un abitante su sette', pop: -.15, mood: -6 }] },
  incendio: { title: 'Fumo tra i tetti', text: 'Un magazzino ha preso fuoco e il vento è forte.', options: [
    { label: 'Abbattete le travi', about: 'il fuoco si spegne', cost: { legno: 35 } },
    { label: 'Ognuno salvi il suo', about: 'un edificio in fiamme', fire: true }] },
  festa: { title: 'Giorno del patrono', text: 'La gente chiede una festa come si deve.', options: [
    { label: 'Tavole in piazza', about: 'animo +15', cost: { pane: 50, oro: 20 }, mood: 15 },
    { label: 'Si lavora', about: 'animo −6', mood: -6 }] },
  banditi: { title: 'Banditi sulla strada', text: 'Vogliono un pedaggio, o verranno a prenderselo.', options: [
    { label: 'Pagate', about: 'se ne vanno', cost: { oro: 60 } },
    { label: 'Che vengano', about: 'cinque predoni in arrivo', bandits: 5 }] },
  mercante: { title: 'Un mercante straniero', text: 'Ha ferro buono e poca voglia di trattare.', options: [
    { label: 'Comprate', about: '+18 ferro', cost: { oro: 50 }, gain: { ferro: 18 } },
    { label: 'Buon viaggio', about: 'nessun effetto' }] },
  profughi: { title: 'Profughi alle porte', text: 'Fuggono da una guerra che non è la loro.', options: [
    { label: 'Accoglieteli', about: '+5 abitanti', cost: { pane: 30 }, pop: 5 },
    { label: 'Porte chiuse', about: 'animo −4', mood: -4 }] },
  disertori: { title: 'Disertori', text: 'Tre lancieri senza bandiera cercano un padrone.', options: [
    { label: 'Arruolateli', about: '3 lancieri a paga', cost: { oro: 25 }, men: 3 },
    { label: 'Mandateli via', about: 'nessun effetto' }] },
  raccolto: { title: 'Granai colmi', text: 'I campi hanno dato più del previsto.', options: [
    { label: 'Vendete il di più', about: '+45 oro', gain: { oro: 45 } },
    { label: 'Dividetelo', about: '+50 pane, animo +5', gain: { pane: 50 }, mood: 5 }] },
}

/** Quanto si indeboliscono i signori con l'aiuto “molto facile”. */
export const EASE = { think: 1.8, army: .5, wait: 1.7 }

/** Traguardi di una missione; le ondate vanno superate tutte. */
export interface Goal { pop?: number; pane?: number; oro?: number; spade?: number; catture?: number; prigionieri?: number; waves?: number; conquest?: boolean }
/** Obiettivo secondario: tutte le condizioni date vanno rispettate alla vittoria. */
export interface Bonus { text: string; time?: number; lost?: number; razed?: number; catture?: number; prigionieri?: number; oro?: number; pop?: number; mine?: number }
export interface Mission { name: string; brief: string; goal: Goal; bonus: Bonus; lords?: LordId[]; difficulty?: Difficulty; desert?: boolean; map?: string
  /** Notte o inverno per tutta la missione. */ sky?: 'notte' | 'inverno'
  /** Il castello avversario è già in piedi. */ walled?: boolean
  /** Uomini già ai vostri ordini. */ army?: Partial<Record<UKind, number>> }
/** Risorse di partenza in più per ogni obiettivo secondario già raggiunto. */
export const TREASURE = .04

export const MISSIONS: Mission[] = [
  { name: 'Le prime pietre', brief: 'Fate crescere il borgo: case, boscaioli e orti.', goal: { pop: 20, pane: 120 }, difficulty: 'facile',
    bonus: { text: 'finite in meno di 5 minuti', time: 300 } },
  { name: 'Grano e farina', brief: 'Fattoria, mulino e forno: il pane abbonda solo così.', goal: { pop: 26, pane: 220 }, difficulty: 'facile',
    bonus: { text: 'mettete da parte 100 monete', oro: 100 } },
  { name: 'I razziatori', brief: 'Reclutate soldati e respingete tre ondate.', goal: { waves: 3 }, difficulty: 'facile',
    bonus: { text: 'non perdete edifici', razed: 0 } },
  { name: 'Il fortino nel fango', brief: 'Abbattete la rocca del Barone Fango.', goal: { conquest: true }, lords: ['fango'],
    bonus: { text: 'perdete al massimo 15 soldati', lost: 15 } },
  { name: 'Lame per il re', brief: 'Miniera e fabbro: forgiate dieci spade.', goal: { spade: 10 }, difficulty: 'normale',
    bonus: { text: 'arrivate a 30 abitanti', pop: 30 } },
  { name: 'Il prezzo del deserto', brief: 'Accumulate oro: tasse e mercato.', goal: { oro: 500 }, difficulty: 'normale', desert: true,
    bonus: { text: 'finite in meno di 12 minuti', time: 720 } },
  { name: 'La Dama di Ferro', brief: 'Portate le macchine sotto le sue mura.', goal: { conquest: true }, lords: ['ferro'],
    bonus: { text: 'catturate una sua macchina', catture: 1 } },
  { name: 'L’ombra del Corvo', brief: 'Resistete ai suoi cavalieri e colpite la sua rocca.', goal: { conquest: true }, lords: ['corvo'],
    bonus: { text: 'perdete al massimo 5 edifici', razed: 5 } },
  { name: 'Le sabbie del Visir', brief: 'Il primo grande assedio.', goal: { conquest: true }, lords: ['visir'], desert: true,
    bonus: { text: 'finite in meno di 30 minuti', time: 1800 } },
  { name: 'Le celle vuote', brief: 'Costruite una prigione e fate dieci prigionieri: si prendono solo in mischia.', goal: { waves: 3, prigionieri: 10 }, difficulty: 'normale',
    bonus: { text: 'non perdete edifici', razed: 0 } },
  { name: 'Il fiume conteso', brief: 'Due guadi soltanto: difendeteli, poi passate.', goal: { conquest: true }, lords: ['ferro'], map: 'fiume',
    bonus: { text: 'prendete cinque prigionieri', prigionieri: 5 } },
  { name: 'Macchine altrui', brief: 'Danneggiate le macchine d’assedio in mischia: sotto il 40% passano a voi.', goal: { waves: 5, catture: 3 }, difficulty: 'normale',
    bonus: { text: 'catturatene sei', catture: 6 } },
  { name: 'Due baroni', brief: 'Fango e Corvo si sono alleati. Non aspettateli insieme.', goal: { conquest: true }, lords: ['fango', 'corvo'],
    bonus: { text: 'finite in meno di 35 minuti', time: 2100 } },
  { name: 'Inverno di fame', brief: 'Quaranta abitanti e quattrocento pani, mentre i razziatori premono.', goal: { pop: 40, pane: 400, waves: 6 }, difficulty: 'normale',
    bonus: { text: 'perdete al massimo 20 soldati', lost: 20 } },
  { name: 'Le gole', brief: 'Pochi passi tra le rocce: chi li tiene comanda.', goal: { conquest: true }, lords: ['corvo', 'ferro'], map: 'gole',
    bonus: { text: 'prendete dieci prigionieri', prigionieri: 10 } },
  { name: 'Oro e sabbia', brief: 'Mille monete sotto assedio.', goal: { oro: 1000, waves: 7 }, difficulty: 'difficile', desert: true,
    bonus: { text: 'perdete al massimo 10 edifici', razed: 10 } },
  { name: 'La selva nera', brief: 'Il Visir si nasconde oltre la foresta.', goal: { conquest: true }, lords: ['visir'], map: 'selva',
    bonus: { text: 'catturate due macchine', catture: 2 } },
  { name: 'Tre corone', brief: 'Ferro, Corvo e Visir insieme.', goal: { conquest: true }, lords: ['ferro', 'corvo', 'visir'],
    bonus: { text: 'finite in meno di un’ora', time: 3600 } },
  { name: 'Notte senza luna', brief: 'Buio fino alla fine: si vede e si tira meno. Avvicinatevi dai boschi, lontano dai bracieri.', goal: { conquest: true }, lords: ['ferro'], sky: 'notte', walled: true,
    army: { spadaccino: 8, scalatore: 4, arciere: 6, sabotatore: 2 }, bonus: { text: 'perdete al massimo 25 soldati', lost: 25 } },
  { name: 'Il fossato di ghiaccio', brief: 'L’acqua è gelata: i fossati del Visir si passano a piedi. Anche i vostri.', goal: { conquest: true }, lords: ['visir'], sky: 'inverno', walled: true,
    army: { picchiere: 8, balestriere: 6, medico: 2 }, bonus: { text: 'finite in meno di 35 minuti', time: 2100 } },
  { name: 'Sotto le fondamenta', brief: 'Il castello è già in piedi e i vostri sono genieri: selezionatene uno, premete Mina e toccate un muro.', goal: { conquest: true }, lords: ['ferro'], walled: true,
    army: { geniere: 6, lanciere: 8, arciere: 6 }, bonus: { text: 'fate crollare le mura con cinque mine', mine: 5 } },
  { name: 'Campi di cenere', brief: 'La Badessa brucia gli orti e aspetta la fame: granai pieni, poi la sua rocca.', goal: { conquest: true }, lords: ['cenere'],
    bonus: { text: 'perdete al massimo 6 edifici', razed: 6 } },
  { name: 'La tana della Volpe', brief: 'Spie, incendi e mercenari. Una taverna aiuta a scoprire le spie.', goal: { conquest: true }, lords: ['volpe', 'corvo'], map: 'selva',
    bonus: { text: 'mettete da parte 300 monete', oro: 300 } },
]
