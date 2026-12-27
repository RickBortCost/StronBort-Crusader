/** La cerchia di mura in un gesto: torri agli angoli, due porte, e il muro che gira attorno a quel che c'è già. */
import { BUILDINGS, MAP } from './data'
import type { Game } from './game'
import { afford, type Work } from './moat'
import { HILL } from './climate'
import { idx, inside } from './path'
import { keepsOf } from './state'

/** Quanto è larga la cerchia: caselle dalla rocca al muro. */
export const CINTA = [{ name: 'Stretta', r: 7 }, { name: 'Media', r: 10 }, { name: 'Larga', r: 13 }, { name: 'Esterna', r: 18 }, { name: 'Mastio', r: 4 }]
const RAMPART = ['muro', 'porta', 'torre', 'palizzata']
const EIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

/** Il tracciato che segue il terreno: per ogni direzione si sceglie quanto allargarsi, cercando creste e rive, senza salti bruschi. */
const RAYS = 48, LEAN = [-2, -1, 0, 1, 2, 3, 4, 5]
function contour(g: Game, p: number, cx: number, cy: number, R: number, front: [number, number]): Set<number> {
  const turn = (a: number) => [Math.cos(a / RAYS * Math.PI * 2), Math.sin(a / RAYS * Math.PI * 2)]
  // in pianura è un quadrato con gli angoli tagliati
  const base = (c: number, s: number) => Math.min(R / Math.max(Math.abs(c), Math.abs(s)), 1.45 * R / (Math.abs(c) + Math.abs(s)))
  const ground = (x: number, y: number) => inside(x, y) ? g.terrain[idx(x, y)] : null, relief = g.relief
  const worth = Array.from({ length: RAYS }, (_, a) => {
    const [c, s] = turn(a), r0 = base(c, s)
    return LEAN.map(lean => {
      const r = r0 + lean, at = (d: number): [number, number] => [Math.round(cx + c * (r + d)), Math.round(cy + s * (r + d))], here = at(0), what = ground(...here)
      if (!what || !inside(...at(2))) return -40
      let v = -Math.abs(lean) * .35
      if (what === 'acqua' || what === 'roccia') v += 2.6
      else {
        for (const d of [1, 2]) if (['acqua', 'roccia'].includes(ground(...at(d)) ?? '')) v += 1.1
        // sul ciglio: noi in alto, loro in basso
        if (relief?.[idx(...here)] === HILL) v += relief[idx(...at(2))] === HILL ? 1 : 3
        else if (relief?.[idx(...at(2))] === HILL) v -= 1.6
        if (what === 'oasi' || what === 'bosco') v -= .5
        const b = g.occ.get(idx(...here))
        // le proprie mura non contano: chi riprende i lavori ritrova lo stesso tracciato
        if (b && b.owner !== p) v -= 8
      }
      return v
    })
  })
  // davanti alle due porte il muro è dritto
  const flat = (a: number) => { const [c, s] = turn(a); return Math.abs(c * front[0] + s * front[1]) > .93 }
  let best = -Infinity, chosen: number[] = []
  LEAN.forEach((_, first) => {
    let score = LEAN.map((_, i) => i === first ? worth[0][i] : -Infinity)
    const from: number[][] = []
    const step = (a: number, i: number, j: number) => { const d = Math.abs(LEAN[i] - LEAN[j]); return d > 2 || (d && flat(a % RAYS) && flat(a - 1)) ? -Infinity : -d * 1.1 }
    for (let a = 1; a < RAYS; a++) {
      const next: number[] = [], back: number[] = []
      LEAN.forEach((_, j) => {
        let top = -Infinity, by = 0
        score.forEach((v, i) => { const w = v + step(a, i, j); if (w > top) { top = w; by = i } })
        next.push(top + worth[a][j]); back.push(by)
      })
      score = next; from.push(back)
    }
    score.forEach((v, i) => {
      const all = v + step(RAYS, i, first)
      if (all <= best) return
      best = all; chosen = [i]
      for (let a = RAYS - 2; a >= 0; a--) chosen.unshift(from[a][chosen[0]])
    })
  })
  const corners = chosen.map((i, a) => { const [c, s] = turn(a), r = base(c, s) + LEAN[i]; return [cx + c * r, cy + s * r] }), out = new Set<number>(), most = R * 2 + 6
  for (let y = cy - most; y <= cy + most; y++) for (let x = cx - most; x <= cx + most; x++) {
    if (!inside(x, y)) continue
    let hit = false
    corners.forEach(([x1, y1], a) => { const [x2, y2] = corners[(a + 1) % RAYS]; if ((y1 > y + .01) !== (y2 > y + .01) && x < (x2 - x1) * (y + .01 - y1) / (y2 - y1) + x1 + .5) hit = !hit })
    if (hit) out.add(idx(x, y))
  }
  // niente punte larghe una casella
  for (let more = true; more;) { more = false; for (const i of out) { const x = i % MAP, y = (i / MAP) | 0, has = (a: number, b: number) => out.has(idx(a, b)); if ((!has(x - 1, y) && !has(x + 1, y)) || (!has(x, y - 1) && !has(x, y + 1))) { out.delete(i); more = true } } }
  return out
}

