/** Partite rapide: dieci-quindici minuti, ciascuna con una meta diversa. */
import { MAP, UKind } from './data'
import type { Game, Options } from './game'
import type { Mode, Terrain } from './state'
import { RAIDERS } from './state'
import { encode, presetTerrain, strait } from './maps'
import { idx } from './path'
import { note } from './world'
import { castle } from './castle'
import { encodePlan } from './plan'
import type { Building } from './state'

export type QuickId = 'guado' | 'scorta' | 'colpo' | 'bastione'
export interface QuickState { id: QuickId; /** Secondi di possesso, per squadra. */ held?: Record<number, number>; /** Carri partiti e arrivati. */ carts?: number; safe?: number; /** Tappe degli agguati già scattati. */ ambush?: number; until?: number }
export const QUICK: Record<QuickId, { name: string; about: string; brief: string }> = {
  guado: { name: 'Tenete il guado', about: 'contro la Dama di Ferro: vince chi lo tiene per quattro minuti', brief: 'Tenete il villaggio al guado per quattro minuti in tutto' },
  scorta: { name: 'La carovana', about: 'tre carri da portare oltre il bosco: ne basta uno', brief: 'Scortate i carri fino al bordo destro: i banditi aspettano lungo la strada' },
  colpo: { name: 'Colpo di mano', about: 'un esercito già pronto e dieci minuti per abbattere il signore nemico', brief: 'Abbattete il Barone Fango in persona entro dieci minuti' },
  bastione: { name: 'Il bastione', about: 'castello già in piedi, tre ondate durissime', brief: 'Reggete tre ondate: il castello è già in piedi' },
}
export const QUICK_IDS = Object.keys(QUICK) as QuickId[]
const HOLD = 240, HURRY = 600
/** La strada dei carri. */
const ROAD = { from: 4, to: MAP - 5, y: 74 }
const AMBUSH: [number, [UKind, number][]][] = [[40, [['predone', 6]]], [66, [['predone', 7], ['fromboliere', 3]]], [94, [['predone', 7], ['fromboliere', 3], ['incursore', 4]]]]

const KEEP = { x: 93, y: 62 } as Building
/** Le ondate del bastione sono la sesta, la settima e l'ottava di un assedio normale. */
const LATE = 5
const men = (list: [UKind, number][]) => list.flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind, kills: 0 })))
export function quickSetup(id: QuickId): { mode: Mode; opts: Options } {
  const quick: QuickState = { id }
  const rules = { war: true }
  switch (id) {
    case 'guado': return { mode: 'conquista', opts: { lord: 'ferro', quick: { ...quick, held: {} }, rules: { war: true, world: true }, treasure: 25,
      map: encode(strait('conquista')), army: men([['lanciere', 6], ['arciere', 4]]) } }
    case 'scorta': {
      const t: Terrain[] = presetTerrain('selva', 'solo', false)
      for (let x = 0; x < MAP; x++) for (let y = ROAD.y - 3; y <= ROAD.y + 3; y++) t[idx(x, y)] = 'erba'
      return { mode: 'solo', opts: { quick: { ...quick, carts: 3, safe: 0, ambush: 0 }, rules, waves: 0, map: encode(t),
        army: men([['spadaccino', 5], ['picchiere', 5], ['arciere', 6], ['cavaliere', 3]]), treasure: 15 } }
    }
    case 'colpo': return { mode: 'conquista', opts: { lord: 'fango', quick: { ...quick, until: HURRY }, rules, fort: encodePlan(castle('fango', KEEP) as Building[], KEEP),
      army: men([['spadaccino', 8], ['picchiere', 6], ['arciere', 6], ['catapulta', 2], ['cavaliere', 4]]), treasure: 25 } }
    case 'bastione': return { mode: 'solo', opts: { quick, rules, waves: LATE + 3, treasure: 50, army: men([['arciere', 10], ['balestriere', 4], ['picchiere', 6], ['spadaccino', 4]]), stronghold: 'ferro' } }
  }
}

