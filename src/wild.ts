/** Mappe vive: catene di monti, canyon, torrenti e foreste attorno ai regni. Si disegnano una volta, prima di cominciare; poi la mappa viaggia già scritta.
 *  Ogni tratto è speculare rispetto al centro, le rocche restano nel loro prato e da un regno all'altro si passa sempre. */
import { MAP, SMALL } from './data'
import { afloat, basins } from './fiumi'
import { fbm, noise } from './noise'
import { idx, inside, stony } from './path'
import { edges, type Spot, type Terrain } from './state'

export interface Wild {
  /** Quanta parte della terra libera diventa monte, e quanta bosco. */
  peaks: number; woods: number
  /** Monti sul bordo della mappa. */
  rim?: boolean
  /** Torrenti che scendono dai monti, a coppie. */
  brooks?: number
  /** Larghezza delle pareti di un canyon lungo i fiumi. */
  gorge?: number
  /** Le creste di partenza si allargano in pareti. */
  wide?: number
  /** Altipiani di rupe solcati da gole, invece di monti. */
  mesa?: boolean
}
const ease = (v: number) => { const f = v < 0 ? 0 : v > 1 ? 1 : v; return f * f * (3 - 2 * f) }
const toLine = (x: number, y: number, [ax, ay]: Spot, [bx, by]: Spot) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - ax - dx * t, y - ay - dy * t)
}
/** Quante caselle mancano alla più vicina che risponde `yes`. */
export function away(yes: (i: number) => boolean, /** Fuori dalla mappa. */ beyond = 1e6) {
  const n = MAP * MAP, d = new Float32Array(n), D = Math.SQRT2
  for (let i = 0; i < n; i++) d[i] = yes(i) ? 0 : 1e6
  const see = (x: number, y: number) => x < 0 || y < 0 || x >= MAP || y >= MAP ? beyond : d[y * MAP + x]
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { const i = y * MAP + x; if (d[i]) d[i] = Math.min(d[i], see(x - 1, y) + 1, see(x, y - 1) + 1, see(x - 1, y - 1) + D, see(x + 1, y - 1) + D) }
  for (let y = MAP - 1; y >= 0; y--) for (let x = MAP - 1; x >= 0; x--) { const i = y * MAP + x; if (d[i]) d[i] = Math.min(d[i], see(x + 1, y) + 1, see(x, y + 1) + 1, see(x + 1, y + 1) + D, see(x - 1, y + 1) + D) }
  return d
}
const FOUR = [[1, 0], [-1, 0], [0, 1], [0, -1]]
/** Gruppi di caselle vicine che rispondono `yes`. */
function groups(yes: (i: number) => boolean) {
  const of = new Int32Array(MAP * MAP).fill(-1), list: number[][] = []
  for (let i = 0; i < of.length; i++) {
    if (of[i] >= 0 || !yes(i)) continue
    const own = [i]; of[i] = list.length
    for (const j of own) for (const [a, b] of FOUR) { const x = j % MAP + a, y = ((j / MAP) | 0) + b, k = idx(x, y); if (inside(x, y) && of[k] < 0 && yes(k)) { of[k] = list.length; own.push(k) } }
    list.push(own)
  }
  return { of, list }
}

/** Dove l'acqua si passa: il centro, e da che parte si cammina. */
function crossings(t: Terrain[]) {
  return groups(i => t[i] === 'guado' || t[i] === 'arcata').list.filter(g => g.length > 6).map(g => {
    const xs = g.map(i => i % MAP), ys = g.map(i => (i / MAP) | 0), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, along: x1 - x0 >= y1 - y0 ? 'x' as const : 'y' as const }
  })
}

