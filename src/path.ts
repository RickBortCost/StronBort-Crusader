import { MAP } from './data'

export const idx = (x: number, y: number) => y * MAP + x
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP && y < MAP

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

/**
 * Dijkstra dagli obiettivi: distanza di ogni casella dal più vicino.
 * `cost` è il costo di ingresso in una casella (Infinity = invalicabile).
 * Gli obiettivi valgono 0 anche se invalicabili.
 */
export function distanceField(goals: number[], cost: (i: number) => number): Float64Array {
  const dist = new Float64Array(MAP * MAP).fill(Infinity)
  const heap: [number, number][] = []
  const push = (d: number, i: number) => {
    let n = heap.push([d, i]) - 1
    while (n > 0) {
      const p = (n - 1) >> 1
      if (heap[p][0] <= heap[n][0]) break
      ;[heap[p], heap[n]] = [heap[n], heap[p]]
      n = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let n = 0
      for (;;) {
        let m = n
        for (const c of [2 * n + 1, 2 * n + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c
        if (m === n) break
        ;[heap[m], heap[n]] = [heap[n], heap[m]]
        n = m
      }
    }
    return top
  }
  for (const g of goals) { dist[g] = 0; push(0, g) }
  while (heap.length) {
    const [d, i] = pop()
    if (d > dist[i]) continue
    const x = i % MAP, y = (i / MAP) | 0
    // si cammina da j verso i: si paga l'ingresso in i
    const enter = d === 0 ? 1 : cost(i)
    for (const [dx, dy] of DIRS) {
      if (!neighbourOk(x, y, dx, dy, cost)) continue
      const j = idx(x + dx, y + dy)
      const nd = d + enter * (dx && dy ? Math.SQRT2 : 1)
      if (nd < dist[j] && cost(j) < Infinity) { dist[j] = nd; push(nd, j) }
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

/** Casella successiva in discesa lungo il campo, o null. */
export function nextStep(dist: Float64Array, x: number, y: number, cost: (i: number) => number): [number, number] | null {
  let best = dist[idx(x, y)]
  let res: [number, number] | null = null
  for (const [dx, dy] of DIRS) {
    if (!neighbourOk(x, y, dx, dy, cost)) continue
    const d = dist[idx(x + dx, y + dy)]
    if (d < best) { best = d; res = [x + dx, y + dy] }
  }
  return res
}
