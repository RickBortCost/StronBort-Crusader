/** Guide passo passo: quella breve della prima missione e l'addestramento completo. */
import type { BKind } from './data'
import { LORD, UNITS } from './data'
import type { Game } from './game'

/** Cosa può sapere un passo oltre allo stato della partita. */
export interface Seen { moved: number; picked: number; /** Il signore è tra i selezionati. */ lord: boolean }
/** `tab` e `tool`: i pulsanti da evidenziare. */
export interface Step { text: string; tab?: string; tool?: string; done: (g: Game, seen: Seen) => boolean }

const mine = (g: Game, kind: BKind) => g.s.buildings.filter(b => b.kind === kind && b.owner === 0)
const has = (kind: BKind, n = 1) => (g: Game) => mine(g, kind).length >= n
const troops = (g: Game) => g.soldiers(0).filter(u => !UNITS[u.kind].machine && u.kind !== 'signore')

const LOOK: Step = { text: 'Guardatevi intorno: trascinate con il destro (sul telefono, con un dito) o usate WASD.', done: (_, s) => s.moved > 250 }

const FIRST: Step[] = [
  LOOK,
  { text: 'Industria → Boscaiolo: costruitelo vicino al bosco. Dà legno.', tab: 'industria', tool: 'boscaiolo', done: has('boscaiolo') },
  { text: 'Cibo → Orto: senza pane la gente se ne va.', tab: 'cibo', tool: 'orto', done: has('orto', 2) },
  { text: 'Castello → Casa: ogni casa ospita sei abitanti.', tab: 'castello', tool: 'casa', done: has('casa') },
  { text: 'Toccate la rocca (la casa grande con la bandiera) per regolare le tasse: più tasse, meno animo.', done: g => g.s.players[0].tax !== 1 },
  { text: 'Ancora case e orti, finché i traguardi in alto sono pieni.', done: g => g.s.players[0].pop >= 20 && g.s.players[0].res.pane >= 120 },
]

const FULL: Step[] = [
  LOOK,
  { text: 'Legno: Industria → Boscaiolo, accanto al bosco.', tab: 'industria', tool: 'boscaiolo', done: has('boscaiolo') },
  { text: 'Pietra: Industria → Cava, accanto alla roccia. Servirà per le mura.', tab: 'industria', tool: 'cava', done: has('cava') },
  { text: 'Pane: Cibo → Orto, due. Senza pane la gente se ne va.', tab: 'cibo', tool: 'orto', done: has('orto', 2) },
  { text: 'Braccia: Castello → Casa, due. Operai e soldati vengono dagli abitanti.', tab: 'castello', tool: 'casa', done: has('casa', 2) },
  { text: 'Tasse: toccate la rocca e cambiatele. Con animo sotto 50 non arriva più nessuno.', done: g => g.s.players[0].tax !== 1 },
  { text: 'Esercito → Caserma: da lì escono i soldati.', tab: 'esercito', tool: 'caserma', done: has('caserma') },
  { text: 'Reclutate quattro soldati: aprite la caserma o usate la scheda Esercito. Si schierano al campo di Marte.', tab: 'esercito', done: g => troops(g).length >= 4 },
  { text: 'Selezionateli: riquadro col sinistro, oppure Esercito → Tutti. Un clic destro (o un tocco) li manda dove volete.', tab: 'esercito',
    done: (g, s) => s.picked > 0 && troops(g).some(u => u.goal !== null) },
  { text: 'Difesa: Castello → Muro. Tracciatene almeno sei trascinando, poi una Porta: da lì passano solo i vostri.', tab: 'castello', tool: 'muro',
    done: g => mine(g, 'muro').length >= 6 && mine(g, 'porta').length >= 1 },
  { text: 'Mandate un soldato sul muro: seleziona e clic destro sul muro. Lassù si tira più lontano e si è riparati.', done: g => troops(g).some(u => g.occ.get(u.tile)?.kind === 'muro') },
  { text: 'Macchine → Officina, poi una Catapulta: apre brecce nelle mura.', tab: 'macchine', tool: 'officina', done: g => g.soldiers(0).some(u => u.kind === 'catapulta') },
  { text: 'Radunate dieci soldati. Le armi si forgiano da arcaio, lanciaio e fabbro (scheda Armi), o si comprano al mercato.', tab: 'armi', done: g => troops(g).length >= 10 },
  { text: 'All’attacco: selezionate tutti e ordinate di attaccare la rocca nemica, a destra sulla minimappa. Le macchine nemiche danneggiate, raggiunte in mischia, passano a voi.',
    done: g => !!g.s.over },
]

const lordOf = (g: Game) => g.soldiers(0).find(u => u.kind === 'signore')
/** Seconda lezione: signore, luoghi contesi, trattative e assedio. */
const SIEGE_LESSON: Step[] = [
  { text: 'Il vostro signore è il cavaliere con la corona, accanto alla rocca: selezionatelo (tasto C, o un tocco).', done: (_, s) => s.lord },
  { text: 'Chi combatte vicino a lui è più forte e ha meno paura. Portatelo in mezzo ai soldati, al campo di Marte.', done: g => { const l = lordOf(g); return !!l && troops(g).filter(u => Math.hypot(u.x - l.x, u.y - l.y) < LORD.aura).length >= 6 } },
  { text: 'I quadrati bianchi sulla minimappa sono luoghi contesi. Mandate tre uomini al più vicino e teneteli lì dieci secondi: poi rende da solo.', done: g => !!g.s.sites?.some(w => w.owner === 0) },
  { text: 'Toccate la rocca e assoldate un mercenario: arriva subito, ma vuole la paga.', done: g => g.s.units.some(u => u.owner === 0 && u.hired) },
  { text: 'Menu → Trattative: offrite un tributo al Barone. In tregua non ci si può attaccare.', done: g => !!g.s.pacts?.length || !!g.s.players[1].grudge?.length },
  { text: 'Menu → Trattative: rompete la tregua. L’animo cala e lui non si fiderà più: in una partita vera, pensateci.', done: g => !g.s.pacts?.length && !!g.s.players[1].grudge?.length },
  { text: 'Esercito → Tutti, poi “Accerchia”: gli uomini si dispongono in cerchio attorno alla rocca nemica. Ne servono tredici; se qualcuno cade, premete di nuovo.', tab: 'esercito', done: g => g.s.players[1].siege !== undefined },
  { text: 'È chiuso dentro: campi e carovane fermi. Restate in cerchio finché il pane finisce, poi accettate la resa nel riquadro a sinistra. O assalite.', done: g => !!g.s.over },
]

let steps: Step[] = FIRST, step = 0, moved = 0, owner: Game | null = null
export function startTutorial(g: Game) { owner = g; step = 0; moved = 0; steps = !g.s.training ? FIRST : g.s.rules?.war ? SIEGE_LESSON : FULL }
export function stopTutorial() { owner = null }
export const tutorialMoved = (d: number) => { moved += d }

/** Il passo da mostrare, o null. */
export function tutorial(g: Game, picked: number, lord = false): { text: string; step: Step } | null {
  if (g !== owner || g.s.over) return null
  while (step < steps.length && steps[step].done(g, { moved, picked, lord })) step++
  return step < steps.length ? { text: `${step + 1}/${steps.length} · ${steps[step].text}`, step: steps[step] } : null
}
