/** Fiumi, guadi e ponti di pietra: l'acqua corre fra un regno e l'altro, e si passa solo dove si può. */
import { MAP, SMALL } from './data'
import type { Spot, Terrain } from './state'
import { idx, inside } from './path'

/** Mezza larghezza dell'acqua ai passaggi, e quanto sono lunghi ponti e guadi. */
export const RIVER = { half: 3, bridge: 1, ford: 2, keep: 18, /** Più lento chi passa il guado, e chi paga il pedaggio sul ponte altrui. */ wade: .55, toll: .5 }
type Point = [number, number]
const paint = (t: Terrain[], cx: number, cy: number, r: number, kind: Terrain, keeps: Spot[], away = RIVER.keep) => {
  for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(MAP - 1, cy + r); y++) for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(MAP - 1, cx + r); x++)
    if (Math.hypot(x - cx, y - cy) <= r && keeps.every(([kx, ky]) => Math.hypot(x - kx - 1, y - ky - 1) > away)) t[idx(x, y)] = kind
}

/** Da dove a dove corre l'acqua: sempre a metà strada tra due rocche vicine. */
function courses(keeps: Spot[]): { from: Point; to: Point; at: { d: number; bridge: boolean }[] }[] {
  const mid = MAP / 2, far = MAP * .75
  if (keeps.length < 3) {
    let cx = keeps[0][0] + 30, cy = keeps[0][1] + 1, dx = 0, dy = 1
    if (keeps.length === 2) {
      const [[ax, ay], [bx, by]] = keeps, len = Math.hypot(bx - ax, by - ay) || 1
      cx = (ax + bx) / 2 + 1; cy = (ay + by) / 2 + 1; dx = -(by - ay) / len; dy = (bx - ax) / len
    }
    // un ponte sulla via più corta, un guado per parte
    const side = Math.min(MAP * .27, 62)
    return [{ from: [cx - dx * far, cy - dy * far], to: [cx + dx * far, cy + dy * far], at: [{ d: far - side, bridge: false }, { d: far, bridge: true }, { d: far + side, bridge: false }] }]
  }
  const turn = keeps.map(([x, y]) => Math.atan2(y + 1 - mid, x + 1 - mid)).sort((a, b) => a - b)
  return turn.map((a, i) => {
    const b = i + 1 < turn.length ? turn[i + 1] : turn[0] + Math.PI * 2, c = (a + b) / 2
    return { from: [mid, mid], to: [mid + Math.cos(c) * far, mid + Math.sin(c) * far], at: [{ d: mid * .46, bridge: true }, { d: mid * .78, bridge: false }] }
  })
}

/** Scava i fiumi: anse larghe, ma ai passaggi l'acqua corre dritta lungo un asse. */
export function rivers(t: Terrain[], keeps: Spot[]) {
  const crossings: { x: number; y: number; along: 'x' | 'y'; bridge: boolean }[] = []
  for (const [k, { from, to, at }] of courses(keeps).entries()) {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]), ux = (to[0] - from[0]) / len, uy = (to[1] - from[1]) / len
    // l'acqua corre verso l'asse più vicino: il passaggio la taglia di traverso
    const along: 'x' | 'y' = Math.abs(ux) > Math.abs(uy) ? 'x' : 'y', ax = along === 'x' ? Math.sign(ux) : 0, ay = along === 'y' ? Math.sign(uy) : 0
    const bend = (d: number): Point => { const w = (Math.sin(d / 13 + k * 2.1) * 3.4 + Math.sin(d / 6.1 + k) * 1.1) * Math.min(1, d / 14); return [from[0] + ux * d - uy * w, from[1] + uy * d + ux * w] }
    const stops = at.map(o => ({ ...o, c: bend(o.d).map(Math.round) as Point }))
    const point = (d: number): Point => {
      let [x, y] = bend(d)
      for (const o of stops) {
        const s = d - o.d, near = 6, fade = 16
        if (Math.abs(s) > near + fade) continue
        if (Math.abs(s) <= near) return [o.c[0] + ax * s, o.c[1] + ay * s]
        const e = Math.sign(s) * near, [bx, by] = bend(o.d + e), f = 1 - (Math.abs(s) - near) / fade, m = f * f * (3 - 2 * f)
        x += (o.c[0] + ax * e - bx) * m; y += (o.c[1] + ay * e - by) * m
      }
      return [x, y]
    }
    for (let d = 0; d <= len; d += .5) { const [x, y] = point(d); paint(t, x, y, 2.6 + Math.sin(d / 9 + k) * .55, 'acqua', keeps) }
    for (const o of stops) if (inside(...o.c)) crossings.push({ x: o.c[0], y: o.c[1], along, bridge: o.bridge })
  }
  if (keeps.length > 2) paint(t, MAP / 2, MAP / 2, MAP > SMALL ? 11 : 7, 'acqua', keeps)
  for (const { x, y, along, bridge } of crossings) {
    const long = bridge ? RIVER.bridge : RIVER.ford
    const cell = (a: number, b: number) => along === 'y' ? [x + a, y + b] : [x + b, y + a]
    // le rive ai passaggi sono sgombre; l'acqua è larga sempre uguale
    for (let a = -9; a <= 9; a++) for (let b = -5; b <= 5; b++) {
      const [cx, cy] = cell(a, b)
      if (inside(cx, cy)) t[idx(cx, cy)] = Math.abs(a) > RIVER.half ? 'erba' : Math.abs(b) > long ? 'acqua' : bridge ? 'arcata' : 'guado'
    }
  }
}

