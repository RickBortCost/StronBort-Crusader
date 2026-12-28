/** Lo stato dell'interfaccia: partita aperta, schermata, scelte per la prossima. */
import { clean } from './clean'
import { DEMO, TRIAL } from './edizione'
import type { Scene } from './tre/scene'
import { effects, distinct, Camera } from './render'
import { settings } from './settings'
import { Game, Mode } from './game'
import { Backdrop } from './backdrop'
import { BKind, LordId, People, Difficulty, Aim } from './data'
import { Army, GROUPS } from './army'
import { clearOrders } from './orders'
import type { Draft } from './placing'
import type { Session } from './session'

/** Ciò che più parti dell’interfaccia leggono e cambiano. */
export const app = {} as {
  /** La vista 3D arriva a parte, quando serve; finché non c'è, o se la scheda grafica non la regge, si gioca con quella fissa. */
  scene: Scene | null
  asked3d: boolean
  opening: boolean
  game: Game
  hasGame: boolean
  speed: number
  screen: Screen
  /** Si è nei menu iniziali: dietro c'è il castello di prima, non la partita. */
  atHome: boolean
  backdrop: Backdrop | null
  /** Quante reclute per tocco. */
  batch: number
  back: Screen
  tool: BKind | 'demolisci' | null
  hover: [number, number] | null
  /** Al tocco: il dito disegna il riquadro invece di spostare la vista. */
  boxMode: boolean
  /** Edificio di cui è aperto il riquadro. */
  focus: number | null
  /** Modalità della prossima partita in solitaria. */
  newMode: Mode
  /** Terreno della prossima partita. */
  desert: boolean
  /** I signori della prossima conquista, e l'aiuto per chi comincia. */
  foes: LordId[]
  /** Il popolo che si guida; senza, il borgo di sempre. */
  people: People | undefined
  easy: boolean
  /** Come si vince la prossima partita. */
  aim: Aim
  /** Mappa della prossima partita: id di una predefinita, oppure "tua:nome". */
  mapChoice: string
  /** Le partite nuove usano la mappa grande, se non si chiede altro. */
  wide: boolean
  paused: boolean
  showMap: boolean
  net: Session | null
  /** Partita di rete da riprendere appena l'ospite si collega. */
  resume: Game | null
  /** L'ultimo comando è venuto da un dito? */
  touching: boolean
  /** Quel che si sta posando col dito, prima della conferma. */
  draft: Draft | null
  /** C'è un nemico vicino e qualcuno da mandare ai posti; quando ci è andato l'ultima volta. */
  postsAt: number
  /** Il prossimo clic sulla mappa fissa il punto di raduno. */
  rallying: boolean
}

export const SAVE = 'regni-di-brace'
export const CAMPAIGN = 'regni-di-brace-campagna'
/** Ultima partita di rete ospitata, per riprenderla. */
export const NET_SAVE = 'regni-di-brace-rete'
/** Ultima missione sbloccata. */
export function unlocked() {
  try { return Math.min(Number(localStorage.getItem(CAMPAIGN)) || 0, DEMO ? TRIAL.missions - 1 : Infinity) } catch { return 0 }
}
app.scene = null
app.asked3d = false
app.opening = false
export const coarse = matchMedia('(pointer: coarse)').matches
effects.citizens = effects.ambience = settings.quality === 'alta'
if (settings.distinct) distinct()
document.body.classList.toggle('large', settings.large)
// in 3D la notte e la pioggia costano poco: valgono anche sul telefono
effects.weather = settings.quality === 'alta' && (!coarse || settings.view === '3d')

const saved = load()
app.game = saved ?? new Game()
app.hasGame = !!saved && !saved.s.over
app.speed = 1
/** Menu aperto: il gioco è fermo. */
export type Screen = 'titolo' | 'campagna' | 'salvataggi' | 'difficolta' | 'pausa' | 'aiuto' | 'opzioni' | 'rapporto' |
  'trattative' | 'piante' | 'province' | 'gioca' | 'crea' | 'rapide' | 'sfida' | 'rivedi' | 'pagina' | 'governo' | 'dispositivi' |
  'enciclopedia' | 'imprese' | 'multi' | 'ospita' | 'partecipa' | 'attesa' | 'persa' | null
app.screen = 'titolo' as Screen
app.atHome = true
app.backdrop = null
app.batch = 1
/** Le scelte dell'ultima battaglia, per "Subito in battaglia". */
export const LAST = 'regni-di-brace-ultima'
app.back = null as Screen
/** Da dove si torna indietro, menu per menu. */
export const PARENT: Partial<Record<NonNullable<Screen>, Screen>> = { gioca: 'titolo', imprese: 'titolo', crea: 'titolo', campagna: 'gioca', province: 'gioca', difficolta: 'gioca', rapide: 'gioca', sfida: 'gioca', titolo: 'titolo', dispositivi: 'opzioni' }
app.tool = null
app.hover = null
export const selected = new Set<number>()
export const army: Army = { selected, groups: Array.from({ length: GROUPS }, () => new Set<number>()), stance: null, formation: 'blocco' }
app.boxMode = false
export const forget = () => { clearOrders(); selected.clear(); army.groups.forEach(g => g.clear()); army.stance = null; army.landing = false; army.course = false }
app.focus = null
app.newMode = 'conquista'
app.desert = false
app.foes = ['fango']
app.easy = false
/** Regole delle partite: la prima missione e l'addestramento restano semplici. */
export const rules = (level: Difficulty = 'normale') => ({ war: true, world: true, fog: settings.fog, tactics: true, ages: settings.ages, supply: settings.supply && level !== 'facilissimo' && level !== 'facile' })
app.aim = 'rocche'
app.mapChoice = 'pianura'
app.wide = true
app.paused = false
app.showMap = true
export const cam: Camera = { x: 0, y: 0, zoom: innerWidth < 700 ? 0.85 : 1.2 }

export function load(): Game | null {
  try {
    const raw = localStorage.getItem(SAVE)
    const state = raw ? clean(JSON.parse(raw)) : null
    return [2, 3, 4, 5].includes(state?.v as number) ? new Game(state!) : null
  } catch { return null }
}

export const me = () => app.net && app.game.s.players.length > app.net.p ? app.net.p : 0
