/** L'avversario comandato dal computer: usa gli stessi comandi di un giocatore. */
import { BUILDINGS, EASE, LORDS, LordId, MAP, UNITS, BKind } from './data'
import type { Bot, Building, Game } from './game'
import { decodePlan } from './plan'
import { hire, scheme } from './world'
import { idx, inside } from './path'

/** Ordine di costruzione: quanti edifici di ogni tipo, un passo alla volta. */
const PLAN: [BKind, number][] = [
  ['boscaiolo', 1], ['orto', 1], ['casa', 1], ['cava', 1], ['caserma', 1], ['lanciaio', 1], ['arcaio', 1], ['orto', 2], ['casa', 2], ['boscaiolo', 2],
  ['casa', 3], ['cappella', 1], ['casa', 4], ['orto', 3], ['officina', 1], ['miniera', 1], ['fabbro', 1], ['taverna', 1], ['granaio', 1], ['orto', 4], ['casa', 6], ['cava', 2], ['orto', 6], ['casa', 8], ['orto', 8], ['casa', 10], ['orto', 10], ['casa', 12],
]

/** Mura, porte e torri attorno alla rocca, nella forma voluta dal signore. */
export function castle(lord: LordId, keep: Building): { kind: BKind; x: number; y: number }[] {
  const shape = LORDS[lord].walls
  if (shape === 'nessuno') return []
  const cx = keep.x + 1, cy = keep.y + 1, front = keep.x > MAP / 2 ? -1 : 1
  const out: { kind: BKind; x: number; y: number }[] = []
  const add = (kind: BKind, dx: number, dy: number) => out.push({ kind, x: cx + dx, y: cy + dy })
  // le torri occupano 2×2 verso l'interno, vanno alzate per prime e coprono il muro accanto
  const finish = () => {
    for (const t of out) if (t.kind === 'torre') { if (t.x > cx) t.x--; if (t.y > cy) t.y-- }
    const towers = out.filter(t => t.kind === 'torre')
    return [...towers, ...out.filter(w => w.kind !== 'torre' &&
      !towers.some(t => w.x >= t.x && w.x <= t.x + 1 && w.y >= t.y && w.y <= t.y + 1))]
  }
  if (shape === 'fronte') {
    for (let dy = -7; dy <= 7; dy++) add(Math.abs(dy) === 7 ? 'torre' : dy === 0 ? 'porta' : 'muro', front * 11, dy)
    return finish()
  }
  const R = 12
  const within = (x: number, y: number) =>
    Math.max(Math.abs(x), Math.abs(y)) <= R && (shape === 'quadrato' || Math.abs(x) + Math.abs(y) <= 18)
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      if (!within(dx, dy) || (within(dx - 1, dy) && within(dx + 1, dy) && within(dx, dy - 1) && within(dx, dy + 1))) continue
      // agli spigoli le torri, a metà dei lati est e ovest le porte
      const corner = shape === 'quadrato' ? Math.abs(dx) === R && Math.abs(dy) === R
        : (Math.abs(dx) === R && Math.abs(dy) === 18 - R) || (Math.abs(dy) === R && Math.abs(dx) === 18 - R)
      add(corner ? 'torre' : Math.abs(dx) === R && dy === 0 ? 'porta' : 'muro', dx, dy)
    }
  return finish()
}