export function grow(t: Terrain[], keeps: Spot[], w: Wild, desert: boolean, seed = 0) {
  const n = MAP * MAP, small = MAP <= SMALL, unit = small ? .8 : 1, seats = keeps.map(([x, y]): Spot => [x + 1, y + 1])
  const twice = (x: number, y: number, s: number, k: number) => { const f = (a: number, b: number) => fbm(a / s, b / s, seed * 31 + k); return (f(x, y) + f(MAP - 1 - x, MAP - 1 - y)) / 2 }
  const roads: [Spot, Spot, number][] = []
  // le vie che devono restare larghe: fra i regni vicini, e quelle da cui arriva chi viene da fuori
  let close = Infinity
  for (const a of seats) for (const b of seats) if (a !== b) close = Math.min(close, Math.hypot(a[0] - b[0], a[1] - b[1]))
  seats.forEach((a, i) => seats.forEach((b, j) => { if (i < j && Math.hypot(a[0] - b[0], a[1] - b[1]) < close * 1.3) roads.push([a, b, 10 * unit]) }))
  keeps.forEach(([x, y], i) => { for (const e of edges({ x, y })) roads.push([seats[i], e, 4]) })
  const home = (x: number, y: number) => Math.min(...seats.map(([a, b]) => Math.hypot(x - a, y - b)))
  const lane = (x: number, y: number) => Math.min(...roads.map(([a, b, r]) => toLine(x, y, a, b) - r))
  const clear = small ? 25 : 31
  /** Le caselle col valore più alto, fino a riempire quella parte della terra. */
  const best = (share: number, ok: (i: number) => boolean, value: (x: number, y: number) => number) => {
    const v = new Float32Array(n).fill(-1e9); let land = 0
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { const i = idx(x, y); if (!afloat(t[i])) land++; if (ok(i)) v[i] = value(x, y) }
    const list = Array.from(v).filter(a => a > -1e8).sort((a, b) => b - a), cut = list[Math.min(list.length - 1, Math.floor(land * share))] ?? 0
    return (i: number) => v[i] > cut && v[i] > -1e8
  }

  // --- i monti ---
  const wet = away(i => afloat(t[i])), before = t.slice()
  const doors = crossings(t), pass = (x: number, y: number) => Math.min(99, ...doors.map(c => { const a = c.along === 'x' ? Math.abs(y - c.y) : Math.abs(x - c.x), b = c.along === 'x' ? Math.abs(x - c.x) : Math.abs(y - c.y); return b > 34 ? 99 : a - b * .12 }))
  const pools = basins(t), river = w.gorge ? away(i => pools.size[pools.of[i]] > 500 && pools.of[i] > 0) : wet
  const free = (i: number) => t[i] === 'erba' || t[i] === 'bosco' || t[i] === 'oasi'
  if (w.wide) {
    const crest = new Set(groups(i => stony(t[i])).list.filter(g => g.length > 90).flat()), far = away(i => crest.has(i))
    for (let i = 0; i < n; i++) { const x = i % MAP, y = (i / MAP) | 0; if (far[i] <= w.wide * unit * (.5 + twice(x, y, 9, 25)) && (crest.has(i) || (free(i) && home(x, y) > clear))) t[i] = 'rupe' }
  }
  if (w.gorge) {
    // il fiume corre in fondo a un canyon: una striscia di riva, poi la parete, e dietro l'altopiano tagliato da gole laterali
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
      const i = idx(x, y), d = river[i], h = home(x, y)
      if (!free(i) || h < clear || pass(x, y) < 4.5 + noise(x / 5, y / 5, 3) * 2) continue
      const edge = 2.4 + twice(x, y, 7, 20) * 2.2, wide = w.gorge * unit * (.55 + twice(x, y, 19, 21) * 1.1)
      const cleft = Math.abs(twice(x, y, 24, 22) - .5) < .018 + .012 * ease((d - 8) / 10)
      if (d > edge && d < edge + wide && !cleft) t[i] = 'rupe'
    }
  }
  const peak = best(w.peaks, i => free(i) && home(i % MAP, (i / MAP) | 0) > clear && lane(i % MAP, (i / MAP) | 0) > 0 && wet[i] > 3 && pass(i % MAP, (i / MAP) | 0) > 6, (x, y) => {
    const rim = Math.min(x, y, MAP - 1 - x, MAP - 1 - y), ridge = 1 - Math.abs(twice(x, y, 30 * unit, 10) * 2 - 1) * 2.2
    return twice(x, y, 27 * unit, 11) * 1.5 + ridge * .42 + (w.rim ? .24 * ease(1 - rim / (13 * unit)) : 0) + .12 * ease((lane(x, y) - 2) / 14) - .3 * ease((clear + 12 - home(x, y)) / 12)
  })
  for (let i = 0; i < n; i++) if (peak(i)) t[i] = desert || (w.mesa && twice(i % MAP, (i / MAP) | 0, 40, 13) > .47) ? 'rupe' : 'roccia'
  // si smussano i bordi e si tolgono gli scogli isolati: un monte è una massa sola
  const fresh = (i: number) => stony(t[i]) && !stony(before[i])
  for (let pass = 0; pass < 2; pass++) {
    const was = t.slice()
    for (let y = 1; y < MAP - 1; y++) for (let x = 1; x < MAP - 1; x++) {
      const i = idx(x, y); let near = 0, kind: Terrain = 'roccia'
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if ((j || k) && stony(was[idx(x + k, y + j)])) { near++; kind = was[idx(x + k, y + j)] }
      if (near < 4 && fresh(i)) t[i] = before[i]
      else if (near > 5 && free(i) && home(x, y) > clear && pass_(x, y)) t[i] = kind
    }
  }
  function pass_(x: number, y: number) { return pass(x, y) > 4 && lane(x, y) > 0 }
  for (const g of groups(i => stony(t[i])).list) if (g.length < 26 && g.every(fresh)) for (const i of g) t[i] = before[i]

  // le vie da cui arriva chi viene da fuori restano aperte
  for (const [a, b, wide] of roads) if (wide === 4) for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { const i = idx(x, y); if (stony(t[i]) && home(x, y) > 24 && toLine(x, y, a, b) < 3.4) t[i] = stony(before[i]) ? 'erba' : before[i] }

  // --- i torrenti: dai monti al bordo, coi guadi ---
  for (let b = 0; b < (w.brooks ?? 0); b++) {
    // la sorgente: sotto un monte, né sul bordo né a ridosso di una rocca
    const springs: number[] = []
    for (let i = 0; i < n; i++) { const x = i % MAP, y = (i / MAP) | 0; if (stony(t[i]) && Math.min(x, y, MAP - 1 - x, MAP - 1 - y) > MAP * .17 && home(x, y) > clear + 4) springs.push(i) }
    if (!springs.length) break
    const start = springs[Math.floor(noise(b * 7.31 + .5, seed + .5, 42) * springs.length)]
    let x = start % MAP, y = (start / MAP) | 0, way = Math.atan2(y - MAP / 2, x - MAP / 2) + (b % 2 ? 1 : -1), since = 0
    const run: [number, number, boolean][] = []
    for (let s = 0; s < MAP * 2.4; s++) {
      way += (noise(s / 11, b * 9, 44 + seed) - .5) * .42
      // le rocche si aggirano, il resto lo decide la pendenza verso il bordo
      const near = seats.reduce((a, c) => Math.hypot(c[0] - x, c[1] - y) < Math.hypot(a[0] - x, a[1] - y) ? c : a), d = Math.hypot(near[0] - x, near[1] - y), off = Math.atan2(y - near[1], x - near[0]), out = Math.atan2(y - MAP / 2, x - MAP / 2)
      const lean = (to: number, k: number) => { way += Math.atan2(Math.sin(to - way), Math.cos(to - way)) * k }
      if (d < clear + 10) lean(off, .3); lean(out, .035)
      x += Math.cos(way); y += Math.sin(way)
      if (!inside(Math.round(x), Math.round(y))) break
      since++
      if (since > 17) since = 0
      run.push([x, y, since < 4])
      if (s > 20 && afloat(before[idx(Math.round(x), Math.round(y))])) break
    }
    if (run.length < 26) continue
    for (const [cx, cy, ford] of run) for (const [px, py] of [[cx, cy], [MAP - 1 - cx, MAP - 1 - cy]]) {
      const r = 1.45 + noise(cx / 6, cy / 6, 45) * .7
      for (let j = Math.ceil(py - r); j <= py + r; j++) for (let i = Math.ceil(px - r); i <= px + r; i++) {
        if (!inside(i, j) || Math.hypot(i - px, j - py) > r || home(i, j) < clear - 4) continue
        const k = idx(i, j)
        if (t[k] === 'arcata' || t[k] === 'guado' || (t[k] === 'acqua' && before[k] === 'acqua')) continue
        t[k] = ford || lane(i, j) < 1 ? 'guado' : 'acqua'
      }
    }
  }

  // --- nessuna conca chiusa: le piccole diventano roccia, alle grandi si apre un varco ---
  for (let turn = 0; turn < 40; turn++) {
    const walk = (i: number) => !stony(t[i]) && t[i] !== 'acqua', { of, list } = groups(walk), main = of[idx(...keeps[0])]
    const lost = list.filter((g, k) => k !== main && g.some(i => FOUR.some(([a, b]) => { const x = i % MAP + a, y = ((i / MAP) | 0) + b; return inside(x, y) && fresh(idx(x, y)) })))
    if (!lost.length) break
    let opened = false
    for (const g of lost) {
      if (g.length < 260 && !keeps.some(([x, y]) => of[idx(x, y)] === of[g[0]])) { for (const i of g) t[i] = t[i] === 'guado' ? 'acqua' : 'roccia'; continue }
      if (opened) continue
      opened = true
      // la via più breve attraverso la pietra, larga cinque caselle
      const prev = new Int32Array(n).fill(-2), queue = [...g]; for (const i of g) prev[i] = -1
      let end = -1
      for (const i of queue) { if (of[i] === main) { end = i; break } for (const [a, b] of FOUR) { const x = i % MAP + a, y = ((i / MAP) | 0) + b, k = idx(x, y); if (inside(x, y) && prev[k] === -2 && before[k] !== 'acqua') { prev[k] = i; queue.push(k) } } }
      if (end < 0) continue
      for (let i = end; i >= 0; i = prev[i]) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const x = i % MAP + k, y = ((i / MAP) | 0) + j, o = idx(x, y); if (inside(x, y) && Math.hypot(j, k) < 2.6) { if (stony(t[o])) t[o] = 'erba'; else if (t[o] === 'acqua' && before[o] !== 'acqua') t[o] = 'guado' } }
    }
  }

  // --- i boschi: fitti ai piedi dei monti e lungo l'acqua, con radure ---
  const cliff = away(i => stony(t[i])), shore = away(i => afloat(t[i])), ok = (i: number) => t[i] === 'erba' && home(i % MAP, (i / MAP) | 0) > 24 && lane(i % MAP, (i / MAP) | 0) > -4 && pass(i % MAP, (i / MAP) | 0) > 2.5
  const wood = best(w.woods * (desert ? .3 : 1), ok, (x, y) => twice(x, y, 15 * unit, 30) * 1.7 + .16 * ease(1 - cliff[idx(x, y)] / 7) + .1 * ease(1 - shore[idx(x, y)] / 6))
  for (let i = 0; i < n; i++) if (wood(i) && noise(i % MAP * .9, ((i / MAP) | 0) * .9, 33) > .2) t[i] = 'bosco'
  return t
}
