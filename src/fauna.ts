/** Animali selvatici: cervi e cinghiali nei boschi, lupi sotto i monti; e i cacciatori che li seguono dalla loro capanna.
 *  Il caso è loro, non quello della partita: gli animali non spostano di un soffio battaglie e raccolti altrui. */
import { boon } from './bylaws'
import { BUILDINGS, CHASE, HUNT, MAP, SEASON_TIME, WOLVES } from './data'
import { perish } from './folk'
import { note } from './world'
import { hash } from './draw'
import type { Folk } from './folk'
import type { Building, Game } from './game'
import { idx, inside, stony } from './path'
import { SHOT_TIME, type Terrain } from './state'

export type BeastKind = 'cervo' | 'cerva' | 'cinghiale' | 'lupo'
export interface Beast {
  id: number; kind: BeastKind; x: number; y: number
  /** Il posto attorno a cui vive. */
  den: [number, number]
  /** Dove va; fermo fino a quando; di corsa fino a quando. */
  to?: [number, number]; rest: number; run?: number
  /** Verso, in radianti. */
  face: number
  /** Abbattuto, e quando ne nasce un altro. */
  down?: boolean; back?: number
  /** Lupo a caccia: di chi, fino a quando; e quando ci riprova. */
  prey?: string; raid?: number; sated?: number
}
/** Passo, corsa, pane che rende; `still`: il modello di quando sta fermo, se non è quello che pascola. */
export const KINDS: Record<BeastKind, { pace: number; run: number; meat: number; still?: string; /** Quanto si allontana da casa, e da quanto lontano fiuta l'uomo. */ roam: number; wary: number }> = {
  cervo: { pace: .55, run: 3.6, meat: 16, roam: 8, wary: 4.4 }, cerva: { pace: .55, run: 3.6, meat: 13, roam: 8, wary: 4.4 },
  cinghiale: { pace: .6, run: 2.9, meat: 14, still: 'cinghialef', roam: 6, wary: 3 }, lupo: { pace: .9, run: 3.8, meat: 0, still: 'lupos', roam: 12, wary: 6 },
}
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
const round = (v: number) => Math.round(v * 100) / 100
const open = (g: Game, x: number, y: number) => { const i = idx(x, y), k = g.terrain[i]; return inside(x, y) && k !== 'acqua' && k !== 'guado' && !stony(k) && !g.occ.has(i) && !g.landmarks.has(i) }

/** Quanti e dove: branchi di cervi al margine dei boschi, famiglie di cinghiali nel fitto, qualche lupo dove il bosco tocca i monti. */
function settle(g: Game): Beast[] {
  const t: Terrain[] = g.terrain, woods: [number, number][] = [], out: Beast[] = [], keeps = g.s.buildings.filter(b => b.kind === 'rocca')
  for (let y = 5; y < MAP - 5; y += 3) for (let x = 5; x < MAP - 5; x += 3) if (t[idx(x, y)] === 'bosco' && keeps.every(k => gap(k, { x, y }) > 15)) woods.push([x, y])
  if (g.s.desert || woods.length < 6) return out
  // l'ordine è mescolato ma sempre lo stesso: chi gioca in rete vede gli stessi branchi
  woods.sort((a, b) => hash(a[0], a[1], 101) - hash(b[0], b[1], 101))
  const homes: [number, number][] = [], many = Math.min(HUNT.herds, Math.ceil(woods.length / 9))
  const near = woods.filter(([x, y]) => keeps.some(k => gap(k, { x, y }) < HUNT.reach - 4))
  // a ogni regno un paio di branchi a portata di capanna, il resto dove capita
  for (const [x, y] of [...keeps.flatMap(k => near.filter(([a, b]) => gap(k, { x: a, y: b }) < HUNT.reach - 4).slice(0, 2)), ...woods]) if (homes.length < many && homes.every(h => Math.hypot(h[0] - x, h[1] - y) > 9)) homes.push([x, y])
  const wolfish = ([x, y]: [number, number]) => { for (let j = -8; j <= 8; j += 2) for (let i = -8; i <= 8; i += 2) if (inside(x + i, y + j) && stony(t[idx(x + i, y + j)])) return keeps.every(k => gap(k, { x, y }) > 40); return false }
  homes.forEach((h, n) => {
    const wolves = n % 4 === 3 && wolfish(h), boars = !wolves && n % 2 === 1
    for (let i = 0; i < (wolves ? 2 : 3); i++) {
      const a = hash(h[0], h[1], 110 + i) * 6.28, x = Math.round(h[0] + Math.cos(a) * 2), y = Math.round(h[1] + Math.sin(a) * 2), at: [number, number] = open(g, x, y) ? [x, y] : h
      out.push({ id: out.length, kind: wolves ? 'lupo' : boars ? 'cinghiale' : i ? 'cerva' : 'cervo', x: at[0], y: at[1], den: h, rest: hash(h[0], i, 112) * 6, face: a })
    }
  })
  return out
}
const herd = (g: Game) => g.s.herd ??= settle(g)
const alive = (b: Beast) => !b.down && b.back === undefined