/** I pezzi che mancano, prima le porte e poi dal lato del nemico; `gaps`: dove la cerchia resta aperta. */
export function enclosure(g: Game, p: number, size: number, gaps: number[] = [], land = false): Work[] {
  const keep = keepsOf(g.s)[p], R = CINTA[size]?.r
  if (!keep || !R || !g.s.buildings.some(b => b.kind === 'rocca' && b.owner === p)) return []
  const cx = keep[0] + 1, cy = keep[1] + 1
  const foe = keepsOf(g.s).map((k, o) => ({ k, o })).filter(({ k, o }) => k && o !== p && g.foes(p, o)).sort((a, b) => Math.hypot(a.k[0] - cx, a.k[1] - cy) - Math.hypot(b.k[0] - cx, b.k[1] - cy))[0]
  const fx = foe ? foe.k[0] - cx : MAP / 2 - cx, fy = foe ? foe.k[1] - cy : MAP / 2 - cy, across = Math.abs(fx) >= Math.abs(fy)
  const front: [number, number] = across ? [Math.sign(fx) || 1, 0] : [0, Math.sign(fy) || 1]
  const inner = land ? contour(g, p, cx, cy, R, front) : new Set<number>()
  const fill = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(x, y)) inner.add(idx(x, y)) }
  if (!land) fill(cx - R, cy - R, cx + R, cy + R)
  // chi sta a cavallo del muro resta dentro: la cerchia gli gira attorno
  const houses = g.s.buildings.filter(b => b.owner === p && !RAMPART.includes(b.kind) && !['fossato', 'ponte', 'scala', 'pali', 'pece', 'trappola'].includes(b.kind))
  const met = new Set<number>()
  for (let more = true; more;) {
    more = false
    for (const b of houses) {
      if (met.has(b.id)) continue
      const n = BUILDINGS[b.kind].size, x0 = Math.floor(b.x), y0 = Math.floor(b.y), x1 = Math.ceil(b.x) + n - 1, y1 = Math.ceil(b.y) + n - 1
      let touch = false
      for (let y = y0; y <= y1 && !touch; y++) for (let x = x0; x <= x1; x++) if (inside(x, y) && inner.has(idx(x, y))) { touch = true; break }
      if (!touch) continue
      met.add(b.id)
      const before = inner.size
      if (!land && x0 > cx - R && x1 < cx + R && y0 > cy - R && y1 < cy + R) continue
      fill(x0 - 1, y0 - 1, x1 + 1, y1 + 1); if (inner.size > before) more = true
    }
  }
  const edge = [...inner].filter(i => EIGHT.some(([dx, dy]) => { const x = i % MAP + dx, y = ((i / MAP) | 0) + dy; return !inside(x, y) || !inner.has(idx(x, y)) }))
  const ring = new Set(edge)
  const good = (kind: Work['kind'], x: number, y: number) => { const e = g.buildError(kind, x, y, p); return !e || e === 'Risorse insufficienti' }
  // le porte: dal lato del nemico e da quello opposto, al centro di un tratto dritto
  const has = (x: number, y: number) => inside(x, y) && ring.has(idx(x, y)), kindAt = (i: number) => g.occ.get(i)?.kind
  const gates = new Set<number>(), towers: Work[] = [], under = new Set<number>()
  /** Una porta da quel lato: vero se c'è già o se si può fare. */
  const pierce = (dx: number, dy: number) => {
    const side = edge.filter(i => {
      const x = i % MAP, y = (i / MAP) | 0
      return (x - cx) * dx + (y - cy) * dy >= R - (land ? 3 : 0) && has(x + dy, y + dx) && has(x - dy, y - dx) && !(inside(x + dx, y + dy) && inner.has(idx(x + dx, y + dy)))
    })
    if (side.some(i => kindAt(i) === 'porta')) return true
    const off = (i: number) => Math.abs((i % MAP - cx) * dy) + Math.abs((((i / MAP) | 0) - cy) * dx)
    const at = side.filter(i => good('porta', i % MAP, (i / MAP) | 0)).sort((a, b) => off(a) - off(b))[0]
    if (at !== undefined) gates.add(at)
    return at !== undefined
  }
  const [ux, uy] = front
  // dove c'è l'acqua o la roccia la porta passa su un fianco
  let turned = 1
  for (const s of [1, -1]) if (!pierce(ux * s, uy * s)) { if (!pierce(uy * turned, ux * turned)) pierce(-uy * turned, -ux * turned); turned = -turned }
  // seguendo il terreno le torri vanno dove si è più esposti: gli angoli, le creste, il campo aperto davanti
  if (land) {
    const spots = edge.map(i => {
      const x = i % MAP, y = (i / MAP) | 0, r = Math.hypot(x - cx, y - cy) || 1, ox = (x - cx) / r, oy = (y - cy) / r
      let v = g.relief?.[i] === HILL ? 1.5 : 0
      for (const [dx, dy] of EIGHT) if (!inside(x + dx, y + dy) || !inner.has(idx(x + dx, y + dy))) v += .4
      for (let d = 2; d < 9; d++) { const a = Math.round(x + ox * d), b = Math.round(y + oy * d); if (inside(a, b) && g.terrain[idx(a, b)] !== 'acqua' && g.terrain[idx(a, b)] !== 'roccia') v += .2 }
      return { x, y, v }
    }).sort((a, b) => b.v - a.v || a.y - b.y || a.x - b.x)
    const set: { x: number; y: number }[] = g.s.buildings.filter(b => b.kind === 'torre' && b.owner === p && inner.has(idx(b.x, b.y)))
    for (const { x, y } of spots) {
      if (set.length >= 4 + Math.floor(R / 3)) break
      if (set.some(o => Math.hypot(o.x - x, o.y - y) < R * .75) || [...gates].some(i => Math.hypot(i % MAP - x, ((i / MAP) | 0) - y) < 3)) continue
      const at = [[0, 0], [-1, 0], [0, -1], [-1, -1]].map(([a, b]) => [x + a, y + b]).find(([a, b]) => [idx(a, b), idx(a + 1, b), idx(a, b + 1), idx(a + 1, b + 1)].every(i => inner.has(i) && !gates.has(i) && !under.has(i)) && good('torre', a, b))
      if (!at) continue
      const [a, b] = at
      set.push({ x: a, y: b }); towers.push({ kind: 'torre', x: a, y: b })
      for (const i of [idx(a, b), idx(a + 1, b), idx(a, b + 1), idx(a + 1, b + 1)]) under.add(i)
    }
  } else for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = cx + sx * R - (sx > 0 ? 1 : 0), y = cy + sy * R - (sy > 0 ? 1 : 0), tiles = [idx(x, y), idx(x + 1, y), idx(x, y + 1), idx(x + 1, y + 1)]
    if (!ring.has(idx(cx + sx * R, cy + sy * R)) || tiles.some(i => gates.has(i)) || !good('torre', x, y)) continue
    towers.push({ kind: 'torre', x, y }); tiles.forEach(i => under.add(i))
  }
  const turn = Math.atan2(front[1], front[0]), away = (i: number) => { const a = Math.atan2(((i / MAP) | 0) - cy, i % MAP - cx) - turn; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) }
  const walls: Work[] = []
  for (const i of edge.sort((a, b) => away(a) - away(b))) {
    const x = i % MAP, y = (i / MAP) | 0, there = kindAt(i), ground = g.terrain[i]
    if (gates.has(i) || under.has(i) || (there && RAMPART.includes(there)) || ground === 'acqua' || ground === 'roccia') continue
    if (good('muro', x, y)) walls.push({ kind: 'muro', x, y }); else gaps.push(i)
  }
  return [...[...gates].map(i => ({ kind: 'porta' as const, x: i % MAP, y: (i / MAP) | 0 })), ...walls, ...towers]
}

/** Alza la cerchia, fin dove bastano le scorte. */
export function wallIn(g: Game, p: number, size: number, gesture: number, land = false): string | null {
  if (!CINTA[size]) return 'Comando non valido'
  const works = enclosure(g, p, size, [], land)
  if (!works.length) return 'La cerchia è già chiusa'
  const { good } = afford(g, p, works)
  if (!good.length) return 'Risorse insufficienti'
  for (const w of good) g.raiseBy(gesture, w.kind, w.x, w.y, p)
  // finite le mura, una scala per salirci
  if (good.length === works.length) g.addStair(p)
  return null
}
