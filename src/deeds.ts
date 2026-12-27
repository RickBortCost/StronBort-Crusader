/** Imprese: traguardi che restano, decisi alla fine di ogni partita. */
import { LORDS, LordId, MISSIONS } from './data'
import type { Game } from './game'
import { conquered, readMarch } from './province'
import { bonusCount, records } from './records'

const STORE = 'regni-di-brace-imprese'
export interface After { game: Game; me: number; won: boolean }
export interface Deed { id: string; name: string; about: string; /** Il disegno che la rappresenta. */ art: string; test(a: After): boolean }

const foes = (a: After) => a.game.s.bots?.filter(b => a.game.hostile(a.me, b.p)) ?? []
const real = (a: After) => a.won && !a.game.s.training && foes(a).length > 0
const stats = (a: After) => a.game.s.stats[a.me]
const beat = (lord: LordId, name: string, art: string): Deed => ({ id: `contro-${lord}`, name, about: `abbattete la rocca: ${LORDS[lord].name}`, art, test: a => real(a) && foes(a).some(b => b.lord === lord) })

export const DEEDS: Deed[] = [
  { id: 'brace', name: 'La prima brace', about: 'vincete una partita', art: 'braciere', test: a => a.won },
  beat('fango', 'Stivali puliti', 'lanciere'), beat('ferro', 'Il muro che cadde', 'catapulta'), beat('corvo', 'Penne nere', 'cavaliere'),
  beat('visir', 'Sabbia nella clessidra', 'trabucco'), beat('cenere', 'Digiuno rotto', 'forno'), beat('volpe', 'A caccia di volpi', 'sabotatore'),
  beat('pascia', 'La mezzaluna calante', 'giannizzero'), beat('jarl', 'Il corno spezzato', 'huscarlo'), beat('khan', 'Erba calpestata', 'keshik'),
  { id: 'tre', name: 'Tre bandiere', about: 'vincete contro tre signori insieme', art: 'stendardo', test: a => real(a) && foes(a).length >= 3 },
  { id: 'arduo', name: 'Signore della guerra', about: 'reggete un assedio a ondate al grado più alto', art: 'signore', test: a => a.won && a.game.s.mode === 'solo' && a.game.s.mission === undefined && a.game.s.difficulty === 'difficile' },
  { id: 'lampo', name: 'Fulmine', about: 'una conquista in meno di dieci minuti', art: 'incursore', test: a => real(a) && !a.game.s.quick && a.game.s.mission === undefined && a.game.s.time < 600 },
  { id: 'nessuno', name: 'Tutti a casa', about: 'vincete perdendo al massimo tre soldati', art: 'medico', test: a => real(a) && stats(a).lost <= 3 },
  { id: 'pietra', name: 'Pietra su pietra', about: 'vincete senza perdere un edificio', art: 'muro', test: a => real(a) && stats(a).razed === 0 },
  { id: 'veterani', name: 'Vecchia guardia', about: 'finite una partita con cinque veterani a due stelle', art: 'spadaccino', test: a => a.won && a.game.soldiers(a.me).filter(u => a.game.rank(u) >= 2).length >= 5 },
  { id: 'esercito', name: 'Fin dove arriva l’occhio', about: 'vincete con sessanta soldati in campo', art: 'picchiere', test: a => a.won && a.game.soldiers(a.me).length >= 60 },
  { id: 'citta', name: 'Un borgo, una città', about: 'ottanta abitanti alla vittoria', art: 'casa', test: a => a.won && a.game.s.players[a.me].pop >= 80 },
  { id: 'carcere', name: 'Ospiti riluttanti', about: 'dieci prigionieri in una partita', art: 'prigione', test: a => (stats(a).jailed ?? 0) >= 10 },
  { id: 'prede', name: 'Mani leste', about: 'cinque macchine catturate in una partita', art: 'mangano', test: a => (stats(a).seized ?? 0) >= 5 },
  { id: 'mine', name: 'Sotto i vostri piedi', about: 'tre mine riuscite in una partita', art: 'geniere', test: a => (stats(a).mines ?? 0) >= 3 },
  { id: 'notte', name: 'Alla luce dei bracieri', about: 'vincete nel cuore della notte', art: 'arciere', test: a => real(a) && a.game.sky.dark > .6 },
  { id: 'gelo', name: 'Generale Inverno', about: 'vincete mentre i fossati sono di ghiaccio', art: 'fossato', test: a => real(a) && a.game.sky.ice },
  { id: 'tesoro', name: 'Tutto ha un prezzo', about: 'vincete per oro, prestigio o luoghi contesi', art: 'mercato', test: a => a.won && !!a.game.s.won && a.game.s.won !== 'rocche' },
  { id: 'racconto', name: 'Il fuoco è alto', about: 'finite tutta la campagna', art: 'cappella', test: () => MISSIONS.every((_, i) => records()[`m${i}`] !== undefined) },
  { id: 'stelle', name: 'Senza sbavature', about: `raggiungete ${MISSIONS.length} obiettivi secondari`, art: 'torre', test: () => bonusCount() >= MISSIONS.length },
  { id: 'corona', name: 'Dodici chiavi', about: 'tutte le dodici province sono vostre', art: 'rocca', test: () => conquered(readMarch()) },
]

/** Le imprese compiute: nome e giorno. */
export function done(): Record<string, number> {
  try { const v = JSON.parse(localStorage.getItem(STORE) ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {} } catch { return {} }
}
/** A partita finita: segna quelle nuove e le ritorna. */
export function reckon(a: After, now = Date.now()): Deed[] {
  const had = done(), fresh = DEEDS.filter(d => !(d.id in had) && d.test(a))
  if (fresh.length) try { localStorage.setItem(STORE, JSON.stringify({ ...had, ...Object.fromEntries(fresh.map(d => [d.id, now])) })) } catch { /* archivio non disponibile */ }
  return fresh
}
