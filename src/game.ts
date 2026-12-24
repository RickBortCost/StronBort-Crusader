import { BUILDINGS, UNITS, MAP, WAVES, TOWER_BONUS, DIFFICULTY, Difficulty, WAVE_PLAN, BKind, UKind, Cost, Res } from './data'
import { distanceField, nextStep, idx, inside } from './path'

export const SHOT_TIME = 0.3
export type Terrain = 'erba' | 'acqua' | 'bosco' | 'roccia'
export interface Building { id: number; kind: BKind; x: number; y: number; hp: number; active: boolean; ramp?: boolean; owner: number }
export interface Unit { id: number; kind: UKind; x: number; y: number; hp: number; cd: number; goal: number | null; owner: number }
export interface Shot { x1: number; y1: number; x2: number; y2: number; t: number; max: number; kind: UKind }

export type Mode = 'solo' | 'coop' | 'sfida'
export interface Player { res: Record<Res, number>; pop: number; morale: number; tax: number }
/** Proprietario delle unità dei razziatori. */
export const RAIDERS = -1
export interface State {
  mode: Mode
  players: Player[]
  buildings: Building[]; units: Unit[]
  wave: number; timer: number; nextId: number
  over: 'vittoria' | 'sconfitta' | null
  /** In sfida: chi ha vinto. */
  winner?: number
  difficulty?: Difficulty
}

export type Command =
  | { k: 'build'; kind: BKind; x: number; y: number }
  | { k: 'demolish'; x: number; y: number }
  | { k: 'recruit'; kind: UKind }
  | { k: 'order'; ids: number[]; x: number; y: number }
  | { k: 'tax'; v: number }

export const KEEPS: Record<Mode, [number, number][]> = {
  solo: [[18, 18]], coop: [[10, 18], [27, 18]], sfida: [[10, 18], [27, 18]],
}

