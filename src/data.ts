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
  | 'palizzata' | 'pali' | 'trappola' | 'braciere' | 'stendardo' | 'tenda' | 'pozzo' | 'chiusa' | 'catino' | 'porto' | 'cantiere' | 'faro' | 'ospedale' | 'locanda' | 'casello' | 'canile' | 'cacciatore'
export type UKind =
  | 'arciere' | 'balestriere' | 'lanciere' | 'picchiere' | 'spadaccino' | 'cavaliere'
  | 'balista' | 'catapulta' | 'trabucco'
  | 'predone' | 'fromboliere' | 'incursore' | 'bruto' | 'ariete' | 'torreassedio' | 'mangano' | 'geniere' | 'minatore' | 'scalatore' | 'carovana' | 'signore' | 'esploratore'
  | 'pavese' | 'medico' | 'arcierecavallo' | 'sabotatore' | 'salmeria'
  | 'giannizzero' | 'azap' | 'deli' | 'sipahi' | 'huscarlo' | 'berserker' | 'keshik' | 'nomade'
/** Popoli lontani: le loro truppe le arruolano solo i loro signori, o chi gioca con quel popolo. */
export type People = 'ottomani' | 'nord' | 'steppa'
/** `gift`: il vantaggio di chi li guida. `instead`: chi non sanno addestrare, e chi ne fa le veci. */
export const PEOPLES: Record<People, { name: string; about: string; gift: string; instead: Partial<Record<UKind, UKind>> }> = {
  ottomani: { name: 'Ottomani', about: 'arcieri di mestiere, sciabole veloci, cavalieri corazzati e tende a perdita d’occhio',
    gift: 'reclute quasi due volte più svelte', instead: { spadaccino: 'deli', lanciere: 'azap', cavaliere: 'sipahi', balestriere: 'giannizzero' } },
  nord: { name: 'Uomini del Nord', about: 'pochi, grandi e corazzati; quando corrono, è tardi',
    gift: 'boscaioli più produttivi di un terzo, e campi che rendono anche d’inverno', instead: { spadaccino: 'huscarlo', cavaliere: 'berserker', balestriere: 'arciere', arcierecavallo: 'esploratore' } },
  steppa: { name: 'Popolo della steppa', about: 'tutti a cavallo: colpiscono, spariscono, tornano',
    gift: 'la gente mangia un terzo di pane in meno', instead: { cavaliere: 'keshik', spadaccino: 'keshik', arcierecavallo: 'nomade', balestriere: 'nomade', picchiere: 'lanciere' } },
}

export interface BDef {
  name: string; size: number; hp: number; cost: Cost
  workers?: number; produces?: Res; rate?: number
  /** Materia prima: `per` unità per ogni unità prodotta. */
  needs?: { res: Res; per: number }
  near?: 'bosco' | 'roccia' | 'acqua'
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
  pozzo: { name: 'Pozzo', size: 1, hp: 160, cost: { pietra: 10, legno: 8 } },
  chiusa: { name: 'Chiusa', size: 1, hp: 450, cost: { legno: 15, pietra: 12 } },
  catino: { name: 'Catino d’ascolto', size: 1, hp: 60, cost: { legno: 4, pietra: 4 } },
  porto: { name: 'Porto', size: 2, hp: 240, cost: { legno: 45, pietra: 5 }, workers: 3, produces: 'pane', rate: 1.6, near: 'acqua' },
  cantiere: { name: 'Cantiere navale', size: 3, hp: 320, cost: { legno: 70, pietra: 20 }, workers: 4, near: 'acqua' },
  ospedale: { name: 'Ospedale da campo', size: 2, hp: 260, cost: { legno: 35, pietra: 25 }, workers: 2 },
  locanda: { name: 'Locanda di posta', size: 2, hp: 280, cost: { legno: 40, pietra: 15 }, workers: 1 },
  casello: { name: 'Casello', size: 2, hp: 280, cost: { legno: 30, pietra: 25 }, workers: 1 },
  cacciatore: { name: 'Capanna dei cacciatori', size: 2, hp: 170, cost: { legno: 25 }, workers: 2, near: 'bosco' },
  canile: { name: 'Canile', size: 2, hp: 170, cost: { legno: 25, pane: 25 }, workers: 1 },
  faro: { name: 'Faro', size: 2, hp: 460, cost: { pietra: 30, legno: 25 }, workers: 1, near: 'acqua' },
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
  /** A quale popolo lontano appartiene: chi non ne fa parte non la può arruolare. */
  people?: People
  /** Va di corsa quando marcia da solo. */
  runs?: boolean
  /** Quanto lontano vede nella nebbia (9 se assente). */
  view?: number
}

/** Edifici di legno: prendono fuoco sotto il tiro delle macchine e le fiamme si propagano. */
export const FLAMMABLE: BKind[] = ['casa', 'boscaiolo', 'cava', 'caserma', 'officina', 'ospedale', 'locanda', 'casello', 'canile', 'cacciatore', 'taverna', 'arcaio', 'lanciaio',
  'fabbro', 'miniera', 'fattoria', 'forno', 'mercato', 'mulino', 'orto', 'palizzata', 'pali', 'tenda', 'cantiere']
/** Un incendio: quanto dura, quanto brucia al secondo, quanto salta al secondo a chi è attaccato e fin dove arrivano le scintille; quanto spegne una secchiata, quanti corrono, da quanto lontano. */
export const FIRE = { time: 24, dps: 5.5, spread: .045, reach: 3, ignite: .3, bucket: 3, hands: 6, near: 26, fill: 1.2 }
/** Quel che resta di un edificio bruciato: quanti se ne ricordano, quanto si va piano a scavalcarlo, quanto si risparmia a rifarlo sulle sue fondamenta, quanto fuma. */
export const RUIN = { most: 60, slow: .5, save: .5, smoke: 40 }

/** Stagioni: quanto rendono campi e orti. */
export const SEASON_TIME = 150
export const SEASONS = [['Primavera', 1], ['Estate', 1.1], ['Autunno', 1.25], ['Inverno', .5]] as const

/** Carovane: ogni tanto, a chi ha un mercato. */
export const CARAVAN = { every: 150, gold: 80 }

