/** Guida passo passo della prima missione. */
import type { BKind } from './data'
import type { Game } from './game'

interface Step { text: string; done: (g: Game, moved: number) => boolean }
const has = (kind: BKind, n = 1) => (g: Game) => g.s.buildings.filter(b => b.kind === kind && b.owner === 0).length >= n

export const STEPS: Step[] = [
  { text: 'Guardatevi intorno: trascinate con il destro (sul telefono, con un dito) o usate WASD.', done: (_, moved) => moved > 250 },
  { text: 'Industria → Boscaiolo: costruitelo vicino al bosco. Dà legno.', done: has('boscaiolo') },
  { text: 'Cibo → Orto: senza pane la gente se ne va.', done: has('orto', 2) },
  { text: 'Castello → Casa: ogni casa ospita sei abitanti.', done: has('casa') },
  { text: 'Toccate la rocca (la casa grande con la bandiera) per regolare le tasse: più tasse, meno animo.', done: (g, _) => g.s.players[0].tax !== 1 },
  { text: 'Ancora case e orti, finché i traguardi in alto sono pieni.', done: g => g.s.players[0].pop >= 20 && g.s.players[0].res.pane >= 120 },
]

let step = 0, moved = 0, owner: Game | null = null
export function startTutorial(g: Game) { owner = g; step = 0; moved = 0 }
export function stopTutorial() { owner = null }
export const tutorialMoved = (d: number) => { moved += d }

/** Il testo da mostrare, o null. */
export function tutorial(g: Game): string | null {
  if (g !== owner && !(owner && g.s.mission === 0)) return null
  if (g.s.mission !== 0 || g.s.over) return null
  while (step < STEPS.length && STEPS[step].done(g, moved)) step++
  return step < STEPS.length ? `${step + 1}/${STEPS.length} · ${STEPS[step].text}` : null
}