function startle(g: Game, b: Beast, from: { x: number; y: number }) {
  const a = Math.atan2(b.y - from.y, b.x - from.x) + (hash(b.id, Math.floor(g.s.time), 121) - .5) * 1.1
  for (const turn of [0, .7, -.7, 1.4, -1.4, 2.4]) {
    const x = Math.round(b.x + Math.cos(a + turn) * 7), y = Math.round(b.y + Math.sin(a + turn) * 7)
    if (open(g, x, y)) { b.to = [x, y]; b.run = g.s.time + 4; b.rest = 0; return }
  }
}
/** L'inverno porta i lupi verso le case: solo dove le stagioni contano, e non nelle missioni, già tarate. */
export const hungry = (g: Game) => !!g.s.rules?.tactics && !g.s.training && g.s.mission === undefined && g.s.other === undefined && !g.s.desert && (g.s.sky === 'inverno' || Math.floor(g.s.time / SEASON_TIME) % 4 === 3)
/** Due volte al secondo: chi scende, chi morde, chi è cacciato indietro da soldati e cani. */
function prowl(g: Game, b: Beast) {
  const s = g.s, end = (wait: number) => { delete b.prey; delete b.raid; delete b.to; b.rest = 1; b.sated = s.time + wait }
  const feared = s.units.find(u => u.hp > 0 && u.kind !== 'carovana' && gap(u, b) < WOLVES.guard) ?? (s.folk ?? []).find(p => p.dog && p.back === undefined && gap(p, b) < WOLVES.dogs)
  if (b.raid !== undefined) {
    const p = (s.folk ?? []).find(p => p.key === b.prey && p.back === undefined && p.mode !== 'riparo')
    if (feared) { end(WOLVES.every); return startle(g, b, feared) }
    if (!p || s.time > b.raid) return end(WOLVES.every / 3)
    if (gap(p, b) < 1.4) {
      b.to = undefined; b.face = round(Math.atan2(p.y - b.y, p.x - b.x))
      if ((p.hp -= WOLVES.bite / 2) <= 0) { perish(g, p); note(g, p.owner, 'I lupi hanno sbranato un popolano: soldati, cani o mura li tengono lontani'); end(WOLVES.every * 2) }
      return
    }
    b.to = [Math.round(p.x), Math.round(p.y)]; b.rest = 0
    return
  }
  if (feared || s.time < (b.sated ?? 0) || !hungry(g)) return
  const all = (s.folk ?? []).filter(p => p.back === undefined && !p.dog && !p.monk && p.mode !== 'riparo' && gap(p, { x: b.den[0], y: b.den[1] }) < WOLVES.reach && !s.units.some(u => u.hp > 0 && gap(u, p) < WOLVES.guard)).sort((p, q) => gap(p, b) - gap(q, b))
  if (!all.length) { b.sated = s.time + 12; return }
  const p = all[0], told = s.herd!.some(o => o !== b && o.raid !== undefined)
  b.prey = p.key; b.raid = s.time + WOLVES.stay
  if (!told) note(g, p.owner, 'I lupi scendono dal bosco: tenete qualcuno di guardia')
}
/** A ogni passo si muovono; due volte al secondo si guardano attorno. */
export function tickFauna(g: Game, dt: number) {
  const s = g.s, all = herd(g)
  if (!all.length) return
  const look = Math.floor(s.time * 2) !== Math.floor((s.time - dt) * 2)
  const men = look ? [...s.units.filter(u => u.hp > 0), ...(s.folk ?? []).filter(p => p.back === undefined && p.mode !== 'riparo' && !p.hunter)] : []
  for (const b of all) {
    const d = KINDS[b.kind]
    if (b.back !== undefined) {
      // un altro prende il suo posto, se il bosco è tornato tranquillo
      if (s.time < b.back || !open(g, ...b.den)) continue
      if (s.units.some(u => gap(u, { x: b.den[0], y: b.den[1] }) < 8)) { b.back = s.time + 10; continue }
      delete b.back; delete b.to; delete b.run; [b.x, b.y] = b.den; b.rest = 3
      continue
    }
    if (b.down) continue
    if (look && b.kind === 'lupo' && (b.run ?? 0) < s.time) prowl(g, b)
    if (look && b.raid === undefined && (b.run ?? 0) < s.time) { const who = men.find(m => Math.abs(m.x - b.x) < d.wary && Math.abs(m.y - b.y) < d.wary); if (who) startle(g, b, who) }
    if (!b.to) {
      if ((b.rest -= dt) > 0) continue
      const k = Math.floor(s.time * 3), a = hash(b.id, k, 131) * 6.28, r = hash(b.id, k, 132) * d.roam, x = Math.round(b.den[0] + Math.cos(a) * r), y = Math.round(b.den[1] + Math.sin(a) * r)
      if (open(g, x, y)) b.to = [x, y]; else b.rest = .4
      continue
    }
    const dx = b.to[0] - b.x, dy = b.to[1] - b.y, far = Math.hypot(dx, dy), step = ((b.run ?? 0) > s.time ? d.run : b.raid !== undefined ? 2.3 : d.pace) * dt
    if (far > .01) b.face = round(Math.atan2(dy, dx))
    if (far <= step) { b.x = b.to[0]; b.y = b.to[1]; delete b.to; delete b.run; b.rest = 3 + hash(b.id, Math.floor(s.time), 133) * 9; continue }
    const x = b.x + dx / far * step, y = b.y + dy / far * step
    if (!open(g, Math.round(x), Math.round(y))) { delete b.to; b.rest = .3; if (b.raid !== undefined) { delete b.raid; delete b.prey; b.sated = s.time + 20 } continue }
    b.x = x; b.y = y
  }
}