/** Porto e barche: quant'acqua serve, quanta ne basta per la pesca piena, velocità, uomini per barca, attesa a terra. */
export const PORT = { least: 60, full: 420, ice: .4, speed: 2.4, hp: 260, room: 10, fleet: 3, boat: { legno: 15 } as Cost, near: 26, wait: 45, reach: 4, base: 40, mile: .4, most: 120, ally: 40, soak: .5 }
/** Il mulino in riva a un fiume o a un lago gira con l'acqua, e macina il doppio. */
export const WHEEL = { rate: 2 }
/** Alleanze: dono per stringerle, durata, rinnovo; tributi a rate; assedio congiunto: raduno e durata. */
export const LEAGUE = { gift: 120, time: 480, renew: 80, due: 20, every: 30, years: 300, fear: 1.35, joint: 70, hold: 260, offer: 60 }
/** Guerra sull'acqua. Galea: scafo, tiro, danni a barche, uomini e porti; quante; quanto lontano caccia. Brulotto: danno, raggio, secondi di fuoco. Catena: quanto regge, a che distanza dal porto, colpi di sega. */
/** Uomini di una galea, di una nave mercantile e per ogni uomo che va a sbarcare; quanti colpi si scambiano a ogni battito; distanza per agganciare e a cui ci si affianca; quanti uomini e quanto scafo si rifanno in porto a ogni battito; quanto si voga più forte per agganciare. */
export const BOARD = { crew: 10, sailors: 3, soldier: 1.2, blow: .1, grip: 1.8, side: .95, rest: .25, mend: 3, oars: 1.2 }
export const FLEET = { hp: 560, range: 7, near: 5, dmg: 15, men: 7, sack: 7, most: 3, hunt: 26, blast: 360, spread: 2.8, burn: 9, chain: 420, reach: 7, saw: 14, speed: 3 }
/** Cantiere: galee in più, quanto più in fretta si rifanno scafo e uomini, sotto quale parte dello scafo rientrano da sole; quanto valgono le migliorie. */
export const YARD = { more: 2, mend: 4, limp: .35, near: 6, hull: 1.4, oars: 1.25, shot: 1.35, reach: 1, wet: .35, soak: .6 }
export type RefitId = 'scafo' | 'remi' | 'balistone' | 'pelli' | 'mangano' | 'scale'
/** Migliorie per tutte le galee del regno: secondi di lavoro. */
export const REFITS: Record<RefitId, { name: string; time: number }> = {
  scafo: { name: 'Scafo ferrato', time: 60 }, remi: { name: 'Remi e vele nuove', time: 45 }, balistone: { name: 'Balista doppia', time: 50 }, pelli: { name: 'Pelli bagnate', time: 35 },
  mangano: { name: 'Catapulta di prora', time: 55 }, scale: { name: 'Scale d’assedio', time: 40 },
}
/** Assedio dal mare: gittata, danno e ricarica della catapulta di prora; fin dove arrivano le scale di chi sbarca, e quante ne porta una barca. */
export const SEASIEGE = { range: 9, dmg: 46, every: 5, scale: 3.2, ladders: 2 }
/** Faro: fin dove vede, tiro sulle navi (danno, ricarica), quanto allunga il tiro delle balestre da torre vicine, quanto rendono di più i mercanti guidati. */
/** Ospedale: da quanto lontano si raccoglie chi cade, quante volte su dieci è solo ferito, secondi che regge a terra e che resta a letto, posti, con quanta salute torna;
 * monaci, passo, passo col carico, e quanto lontano dev'essere il nemico. */