/** Il mare tutto attorno: coste tonde, capi, e un golfo che entra fra un regno e l'altro. */
export function sea(t: Terrain[], keeps: Spot[]) {
  // la costa arriva a un tiro di porto dalle rocche più esterne
  const wide = Math.max(9, Math.min(...keeps.map(([x, y]) => Math.min(x, y, MAP - 1 - x, MAP - 1 - y))) - 27), mid = (MAP - 1) / 2, n = MAP > SMALL ? 2 : 1
  const turn = keeps.map(([x, y]) => Math.atan2(y + 1 - mid, x + 1 - mid)).sort((a, b) => a - b), round = mid * .62
  const gulfs = turn.length < 2 ? [turn[0] + 2, turn[0] - 2] : turn.map((a, i) => (a + (i + 1 < turn.length ? turn[i + 1] : turn[0] + Math.PI * 2)) / 2)
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
    const dx = Math.abs(x - mid) - (mid - round), dy = Math.abs(y - mid) - (mid - round), a = Math.atan2(y - mid, x - mid)
    // quanto manca al bordo di un quadrato dagli angoli molto smussati
    const edge = round - Math.hypot(Math.max(0, dx), Math.max(0, dy)) - Math.min(0, Math.max(dx, dy))
    let shore = wide + Math.sin(a * 5 * n + 1) * 3.4 + Math.sin(a * 11 * n) * 1.8 + Math.sin(a * 23 * n + 2) * 1 + Math.sin(a * 3) * 2.5
    for (const g of gulfs) { const off = Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))); shore += mid * .3 * Math.exp(-((off / .17) ** 2)) }
    if (edge < shore && keeps.every(([kx, ky]) => Math.hypot(x - kx - 1, y - ky - 1) > RIVER.keep + 4)) t[idx(x, y)] = 'acqua'
  }
}

export interface Bridge { x: number; y: number; /** Da che parte si cammina. */ way: 'x' | 'y' }
const found = new WeakMap<Terrain[], Bridge[]>()
/** I ponti di pietra della mappa: casella di mezzo e verso. */
export function bridgesOf(terrain: Terrain[]): Bridge[] {
  let out = found.get(terrain)
  if (out) return out
  found.set(terrain, out = [])
  const seen = new Set<number>()
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] !== 'arcata' || seen.has(i)) continue
    let x0 = MAP, y0 = MAP, x1 = 0, y1 = 0
    const queue = [i]; seen.add(i)
    for (const j of queue) {
      const x = j % MAP, y = (j / MAP) | 0
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = idx(x + a, y + b); if (inside(x + a, y + b) && terrain[n] === 'arcata' && !seen.has(n)) { seen.add(n); queue.push(n) } }
    }
    out.push({ x: Math.round((x0 + x1) / 2), y: Math.round((y0 + y1) / 2), way: x1 - x0 >= y1 - y0 ? 'x' : 'y' })
  }
  return out
}

/** Dove navigano le barche: acqua aperta, guadi, e sotto le arcate. */
export const afloat = (k: Terrain | undefined) => k === 'acqua' || k === 'guado' || k === 'arcata'
const waters = new WeakMap<Terrain[], { of: Int32Array; size: number[] }>()
/** Ogni specchio d'acqua ha un numero (0: terra) e una grandezza. */
export function basins(terrain: Terrain[]) {
  let out = waters.get(terrain)
  if (out) return out
  const of = new Int32Array(terrain.length), size = [0]
  for (let i = 0; i < terrain.length; i++) {
    if (of[i] || !afloat(terrain[i])) continue
    const n = size.length, queue = [i]
    of[i] = n
    for (const j of queue) {
      const x = j % MAP, y = (j / MAP) | 0
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = idx(x + a, y + b); if (inside(x + a, y + b) && !of[k] && afloat(terrain[k])) { of[k] = n; queue.push(k) } }
    }
    size.push(queue.length)
  }
  waters.set(terrain, out = { of, size })
  return out
}
