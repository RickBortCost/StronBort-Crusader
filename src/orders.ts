/** Il segno che un comando è arrivato: cerchi e bandiera dove si va, una frase sopra chi risponde, un cenno di tutti. */
import type { Call } from './banter'
import { MAP } from './data'
import type { Game } from './game'

export const TINT: Record<Call, string> = { scelto: '#ffe66d', marcia: '#ffe66d', attacco: '#ff5a3c', mura: '#8fd0ff', ronda: '#9be27a', fermo: '#f4efe2', no: '#b9b2a0', scavo: '#d9a05a' }
export interface Sign { x: number; y: number; call: Call; ids: number[]; at: number }
/** I tempi sono secondi d'orologio, non di gioco: valgono anche in pausa. */
export const orders = {
  signs: [] as Sign[],
  /** Il nemico indicato. */
  prey: null as null | { id: number; at: number },
  words: null as null | { id: number; text: string; at: number },
  /** Chi fa il cenno, e se è un saluto (scelto) o l'arma alzata (ordine). */
  hail: { ids: new Set<number>(), at: -9, bold: false },
}
export const wall = () => performance.now() / 1000
export const NOD = .5, SPEECH = 2.4
export function clearOrders() { orders.signs = []; orders.prey = orders.words = null; orders.hail.ids.clear() }

/** Un ordine nuovo prende il posto di quelli che gli stessi uomini stavano eseguendo. */
export function sign(x: number, y: number, call: Call, ids: number[], now = wall()) {
  const own = new Set(ids)
  orders.signs = orders.signs.filter(s => !s.ids.some(i => own.has(i))).slice(-5)
  if (call !== 'fermo' && call !== 'scelto') orders.signs.push({ x, y, call, ids, at: now })
}
/** I segni da mostrare: i cerchi per un secondo, la bandiera finché qualcuno è in cammino. */
export function standing(g: Pick<Game, 's'>, now = wall()) {
  orders.signs = orders.signs.filter(s => {
    if (now - s.at < 1.1) return true
    if (s.call === 'no') return false
    const own = new Set(s.ids)
    return g.s.units.some(u => own.has(u.id) && u.goal !== null)
  })
  return orders.signs
}
/** Che cosa vuol dire toccare qui, prima ancora di mandare l'ordine: serve a rispondere subito. */
export function meaning(g: Game, p: number, x: number, y: number, stance: string | null): Call {
  if (x < 0 || y < 0 || x >= MAP || y >= MAP) return 'no'
  const i = y * MAP + x, b = g.occ.get(i), foe = !!b && g.hostile(p, b.owner)
  if (g.blockedTerrain(i, true)) return 'no'
  if (foe && b!.kind !== 'campo') return 'attacco'
  if (g.wallAt(i, p)) return 'mura'
  if (b && b.kind !== 'porta' && b.kind !== 'campo' && !g.open(b)) return 'no'
  return stance === 'attacca' ? 'attacco' : stance === 'pattuglia' ? 'ronda' : 'marcia'
}