export const WARD: Partial<Record<BKind, { reach: number; beds: number; men: number; heal: number; back: number }>> = {
  ospedale: { reach: 32, beds: 6, men: 3, heal: 35, back: .6 }, tenda: { reach: 18, beds: 3, men: 2, heal: 45, back: .5 },
}
export const HOSPITAL = { odds: .55, lie: 120, speed: 1.9, laden: 1.35, calm: 4, brave: 3 }
/** Carovane: oro di base, per casella di strada, al massimo, con un alleato, dono a chi ospita; distanza cercata; secondi per caricare, scorta, tentativi; bottino, e quello dell'andata. */
export const TRADE = { base: 25, mile: .9, top: 140, friend: 1.3, gift: 20, near: 18, best: 60, load: 8, guard: 4, tries: 8, loot: .8, half: .4 }
/** Locanda di posta: chi le passa accanto cambia i cavalli; quanto va più svelto e per quanto, oro in più, quanto guarisce, entro dove i briganti non osano, sosta. */
export const INN = { near: 5, haste: 1.7, lasts: 50, gold: 12, host: 6, heal: .5, safe: 15, wait: 1, detour: 1.3 }
/** Covi di briganti: distanze da rocche, luoghi, altri covi e case; fin dove vedono una carovana e fin dove la inseguono; uomini, crescita, rinforzi; oro; secondi per prenderlo e prima che ne nasca un altro. */
export const DEN = { away: 34, far: 78, best: 46, site: 12, apart: 44, town: 15, walls: 24, sight: 21, lose: 32, men: 3, most: 6, grow: 240, recruit: 45, gold: 50, earn: .12, top: 170, hold: 8, first: 240, gap: 60, again: 300, many: 3, cheer: 5 }
/** Di notte: da quando è buio; fin dove si sente chi striscia (da chi cammina, da chi è fermo, dalle mura, dalle mura con le torce); passo e primo colpo; secondi per i rampini, per il fuoco, e quanto restano le corde; legno al secondo per tratto; sortita. */
export const NIGHT = { from: .45, walk: 2.6, post: 3.8, wall: 5, torch: 9, pace: .6, edge: 1.8, calm: 6, climb: 6, kindle: 4, ropes: 45, wood: .004, most: .35, reach: 34, men: 8, time: 90, again: 120, keen: .25 }
/** Capibanda: taglia di partenza, quota del rubato, massimo; quanto costa pagarli (e per uomo) e per quanto; assoldare il capo, e con quanti; durata del giuramento; secondi per decidere; quota di bottino a chi li paga. */
export const BOUNTY = { base: 60, share: .6, top: 240, bribe: 30, each: 8, paid: 240, hire: 90, men: 2, oath: 360, wait: 60, cut: .5 }
/** Casello: distanze da rocche e altri caselli; raggio del pedaggio e della vigilanza; fiducia di partenza, quanto sale per uomo, scende da sola e per paura; soglia di strada sicura; oro al secondo e pedaggio per tariffa; resa dei caselli successivi; pattuglia. */
export const ROADS = { away: 13, apart: 12, near: 8, watch: 12, start: .3, gain: .012, fade: .008, fear: .08, calm: .6, rate: [0, .4, .75], toll: [0, 8, 18], many: [1, .6, .35], men: 3, call: 45, round: 16 }
/** Parola d'ordine: quanto vale quella rubata, da quanto vicino la si dice, quanto resta aperta la porta, quanto meno insospettisce; cambiarla: oro e attesa. */
export const WORD = { lasts: 170, near: 7, open: 25, ease: .6, cost: 15, again: 60 }
/** Cani: quanti, quanto lontano sentono, fin dove fanno la ronda, passo e corsa; la carne: pane, portata, secondi. */
/** Filoni: quanto si deve essere addentro ai monti perché la roccia renda di più, fin dove si guarda, e fino a quanto. */
export const LODE = { from: 4.6, full: 8, look: 6, most: 1 }
/** Lupi d'inverno: quanto lontano scendono dal bosco, quanto mordono, ogni quanto; chi li tiene lontani e da che distanza. La battuta col signore: pane, durata, attesa, animo, quanto più lontano e quanta carne in più. */
export const WOLVES = { reach: 52, bite: 9, every: 70, guard: 7, dogs: 11, stay: 45 }
export const CHASE = { cost: 12, time: 75, again: 260, mood: 6, far: 1.5, meat: 1.4, near: 45 }
/** Gradi del castello, e da quale si può costruire che cosa (regola facoltativa): mai prima di quanto serva per salire. */
export const GRADES = ['Accampamento', 'Villaggio', 'Borgo', 'Fortezza', 'Roccaforte', 'Cittadella']
export const LOCKS: Partial<Record<BKind, number>> = { cappella: 1, taverna: 1, mercato: 1, forno: 1, braciere: 1, torre: 2, miniera: 2, fabbro: 2, granaio: 2, ospedale: 2, locanda: 2, casello: 2, canile: 2, prigione: 2, faro: 2, chiusa: 2, catino: 2, stendardo: 2, officina: 3, cantiere: 3 }
/** Fin dove arriva l'effetto di un edificio, da mostrare mentre lo si posa. */
export const SCOPE: Partial<Record<BKind, { r: number; what: string }>> = {}
/** Caccia: branchi sulla mappa, fin dove si va, da quanto lontano si tira, quante volte si colpisce, pelli in oro, pause, e dopo quanto il bosco si ripopola. */
export const HUNT = { herds: 11, reach: 30, range: 5.2, hit: .7, hide: 2, men: 2, aim: 1.6, rest: 5, again: 95, pace: 1.35 }
export const DOG = { men: 2, hear: 8, round: 22, pace: 1.3, run: 3.4, meat: 6, range: 14, calm: 25 }
/** Fiera di stagione: secondi dopo il cambio, quanto resta, quanto dura quel che si compra. */
export const FAIR = { after: 12, time: 80, lasts: 150, cheer: 10, cure: .6, crop: 1.5, edge: 1.18 }
export type WareId = 'sementi' | 'destriero' | 'spezie' | 'falcone' | 'damasco' | 'teriaca' | 'pellicce' | 'reliquia'
export const WARES: Record<WareId, { name: string; about: string; /** 0 primavera, 3 inverno. */ season: number; oro: number }> = {
  sementi: { name: 'Sementi scelte', about: 'orti e fattorie rendono metà in più', season: 0, oro: 45 },
  destriero: { name: 'Destriero bardato', about: 'un cavaliere veterano, subito', season: 0, oro: 95 },
  spezie: { name: 'Spezie d’Oriente', about: `animo +${FAIR.cheer}`, season: 1, oro: 40 },
  falcone: { name: 'Falcone da caccia', about: 'si vede tutto il regno nemico più vicino', season: 1, oro: 50 },
  damasco: { name: 'Acciaio di Damasco', about: 'in mischia +18%', season: 2, oro: 75 },
  teriaca: { name: 'Teriaca', about: 'i soldati guariscono, i feriti si alzano dal letto', season: 2, oro: 50 },
  pellicce: { name: 'Pellicce di martora', about: 'i soldati non si stancano', season: 3, oro: 45 },
  reliquia: { name: 'Reliquia', about: 'nessuno ha paura, animo +6', season: 3, oro: 55 },
}
export const FARO = { sight: 30, range: 12, dmg: 42, every: 4, near: 18, reach: 4, guide: 1.25, relay: 70, flare: 14, rush: 50 }
/** Squadra antincendio al pozzo: uomini, abitanti che occupa, da quanto lontano accorre, quanto spegne una secchiata, passo. */
export const SQUAD = { men: 3, crew: 2, near: 36, bucket: 6, speed: 2.3, idle: 3 }
/** Borghi: quante case, quanto vicine, quanti al massimo per tipo contano; che cosa danno. */
export const BOROUGH = { homes: 3, near: 8, most: 2, grow: .4, mood: 4, gold: .035 }
export type BoroughKind = 'taverna' | 'cappella' | 'mercato'
export const BOROUGHS: Record<BoroughKind, { name: string; about: string; color: string }> = {
  taverna: { name: 'Borgo dell’oste', about: 'la gente arriva più in fretta', color: '#b5462c' },
  cappella: { name: 'Borgo del campanile', about: `animo +${BOROUGH.mood}`, color: '#e2d3a4' },
  mercato: { name: 'Borgo dei mercanti', about: 'ogni casa porta oro', color: '#3f8a5a' },
}
/** Vassalli: sotto quale parte della rocca giurano, quanto dev'essere più forte chi li assedia, quanto si rimette la rocca; fedeltà di partenza, ogni quanto si paga, decime e umore che danno; leva, doni, soglie. */
export const VASSAL = { /** A guerra logora: quanto più forte dev'essere l'altro perché ci si inchini. */ tired: 1.7, hp: .4, fear: 2.5, mend: .45, faith: 55, ever: 1e9, every: 30, tithe: [0, 12, 26], mood: [3, 0, -5], men: 5, levy: 14, again: 180, gift: 60, glad: 18, thanks: 60, low: 25, revolt: 12 }
/** Cerchie interne: quante se ne contano, quanto può essere grande un cortile, per quanto si ricorda la caduta. */
export const WARDS = { most: 4, room: 2600, near: 26, note: 40 }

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
export const WEARY = { /** Quanto della rocca non si ripara più, a guerra logora. */ keep: .6, from: 900, fade: 900, floor: .12, /** A guerra lunga le pietre cedono prima e i merli riparano meno. */ stone: 1.5, cover: .45, /** Passata la stanchezza piena, ogni tanti secondi il danno alle pietre cresce di un'altra volta. */ rot: 500 }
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
export const SPY = { spia: 40, sabota: 70, parola: 60, time: 20, risk: .2, news: 75, again: 60 }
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
  arciere: { ...own, runs: true, name: 'Arciere', hp: 40, dmg: 8, range: 6, speed: 1.8, cooldown: 1.2, cost: { oro: 10, archi: 1 } },
  balestriere: { ...own, name: 'Balestriere', hp: 58, dmg: 21, range: 5.5, speed: 1.4, cooldown: 2.1, cost: { oro: 18, legno: 4, archi: 1 }, pierce: true },
  lanciere: { ...own, runs: true, name: 'Lanciere', hp: 90, dmg: 14, range: 1.1, speed: 1.6, cooldown: 1, cost: { oro: 12, lance: 1 } },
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
  sabotatore: { ...own, runs: true, name: 'Sabotatore', hp: 45, dmg: 6, range: 1.1, speed: 1.8, cooldown: 1, cost: { oro: 35, legno: 5 }, structures: true },
  pavese: { ...engine, name: 'Pavese', hp: 190, dmg: 0, range: 0, speed: 1.4, cooldown: 1, cost: { oro: 12, legno: 25 }, crew: 1, structures: true },
  salmeria: { ...engine, name: 'Salmeria', hp: 110, dmg: 0, range: 0, speed: 1.5, cooldown: 1, cost: { oro: 10, legno: 20 }, crew: 1, structures: true },
  giannizzero: { ...own, people: 'ottomani', name: 'Giannizzero', hp: 85, dmg: 13, range: 6.5, speed: 1.6, cooldown: 1.2, cost: { oro: 24, archi: 1 }, armor: .1 },
  azap: { ...own, people: 'ottomani', name: 'Azap', hp: 70, dmg: 12, range: 1.2, speed: 1.9, cooldown: .9, cost: { oro: 8, lance: 1 }, runs: true },
  deli: { ...own, people: 'ottomani', name: 'Deli', hp: 105, dmg: 21, range: 1.1, speed: 2.2, cooldown: .85, cost: { oro: 28, spade: 1 }, runs: true },
  sipahi: { ...own, people: 'ottomani', name: 'Sipahi', hp: 190, dmg: 26, range: 1.2, speed: 2.9, cooldown: 1.05, cost: { oro: 42, pane: 12, spade: 1 }, armor: .25, mounted: true },
  huscarlo: { ...own, people: 'nord', name: 'Huscarlo', hp: 175, dmg: 24, range: 1.1, speed: 1.4, cooldown: 1.1, cost: { oro: 36, spade: 1 }, armor: .3 },
  berserker: { ...own, people: 'nord', name: 'Berserker', hp: 130, dmg: 32, range: 1.1, speed: 2.1, cooldown: 1.15, cost: { oro: 40, pane: 10 }, runs: true },
  keshik: { ...own, people: 'steppa', name: 'Keshik', hp: 160, dmg: 24, range: 1.2, speed: 3.1, cooldown: 1, cost: { oro: 38, pane: 10, spade: 1 }, armor: .15, mounted: true },
  nomade: { ...own, people: 'steppa', name: 'Nomade', hp: 80, dmg: 10, range: 5.5, speed: 3.2, cooldown: 1.2, cost: { oro: 22, pane: 6, archi: 1 }, mounted: true, view: 12 },
  signore: { name: 'Signore', hp: 240, dmg: 26, range: 1.1, speed: 1.6, cooldown: 1, cost: {}, siege: 1, enemy: false, crew: 0, armor: .4, view: 12 },
  carovana: { name: 'Carovana', hp: 120, dmg: 0, range: 0, speed: 1.1, cooldown: 1, cost: {}, siege: 0, enemy: false, crew: 0, machine: true, structures: true },
  predone: { ...foe, runs: true, name: 'Predone', hp: 55, dmg: 9, range: 1.1, speed: 1.2, cooldown: 1 },
  fromboliere: { ...foe, runs: true, name: 'Fromboliere', hp: 35, dmg: 6, range: 4.5, speed: 1.3, cooldown: 1.5 },
  incursore: { ...foe, name: 'Incursore', hp: 80, dmg: 11, range: 1.1, speed: 2.6, cooldown: 1, mounted: true },
  bruto: { ...foe, name: 'Bruto', hp: 150, dmg: 20, range: 1.1, speed: 1, cooldown: 1.4, armor: 0.3 },
  ariete: { ...foe, name: 'Ariete', hp: 260, dmg: 20, range: 1.1, speed: 0.7, cooldown: 2, siege: 5, machine: true, structures: true },
  torreassedio: { ...foe, name: "Torre d'assedio", hp: 420, dmg: 10, range: 1.1, speed: 0.6, cooldown: 2, machine: true, structures: true },
  minatore: { ...foe, name: 'Minatore', hp: 70, dmg: 6, range: 1.1, speed: 1.2, cooldown: 1.4, siege: 9, structures: true, digger: true },
  mangano: { ...foe, name: 'Mangano', hp: 130, dmg: 40, range: 8, speed: 0.6, cooldown: 4.5, siege: 2, machine: true, structures: true },
}

