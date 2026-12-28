/** Il siniscalco: se glielo si affida, costruisce da solo case, cibo e botteghe. Mura, soldati e tasse restano a chi gioca. */
import { advise, growth, threat } from './advice'
import { BUILDINGS, BKind, Cost, Res, UNITS, UKind } from './data'
import type { Building, Game } from './game'
import { idx, inside } from './path'
import { onGrid } from './state'
import { note } from './world'

export const STEWARD = { every: 4, /** Dopo un ripensamento si ferma un po'. */ sulk: 60, keep: 20, /** Case al primo grado, e in più a ogni grado: non deve coprire il campo. */ homes: 4, more: 3 }
const HIS: BKind[] = ['boscaiolo', 'orto', 'cacciatore', 'casa', 'fattoria', 'mulino', 'forno', 'cava', 'cappella', 'taverna', 'giardino', 'mercato', 'miniera', 'arcaio', 'lanciaio', 'fabbro', 'granaio']

/** Il posto libero più vicino alla rocca, con un passaggio tutt'attorno: non deve mai chiudere una strada o una porta. */
export function plot(g: Game, p: number, keep: Building, kind: BKind): [number, number] | null {
  const n = BUILDINGS[kind].size, step = onGrid(kind) ? 1 : .5
  const clear = (x: number, y: number) => {
    for (let j = Math.floor(y) - 1; j <= Math.ceil(y) + n; j++)
      for (let i = Math.floor(x) - 1; i <= Math.ceil(x) + n; i++) {
        const b = inside(i, j) ? g.occ.get(idx(i, j)) : undefined
        if (b) return false
      }
    return true
  }
  let best: [number, number] | null = null, far = 40
  for (let j = -far; j <= 40; j += step)
    for (let i = -40; i <= 40; i += step) {
      const off = Math.hypot(i, j), x = keep.x + i, y = keep.y + j
      if (off >= far || !inside(x, y) || !clear(x, y)) continue
      const err = g.buildError(kind, x, y, p)
      if (err && err !== 'Risorse insufficienti') continue
      best = [x, y]; far = off
    }
  return best
}

function work(g: Game, p: number) {
  const s = g.s.players[p], keep = g.owned(p).find(b => b.kind === 'rocca')
  if (!keep || threat(g, p).length) return
  // finché manca chi lavora, altre botteghe sarebbero vuote
  const idle = g.owned(p).some(b => BUILDINGS[b.kind].workers && !b.active && b.kind !== 'taverna')
  const homes = g.owned(p).filter(b => b.kind === 'casa').length, most = STEWARD.homes + STEWARD.more * growth(g, p).n
  // quel che serve a qualcosa di più urgente non si spende
  const saved = new Set<Res>()
  for (const a of advise(g, p, 99)) {
    if (a.instead || a.kind in UNITS || !HIS.includes(a.kind as BKind)) {
      // soldati e difese li ordina chi gioca: si lascia quel che costano, se sono urgenti
      if (a.urgent && !a.instead) for (const r of Object.keys(a.kind in UNITS ? UNITS[a.kind as UKind].cost : BUILDINGS[a.kind as BKind].cost)) saved.add(r as Res)
      continue
    }
    const kind = a.kind as BKind, cost: Cost = BUILDINGS[kind].cost, first = kind === 'boscaiolo' || a.urgent
    if (idle && BUILDINGS[kind].workers || kind === 'casa' && homes >= most && !idle) continue
    const parts = Object.entries(cost) as [Res, number][]
    if (parts.some(([r]) => saved.has(r))) continue
    if (parts.some(([r, c]) => s.res[r] < c + (first ? 0 : STEWARD.keep))) { for (const [r] of parts) saved.add(r); continue }
    const at = plot(g, p, keep, kind)
    if (!at || !g.raiseBy(g.s.time, kind, at[0], at[1], p)) continue
    return note(g, p, `Il siniscalco: ${BUILDINGS[kind].name}. ${a.why}`)
  }
}
export function tickSteward(g: Game) {
  g.s.players.forEach((s, p) => {
    if (s.steward === undefined || s.out || g.s.time < s.steward) return
    s.steward = g.s.time + STEWARD.every
    work(g, p)
  })
}
