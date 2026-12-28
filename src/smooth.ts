/**
 * Movimento senza scatti: la simulazione avanza a passi (venti al secondo, meno in rete), lo schermo ne disegna di più.
 * Si mostra il campo con un attimo di ritardo, a cavallo tra due stati già arrivati, e le svolte si arrotondano.
 */
import { UNITS, MAP } from './data'
import type { Game, Unit } from './game'
import { idx } from './path'
import { deckAt, wading } from './rive'
import { LIFT } from './tre/eye'

/** `MOLE_TOP`: il bastione del molo fortificato. */
export const MOLE_TOP = 46, WALL_TOP = 47, GATE_TOP = 64, TOWER_TOP = 83
export interface Place { x: number; y: number; /** Di quanto è sollevato, in pixel. */ lift: number }
interface Trail extends Place { /** Dove punta la prua. */ face?: number; t: number[]; xs: number[]; ys: number[] }

/** Quanto si arrotondano svolte e partenze, in secondi; e quanto in fretta si cambia quota, in pixel al secondo. */
const EASE = .07, RISE = 150
let game: Game | null = null, last = 0, shown = 0, rate = 1
/** Quando sono arrivati gli ultimi stati: ora vera e ora della partita. */
let arrivals: [number, number][] = []
const trails = new Map<number | string, Trail>()

/** A che altezza stanno i piedi di chi è lì: scale, mura, torri, e le porte scavalcate in quota. */
export function liftOf(g: Game, u: Unit, x: number, y: number) {
  const deck = deckAt(g.terrain, x, y)
  if (deck) return deck * LIFT
  if (UNITS[u.kind].machine || UNITS[u.kind].mounted) return 0
  const i = idx(Math.round(x), Math.round(y)), b = g.occ.get(i)
  if (!b || g.foes(u.owner, b.owner)) return 0
  const way = g.stairs.get(i)
  if (way) return Math.max(0, Math.min(1, ((x - i % MAP) * way.dx + (y - Math.floor(i / MAP)) * way.dy + .44) / .85)) * WALL_TOP
  return b.kind === 'muro' ? WALL_TOP : b.kind === 'torre' ? TOWER_TOP : b.kind === 'porta' && g.wallAt(u.tile, u.owner) ? GATE_TOP : 0
}