/** Se chi guida quel popolo (o nessuno in particolare) può addestrare questa truppa. */
export const trains = (kind: UKind, people?: People) => {
  const u = UNITS[kind]
  return !u.enemy && !!u.from && (u.people ? u.people === people : !people || !(kind in PEOPLES[people].instead))
}
/** I vantaggi dei popoli: tempo delle reclute, legna, pane mangiato. */
export const GIFT = { drill: .55, wood: 1.33, bread: .67 }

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

/** Chi tira senza scendere da cavallo né fermarsi. */
export const RIDERS: UKind[] = ['arcierecavallo', 'nomade']

/** Chi può tirare frecce incendiarie a comando. Costo di ogni freccia accesa, quanto si ricarica più piano, probabilità che prenda una barca a ogni battito, per quanto brucia. */
export const BOWS: UKind[] = ['arciere', 'balestriere', 'giannizzero', 'arcierecavallo', 'nomade']
export const ARROWS = { cost: { legno: .25, oro: .1 } as Cost, slow: 1.3, boat: .06, burn: 6 }
/** Quante volte un tetto di tegole salva la casa dalle scintille. */
export const TILES = { safe: .75 }
/** Campana a martello: raggio di pericolo, secondi di calma prima che si torni al lavoro, animo, sassi dalla rocca (danno per rifugiato, tetto, gittata). */
export const BELL = { near: 12, calm: 12, mood: -6, stone: .9, most: 16, range: 6, bots: 8 }

