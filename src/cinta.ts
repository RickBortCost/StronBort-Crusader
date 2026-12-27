/** La cerchia di mura in un gesto: torri agli angoli, due porte, e il muro che gira attorno a quel che c'è già. */
import { BUILDINGS, MAP } from './data'
import type { Game } from './game'
import { afford, type Work } from './moat'
import { idx, inside } from './path'
import { keepsOf } from './state'

/** Quanto è larga la cerchia: caselle dalla rocca al muro. */
export const CINTA = [{ name: 'Stretta', r: 7 }, { name: 'Media', r: 10 }, { name: 'Larga', r: 13 }]
const RAMPART = ['muro', 'porta', 'torre', 'palizzata']
const EIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

/** I pezzi che mancano, prima le porte e poi dal lato del nemico; `gaps`: dove la cerchia resta aperta. */
export function enclosure(g: Game, p: number, size: number, gaps: number[] = []): Work[] {
  const keep = keepsOf(g.s)[p], R = CINTA[size]?.r
  if (!keep || !R || !g.s.buildings.some(b => b.kind === 'rocca' && b.owner === p)) return []
  const cx = keep[0] + 1, cy = keep[1] + 1, inner = new Set<number>()
  const fill = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(x, y)) inner.add(idx(x, y)) }
  fill(cx - R, cy - R, cx + R, cy + R)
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
      if (x0 > cx - R && x1 < cx + R && y0 > cy - R && y1 < cy + R) continue
      fill(x0 - 1, y0 - 1, x1 + 1, y1 + 1); more = true
    }
  }
  const edge = [...inner].filter(i => EIGHT.some(([dx, dy]) => { const x = i % MAP + dx, y = ((i / MAP) | 0) + dy; return !inside(x, y) || !inner.has(idx(x, y)) }))
  const ring = new Set(edge)
  const good = (kind: Work['kind'], x: number, y: number) => { const e = g.buildError(kind, x, y, p); return !e || e === 'Risorse insufficienti' }
  // le porte: dal lato del nemico e da quello opposto, al centro di un tratto dritto
  const foe = keepsOf(g.s).map((k, o) => ({ k, o })).filter(({ k, o }) => k && o !== p && g.foes(p, o)).sort((a, b) => Math.hypot(a.k[0] - cx, a.k[1] - cy) - Math.hypot(b.k[0] - cx, b.k[1] - cy))[0]
  const fx = foe ? foe.k[0] - cx : MAP / 2 - cx, fy = foe ? foe.k[1] - cy : MAP / 2 - cy, across = Math.abs(fx) >= Math.abs(fy)
  const front: [number, number] = across ? [Math.sign(fx) || 1, 0] : [0, Math.sign(fy) || 1]
  const has = (x: number, y: number) => inside(x, y) && ring.has(idx(x, y)), kindAt = (i: number) => g.occ.get(i)?.kind
  const gates = new Set<number>(), towers: Work[] = [], under = new Set<number>()
  for (const s of [1, -1]) {
    const dx = front[0] * s, dy = front[1] * s
    const side = edge.filter(i => {
      const x = i % MAP, y = (i / MAP) | 0
      return (x - cx) * dx + (y - cy) * dy >= R && has(x + dy, y + dx) && has(x - dy, y - dx) && !(inside(x + dx, y + dy) && inner.has(idx(x + dx, y + dy)))
    })
    if (side.some(i => kindAt(i) === 'porta')) continue
    const off = (i: number) => Math.abs((i % MAP - cx) * dy) + Math.abs((((i / MAP) | 0) - cy) * dx)
    const at = side.filter(i => good('porta', i % MAP, (i / MAP) | 0)).sort((a, b) => off(a) - off(b))[0]
    if (at !== undefined) gates.add(at)
  }
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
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
export function wallIn(g: Game, p: number, size: number, gesture: number): string | null {
  if (!CINTA[size]) return 'Comando non valido'
  const works = enclosure(g, p, size)
  if (!works.length) return 'La cerchia è già chiusa'
  const { good } = afford(g, p, works)
  if (!good.length) return 'Risorse insufficienti'
  for (const w of good) g.raiseBy(gesture, w.kind, w.x, w.y, p)
  // finite le mura, una scala per salirci
  if (good.length === works.length) g.addStair(p)
  return null
}