/** Quel che c'è da fare, per la barra in alto. */
export function quickAim(g: Game, me: number): string {
  const q = g.s.quick!, clock = (t: number) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`
  if (q.id === 'guado') return `voi ${clock(q.held![g.team(me)] ?? 0)}, loro ${clock(q.held![1] ?? 0)} su ${clock(HOLD)}`
  if (q.id === 'scorta') return `carri in viaggio ${carts(g).length} · arrivati ${q.safe}`
  if (q.id === 'colpo') return `abbattete il signore nemico: ${clock(q.until! - g.s.time)}`
  return `ondate ${g.s.wave - LATE}/3`
}
const carts = (g: Game) => g.s.units.filter(u => u.kind === 'carovana' && u.owner === 0 && u.hp > 0)

function finish(g: Game, won: boolean) {
  g.s.over = won || g.s.mode !== 'solo' ? 'vittoria' : 'sconfitta'
  if (g.s.mode !== 'solo') g.s.winner = won ? 0 : 1
}

/** Prepara il campo: chiamata una volta alla nascita della partita. */
export function quickStart(g: Game) {
  const s = g.s, q = s.quick!
  // al guado c'è un solo luogo da contendere, a metà strada
  if (q.id === 'guado') s.sites = [{ x: 62, y: 46, kind: 'villaggio', owner: -2, by: -2, grip: 0 }]
  if (q.id === 'bastione') s.wave = LATE
  // la guardia del Barone
  if (q.id === 'colpo') {
    s.players[1].pop += 20
    for (const { kind } of men([['lanciere', 9], ['arciere', 9], ['spadaccino', 6]])) { const spot = g.freeNear(90, 66, new Set(s.units.map(u => u.tile))); g.spawn(kind, spot % MAP, (spot / MAP) | 0, 1) }
  }
  if (q.id === 'scorta') for (let i = 0; i < q.carts!; i++) {
    const u = g.spawn('carovana', ROAD.from + i * 3, ROAD.y)
    u.hp *= 2
    u.post = u.tile
  }
}

export function tickQuick(g: Game, dt: number) {
  const s = g.s, q = s.quick!
  if (s.over) return
  if (q.id === 'guado') {
    const w = s.sites![0]
    if (w.owner < 0) return
    const side = g.team(w.owner), before = q.held![side] ?? 0, now = q.held![side] = before + dt
    if (Math.floor(now / 60) > Math.floor(before / 60) && now < HOLD) note(g, 0, side === 0 ? `Tenete il guado da ${Math.floor(now / 60)} min` : `Il nemico tiene il guado da ${Math.floor(now / 60)} min`)
    if (now >= HOLD) finish(g, side === 0)
  } else if (q.id === 'colpo') {
    if (s.players[1].lordBack !== undefined) finish(g, true)
    else if (s.time >= q.until!) finish(g, false)
  } else if (q.id === 'scorta') {
    const left = carts(g)
    for (const u of left) {
      if (u.x >= ROAD.to - 1) { q.safe!++; s.units = s.units.filter(o => o !== u); note(g, 0, 'Un carro è in salvo'); continue }
      // i carri vanno con la scorta: si fermano se nessuno li accompagna o se il nemico è vicino
      const near = (r: number, foe: boolean) => s.units.some(o => o.hp > 0 && o.kind !== 'carovana' && (foe ? g.hostile(0, o.owner) : o.owner === 0) && Math.hypot(o.x - u.x, o.y - u.y) < r)
      const go = near(9, false) && !near(7, true)
      if (go && u.goal === null) u.goal = u.post = idx(ROAD.to, ROAD.y)
      else if (!go && u.goal !== null) { u.goal = null; u.post = u.tile }
    }
    const front = Math.max(0, ...left.map(u => u.x)), next = AMBUSH[q.ambush!]
    if (next && front > next[0] - 14) {
      q.ambush!++
      men(next[1]).forEach(({ kind }, i) => {
        const y = ROAD.y + (i % 2 ? 8 : -8), spot = g.freeNear(next[0] + (i >> 1), y, new Set(s.units.map(o => o.tile)))
        const u = g.spawn(kind, spot % MAP, (spot / MAP) | 0)
        u.hunt = true
      })
      note(g, 0, 'Agguato!')
    }
    const last = carts(g)
    if (!last.length) finish(g, q.safe! > 0)
  } else if (s.wave >= g.waveCount && !s.units.some(u => u.owner === RAIDERS && u.den === undefined)) finish(g, true)
}