/** Raggio entro cui un soldato fermo avvista il nemico e gli va incontro. */
export const sight = (d: UDef) => d.machine ? d.range : Math.max(9, d.range + 4)

/** Migliorie delle difese di pietra, da costruire in ordine: nome, costo per pezzo e resistenza rispetto alla base. */
export const WORKS: Partial<Record<BKind, { name: string; cost: Cost; hp: number }[]>> = {
  muro: [{ name: 'Merli', cost: { pietra: 2 }, hp: 1.35 }, { name: 'Beccatelli', cost: { pietra: 4 }, hp: 1.8 }],
  porta: [{ name: 'Merli', cost: { pietra: 6 }, hp: 1.35 }, { name: 'Beccatelli', cost: { pietra: 10, ferro: 2 }, hp: 1.8 }],
  torre: [{ name: 'Merli', cost: { pietra: 10 }, hp: 1.35 }, { name: 'Beccatelli', cost: { pietra: 18, legno: 6 }, hp: 1.8 }],
  casa: [{ name: 'Tetto di tegole', cost: { pietra: 6, oro: 6 }, hp: 1.3 }],
  pozzo: [{ name: 'Squadra antincendio', cost: { legno: 20, oro: 25 }, hp: 1.2 }],
  porto: [{ name: 'Molo fortificato', cost: { pietra: 45, legno: 15 }, hp: 2.2 }, { name: 'Balista del molo', cost: { legno: 40, ferro: 8, oro: 20 }, hp: 2.6 }],
  fossato: [{ name: 'Sponde di pietra', cost: { pietra: 3 }, hp: 2 }],
}
/** Assalto ai fossati: quanto riempie una fascina e quanto la pala a ogni colpo (a piedi, e chi è a cavallo o alla macchina), ogni quanti secondi;
 * da quanto lontano la si prende; quanto ripara dalle frecce; secondi per una passerella. */
export const FILL = { bundle: 60, spade: 9, clumsy: 3, gap: 1.4, from: 5, cover: .7, plank: 4 }
/** Fossato asciutto: passo sul fondo, ferite dei pali, frecce più facili dall'alto. Un pozzo riempie `feeds` caselle entro `near`, e aiuta a spegnere il fuoco entro `douse`. */
export const DITCH = { slow: .35, stakes: 14, open: 1.35, feeds: 60, near: 2, douse: 8 }
/** Acque: portata e caselle di un campo allagato, secondi d'acqua, di fango e per tornare pieni; passo di uomini, cavalli e macchine nell'acqua e nel fango;
 * caselle di canale che un argine rotto svuota, secondi per romperlo (e dei genieri) e per richiuderlo; quanto dura un pozzo avvelenato. */
export const DRENCH = { reach: 8, most: 90, time: 40, mud: 45, refill: 70, foot: [.5, .75], ride: [.4, .6], cart: [.15, .4], drain: 45, cut: 24, sapper: 11, mend: 20, foul: 150 }
/** Fascine accese: secondi, danno, probabilità che passi a quella accanto, tiro degli arcieri col braciere e della pece dalla porta. */
export const KINDLE = { time: 9, hurt: 14, spread: .3, shot: 9, chance: .05, pour: 3.6 }
/** Barbacane: profondità del recinto, quanti fanno scattare la trappola, quanto lontano devono stare per riaprirla, danno in più dei tiratori. */
export const CAGE = { deep: 4, least: 4, calm: 14, cross: 1.3 }
/** Gallerie: raggio del catino, secondi per sentire, uomini, quanto vicini, da dove si scende, secondi per arrivare, colpi nello stretto. */
export const TUNNEL = { reach: 11, ear: 2, men: 4, call: 26, near: 6, walk: 3, hit: .8 }
/** Ponte automatico: a che distanza dal nemico si alza e si riabbassa, secondi in cui resta giù per i propri. */
export const BRIDGE = { up: 9, down: 12, hold: 5 }
/** Ghiaccio rotto a colpi di mazza: legno per casella e secondi prima che richiuda. */
export const THAW = { cost: 1, time: 60 }
/** Lato della mappa in uso: le partite nuove sono grandi, lezioni, missioni e partite vecchie restano piccole. */
export const SMALL = 128, BIG = 256, HUGE = 384
/** Il lato per tanti regni: oltre i quattro la mappa cresce, così ognuno conserva lo spazio di sempre. */
export const sideFor = (wide: boolean, realms: number) => realms > 4 ? wide ? HUGE : BIG : wide ? BIG : SMALL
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
export const WAVE_GAP = 120
export const TOWER_BONUS = 2
/** Gittata in più per chi tira da una torre (dalle mura: TOWER_BONUS). */
export const KEEP_BONUS = 3

/** Chi perde due volte di fila la stessa missione trova, a ogni nuovo tentativo e fino a tre volte, nemici meno forti e più lenti e scorte più ricche. */
export const HELP = { after: 2, most: 3, force: .13, wait: 60, rich: .25 }
export type Difficulty = 'facilissimo' | 'facile' | 'normale' | 'difficile'
export const DIFFICULTY: Record<Difficulty, {
  name: string; about: string; enemies: number; firstWave: number; gap: number; res: number
  /** Tipi di nemico schierati. */
  foes: UKind[]
  /** Di quante ondate sono anticipati i tipi oltre al predone. */
  early: number
}> = {
  facilissimo: { name: 'Contadino', about: 'poche ondate leggere, scorte abbondanti', enemies: 0.35, firstWave: 360, gap: 220, res: 2.2,
    foes: ['predone', 'fromboliere'], early: 0 },
  facile: { name: 'Scudiero', about: 'avversario lento, truppe leggere', enemies: 0.6, firstWave: 240, gap: 165, res: 1.5,
    foes: ['predone', 'fromboliere', 'incursore', 'ariete'], early: 0 },
  normale: { name: 'Cavaliere', about: 'avversario regolare, anche macchine', enemies: 1, firstWave: 150, gap: WAVE_GAP, res: 1,
    foes: ['predone', 'fromboliere', 'incursore', 'bruto', 'ariete', 'torreassedio', 'minatore'], early: 0 },
  difficile: { name: 'Signore della guerra', about: 'avversario aggressivo, tutto l\'esercito', enemies: 1.2, firstWave: 90, gap: 90, res: 0.8,
    foes: ['predone', 'fromboliere', 'incursore', 'bruto', 'ariete', 'torreassedio', 'mangano', 'minatore'], early: 2 },
}

