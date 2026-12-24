import { BUILDINGS, UNITS, MAP, WAVES, WAVE_GAP, TOWER_BONUS, DIFFICULTY, Difficulty, WAVE_PLAN, BKind, UKind, Cost, Res } from './data'
import { distanceField, nextStep, idx, inside } from './path'

export const SHOT_TIME = 0.3
export type Terrain = 'erba' | 'acqua' | 'bosco' | 'roccia'
export interface Building { id: number; kind: BKind; x: number; y: number; hp: number; active: boolean; ramp?: boolean }
export interface Unit { id: number; kind: UKind; x: number; y: number; hp: number; cd: number; goal: number | null }
export interface Shot { x1: number; y1: number; x2: number; y2: number; t: number; max: number; kind: UKind }

export interface State {
  res: Record<Res, number>
  pop: number; morale: number; tax: number
  buildings: Building[]; units: Unit[]
  wave: number; timer: number; nextId: number
  over: 'vittoria' | 'sconfitta' | null
  difficulty?: Difficulty
}

export function makeTerrain(): Terrain[] {
  const t: Terrain[] = Array(MAP * MAP).fill('erba')
  const blob = (cx: number, cy: number, r: number, kind: Terrain) => {
    for (let y = 0; y < MAP; y++)
      for (let x = 0; x < MAP; x++)
        if (Math.hypot(x - cx, y - cy) + ((x * 7 + y * 13) % 3) * 0.5 < r) t[idx(x, y)] = kind
  }
  blob(9, 12, 5, 'bosco'); blob(30, 29, 5, 'bosco'); blob(12, 31, 3, 'bosco')
  blob(30, 10, 4, 'roccia'); blob(9, 24, 3, 'roccia')
  blob(21, 4, 3, 'acqua'); blob(35, 20, 3, 'acqua')
  return t
}

export class Game {
  readonly terrain = makeTerrain()
  shots: Shot[] = []
  occ = new Map<number, Building>()
  private enemyField: Float64Array | null = null
  private moveFields = new Map<number, Float64Array>()
  s: State

  constructor(state?: State, difficulty: Difficulty = 'normale') {
    const d = DIFFICULTY[difficulty]
    this.s = state ?? {
      res: { legno: 100 * d.res, pietra: 60 * d.res, pane: 80 * d.res, oro: 60 * d.res },
      pop: 8, morale: 60, tax: 1,
      buildings: [], units: [], wave: 0, timer: d.firstWave, nextId: 1, over: null, difficulty,
    }
    if (!state) this.add('rocca', 18, 18)
    this.reindex()
  }