/** Prende nota dello stato e sposta tutti di un fotogramma. `now` in secondi. */
export function glide(g: Game, now: number) {
  const time = g.s.time, newest = arrivals.at(-1)
  if (g !== game || (newest && time < newest[1])) {
    game = g; trails.clear(); arrivals = []; shown = time; last = now
  }
  const dt = Math.max(0, Math.min(.25, now - last))
  last = now
  if (time > (arrivals.at(-1)?.[1] ?? -1)) {
    // dopo una pausa il ritmo si misura da capo
    if (newest && now - newest[0] > .5) arrivals = []
    arrivals.push([now, time])
    if (arrivals.length > 14) arrivals.shift()
    const here = new Set<number | string>()
    const see = (key: number | string, x: number, y: number) => {
      here.add(key)
      const p = trails.get(key)
      if (!p) return void trails.set(key, { x, y, lift: -1, t: [time], xs: [x], ys: [y] })
      // chi ricompare altrove non attraversa il campo di corsa
      if (Math.hypot(x - p.xs.at(-1)!, y - p.ys.at(-1)!) > 3) { p.t = []; p.xs = []; p.ys = []; p.x = x; p.y = y }
      p.t.push(time); p.xs.push(x); p.ys.push(y)
      if (p.t.length > 12) { p.t.shift(); p.xs.shift(); p.ys.shift() }
    }
    for (const u of g.s.units) see(u.id, u.x, u.y)
    for (const f of g.s.folk ?? []) see(f.key, f.x, f.y)
    for (const b of g.s.boats ?? []) see('b' + b.id, b.x, b.y)
    for (const key of trails.keys()) if (!here.has(key)) trails.delete(key)
  }
  const [r0, t0] = arrivals[0], [r1, t1] = arrivals.at(-1)!, quiet = now - r1
  let gap = .05
  for (let i = 1; i < arrivals.length; i++) gap = Math.max(gap, arrivals[i][0] - arrivals[i - 1][0])
  rate = quiet > Math.max(.3, gap * 2) ? 0 : r1 - r0 > .1 ? (t1 - t0) / (r1 - r0) : 1
  // si resta indietro del vuoto più lungo tra due stati: così ce n'è sempre uno davanti
  const want = rate ? Math.min(t1, t1 + (quiet - Math.min(.3, gap) * 1.1) * rate) : t1
  const err = want - shown
  shown = Math.abs(err) > Math.max(.5, rate) ? want : Math.min(t1, shown + Math.max(0, dt * (rate || 1) + err * Math.min(1, dt * 4)))
  const k = 1 - Math.exp(-dt / EASE)
  const move = (p: Trail) => {
    while (p.t.length > 2 && p.t[1] <= shown) { p.t.shift(); p.xs.shift(); p.ys.shift() }
    const f = p.t.length > 1 ? Math.max(0, Math.min(1, (shown - p.t[0]) / (p.t[1] - p.t[0]))) : 0, n = p.t.length > 1 ? 1 : 0
    const x = p.xs[0] + (p.xs[n] - p.xs[0]) * f, y = p.ys[0] + (p.ys[n] - p.ys[0]) * f
    p.x += (x - p.x) * k; p.y += (y - p.y) * k
  }
  for (const f of g.s.folk ?? []) { const p = trails.get(f.key); if (p) move(p) }
  for (const b of g.s.boats ?? []) {
    const p = trails.get('b' + b.id)
    if (!p) continue
    const x = p.x, y = p.y, next = b.path[2] ?? b.path[0]
    move(p)
    // la prua segue la rotta, ma una barca vira piano
    const way = b.bow !== undefined ? b.bow + (p.face !== undefined && Math.cos(b.bow - p.face) < 0 ? Math.PI : 0) : Math.hypot(p.x - x, p.y - y) > .0005 ? Math.atan2(p.y - y, p.x - x) : p.face === undefined && next !== undefined ? Math.atan2(((next / MAP) | 0) - y, next % MAP - x) : p.face ?? 0
    p.face ??= way
    p.face += Math.atan2(Math.sin(way - p.face), Math.cos(way - p.face)) * Math.min(1, dt * 2.2)
  }
  for (const u of g.s.units) {
    const p = trails.get(u.id)
    if (!p) continue
    move(p)
    const up = liftOf(g, u, p.x, p.y)
    p.lift = p.lift < 0 ? up : p.lift + Math.max(-RISE * dt, Math.min(RISE * dt, up - p.lift))
  }
}

/** Dove si vede adesso un'unità. */
export function placeOf(g: Game, u: Unit): Place {
  const p = game === g ? trails.get(u.id) : undefined
  return p && p.lift >= 0 ? p : { x: u.x, y: u.y, lift: liftOf(g, u, u.x, u.y) }
}
/** Dove si vede una barca, e dove punta. */
export const boatOf = (g: Game, b: { id: number; x: number; y: number }) => { const p = game === g ? trails.get('b' + b.id) : undefined; return p ? { x: p.x, y: p.y, face: p.face ?? 0 } : { x: b.x, y: b.y, face: 0 } }
/** Sul ponte si cammina in alto, nel guado coi piedi a mollo: in pixel. */
export const footing = (g: Game, x: number, y: number) => deckAt(g.terrain, x, y) * LIFT - (g.s.sky === 'inverno' ? 0 : wading(g.terrain, x, y) * .13 * LIFT)
/** Dove si vede un popolano. */
export const spotOf = (g: Game, p: { key: string; x: number; y: number }): { x: number; y: number } => (game === g && trails.get(p.key)) || p
/** Quanto tempo di gioco è passato dall'ultimo stato: serve a chi vola. */
export const ahead = () => arrivals.length ? Math.min(.1, Math.max(0, last - arrivals.at(-1)![0]) * rate) : 0