export type LordId = 'fango' | 'ferro' | 'corvo' | 'visir' | 'cenere' | 'volpe' | 'pascia' | 'jarl' | 'khan'
export interface Lord {
  name: string; about: string
  /** Grado: decide le risorse di partenza del giocatore. */
  level: Difficulty
  think: number; firstAttack: number; gap: number; army: number; income: number
  units: UKind[]
  /** Quanto tradisce, per quanti secondi ricorda un torto, che strada prende. */
  temper: { betray: number; memory: number; way: Doctrine }
  walls: 'nessuno' | 'fronte' | 'quadrato' | 'ottagono'
  /** Il suo popolo, se viene da lontano. */
  people?: People
  /** Fosse di pece davanti alle porte. */
  pits: number
  /** Se accerchia prima di assalire, per quanti secondi. */
  siege?: number
  /** Razzie: ogni quanti secondi manda pochi cavalieri a bruciare i campi. Chi affama non porta macchine finché può aspettare. */
  raids?: number
  /** Vive d'inganni: spie frequenti, sabotatori anche di giorno, mercenari appena ha oro. */
  guile?: boolean
}

/** Gli avversari comandati dal computer. */
export const LORDS: Record<LordId, Lord> = {
  fango: { name: 'Barone Fango', about: 'facile · un fortino e poche lance', level: 'facile',
    think: 6, firstAttack: 540, gap: 150, army: 8, income: 0, units: ['lanciere', 'arciere'], walls: 'fronte', pits: 0, temper: { betray: .01, memory: 200, way: 'fortezza' } },
  ferro: { name: 'Dama di Ferro', about: 'media · mura quadrate, torri e catapulte', level: 'normale',
    think: 4, firstAttack: 420, gap: 130, army: 14, income: 0.5, units: ['balestriere', 'spadaccino', 'arciere', 'picchiere', 'catapulta', 'geniere', 'pavese', 'medico'], walls: 'quadrato', pits: 2, siege: 70, temper: { betray: 0, memory: 1e9, way: 'fortezza' } },
  corvo: { name: 'Conte Corvo', about: 'aggressivo · cavalleria e assalti continui, senza mura', level: 'normale',
    think: 3, firstAttack: 300, gap: 85, army: 8, income: 0.5, units: ['cavaliere', 'lanciere', 'arcierecavallo', 'arciere'], walls: 'nessuno', pits: 0, temper: { betray: .14, memory: 400, way: 'cavalleria' } },
  visir: { name: 'Visir delle Sabbie', about: 'difficile · economia ricca, mura ottagonali, trabucchi e pece', level: 'difficile',
    think: 2, firstAttack: 360, gap: 100, army: 18, income: 1.1, units: ['arciere', 'spadaccino', 'lanciere', 'balestriere', 'catapulta', 'cavaliere', 'trabucco', 'geniere', 'scalatore', 'pavese', 'medico'], walls: 'ottagono', pits: 5, siege: 90, temper: { betray: .06, memory: 600, way: 'assedio' } },
  cenere: { name: 'Badessa Cenere', about: 'media · brucia i campi, chiude le strade e aspetta la fame', level: 'normale',
    think: 4, firstAttack: 360, gap: 120, army: 13, income: 0.6, units: ['picchiere', 'arciere', 'lanciere', 'balestriere', 'medico', 'pavese'], walls: 'quadrato', pits: 1, siege: 210, raids: 110, temper: { betray: 0, memory: 900, way: 'fortezza' } },
  volpe: { name: 'Mastro Volpe', about: 'difficile · spie, sabotatori e mercenari al posto delle mura', level: 'difficile',
    think: 2.5, firstAttack: 420, gap: 130, army: 17, income: 1.5, units: ['arciere', 'spadaccino', 'scalatore', 'lanciere', 'arcierecavallo', 'balestriere'], walls: 'fronte', pits: 2, guile: true, temper: { betray: .2, memory: 150, way: 'cavalleria' } },
  pascia: { name: 'Pascià Orhan', about: 'difficile · ottomani: giannizzeri, sipahi e grandi accampamenti d’assedio', level: 'difficile', people: 'ottomani',
    think: 2.2, firstAttack: 400, gap: 110, army: 19, income: 1, units: ['azap', 'giannizzero', 'deli', 'giannizzero', 'sipahi', 'azap', 'catapulta', 'scalatore', 'geniere', 'pavese', 'medico'], walls: 'ottagono', pits: 3, siege: 80, temper: { betray: .04, memory: 700, way: 'assedio' } },
  jarl: { name: 'Jarl Ketil', about: 'media · uomini del Nord: asce, scudi e una carica che non si ferma', level: 'normale', people: 'nord',
    think: 3.5, firstAttack: 380, gap: 125, army: 11, income: .6, units: ['huscarlo', 'berserker', 'arciere', 'huscarlo', 'lanciere', 'berserker', 'geniere'], walls: 'quadrato', pits: 0, temper: { betray: 0, memory: 1200, way: 'fortezza' } },
  khan: { name: 'Khan Arslan', about: 'media · steppa: solo cavalli, razzie sui campi e nessun muro', level: 'normale', people: 'steppa',
    think: 3, firstAttack: 330, gap: 95, army: 10, income: .6, units: ['nomade', 'keshik', 'nomade', 'nomade', 'keshik', 'esploratore'], walls: 'nessuno', pits: 0, raids: 140, temper: { betray: .08, memory: 500, way: 'cavalleria' } },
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
export type SiteKind = 'villaggio' | 'dogana' | 'scavo' | 'passo'
export const SITES: Record<SiteKind, { name: string; gives: Cost }> = {
  villaggio: { name: 'Villaggio', gives: { pane: .6, oro: .25 } },
  dogana: { name: 'Dogana', gives: { oro: .7 } },
  scavo: { name: 'Scavo', gives: { ferro: .12, pietra: .5 } },
  /** Un ponte di pietra: chi lo tiene riscuote il pedaggio, e i nemici lo passano a rilento fra le stanghe. */
  passo: { name: 'Ponte di pietra', gives: { oro: .4 } },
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
/** Quanto respiro lasciano i signori del computer: per quanto si moltiplicano le pause tra un attacco e l'altro e tra le razzie, e quante volte un assalto respinto si ritenta subito. */
export const CALM = { gap: 2.4, raid: 2, tries: 1, /** Quanti uomini al massimo, rispetto all'esercito d'assalto: chi aspetta di più non deve arrivare in massa. */ spare: 1.5 }
export const EASE = { think: 1.8, army: .5, wait: 1.7 }

/** Traguardi di una missione; le ondate vanno superate tutte. */
export interface Goal { pop?: number; pane?: number; oro?: number; spade?: number; catture?: number; prigionieri?: number; waves?: number; conquest?: boolean }
/** Obiettivo secondario: tutte le condizioni date vanno rispettate alla vittoria. */
export interface Bonus { text: string; time?: number; lost?: number; razed?: number; catture?: number; prigionieri?: number; oro?: number; pop?: number; mine?: number }
export interface Mission { name: string; brief: string; goal: Goal; bonus: Bonus; lords?: LordId[]; difficulty?: Difficulty; desert?: boolean; map?: string
  /** Notte o inverno per tutta la missione. */ sky?: 'notte' | 'inverno'
  /** Il castello avversario è già in piedi. */ walled?: boolean
  /** Da dove vengono i razziatori delle ondate. */ raiders?: People
  /** Per ogni signore: quanto è forte il suo esercito (1 = come sempre) e quanti secondi in più aspetta. Tarati con tools/prova.ts. */ force?: number[]; wait?: number[]
  /** Ogni regno ha già il suo porto; quello nemico, con la catena tesa. */ ports?: boolean
  /** Un campo senza mura. */ open?: boolean
  /** Uomini già ai vostri ordini. */ army?: Partial<Record<UKind, number>> }
/** Risorse di partenza in più per ogni obiettivo secondario già raggiunto. */
export const TREASURE = .04

/** I fatti veri dietro ogni missione stanno in history.ts, nello stesso ordine. */
/** Chi prende il posto dei razziatori comuni quando le ondate sono di un popolo lontano. */
export const RAID: Record<People, Partial<Record<UKind, UKind>>> = {
  nord: { predone: 'berserker', incursore: 'berserker', bruto: 'huscarlo' },
  steppa: { predone: 'nomade', fromboliere: 'nomade', incursore: 'keshik', bruto: 'keshik' },
  ottomani: { predone: 'azap', fromboliere: 'giannizzero', incursore: 'sipahi', bruto: 'deli' },
}
/** Edizione della campagna: cresce quando gli obiettivi cambiano posto. */
export const TALE = 2
export const MISSIONS: Mission[] = [
  { name: 'Le mura di San Benedetto', brief: 'Fate crescere il borgo sotto l’abbazia: case, boscaioli e orti.', goal: { pop: 20, pane: 120 }, difficulty: 'facile',
    bonus: { text: 'finite in meno di 5 minuti', time: 300 } },
  { name: 'I poderi del re', brief: 'Fattoria, mulino e forno: il pane abbonda solo così.', goal: { pop: 26, pane: 220 }, difficulty: 'facile',
    bonus: { text: 'mettete da parte 100 monete', oro: 100 } },
  { name: 'Vele sul Reno', brief: 'Reclutate soldati e respingete tre ondate di uomini del Nord.', goal: { waves: 3 }, raiders: 'nord', difficulty: 'facile',
    bonus: { text: 'non perdete edifici', razed: 0 } },
  { name: 'Il re nella palude', brief: 'Uscite dagli acquitrini e abbattete la rocca del capo danese.', goal: { conquest: true }, lords: ['jarl'], difficulty: 'facilissimo', army: { lanciere: 8, arciere: 6 }, force: [.8], open: true,
    bonus: { text: 'perdete al massimo 20 soldati', lost: 20 } },
  { name: 'Parigi assediata', brief: 'Reggete cinque ondate e catturate tre macchine: danneggiatele in mischia, sotto il 40% passano a voi.', goal: { waves: 5, catture: 3 }, raiders: 'nord', map: 'fiume', difficulty: 'normale',
    bonus: { text: 'catturatene sei', catture: 6 } },
  { name: 'Nove anni di tregua', brief: 'Miniera e fabbro: forgiate dieci spade, poi fermate due scorrerie dalla steppa.', goal: { spade: 10, waves: 2 }, raiders: 'steppa', difficulty: 'normale',
    bonus: { text: 'arrivate a 30 abitanti', pop: 30 } },
  { name: 'Il ponte sul porto', brief: 'Portate le macchine sotto le mura della città bizantina.', goal: { conquest: true }, lords: ['ferro'],
    bonus: { text: 'catturate una sua macchina', catture: 1 } },
  { name: 'Il sigillo d’oro', brief: 'Accumulate oro: tasse e mercato.', goal: { oro: 500 }, difficulty: 'normale',
    bonus: { text: 'finite in meno di 12 minuti', time: 720 } },
  { name: 'L’inverno di Antiochia', brief: 'Quaranta abitanti e quattrocento pani, mentre le sortite premono.', goal: { pop: 40, pane: 400, waves: 6 }, difficulty: 'normale', desert: true,
    bonus: { text: 'perdete al massimo 20 soldati', lost: 20 } },
  { name: 'La torre delle Due Sorelle', brief: 'Buio fino alla fine: si vede e si tira meno. Avvicinatevi lontano dai bracieri, con le scale.', goal: { conquest: true }, lords: ['visir'], sky: 'notte', walled: true, desert: true, army: { spadaccino: 8, scalatore: 4, arciere: 6, sabotatore: 2 }, force: [.6], wait: [240],
    bonus: { text: 'perdete al massimo 25 soldati', lost: 25 } },
  { name: 'I pozzi chiusi', brief: 'Niente acqua e poca legna: fate in fretta le macchine e prendete la città.', goal: { conquest: true }, lords: ['visir'], walled: true, desert: true,
    bonus: { text: 'finite in meno di 40 minuti', time: 2400 } },
  { name: 'La città di paglia', brief: 'Fango e tende: rompete l’assedio abbattendo le rocche degli assedianti.', goal: { conquest: true }, lords: ['fango', 'corvo'], force: [.75, .8], wait: [60, 240],
    bonus: { text: 'finite in meno di 35 minuti', time: 2100 } },
  { name: 'Il Carroccio', brief: 'Costruite una prigione e fate dieci prigionieri: si prendono solo in mischia.', goal: { waves: 3, prigionieri: 10 }, difficulty: 'normale',
    bonus: { text: 'non perdete edifici', razed: 0 } },
  { name: 'Il riscatto', brief: 'Mille monete sotto assedio: ogni pugno d’oro libera qualcuno.', goal: { oro: 1000, waves: 7 }, difficulty: 'difficile', desert: true,
    bonus: { text: 'perdete al massimo 10 edifici', razed: 10 } },
  { name: 'La Cattiva Vicina', brief: 'Le mura di Acri sono già in piedi: avete due trabucchi, usateli.', goal: { conquest: true }, lords: ['visir'], walled: true, desert: true, army: { trabucco: 2, picchiere: 8, balestriere: 6 }, force: [.78],
    bonus: { text: 'catturate due macchine', catture: 2 } },
  { name: 'Il castello orgoglioso', brief: 'I vostri sono genieri: selezionatene uno, premete Mina e toccate un muro.', goal: { conquest: true }, lords: ['ferro'], walled: true, army: { geniere: 6, lanciere: 8, arciere: 6 },
    bonus: { text: 'fate crollare le mura con cinque mine', mine: 5 } },
  { name: 'Tre bandiere a Bouvines', brief: 'Tre signori insieme contro di voi. Non aspettateli tutti e tre.', goal: { conquest: true }, lords: ['ferro', 'corvo', 'volpe'], force: [.6, .5, .45], wait: [150, 600, 900],
    bonus: { text: 'finite in meno di un’ora', time: 3600 } },
  { name: 'La pietra di Tolosa', brief: 'Vi bruciano i campi e aspettano la fame: granai pieni, poi la rocca.', goal: { conquest: true }, lords: ['cenere'], force: [1.95],
    bonus: { text: 'perdete al massimo 6 edifici', razed: 6 } },
  { name: 'Il lago ghiacciato', brief: 'L’acqua è gelata: il lago in mezzo al campo si passa a piedi, nei due sensi.', goal: { conquest: true }, lords: ['corvo'], map: 'lago', sky: 'inverno', army: { picchiere: 8, balestriere: 6, medico: 2 }, force: [1.75],
    bonus: { text: 'finite in meno di 35 minuti', time: 2100 } },
  { name: 'Vittoria, che perse', brief: 'L’imperatore è a caccia: bruciate la sua città d’assedio.', goal: { conquest: true }, lords: ['volpe'], force: [1.4],
    bonus: { text: 'mettete da parte 300 monete', oro: 300 } },
  { name: 'La sorgente di Golia', brief: 'Pochi passi tra le rocce: attirateli e chiudeteli.', goal: { conquest: true }, lords: ['khan'], map: 'gole', desert: true, army: { arcierecavallo: 6, lanciere: 6 }, force: [1.6],
    bonus: { text: 'prendete cinque prigionieri', prigionieri: 5 } },
  { name: 'I Vespri', brief: 'Reggete sei assalti dal mare e catturate due macchine.', goal: { waves: 6, catture: 2 }, difficulty: 'difficile',
    bonus: { text: 'perdete al massimo 25 soldati', lost: 25 } },
  { name: 'Il passo di Morgarten', brief: 'Pochi passi tra le rocce: chi li tiene comanda.', goal: { conquest: true }, lords: ['corvo', 'ferro'], map: 'gole', force: [.7, .65], wait: [90, 480],
    bonus: { text: 'perdete al massimo 25 soldati', lost: 25 } },
  { name: 'Il campo dei beccaccini', brief: 'Due guadi e due nemici: colpite il Khan prima che si muova l’altro.', goal: { conquest: true }, lords: ['khan', 'volpe'], map: 'fiume', force: [.8, .5], wait: [60, 660],
    bonus: { text: 'prendete dieci prigionieri', prigionieri: 10 } },
  { name: 'Il bosco di Torvioll', brief: 'Foreste fitte tra i due campi: nascondete la cavalleria.', goal: { conquest: true }, lords: ['pascia'], map: 'selva', army: { cavaliere: 8, arciere: 6 }, force: [1],
    bonus: { text: 'finite in meno di 40 minuti', time: 2400 } },
  { name: 'Le chiavi di Croia', brief: 'Il Sultano davanti alle mura, e chi prova a comprarle. Resistete e scacciateli.', goal: { conquest: true }, lords: ['pascia', 'volpe'], army: { balestriere: 8, picchiere: 8, cavaliere: 4 }, force: [.75, .52], wait: [120, 480],
    bonus: { text: 'perdete al massimo 10 edifici', razed: 10 } },
  { name: 'La catena del Corno d’Oro', brief: 'Una catena chiude il porto nemico. Spezzatela con galee e brulotti, poi sbarcate sotto le mura.', goal: { conquest: true }, lords: ['volpe'], map: 'coste', ports: true, army: { spadaccino: 8, balestriere: 6, lanciere: 4 }, force: [1.1],
    bonus: { text: 'finite in meno di 40 minuti', time: 2400 } },
  { name: 'Lo sbarco di Damietta', brief: 'Il Nilo divide i due campi: passatelo con le barche, senza aspettare che si organizzino.', goal: { conquest: true }, lords: ['visir'], map: 'fiume', desert: true, ports: true, army: { cavaliere: 6, spadaccino: 6, balestriere: 6 }, force: [1.1], wait: [120],
    bonus: { text: 'perdete al massimo 25 soldati', lost: 25 } },
  { name: 'Il ponte di Stirling', brief: 'Un ponte solo, e stretto. Tenetelo, e colpite chi passa prima che passino tutti.', goal: { conquest: true }, lords: ['ferro'], map: 'fiume', army: { picchiere: 14, lanciere: 6, arciere: 4 }, force: [1.2],
    bonus: { text: 'perdete al massimo 25 soldati', lost: 25 } },
]
Object.assign(SCOPE, {
  cacciatore: { r: HUNT.reach, what: 'caccia' }, canile: { r: DOG.round, what: 'ronda dei cani' }, pozzo: { r: FIRE.near, what: 'acqua per gli incendi' }, ospedale: { r: WARD.ospedale!.reach, what: 'soccorso' }, tenda: { r: WARD.tenda!.reach, what: 'cure' },
  locanda: { r: INN.safe, what: 'strada senza briganti' }, casello: { r: ROADS.watch, what: 'strada sorvegliata' }, faro: { r: FARO.sight, what: 'avvistamento' }, stendardo: { r: GEAR.banner, what: 'coraggio' }, braciere: { r: GEAR.ember, what: 'frecce di fuoco' }, torre: { r: UNITS.balista.range, what: 'tiro della balista' },
} satisfies typeof SCOPE)