  private reindex() {
    this.occ.clear()
    for (const b of this.s.buildings) {
      const n = BUILDINGS[b.kind].size
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) this.occ.set(idx(b.x + x, b.y + y), b)
    }
    this.enemyField = null
    this.moveFields.clear()
  }

  private add(kind: BKind, x: number, y: number) {
    this.s.buildings.push({ id: this.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true })
    this.reindex()
  }

  canAfford(c: Cost) { return Object.entries(c).every(([r, n]) => this.s.res[r as Res] >= n) }
  private pay(c: Cost) { for (const [r, n] of Object.entries(c)) this.s.res[r as Res] -= n }

  /** null se si può costruire, altrimenti il motivo. */
  buildError(kind: BKind, x: number, y: number): string | null {
    const d = BUILDINGS[kind]
    for (let j = 0; j < d.size; j++)
      for (let i = 0; i < d.size; i++) {
        const cx = x + i, cy = y + j
        if (!inside(cx, cy) || this.terrain[idx(cx, cy)] !== 'erba' || this.occ.has(idx(cx, cy))) return 'Spazio occupato'
        if (this.s.units.some(u => Math.round(u.x) === cx && Math.round(u.y) === cy)) return 'Spazio occupato'
      }
    if (d.near && !this.touches(x, y, d.size, d.near)) return `Serve vicino a: ${d.near}`
    if (!this.canAfford(d.cost)) return 'Risorse insufficienti'
    return null
  }

  private touches(x: number, y: number, size: number, t: Terrain) {
    for (let j = -2; j < size + 2; j++)
      for (let i = -2; i < size + 2; i++)
        if (inside(x + i, y + j) && this.terrain[idx(x + i, y + j)] === t) return true
    return false
  }

  build(kind: BKind, x: number, y: number) {
    if (this.s.over || kind === 'rocca' || this.buildError(kind, x, y)) return false
    this.pay(BUILDINGS[kind].cost)
    this.add(kind, x, y)
    return true
  }

  demolish(x: number, y: number) {
    const b = this.occ.get(idx(x, y))
    if (!b || b.kind === 'rocca') return false
    this.remove(b)
    return true
  }

  private remove(b: Building) {
    this.s.buildings = this.s.buildings.filter(o => o !== b)
    this.reindex()
    if (b.kind === 'rocca') this.s.over = 'sconfitta'
  }

  housing() { return 8 + this.s.buildings.filter(b => b.kind === 'casa').length * 6 }
  soldiers() { return this.s.units.filter(u => !UNITS[u.kind].enemy) }
  crewUsed() { return this.soldiers().reduce((n, u) => n + (UNITS[u.kind].crew ?? 1), 0) }
  workers() { return this.s.buildings.reduce((n, b) => n + (b.active ? BUILDINGS[b.kind].workers ?? 0 : 0), 0) }

  recruit(kind: UKind): string | null {
    const d = UNITS[kind]
    const from = d.from!
    const barracks = this.s.buildings.find(b => b.kind === from)
    if (this.s.over) return 'Partita finita'
    if (!barracks) return `Costruisci: ${BUILDINGS[from].name}`
    if (this.s.pop - this.workers() - this.crewUsed() < (d.crew ?? 1)) return 'Abitanti liberi insufficienti'
    if (!this.canAfford(d.cost)) return 'Risorse insufficienti'
    const spot = this.freeAround(barracks)
    if (spot === null) return `${BUILDINGS[from].name}: uscita bloccata`
    this.pay(d.cost)
    this.spawn(kind, spot % MAP, (spot / MAP) | 0)
    return null
  }

  private freeAround(b: Building): number | null {
    const n = BUILDINGS[b.kind].size
    for (let j = -1; j <= n; j++)
      for (let i = -1; i <= n; i++) {
        const x = b.x + i, y = b.y + j
        if (inside(x, y) && this.walkCost(idx(x, y)) === 1) return idx(x, y)
      }
    return null
  }

  spawn(kind: UKind, x: number, y: number) {
    const u: Unit = { id: this.s.nextId++, kind, x, y, hp: UNITS[kind].hp, cd: 0, goal: null }
    this.s.units.push(u)
    return u
  }

  private blockedTerrain(i: number) { return this.terrain[i] === 'acqua' || this.terrain[i] === 'roccia' }

  /** Costo per i soldati: passano solo dalle porte. */
  private walkCost = (i: number) => {
    if (this.blockedTerrain(i)) return Infinity
    const b = this.occ.get(i)
    return !b || b.kind === 'porta' ? 1 : Infinity
  }

  /** Costo per i nemici: possono sfondare, a caro prezzo. */
  private raidCost = (i: number) => {
    if (this.blockedTerrain(i)) return Infinity
    const b = this.occ.get(i)
    return !b || b.ramp ? 1 : 4 + b.hp / 25
  }

  order(ids: number[], x: number, y: number) {
    if (!inside(x, y) || this.walkCost(idx(x, y)) === Infinity) return false
    for (const u of this.s.units) if (ids.includes(u.id) && !UNITS[u.kind].enemy) u.goal = idx(x, y)
    return true
  }

  private onTower(u: Unit) {
    return this.s.buildings.some(b => b.kind === 'torre' && Math.hypot(b.x - u.x, b.y - u.y) <= 1.5)
  }

  private spawnWave() {
    const n = ++this.s.wave
    const k = DIFFICULTY[this.s.difficulty ?? 'normale'].enemies
    const side = n % 4
    const army = WAVE_PLAN.flatMap(([kind, count]) => Array<UKind>(Math.floor(count(n) * k)).fill(kind))
    army.forEach((kind, i) => {
      const a = 10 + (i % 20), edge = (i / 20) | 0
      const [x, y] = [[a, edge], [MAP - 1 - edge, a], [a, MAP - 1 - edge], [edge, a]][side]
      const free = this.freeNear(x, y)
      this.spawn(kind, free % MAP, (free / MAP) | 0)
    })
  }

  private freeNear(x: number, y: number) {
    for (let r = 0; r < MAP; r++)
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++)
          if (inside(x + i, y + j) && this.walkCost(idx(x + i, y + j)) === 1) return idx(x + i, y + j)
    return 0
  }

  /** Valore verso cui tende l'animo. */
  moraleTarget() { return this.s.res.pane <= 0 ? 0 : 75 - this.s.tax * 20 }

  private economy(dt: number) {
    const s = this.s
    let free = s.pop - this.crewUsed()
    for (const b of s.buildings) {
      const d = BUILDINGS[b.kind]
      if (!d.workers) continue
      b.active = free >= d.workers
      if (b.active) { free -= d.workers; s.res[d.produces!] += d.rate! * dt }
    }
    s.res.pane = Math.max(0, s.res.pane - s.pop * 0.08 * dt)
    s.res.oro = Math.max(0, s.res.oro + (s.pop * s.tax * 0.06 - this.crewUsed() * 0.04) * dt)
    const target = this.moraleTarget()
    s.morale += Math.sign(target - s.morale) * Math.min(Math.abs(target - s.morale), 2 * dt)
    if (s.morale >= 50 && s.pop < this.housing()) s.pop = Math.min(this.housing(), s.pop + 0.25 * dt)
    else if (s.morale < 30) s.pop = Math.max(this.crewUsed(), s.pop - 0.2 * dt)
  }

  tick(dt: number) {
    const s = this.s
    if (s.over) return
    this.economy(dt)

    if (s.wave < WAVES) {
      s.timer -= dt
      if (s.timer <= 0) { this.spawnWave(); s.timer = WAVE_GAP }
    }
    for (const sh of this.shots) sh.t -= dt
    this.shots = this.shots.filter(sh => sh.t > 0)

    for (const u of s.units) if (u.hp > 0) this.act(u, dt)
    s.units = s.units.filter(u => u.hp > 0)

    if (!s.over && s.wave >= WAVES && !s.units.some(u => UNITS[u.kind].enemy)) s.over = 'vittoria'
  }

  private act(u: Unit, dt: number) {
    const d = UNITS[u.kind]
    u.cd = Math.max(0, u.cd - dt)
    const shooter = u.kind === 'arciere' || u.kind === 'balestriere'
    const range = d.range + (shooter && this.onTower(u) ? TOWER_BONUS : 0)

    let foe: Unit | null = null, best = range
    if (!d.structures)
      for (const o of this.s.units) {
        if (o.hp <= 0 || UNITS[o.kind].enemy === d.enemy) continue
        const dist = Math.hypot(o.x - u.x, o.y - u.y)
        if (dist <= best && dist >= (d.minRange ?? 0)) { best = dist; foe = o }
      }
    // corpo a corpo non attraversa i muri
    if (foe && d.range < 2 && this.wallBetween(u, foe)) foe = null
    if (foe) {
      if (u.cd === 0) {
        this.strike(u, foe)
        u.cd = d.cooldown
      }
      return
    }

    if (d.enemy) this.raid(u, dt)
    else if (u.goal !== null) {
      let f = this.moveFields.get(u.goal)
      if (!f) this.moveFields.set(u.goal, f = distanceField([u.goal], this.walkCost))
      const step = this.stepTo(u, f, this.walkCost)
      if (step) this.move(u, step, dt)
      else u.goal = null
    }
  }

  private shoot(u: Unit, x: number, y: number) {
    const max = UNITS[u.kind].splash || u.kind === 'mangano' ? SHOT_TIME * 3 : SHOT_TIME
    this.shots.push({ x1: u.x, y1: u.y, x2: x, y2: y, t: max, max, kind: u.kind })
  }

  private strike(u: Unit, target: Unit) {
    const d = UNITS[u.kind]
    const hit = (o: Unit) => {
      const t = UNITS[o.kind]
      o.hp -= d.dmg * (d.pierce ? 1 : 1 - (t.armor ?? 0)) * (t.mounted ? d.antiCavalry ?? 1 : 1)
    }
    if (d.splash) {
      for (const o of this.s.units)
        if (UNITS[o.kind].enemy !== d.enemy && Math.hypot(o.x - target.x, o.y - target.y) <= d.splash) hit(o)
    } else hit(target)
    if (d.range > 2) this.shoot(u, target.x, target.y)
  }

  /** Il mangano tira sull'edificio più vicino a portata. */
  private bombard(u: Unit) {
    const d = UNITS[u.kind]
    let target: Building | null = null, best = d.range
    for (const b of this.s.buildings) {
      const half = (BUILDINGS[b.kind].size - 1) / 2
      const dist = Math.hypot(b.x + half - u.x, b.y + half - u.y)
      if (dist <= best) { best = dist; target = b }
    }
    if (!target) return false
    if (u.cd === 0) {
      const half = (BUILDINGS[target.kind].size - 1) / 2
      this.shoot(u, target.x + half, target.y + half)
      target.hp -= d.dmg * d.siege
      u.cd = d.cooldown
      if (target.hp <= 0) this.remove(target)
    }
    return true
  }

  private wallBetween(a: Unit, b: Unit) {
    const k = this.occ.get(idx(Math.round((a.x + b.x) / 2), Math.round((a.y + b.y) / 2)))
    return k?.kind === 'muro' || k?.kind === 'porta'
  }

  /** Prima raggiunge il centro della casella, poi sceglie la successiva. */
  private stepTo(u: Unit, f: Float64Array, cost: (i: number) => number): [number, number] | null {
    const x = Math.round(u.x), y = Math.round(u.y)
    const next = nextStep(f, x, y, cost)
    if (!next) return u.x !== x || u.y !== y ? [x, y] : null
    const dx = next[0] - x, dy = next[1] - y
    // fuori dalla linea tra le due caselle: torna al centro per non tagliare gli angoli
    const off = Math.abs((u.x - x) * dy - (u.y - y) * dx)
    return off > 0.01 ? [x, y] : next
  }

  private raid(u: Unit, dt: number) {
    if (u.kind === 'mangano' && this.bombard(u)) return
    if (!this.enemyField) {
      const keep = [...this.occ].filter(([, b]) => b.kind === 'rocca').map(([i]) => i)
      this.enemyField = distanceField(keep, this.raidCost)
    }
    const step = this.stepTo(u, this.enemyField, this.raidCost)
    if (!step) return
    const b = this.occ.get(idx(step[0], step[1]))
    if (!b || b.ramp) return this.move(u, step, dt)
    // la torre d'assedio si accosta al muro e diventa un passaggio
    if (u.kind === 'torreassedio' && b.kind === 'muro') {
      b.ramp = true
      u.hp = 0
      this.enemyField = null
      return
    }
    if (u.cd > 0) return
    b.hp -= UNITS[u.kind].dmg * UNITS[u.kind].siege
    u.cd = UNITS[u.kind].cooldown
    if (b.hp <= 0) this.remove(b)
  }

  private move(u: Unit, [tx, ty]: [number, number], dt: number) {
    const dx = tx - u.x, dy = ty - u.y, len = Math.hypot(dx, dy)
    const go = UNITS[u.kind].speed * dt
    if (len <= go) { u.x = tx; u.y = ty }
    else { u.x += dx / len * go; u.y += dy / len * go }
  }
}