/** Salvataggi di versioni precedenti: un solo giocatore, risorse in cima allo stato. */
function migrate(o: any): State {
  if (o.players) return o
  const { res, pop, morale, tax, ...rest } = o
  return {
    ...rest, mode: 'solo', players: [{ res, pop, morale, tax }],
    buildings: o.buildings.map((b: Building) => ({ ...b, owner: 0 })),
    units: o.units.map((u: Unit) => ({ ...u, owner: UNITS[u.kind].enemy ? RAIDERS : 0 })),
  }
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
  private moveFields = new Map<string, Float64Array>()
  s: State

  constructor(state?: State, difficulty: Difficulty = 'normale', mode: Mode = 'solo') {
    const d = DIFFICULTY[difficulty]
    const player = (): Player => ({
      res: { legno: 100 * d.res, pietra: 60 * d.res, pane: 80 * d.res, oro: 60 * d.res }, pop: 8, morale: 60, tax: 1,
    })
    this.s = state ? migrate(state) : {
      mode, players: KEEPS[mode].map(player),
      buildings: [], units: [], wave: 0, timer: d.firstWave, nextId: 1, over: null, difficulty,
    }
    if (!state) KEEPS[mode].forEach(([x, y], p) => this.add('rocca', x, y, p))
    this.reindex()
  }

  /** Sostituisce lo stato con quello ricevuto dall'host. */
  apply(state: State) {
    this.s = state
    this.reindex()
  }

  team(owner: number) { return owner === RAIDERS ? 2 : this.s.mode === 'sfida' ? owner : 0 }
  hostile(a: number, b: number) { return this.team(a) !== this.team(b) }

  /** Esegue il comando di un giocatore. Ritorna il motivo del rifiuto, o null. */
  command(p: number, c: Command): string | null {
    // i comandi possono arrivare dalla rete: si controlla tutto
    const tile = (x: unknown, y: unknown) => Number.isInteger(x) && Number.isInteger(y) && inside(x as number, y as number)
    if (!this.s.players[p] || this.s.over || !c) return 'Comando non valido'
    switch (c.k) {
      case 'build':
        if (!Object.hasOwn(BUILDINGS, c.kind) || c.kind === 'rocca' || !tile(c.x, c.y)) break
        return this.buildError(c.kind, c.x, c.y, p) ?? (this.build(c.kind, c.x, c.y, p) ? null : 'Impossibile')
      case 'demolish':
        if (!tile(c.x, c.y)) break
        return this.demolish(c.x, c.y, p) ? null : 'Niente da demolire'
      case 'recruit':
        if (!Object.hasOwn(UNITS, c.kind) || UNITS[c.kind].enemy) break
        return this.recruit(c.kind, p)
      case 'order':
        if (!tile(c.x, c.y) || !Array.isArray(c.ids) || c.ids.length > 500) break
        return this.order(c.ids, c.x, c.y, p) ? null : 'Non raggiungibile'
      case 'tax':
        if (![0, 1, 2, 3].includes(c.v)) break
        this.s.players[p].tax = c.v
        return null
    }
    return 'Comando non valido'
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

  private add(kind: BKind, x: number, y: number, owner: number) {
    this.s.buildings.push({ id: this.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true, owner })
    this.reindex()
  }

  canAfford(c: Cost, p = 0) { return Object.entries(c).every(([r, n]) => this.s.players[p].res[r as Res] >= n) }
  private pay(c: Cost, p: number) { for (const [r, n] of Object.entries(c)) this.s.players[p].res[r as Res] -= n }

  /** null se si può costruire, altrimenti il motivo. */
  buildError(kind: BKind, x: number, y: number, p = 0): string | null {
    const d = BUILDINGS[kind]
    for (let j = 0; j < d.size; j++)
      for (let i = 0; i < d.size; i++) {
        const cx = x + i, cy = y + j
        if (!inside(cx, cy) || this.terrain[idx(cx, cy)] !== 'erba' || this.occ.has(idx(cx, cy))) return 'Spazio occupato'
        if (this.s.units.some(u => Math.round(u.x) === cx && Math.round(u.y) === cy)) return 'Spazio occupato'
      }
    if (this.s.buildings.some(b => this.hostile(p, b.owner) &&
      Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) < 6)) return 'Troppo vicino al nemico'
    if (d.near && !this.touches(x, y, d.size, d.near)) return `Serve vicino a: ${d.near}`
    if (!this.canAfford(d.cost, p)) return 'Risorse insufficienti'
    return null
  }

  private touches(x: number, y: number, size: number, t: Terrain) {
    for (let j = -2; j < size + 2; j++)
      for (let i = -2; i < size + 2; i++)
        if (inside(x + i, y + j) && this.terrain[idx(x + i, y + j)] === t) return true
    return false
  }

  build(kind: BKind, x: number, y: number, p = 0) {
    if (this.s.over || kind === 'rocca' || this.buildError(kind, x, y, p)) return false
    this.pay(BUILDINGS[kind].cost, p)
    this.add(kind, x, y, p)
    return true
  }

  demolish(x: number, y: number, p = 0) {
    const b = this.occ.get(idx(x, y))
    if (!b || b.kind === 'rocca' || b.owner !== p) return false
    this.remove(b)
    return true
  }

  private remove(b: Building) {
    this.s.buildings = this.s.buildings.filter(o => o !== b)
    this.reindex()
    if (b.kind !== 'rocca' || this.s.over) return
    if (this.s.mode === 'sfida') { this.s.over = 'vittoria'; this.s.winner = 1 - b.owner }
    else this.s.over = 'sconfitta'
  }

  private owned(p: number) { return this.s.buildings.filter(b => b.owner === p) }
  housing(p = 0) { return 8 + this.owned(p).filter(b => b.kind === 'casa').length * 6 }
  soldiers(p = 0) { return this.s.units.filter(u => u.owner === p) }
  crewUsed(p = 0) { return this.soldiers(p).reduce((n, u) => n + (UNITS[u.kind].crew ?? 1), 0) }
  workers(p = 0) { return this.owned(p).reduce((n, b) => n + (b.active ? BUILDINGS[b.kind].workers ?? 0 : 0), 0) }

  recruit(kind: UKind, p = 0): string | null {
    const d = UNITS[kind]
    const from = d.from!
    const barracks = this.owned(p).find(b => b.kind === from)
    if (this.s.over) return 'Partita finita'
    if (!barracks) return `Costruisci: ${BUILDINGS[from].name}`
    if (this.s.players[p].pop - this.workers(p) - this.crewUsed(p) < (d.crew ?? 1)) return 'Abitanti liberi insufficienti'
    if (!this.canAfford(d.cost, p)) return 'Risorse insufficienti'
    const spot = this.freeAround(barracks)
    if (spot === null) return `${BUILDINGS[from].name}: uscita bloccata`
    this.pay(d.cost, p)
    this.spawn(kind, spot % MAP, (spot / MAP) | 0, p)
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

  spawn(kind: UKind, x: number, y: number, p = 0) {
    const owner = UNITS[kind].enemy ? RAIDERS : p
    const u: Unit = { id: this.s.nextId++, kind, x, y, hp: UNITS[kind].hp, cd: 0, goal: null, owner }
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

  /** Costo per i soldati di un giocatore: gli edifici nemici si possono abbattere. */
  private costFor(p: number) {
    return (i: number) => {
      if (this.blockedTerrain(i)) return Infinity
      const b = this.occ.get(i)
      if (!b) return 1
      if (this.hostile(p, b.owner)) return b.ramp ? 1 : 4 + b.hp / 25
      return b.kind === 'porta' ? 1 : Infinity
    }
  }

  order(ids: number[], x: number, y: number, p = 0) {
    if (!inside(x, y) || this.costFor(p)(idx(x, y)) === Infinity) return false
    for (const u of this.s.units) if (u.owner === p && ids.includes(u.id)) u.goal = idx(x, y)
    return true
  }

  private onTower(u: Unit) {
    return this.s.buildings.some(b => b.kind === 'torre' && !this.hostile(u.owner, b.owner) &&
      Math.hypot(b.x - u.x, b.y - u.y) <= 1.5)
  }

  private spawnWave() {
    const n = ++this.s.wave
    const d = DIFFICULTY[this.s.difficulty ?? 'normale']
    const k = d.enemies * (this.s.mode === 'coop' ? 1.6 : 1)
    const side = n % 4
    const army = WAVE_PLAN.filter(([kind]) => d.foes.includes(kind)).flatMap(([kind, count]) =>
      Array<UKind>(Math.floor(count(kind === 'predone' ? n : n + d.early) * k)).fill(kind))
    army.forEach((kind, i) => {
      const a = 6 + (i % 28), edge = (i / 28) | 0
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
  moraleTarget(p = 0) {
    const { res, tax } = this.s.players[p]
    return res.pane <= 0 ? 0 : 75 - tax * 20
  }

  private economy(p: number, dt: number) {
    const s = this.s.players[p]
    let free = s.pop - this.crewUsed(p)
    for (const b of this.owned(p)) {
      const d = BUILDINGS[b.kind]
      if (!d.workers) continue
      b.active = free >= d.workers
      if (b.active) { free -= d.workers; s.res[d.produces!] += d.rate! * dt }
    }
    s.res.pane = Math.max(0, s.res.pane - s.pop * 0.08 * dt)
    s.res.oro = Math.max(0, s.res.oro + (s.pop * s.tax * 0.06 - this.crewUsed(p) * 0.04) * dt)
    const target = this.moraleTarget(p)
    s.morale += Math.sign(target - s.morale) * Math.min(Math.abs(target - s.morale), 2 * dt)
    if (s.morale >= 50 && s.pop < this.housing(p)) s.pop = Math.min(this.housing(p), s.pop + 0.25 * dt)
    else if (s.morale < 30) s.pop = Math.max(this.crewUsed(p), s.pop - 0.2 * dt)
  }

  tick(dt: number) {
    const s = this.s
    if (s.over) return
    s.players.forEach((_, p) => this.economy(p, dt))

    const waves = s.mode !== 'sfida'
    if (waves && s.wave < WAVES) {
      s.timer -= dt
      if (s.timer <= 0) { this.spawnWave(); s.timer = DIFFICULTY[s.difficulty ?? 'normale'].gap }
    }
    for (const sh of this.shots) sh.t -= dt
    this.shots = this.shots.filter(sh => sh.t > 0)

    for (const u of s.units) if (u.hp > 0) this.act(u, dt)
    s.units = s.units.filter(u => u.hp > 0)

    if (waves && !s.over && s.wave >= WAVES && !s.units.some(u => u.owner === RAIDERS)) s.over = 'vittoria'
  }

  private act(u: Unit, dt: number) {
    const d = UNITS[u.kind]
    u.cd = Math.max(0, u.cd - dt)
    const shooter = u.kind === 'arciere' || u.kind === 'balestriere'
    const range = d.range + (shooter && this.onTower(u) ? TOWER_BONUS : 0)

    let foe: Unit | null = null, best = range
    if (!d.structures)
      for (const o of this.s.units) {
        if (o.hp <= 0 || !this.hostile(u.owner, o.owner)) continue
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

    if (u.owner === RAIDERS) return this.raid(u, dt)
    const aimed = u.goal === null ? undefined : this.occ.get(u.goal)
    const target = aimed && this.hostile(u.owner, aimed.owner) ? aimed : undefined
    // chi tira da lontano colpisce l'edificio ordinato; le macchine ferme scelgono da sole
    if (d.range > 2 && (target || (d.machine && u.goal === null)) && this.bombard(u, range, target)) return
    if (u.goal === null) return
    const cost = this.costFor(u.owner), key = `${u.owner}:${u.goal}`
    let f = this.moveFields.get(key)
    if (!f) this.moveFields.set(key, f = distanceField([u.goal], cost))
    const step = this.stepTo(u, f, cost)
    if (!step) { u.goal = null; return }
    const b = this.occ.get(idx(step[0], step[1]))
    if (b && this.hostile(u.owner, b.owner) && !b.ramp) this.batter(u, b)
    else this.move(u, step, dt)
  }

  /** Colpo ravvicinato a un edificio. */
  private batter(u: Unit, b: Building) {
    if (u.cd > 0) return
    b.hp -= UNITS[u.kind].dmg * UNITS[u.kind].siege
    u.cd = UNITS[u.kind].cooldown
    if (b.hp <= 0) this.remove(b)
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
        if (this.hostile(u.owner, o.owner) && Math.hypot(o.x - target.x, o.y - target.y) <= d.splash) hit(o)
    } else hit(target)
    if (d.range > 2) this.shoot(u, target.x, target.y)
  }

  /** Tiro su un edificio: quello dato, o il nemico più vicino a portata. */
  private bombard(u: Unit, range: number, only?: Building) {
    const d = UNITS[u.kind]
    const centre = (b: Building): [number, number] => {
      const half = (BUILDINGS[b.kind].size - 1) / 2
      return [b.x + half, b.y + half]
    }
    let target: Building | null = null, best = range
    for (const b of only ? [only] : this.s.buildings) {
      if (!this.hostile(u.owner, b.owner)) continue
      const [x, y] = centre(b)
      const dist = Math.hypot(x - u.x, y - u.y)
      if (dist <= best && dist >= (d.minRange ?? 0)) { best = dist; target = b }
    }
    if (!target) return false
    if (u.cd === 0) {
      this.shoot(u, ...centre(target))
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
    if (u.kind === 'mangano' && this.bombard(u, UNITS.mangano.range)) return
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
    this.batter(u, b)
  }

  private move(u: Unit, [tx, ty]: [number, number], dt: number) {
    const dx = tx - u.x, dy = ty - u.y, len = Math.hypot(dx, dy)
    const go = UNITS[u.kind].speed * dt
    if (len <= go) { u.x = tx; u.y = ty }
    else { u.x += dx / len * go; u.y += dy / len * go }
  }
}
