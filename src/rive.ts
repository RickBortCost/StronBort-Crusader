/** Quel che si vede sull'acqua: pontili, barchini da pesca, ruote dei mulini, e il dorso dei ponti di pietra. Solo per gli occhi. */
import { MAP, PORT } from './data'
import type { Building, Game } from './game'
import type { Terrain } from './state'
import { afloat, basins, bridgesOf } from './fiumi'
import { idx, inside } from './path'
import { berth } from './porti'

/** Mezza lunghezza, mezza larghezza e quota del ponte: come in tools/botteghe.py, m_arcata. */
export const SPAN = { long: 4.45, wide: 1.5, high: .55 }
/** Quanto è alto il ponte di pietra in quel punto, in caselle. */
export function deckAt(terrain: Terrain[], x: number, y: number) {
  for (const b of bridgesOf(terrain)) {
    const a = Math.abs(b.way === 'x' ? x - b.x : y - b.y), c = Math.abs(b.way === 'x' ? y - b.y : x - b.x)
    if (a > SPAN.long || c > SPAN.wide) continue
    const f = Math.min(1, (SPAN.long - a) / 2)
    return SPAN.high * f * f * (3 - 2 * f)
  }
  return 0
}
/** Quanto si affonda nel guado, da 0 a 1. */
export function wading(terrain: Terrain[], x: number, y: number) {
  const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, on = (i: number, j: number) => inside(i, j) && terrain[idx(i, j)] === 'guado' ? 1 : 0
  return (on(a, b) * (1 - u) + on(a + 1, b) * u) * (1 - v) + (on(a, b + 1) * (1 - u) + on(a + 1, b + 1) * u) * v
}

interface Quay { pier: { x: number; y: number; turn: number }[]; /** Dove va a pescare, partendo dal molo. */ home: [number, number]; spots: [number, number][] }
const quays = new WeakMap<Terrain[], Map<string, Quay | null>>()
/** Pontile e zone di pesca di un porto. */
export function quayOf(g: Game, b: Building): Quay | null {
  let all = quays.get(g.terrain)
  if (!all) quays.set(g.terrain, all = new Map())
  const key = `${b.x},${b.y}`
  if (all.has(key)) return all.get(key)!
  const at = berth(g, b)
  if (at === null) { all.set(key, null); return null }
  const x = at % MAP, y = (at / MAP) | 0, dx = x - b.x - .5, dy = y - b.y - .5, across = Math.abs(dx) > Math.abs(dy), s = Math.sign(across ? dx : dy), pier: Quay['pier'] = []
  const side = across ? Math.max(b.y, Math.min(b.y + 1, y)) : Math.max(b.x, Math.min(b.x + 1, x)), end = (across ? Math.abs(dx) : Math.abs(dy)) - .2
  for (let d = 1.5; d <= Math.max(1.6, end); d++) pier.push(across ? { x: b.x + .5 + s * d, y: side, turn: 0 } : { x: side, y: b.y + .5 + s * d, turn: Math.PI / 2 })
  const { of } = basins(g.terrain), n = of[at], spots: [number, number][] = []
  for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) {
    const far = Math.hypot(i, j)
    if (far < 3 || far > 8 || (i * 7 + j * 13 + b.id) % 3) continue
    let clear = true
    for (let k = 0; k <= far * 2 && clear; k++) { const a = Math.round(x + i * k / far / 2), c = Math.round(y + j * k / far / 2); clear = inside(a, c) && of[idx(a, c)] === n && g.terrain[idx(a, c)] === 'acqua' }
    if (clear) spots.push([x + i, y + j])
  }
  // il barchino sta di fianco al pontile, non sotto
  const beside = [[across ? 0 : 1, across ? 1 : 0], [across ? 0 : -1, across ? -1 : 0]].map(([i, j]) => [x + i * .95 + (across ? s * .3 : 0), y + j * .95 + (across ? 0 : s * .3)] as [number, number]).find(([a, c]) => inside(Math.round(a), Math.round(c)) && g.terrain[idx(Math.round(a), Math.round(c))] === 'acqua') ?? [x, y]
  const out = { pier, home: beside as [number, number], spots }
  all.set(key, out)
  return out
}
/** Il barchino: va, resta a pescare, torna, e scarica. */
export function fisher(g: Game, b: Building, t: number): { x: number; y: number; face: number } | null {
  const q = quayOf(g, b)
  if (!q || !q.spots.length || g.basin(b.x, b.y) === 0) return null
  const time = t + b.id * 7.3, lap = 46, n = Math.floor(time / lap), f = time / lap - n, [x, y] = q.spots[(n * 5 + b.id) % q.spots.length], [hx, hy] = q.home
  if (!b.active) return { x: hx, y: hy, face: Math.atan2(y - hy, x - hx) }
  const go = f < .3 ? f / .3 : f < .62 ? 1 : f < .92 ? 1 - (f - .62) / .3 : 0, e = go * go * (3 - 2 * go), away = Math.atan2(y - hy, x - hx), back = Math.max(0, Math.min(1, (f - .56) / .12)) - Math.max(0, Math.min(1, (f - .92) / .08))
  return { x: hx + (x - hx) * e, y: hy + (y - hy) * e, face: away + Math.PI * back }
}
/** La ruota del mulino: in acqua, con l'albero verso il muro. */
export function wheelOf(g: Game, b: Building): { x: number; y: number; turn: number } | null {
  // d'inverno resta al suo posto, ferma nel ghiaccio
  if (g.basin(b.x, b.y, 1) <= 0) return null
  for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) for (const k of [0, 1]) {
    const x = dx ? b.x + (dx > 0 ? 2 : -1) : b.x + k, y = dy ? b.y + (dy > 0 ? 2 : -1) : b.y + k
    if (inside(x, y) && afloat(g.terrain[idx(x, y)])) return { x: x - dx * .1, y: y - dy * .1, turn: Math.atan2(-dy, -dx) }
  }
  return null
}
export const seats = (n: number): [number, number][] => Array.from({ length: Math.min(n, PORT.room) }, (_, i) => [.78 - Math.floor(i / 2) * .37, i % 2 ? .15 : -.15])
