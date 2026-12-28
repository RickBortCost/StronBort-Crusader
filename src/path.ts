import { MAP, onMap } from './data'

export const idx = (x: number, y: number) => y * MAP + x
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP && y < MAP

/** Monti e rupi: non ci si passa e non ci si costruisce. */
export const stony = (k: string | null | undefined) => k === 'roccia' || k === 'rupe'

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

function heap() {
  const h: [number, number][] = []
  return {
    get size() { return h.length },
    push(d: number, i: number) {
      let n = h.push([d, i]) - 1
      while (n > 0) {
        const p = (n - 1) >> 1
        if (h[p][0] <= h[n][0]) break
        ;[h[p], h[n]] = [h[n], h[p]]
        n = p
      }
    },
    pop() {
      const top = h[0], last = h.pop()!
      if (h.length) {
        h[0] = last
        let n = 0
        for (;;) {
          let m = n
          for (const c of [2 * n + 1, 2 * n + 2]) if (c < h.length && h[c][0] < h[m][0]) m = c
          if (m === n) break
          ;[h[m], h[n]] = [h[n], h[m]]
          n = m
        }
      }
      return top
    },
  }
}

/**
 * Dijkstra dagli obiettivi: distanza di ogni casella dal più vicino.
 * `cost` è il costo di ingresso in una casella (Infinity = invalicabile).
 * Gli obiettivi valgono 0 anche se invalicabili.
 */
export function distanceField(goals: number[], cost: (i: number) => number): Float64Array {
  const dist = new Float64Array(MAP * MAP).fill(Infinity)
  const q = heap()
  for (const g of goals) { dist[g] = 0; q.push(0, g) }
  while (q.size) {
    const [d, i] = q.pop()
    if (d > dist[i]) continue
    const x = i % MAP, y = (i / MAP) | 0
    // si cammina da j verso i: si paga l'ingresso in i
    const enter = d === 0 ? 1 : cost(i)
    for (const [dx, dy] of DIRS) {
      if (!neighbourOk(x, y, dx, dy, cost)) continue
      const j = idx(x + dx, y + dy)
      const nd = d + enter * (dx && dy ? Math.SQRT2 : 1)
      if (nd < dist[j] && cost(j) < Infinity) { dist[j] = nd; q.push(nd, j) }
    }
  }
  return dist
}

/** In diagonale non si taglia tra due angoli di muro. */
function neighbourOk(x: number, y: number, dx: number, dy: number, cost: (i: number) => number) {
  if (!inside(x + dx, y + dy)) return false
  if (!dx || !dy) return true
  return cost(idx(x + dx, y)) === 1 && cost(idx(x, y + dy)) === 1
}

/** Casella successiva in discesa lungo il campo, o null. `taken` scarta le caselle occupate. */
export function nextStep(dist: Float64Array, x: number, y: number, cost: (i: number) => number,
  taken?: (i: number) => boolean): [number, number] | null {
  let best = dist[idx(x, y)]
  let res: [number, number] | null = null
  for (const [dx, dy] of DIRS) {
    if (!neighbourOk(x, y, dx, dy, cost)) continue
    const j = idx(x + dx, y + dy), d = dist[j]
    if (d < best && !taken?.(j)) { best = d; res = [x + dx, y + dy] }
  }
  return res
}

/** Memoria di lavoro di A*, riusata da una chiamata all'altra. */
let HF = new Float64Array(0), HI = new Int32Array(0), G = new Float64Array(0), PREV = new Int32Array(0), RUN = new Uint32Array(0)
onMap(() => {
  const n = MAP * MAP
  if (G.length >= n) return
  HF = new Float64Array(n * 8); HI = new Int32Array(n * 8)
  G = new Float64Array(n); PREV = new Int32Array(n); RUN = new Uint32Array(n)
})
let hs = 0
function put(f: number, i: number) {
  let n = hs++
  while (n > 0) {
    const p = (n - 1) >> 1
    if (HF[p] <= f) break
    HF[n] = HF[p]; HI[n] = HI[p]
    n = p
  }
  HF[n] = f; HI[n] = i
}
/** Toglie la cima dopo averla letta in HF[0] e HI[0]. */
function drop() {
  const f = HF[--hs], i = HI[hs]
  let n = 0
  for (;;) {
    let c = 2 * n + 1
    if (c >= hs) break
    if (c + 1 < hs && HF[c + 1] < HF[c]) c++
    if (HF[c] >= f) break
    HF[n] = HF[c]; HI[n] = HI[c]
    n = c
  }
  HF[n] = f; HI[n] = i
}
let run = 0

/** Caselle esplorate dall'ultima ricerca: è il suo costo. */
export let walked = 0

/**
 * A* da `start` a `goal`; `cost(da, a)` è il costo di ingresso.
 * `over` dice se da una casella si scavalca quella accanto (le porte, da un muro all'altro).
 * Se la meta non è raggiungibile porta alla casella più vicina. Ritorna le caselle senza la partenza.
 */
export function findPath(start: number, goal: number, cost: (from: number, to: number) => number, over?: (from: number, gate: number, to: number) => boolean): number[] {
  const gx = goal % MAP, gy = (goal / MAP) | 0
  // il millesimo in più risolve le parità e visita molte meno caselle
  const h = (i: number) => {
    const dx = Math.abs(i % MAP - gx), dy = Math.abs(((i / MAP) | 0) - gy)
    return (Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)) * 1.001
  }
  run++; walked = 0
  RUN[start] = run; G[start] = 0
  hs = 0
  put(h(start), start)
  let closest = start, gap = h(start)
  const around = new Float64Array(4)
  while (hs) {
    const f = HF[0], i = HI[0]
    drop()
    const left = h(i), here = G[i]
    if (f > here + left + 1e-9) continue
    walked++
    if (left < gap) { closest = i; gap = left }
    if (i === goal) break
    const x = i % MAP, y = (i / MAP) | 0
    for (let n = 0; n < 8; n++) {
      const dx = DIRS[n][0], dy = DIRS[n][1]
      if (!inside(x + dx, y + dy)) { if (n < 4) around[n] = Infinity; continue }
      // in diagonale non si taglia tra due angoli: i lati sono già stati misurati
      if (n > 3 && (around[dx > 0 ? 0 : 1] !== 1 || around[dy > 0 ? 2 : 3] !== 1)) continue
      const j = idx(x + dx, y + dy), c = cost(i, j)
      if (n < 4) {
        around[n] = c
        const k = idx(x + 2 * dx, y + 2 * dy)
        if (c === Infinity && over && inside(x + 2 * dx, y + 2 * dy) && over(i, j, k) && !(RUN[k] === run && here + 2.02 >= G[k])) {
          RUN[k] = run; G[k] = here + 2.02; PREV[k] = i
          put(G[k] + h(k), k)
        }
      }
      const nd = here + c * (n > 3 ? Math.SQRT2 : 1)
      if (nd === Infinity || (RUN[j] === run && nd >= G[j])) continue
      RUN[j] = run; G[j] = nd; PREV[j] = i
      put(nd + h(j), j)
    }
  }
  const path: number[] = []
  for (let i = closest; i !== start; i = PREV[i]) path.push(i)
  return path.reverse()
}