export function think(g: Game, bot: Bot, dt: number) {
  const s = g.s, p = bot.p, easy = s.difficulty === 'facilissimo'
  const level = easy ? { ...LORDS[bot.lord], income: 0, army: Math.ceil(LORDS[bot.lord].army * EASE.army),
    think: LORDS[bot.lord].think * EASE.think, gap: LORDS[bot.lord].gap * EASE.wait } : LORDS[bot.lord]
  const wallet = s.players[p].res
  for (const r of ['legno', 'pietra', 'oro'] as const) wallet[r] += level.income * dt
  bot.attack -= dt
  if ((bot.think -= dt) > 0) return
  bot.think = level.think
  if (!bot.said) g.say(bot, 'start')
  scheme(g, bot)

  const own = s.buildings.filter(b => b.owner === p)
  const keep = own.find(b => b.kind === 'rocca')
  if (!keep) return
  const count = (k: BKind) => own.filter(b => b.kind === k).length
  const planned = s.fort && bot === s.bots![0] ? decodePlan(s.fort, keep)?.filter(i => i.kind === 'muro' || i.kind === 'torre' || i.kind === 'porta') : null
  const walls = planned ?? castle(bot.lord, keep)
  const reserved = new Set(walls.flatMap(w => w.kind === 'torre'
    ? [idx(w.x, w.y), idx(w.x + 1, w.y), idx(w.x, w.y + 1), idx(w.x + 1, w.y + 1)] : [idx(w.x, w.y)]))
  const next = PLAN.find(([k, n]) => count(k) < n)
  if (next) place(g, p, keep, next[0], reserved)
  // le mura salgono quando c'è già la caserma, poche pietre alla volta
  if (count('caserma')) {
    let laid = 0
    for (const w of walls) {
      if (laid >= 3) break
      if (!g.occ.has(idx(w.x, w.y)) && g.build(w.kind, w.x, w.y, p)) laid++
    }
    if (count('pece') < level.pits) {
      const gate = walls.find(w => w.kind === 'porta' && (w.x < keep.x) === (keep.x > MAP / 2))
      const step = keep.x > MAP / 2 ? -1 : 1
      if (gate) for (const [dx, dy] of [[2, 0], [2, 1], [2, -1], [3, 0], [3, 1], [3, -1]])
        if (g.build('pece', gate.x + dx * step, gate.y + dy, p)) break
    }
  }

  const army = g.soldiers(p).filter(u => u.kind !== 'signore')
  const wanted = level.units[army.length % level.units.length]
  // se la voce di turno costa troppo si ripiega sulle altre
  // prima chi lavora: senza braccia nei campi l'esercito muore di fame
  const demand = own.reduce((n, b) => n + (BUILDINGS[b.kind].workers ?? 0), 0)
  const spare = s.players[p].pop - g.crewUsed(p) - demand
  if (army.length < level.army * 2 && (spare >= 1 || army.length < 6)) [wanted, ...level.units].some(k => g.recruit(k, p) === null)

  for (const tower of own) if (tower.kind === 'torre') g.arm(tower.x, tower.y, p)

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

  // difese d'assedio: fossato davanti al lato rivolto al nemico, olio sulle porte, riparazioni
  if (count('caserma') && count('officina') && wallet.legno > 60) {
    const front = keep.x > MAP / 2 ? -1 : 1
    let dug = 0
    for (let dy = 3; dy <= 7 && dug < 2; dy++)
      for (const side of [-dy, dy + 1])
        if (dug < 2 && level.walls !== 'nessuno' && g.build('fossato', keep.x + 1 + front * 14, keep.y + 1 + side, p)) dug++
    for (const gate of own) if (gate.kind === 'porta') g.boil(gate.x, gate.y, p)
  }
  for (const b of own) if (b.hp < BUILDINGS[b.kind].hp * .6 || b.fire) g.repair(Math.floor(b.x), Math.floor(b.y), p)

  if (keep.hp < BUILDINGS.rocca.hp / 2 && bot.said !== 'losing') g.say(bot, 'losing')
  const near = s.units.find(u => g.hostile(p, u.owner) && Math.hypot(u.x - keep.x, u.y - keep.y) < 16)
  if (near) {
    if (bot.said !== 'threatened' && bot.said !== 'losing') g.say(bot, 'threatened')
    if (wallet.oro > 220) hire(g, 'bruto', p)
    g.order(free.filter(u => u.goal === null).map(u => u.id), near.tile % MAP, (near.tile / MAP) | 0, p, 'attacca', 'linea')
    return
  }
  // qualcuno tiene i luoghi contesi, senza sguarnire la rocca
  const idleHome = free.filter(u => u.goal === null && !UNITS[u.kind].machine && Math.hypot(u.x - keep.x, u.y - keep.y) < 20)
  if (idleHome.length >= 5 && bot.attack > 40) {
    const site = s.sites?.filter(w => !(w.owner >= 0 && !g.hostile(p, w.owner)) && !free.some(u => Math.hypot(u.x - w.x, u.y - w.y) < 6 || (u.goal !== null && Math.hypot(u.goal % MAP - w.x, Math.floor(u.goal / MAP) - w.y) < 6)))
      .sort((a, b) => Math.hypot(a.x - keep.x, a.y - keep.y) - Math.hypot(b.x - keep.x, b.y - keep.y))[0]
    if (site) g.order(idleHome.slice(0, 3).map(u => u.id), site.x, site.y + 2, p, 'attacca')
  }
  // la rocca nemica più vicina
  const away = (b: Building) => Math.hypot(b.x - keep.x, b.y - keep.y)
  const prey = s.buildings.filter(b => b.kind === 'rocca' && g.hostile(p, b.owner)).sort((a, b) => away(a) - away(b))[0]
  if (!prey) return
  if (prey.hp < BUILDINGS.rocca.hp / 2 && bot.said !== 'winning') g.say(bot, 'winning')
  const target = idx(prey.x + 1, prey.y + 1)
  const marching = free.filter(u => u.goal === target)
  if (bot.attack <= 0 && free.length >= level.army) {
    g.order(free.map(u => u.id), prey.x + 1, prey.y + 1, p, 'attacca')
    bot.attack = level.gap
    g.say(bot, 'attack')
  } else if (marching.length) {
    // chi si è fermato per combattere riprende la marcia
    const idle = free.filter(u => u.goal === null && Math.hypot(u.x - keep.x, u.y - keep.y) > 16 &&
      !s.sites?.some(w => Math.hypot(u.x - w.x, u.y - w.y) < 6))
    if (idle.length) g.order(idle.map(u => u.id), prey.x + 1, prey.y + 1, p, 'attacca')
  }
}

/** Cerca il posto più vicino alla rocca, lasciando un passaggio attorno a ogni edificio. */
function place(g: Game, p: number, keep: Building, kind: BKind, reserved: Set<number>) {
  if (!g.canAfford(BUILDINGS[kind].cost, p)) return
  const n = BUILDINGS[kind].size
  const [cx, cy] = [keep.x, keep.y]
  const clear = (x: number, y: number) => {
    for (let j = -1; j <= n; j++)
      for (let i = -1; i <= n; i++)
        if (inside(x + i, y + j) && (g.occ.has(idx(x + i, y + j)) || reserved.has(idx(x + i, y + j)))) return false
    return true
  }
  for (let r = 0; r < 30; r++)
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue
        const x = cx + i, y = cy + j
        if (clear(x, y) && g.build(kind, x, y, p)) return
      }
}
