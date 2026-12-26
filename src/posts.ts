/** «Ai posti!»: un solo comando e la guarnigione si dispone dal lato da cui arriva il nemico. */
import { threat } from './advice'
import { MAP, UNITS } from './data'
import type { Game, Unit } from './game'

/** Chi è più lontano dalla rocca sta facendo altro, e non si richiama. */
export const POSTS = { home: 34, /** Quanto dietro alla porta aspetta la fanteria. */ back: 4, /** Muri troppo di lato non servono. */ side: 26 }

/** Da dove viene il pericolo: i nemici in vista vicini, altrimenti la rocca avversaria più vicina. */
function danger(g: Game, p: number, x: number, y: number) {
  const foes = threat(g, p)
  if (foes.length) return { x: foes.reduce((n, u) => n + u.x, 0) / foes.length, y: foes.reduce((n, u) => n + u.y, 0) / foes.length }
  return g.s.buildings.filter(b => b.kind === 'rocca' && g.hostile(p, b.owner)).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0] ?? null
}

/** Tiratori sulle mura, fanteria dietro alla porta. Con `among` si dispone solo di quelli, e chi non trova posto lassù resta libero. Ritorna il motivo se non si può. */
export function manPosts(g: Game, p: number, among?: Unit[]): string | null {
  const keep = g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
  if (!keep) return 'Senza rocca non c’è guarnigione'
  const at = danger(g, p, keep.x, keep.y)
  if (!at) return 'Nessun nemico da cui difendersi'
  const far = (o: { x: number; y: number }) => Math.hypot(o.x - at.x, o.y - at.y)
  const home = (among ?? g.soldiers(p)).filter(u => u.kind !== 'signore' && !UNITS[u.kind].machine && Math.hypot(u.x - keep.x, u.y - keep.y) < POSTS.home)
  if (!home.length) return 'Nessun soldato al castello'
  // in cima si sale solo dove c'è una scala
  const tops: { i: number; x: number; y: number; d: number }[] = [], known = new Map<number, boolean>()
  for (const [i, b] of g.occ) {
    if (b.owner !== p || !g.wallAt(i, p)) continue
    if (!known.has(i)) { const top = g.heights(i, p), ok = g.climbable(top, p); for (const j of top) known.set(j, ok) }
    if (!known.get(i)) continue
    const x = i % MAP, y = Math.floor(i / MAP)
    // le torri vedono più lontano: a parità di distanza si preferiscono
    tops.push({ i, x, y, d: far({ x, y }) - (b.kind === 'torre' ? 4 : 0) })
  }
  tops.sort((a, b) => a.d - b.d)
  const near = tops.filter(t => t.d < (tops[0]?.d ?? 0) + POSTS.side)
  const shots = home.filter(u => UNITS[u.kind].range > 2 && !UNITS[u.kind].mounted && g.canClimb(u.kind)).sort((a, b) => far(a) - far(b))
  // chi è già lassù resta, se il posto è buono: niente giri inutili sotto le frecce
  const taken = new Set<number>(), good = new Set(near.slice(0, Math.max(shots.length, 1) * 2).map(t => t.i)), climb = shots.filter(u => {
    if (u.goal !== null || !good.has(u.tile) || taken.has(u.tile)) return true
    taken.add(u.tile); return false
  })
  const free = near.filter(t => !taken.has(t.i)), ground = home.filter(u => !shots.includes(u))
  climb.forEach((u, n) => { const t = free[n]; if (t) g.order([u.id], t.x, t.y, p); else ground.push(u) })
  if (ground.length && !among) {
    // dietro alla porta più esposta; senza porte, tra la rocca e il pericolo
    const gate = g.owned(p).filter(b => b.kind === 'porta').sort((a, b) => far(a) - far(b))[0]
    const from = gate ?? { x: keep.x + 1 + (at.x - keep.x) / (far(keep) || 1) * 8, y: keep.y + 1 + (at.y - keep.y) / (far(keep) || 1) * 8 }
    const d = Math.hypot(keep.x + 1 - from.x, keep.y + 1 - from.y) || 1, ids = ground.map(u => u.id)
    for (let back = POSTS.back; back < 9; back++)
      if (g.order(ids, Math.round(from.x + (keep.x + 1 - from.x) / d * back), Math.round(from.y + (keep.y + 1 - from.y) / d * back), p, 'attacca')) break
  }
  return shots.length && !tops.length ? 'Sulle mura si sale solo da una scala: tutti dietro alla porta' : null
}
