/** La fama di un signore: da crudele a giusto. Si fa con le scelte, e gli altri se la ricordano. */
import type { Game } from './game'

type Yard = Pick<Game, 's'>
export const FAME = {
  most: 100, /** Quanta ne resta passando da una missione all'altra. */ carry: .6, crude: -25, cruel: -60, kind: 25, just: 60,
  /** Quanto pesa: arrivo di gente, animo, soglia delle tregue e dei tributi, paura del nemico. */
  folk: 220, mood: 12, truce: 300, tribute: 260, dread: 25,
}
/** Che cosa la cambia. */
export const DEEDS_OF = {
  piazza: -18, tradimento: -22, cave: -8, decima: -5, leva: -5, esempio: -4, dicerie: -4, fame: -12, rifiuto: -6, porte: -5,
  granai: 9, accolti: 8, erbe: 3, banchetto: 3, processione: 3, torneo: 2, fiera: 0, parola: 6, resa: 7, duello: 6, profughi: 7, cura: 5, festa: 3, covo: 5, briganti: -6, grazia: 4, strada: 2, campione: 3,
}
export const fameOf = (g: Yard, p: number) => g.s.players[p]?.fame ?? 0
export function renown(g: Yard, p: number, what: keyof typeof DEEDS_OF) {
  const me = g.s.players[p]
  if (me && DEEDS_OF[what]) me.fame = Math.max(-FAME.most, Math.min(FAME.most, (me.fame ?? 0) + DEEDS_OF[what]))
}
export function epithet(v: number) {
  return v >= FAME.just ? 'il Giusto' : v >= FAME.kind ? 'il Buono' : v <= FAME.cruel ? 'il Crudele' : v <= FAME.crude ? 'il Duro' : ''
}
/** Che cosa comporta, in una frase. */
export function fameNote(v: number) {
  return v >= FAME.kind ? 'la gente arriva più in fretta e le tregue si ottengono più facilmente' : v <= FAME.crude ? 'i nemici vi temono e pagano prima i tributi, ma la gente vi evita e di tregue non si fidano' : 'nessuno sa ancora che signore siate'
}
export const drawn = (g: Yard, p: number) => 1 + fameOf(g, p) / FAME.folk
/** Quanto teme chi combatte contro quel signore. */
export const dread = (g: Yard, p: number) => fameOf(g, p) <= FAME.crude ? -fameOf(g, p) / FAME.dread : 0
/** Dal giusto ci si arrende prima, sapendo che manterrà la parola; col crudele si resiste, finché c'è pane. */
export const mercy = (g: Yard, p: number, starving: boolean) => 1 - Math.max(starving ? 0 : -50, Math.min(75, fameOf(g, p))) / 200
/** Le voci col tempo si spengono, piano. */
export function tickFame(g: Yard, dt: number) {
  for (const me of g.s.players) if (me.fame) { me.fame -= Math.sign(me.fame) * Math.min(Math.abs(me.fame), dt / 40); if (!me.fame) delete me.fame }
}