// --- la caccia ---

/** Quanti capi ci sono a portata di quella capanna. */
export const quarry = (g: Game, x: number, y: number) => herd(g).filter(b => KINDS[b.kind].meat && b.back === undefined && Math.hypot(b.x - x, b.y - y) < HUNT.reach).length
/** Quel che fa un cacciatore quando è fermo: dove andare, o niente se resta a casa. `true`: resta fermo un momento. */
export function hunt(g: Game, p: Folk, home: Building): number | true | null {
  const s = g.s, all = herd(g), me = s.players[p.owner], n = (BUILDINGS[home.kind].size - 1) / 2, near = { x: home.x + n, y: home.y + n }
  const feast = boon(g, p.owner, 'battuta'), reach = HUNT.reach * (feast ? CHASE.far : 1)
  p.mode = 'posta'
  if (p.game) {
    if (gap(p, near) > 2.6) return -1
    const meat = Math.round(KINDS[p.game].meat * (boon(g, p.owner, 'battuta') ? CHASE.meat : 1) * ((s.famine ?? 0) > s.time ? .8 : 1))
    me.res.pane += meat; me.res.oro += HUNT.hide
    home.took = (home.took ?? 0) + meat
    delete p.game; delete p.job
    p.rest = HUNT.rest
    return true
  }
  let b = p.job === undefined ? undefined : all.find(b => b.id === p.job && b.back === undefined)
  if (!b || gap(b, near) > reach + 8) {
    const taken = new Set((s.folk ?? []).filter(o => o !== p && o.hunter && o.job !== undefined).map(o => o.job))
    b = all.filter(b => KINDS[b.kind].meat && alive(b) && !taken.has(b.id) && gap(b, near) < reach).sort((a, c) => gap(a, p) - gap(c, p))[0]
    if (b) p.job = b.id; else { delete p.job; p.mode = 'giro'; return gap(p, near) > 4 ? -1 : null }
  }
  const d = gap(b, p)
  p.dir = (Math.round(Math.atan2(b.y - p.y, b.x - p.x) / (Math.PI / 4)) + 8) % 8
  if (b.down) {
    if (d > 1.7) return idx(Math.round(b.x), Math.round(b.y))
    p.game = b.kind; delete p.job
    delete b.down; b.back = s.time + HUNT.again
    p.rest = 1.2
    return true
  }
  if (d < HUNT.range) {
    g.shots.push({ x1: p.x, y1: p.y, x2: b.x, y2: b.y, t: SHOT_TIME, max: SHOT_TIME, kind: 'arciere' })
    p.rest = HUNT.aim
    if (hash(b.id, Math.floor(s.time * 7), 141) < (feast ? 1 : HUNT.hit)) { b.down = true; delete b.to; delete b.run }
    // il branco scappa, chi è stato mancato più di tutti
    for (const o of all) if (alive(o) && gap(o, b) < 7) startle(g, o, p)
    return true
  }
  return idx(Math.round(b.x), Math.round(b.y))
}
// --- per gli occhi ---
export interface Seen { kind: BeastKind; /** Il modello che cammina. */ model: string; x: number; y: number; face: number; /** Passi fatti: niente da fermo. */ step?: number; run: boolean; down: boolean; luck: number }
let of: Game | null = null, was = 0
const glides = new Map<number, { x: number; y: number; face: number; walk: number; speed: number }>()
/** Dove si vedono adesso: scivolano fra uno stato e l'altro, si girano piano. */
export function beasts(g: Game, t: number): Seen[] {
  if (of !== g) { of = g; glides.clear() }
  const dt = Math.max(0, Math.min(.2, t - was)), k = 1 - Math.exp(-dt * 9)
  if (t !== was) was = t
  return (g.s.herd ?? []).filter(b => b.back === undefined).map(b => {
    let s = glides.get(b.id)
    if (!s || Math.hypot(s.x - b.x, s.y - b.y) > 3) glides.set(b.id, s = { x: b.x, y: b.y, face: b.face, walk: 0, speed: 0 })
    const x = s.x, y = s.y
    s.x += (b.x - s.x) * k; s.y += (b.y - s.y) * k
    s.face += Math.atan2(Math.sin(b.face - s.face), Math.cos(b.face - s.face)) * Math.min(1, dt * 5)
    const run = (b.run ?? 0) > g.s.time || b.raid !== undefined
    s.speed += ((dt ? Math.hypot(s.x - x, s.y - y) / dt : 0) - s.speed) * Math.min(1, dt * 8)
    s.walk += dt * Math.min(run ? 1.5 : .62, s.speed * (b.kind[0] === 'c' && b.kind !== 'cinghiale' ? .6 : .8))
    return { kind: b.kind, model: b.kind, x: s.x, y: s.y, face: s.face, step: b.to && !b.down ? s.walk : undefined, run, down: !!b.down, luck: hash(b.id, 5, 151) }
  })
}
