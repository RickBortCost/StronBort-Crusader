/** Le cerchie di mura, una dentro l'altra: quali tengono ancora, e la ritirata nel cortile quando cade quella di fuori. */
import { MAP, UNITS, WARDS } from './data'
import type { Game } from './game'
import { idx, inside } from './path'
import { note } from './world'

const EIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], FOUR = EIGHT.slice(0, 4)
export interface Ward { /** Il cortile, con tutto quello che c'è dentro. */ inside: Set<number>; walls: Set<number> }
/** Le cerchie chiuse attorno alla rocca, dalla più interna. Un varco nelle mura le unisce al cortile di fuori. */
export function wards(g: Game, p: number): Ward[] {
  const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p), out: Ward[] = []
  if (!keep) return out
  const wall = (i: number) => { const b = g.occ.get(i); return !!b && b.owner === p && (b.kind === 'muro' || b.kind === 'porta' || b.kind === 'torre') }
  const seen = new Set<number>()
  let front = [idx(keep.x + 1, keep.y + 1)]
  while (out.length < WARDS.most) {
    const yard = new Set(front), walls = new Set<number>()
    let open = false
    for (const i of yard) {
      const x = i % MAP, y = (i / MAP) | 0
      if (x < 1 || y < 1 || x > MAP - 2 || y > MAP - 2 || yard.size > WARDS.room) { open = true; break }
      for (const [dx, dy] of EIGHT) { const j = idx(x + dx, y + dy); if (wall(j)) walls.add(j) }
      for (const [dx, dy] of FOUR) { const j = idx(x + dx, y + dy); if (!yard.has(j) && !seen.has(j) && !wall(j) && !g.blockedTerrain(j, true)) yard.add(j) }
    }
    if (open || !walls.size) break
    // le torri sono spesse: si attraversa tutto il muro per trovare il cortile dopo
    for (const i of walls) { const b = g.occ.get(i)!; if (b.kind === 'torre') for (const j of [idx(b.x, b.y), idx(b.x + 1, b.y), idx(b.x, b.y + 1), idx(b.x + 1, b.y + 1)]) walls.add(j) }
    out.push({ inside: yard, walls })
    for (const i of yard) seen.add(i)
    front = [...walls].flatMap(i => EIGHT.map(([dx, dy]) => { const x = i % MAP + dx, y = ((i / MAP) | 0) + dy; return inside(x, y) ? idx(x, y) : -1 })).filter(i => i >= 0 && !wall(i) && !seen.has(i) && !g.blockedTerrain(i, true))
    if (!front.length) break
  }
  return out
}

/** Tutti nel cortile più largo che tiene ancora; se ci sono già, in quello più interno. */
export function withdraw(g: Game, p: number): string | null {
  const list = wards(g, p)
  if (!list.length) return 'Nessuna cerchia chiusa in cui ripiegare'
  const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)!
  const men = g.soldiers(p).filter(u => !u.under && Math.hypot(u.x - keep.x, u.y - keep.y) < 45), within = (w: Ward, i: number) => w.inside.has(i) || w.walls.has(i)
  let n = list.length - 1
  while (n > 0 && men.every(u => within(list[n], u.goal ?? u.tile))) n--
  const ward = list[n], out = men.filter(u => !within(ward, u.goal ?? u.tile))
  if (!men.length) return 'Nessun soldato al castello'
  if (!out.length) return 'Sono già tutti dentro'
  const foes = g.s.units.filter(u => u.hp > 0 && g.hostile(p, u.owner) && Math.hypot(u.x - keep.x, u.y - keep.y) < 45)
  const at = foes.length ? { x: foes.reduce((s, u) => s + u.x, 0) / foes.length, y: foes.reduce((s, u) => s + u.y, 0) / foes.length } : { x: keep.x, y: keep.y }
  const far = (i: number) => Math.hypot(i % MAP - at.x, ((i / MAP) | 0) - at.y)
  const taken = new Set(men.filter(u => !out.includes(u)).map(u => u.goal ?? u.tile))
  const tops = [...ward.walls].filter(i => g.wallAt(i, p) && !taken.has(i)), up = tops.length && g.climbable(new Set(tops), p) ? tops.sort((a, b) => far(a) - far(b)) : []
  // nel cortile ci si mette dove non s'intralcia: prima vicino alle mura minacciate, poi verso la rocca
  const floor = [...ward.inside].filter(i => !taken.has(i) && g.walkCost(i) === 1).sort((a, b) => far(a) - far(b))
  const machines = out.filter(u => UNITS[u.kind].machine), rest = out.filter(u => !UNITS[u.kind].machine).sort((a, b) => far(a.tile) - far(b.tile))
  let t = 0, f = 0
  for (const u of rest) {
    const spot = UNITS[u.kind].range > 2 && g.canClimb(u.kind) && t < up.length ? up[t++] : floor[f++]
    if (spot !== undefined) g.order([u.id], spot % MAP, (spot / MAP) | 0, p)
  }
  machines.forEach((u, k) => { const spot = floor[floor.length - 1 - k * 2]; if (spot !== undefined) g.order([u.id], spot % MAP, (spot / MAP) | 0, p) })
  return null
}

const NAMES = ['', 'La cerchia attorno alla rocca', 'La seconda cerchia', 'La terza cerchia', 'La quarta cerchia']
/** Ogni due secondi si contano le cerchie: se ne cade una con il nemico alle mura, si avvisa, e chi vuole ripiega. */
export function tickWards(g: Game) {
  const s = g.s
  if (!s.rules?.war) return
  // senza abbastanza mura non c'è cerchia da cercare
  const stones = s.players.map(() => 0)
  for (const b of s.buildings) if (b.kind === 'muro' || b.kind === 'torre') stones[b.owner]++
  s.players.forEach((me, p) => {
    if (me.out) return
    const now = stones[p] > 11 ? wards(g, p).length : 0, was = me.rings ?? now
    me.rings = now
    if (me.fell !== undefined && me.fell < s.time) delete me.fell
    if (now >= was || !now) return
    const keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === p)!
    if (!s.units.some(u => u.hp > 0 && g.hostile(p, u.owner) && Math.hypot(u.x - keep.x, u.y - keep.y) < WARDS.near)) return
    me.fell = s.time + WARDS.note
    note(g, p, `${NAMES[was] ?? 'Una cerchia'} è sfondata: resta il cortile interno`)
    if (me.fall || g.isBot(p)) withdraw(g, p)
  })
}
