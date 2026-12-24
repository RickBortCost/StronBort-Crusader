/** L'avversario comandato dal computer: usa gli stessi comandi di un giocatore. */
import { BUILDINGS, DIFFICULTY, MAP, UNITS, BKind } from './data'
import type { Building, Game } from './game'
import { idx, inside } from './path'

/** Ordine di costruzione: quanti edifici di ogni tipo, un passo alla volta. */
const PLAN: [BKind, number][] = [
  ['boscaiolo', 1], ['orto', 1], ['casa', 1], ['cava', 1], ['caserma', 1], ['orto', 2], ['casa', 2], ['boscaiolo', 2],
  ['casa', 3], ['torre', 2], ['casa', 4], ['orto', 3], ['officina', 1], ['casa', 6], ['cava', 2], ['orto', 4], ['casa', 8],
]

export function think(g: Game, dt: number) {
  const s = g.s, p = s.bot!
  const level = DIFFICULTY[s.difficulty ?? 'normale'].bot
  const wallet = s.players[p].res
  for (const r of ['legno', 'pietra', 'oro'] as const) wallet[r] += level.income * dt
  s.botAttack -= dt
  if ((s.botThink -= dt) > 0) return
  s.botThink = level.think

  const own = s.buildings.filter(b => b.owner === p)
  const keep = own.find(b => b.kind === 'rocca')
  if (!keep) return
  const count = (k: BKind) => own.filter(b => b.kind === k).length
  const next = PLAN.find(([k, n]) => count(k) < n)
  if (next) place(g, p, keep, next[0])

  const army = g.soldiers(p)
  const wanted = level.units[army.length % level.units.length]
  // se la voce di turno costa troppo si ripiega sulla prima
  if (army.length < level.army * 2 && g.recruit(wanted, p)) g.recruit(level.units[0], p)

  // arcieri di guardia sulle torri
  const guards = new Set<number>()
  for (const tower of own.filter(b => b.kind === 'torre')) {
    const spot = idx(tower.x, tower.y)
    const guard = army.find(u => u.post === spot) ?? army.find(u => u.kind === 'arciere' && !guards.has(u.id) && u.goal === null)
    if (!guard) continue
    guards.add(guard.id)
    if (guard.post !== spot) g.order([guard.id], tower.x, tower.y, p)
  }
  const free = army.filter(u => !guards.has(u.id))

  const near = s.units.find(u => g.hostile(p, u.owner) && Math.hypot(u.x - keep.x, u.y - keep.y) < 16)
  if (near) {
    g.order(free.filter(u => u.goal === null).map(u => u.id), near.tile % MAP, (near.tile / MAP) | 0, p)
    return
  }
  const prey = s.buildings.find(b => b.kind === 'rocca' && g.hostile(p, b.owner))
  if (!prey) return
  const target = idx(prey.x + 1, prey.y + 1)
  const marching = free.filter(u => u.goal === target)
  if (s.botAttack <= 0 && free.length >= level.army) {
    g.order(free.map(u => u.id), prey.x + 1, prey.y + 1, p)
    s.botAttack = level.gap
  } else if (marching.length) {
    // chi si è fermato per combattere riprende la marcia
    const idle = free.filter(u => u.goal === null && Math.hypot(u.x - keep.x, u.y - keep.y) > 16 && UNITS[u.kind])
    if (idle.length) g.order(idle.map(u => u.id), prey.x + 1, prey.y + 1, p)
  }
}

/** Cerca il posto più vicino alla rocca, lasciando un passaggio attorno a ogni edificio. */
function place(g: Game, p: number, keep: Building, kind: BKind) {
  if (!g.canAfford(BUILDINGS[kind].cost, p)) return
  const n = BUILDINGS[kind].size
  const towards = keep.x > MAP / 2 ? -1 : 1
  // le torri stanno davanti, verso l'avversario
  const [cx, cy] = kind === 'torre' ? [keep.x + towards * 9, keep.y] : [keep.x, keep.y]
  const clear = (x: number, y: number) => {
    for (let j = -1; j <= n; j++)
      for (let i = -1; i <= n; i++) if (inside(x + i, y + j) && g.occ.has(idx(x + i, y + j))) return false
    return true
  }
  for (let r = 0; r < 18; r++)
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue
        const x = cx + i, y = cy + j
        if (clear(x, y) && g.build(kind, x, y, p)) return
      }
}
