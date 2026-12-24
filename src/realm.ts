import { BUILDINGS, OIL, FIRE, FLAMMABLE, SEASONS, SEASON_TIME, UNITS, MAP, WAVES, DIFFICULTY, Difficulty, LORDS, LordId, MOOD, FEAR, MISSIONS, RESOURCES, PRICES, LOT, Goal, BKind, Cost, Res } from './data'
import { idx, inside } from './path'
import { decode } from './maps'
import { Terrain, Building, Mode, Player, RAIDERS, State, KEEPS, onGrid, corner, enlarge, makeTerrain } from './state'

/** Il regno: edifici, risorse, animo e difese. Le truppe stanno in Game. */
export class Realm {
  readonly terrain: Terrain[]
  occ = new Map<number, Building>()
  protected enemyField: Float64Array | null = null
  s: State

  constructor(state?: State, difficulty: Difficulty = 'normale', mode: Mode = 'solo', opts: { lord?: LordId; desert?: boolean; mission?: number; map?: string } = {}) {
    const vsBot = mode === 'conquista' || mode === 'coop'
    const lord = vsBot ? opts.lord ?? (Object.keys(LORDS) as LordId[]).find(k => LORDS[k].level === difficulty)! : undefined
    if (lord) difficulty = LORDS[lord].level
    const d = DIFFICULTY[difficulty]
    const player = (): Player => ({
      res: { legno: 100 * d.res, pietra: 60 * d.res, pane: 80 * d.res, oro: 60 * d.res,
        ferro: 0, grano: 0, farina: 0, archi: 6, lance: 6, spade: 2 },
      pop: 8, morale: 60, tax: 1,
    })
    this.s = state ?? {
      v: 4, mode, players: KEEPS[mode].map(player), bot: vsBot ? KEEPS[mode].length - 1 : undefined,
      botThink: 0, botAttack: lord ? LORDS[lord].firstAttack : 0, time: 0, lord, desert: opts.desert, mission: opts.mission, map: opts.map,
      stats: KEEPS[mode].map(() => ({ recruited: 0, lost: 0, razed: 0 })),
      buildings: [], units: [], wave: 0, timer: d.firstWave, nextId: 1, over: null, difficulty,
    }
    const old = this.s.v as number
    if (old === 2) enlarge(this.s)
    // salvataggi senza le risorse nuove
    for (const p of this.s.players) for (const r of RESOURCES) p.res[r] ??= 0
    this.s.stats ??= this.s.players.map(() => ({ recruited: 0, lost: 0, razed: 0 }))
    this.terrain = this.s.map ? decode(this.s.map) : makeTerrain(this.s.mode, this.s.desert)
    if (!state) KEEPS[mode].forEach(([x, y], p) => {
      this.add('rocca', x, y, p)
      // il campo di Marte è subito fuori dalla rocca, verso il centro
      this.add('campo', x > MAP / 2 ? x - 7 : x + 5, y - 1, p)
    })
    this.reindex()
    if (old < 4) this.widenTowers()
  }

  /** Le torri dei salvataggi vecchi occupavano una casella: dove non c'è posto diventano muro, con rimborso. */
  protected widenTowers() {
    for (const t of this.s.buildings) {
      if (t.kind !== 'torre') continue
      const fits = [[1, 0], [0, 1], [1, 1]].every(([i, j]) => inside(t.x + i, t.y + j) && !this.blockedTerrain(idx(t.x + i, t.y + j)) &&
        !this.s.buildings.some(o => {
          const n = BUILDINGS[o.kind].size, x = t.x + i - Math.floor(o.x), y = t.y + j - Math.floor(o.y)
          return o !== t && x >= 0 && y >= 0 && x < n && y < n
        }))
      if (fits) continue
      t.kind = 'muro'
      t.hp = Math.min(t.hp, BUILDINGS.muro.hp)
      const res = this.s.players[t.owner].res
      res.pietra += BUILDINGS.torre.cost.pietra! - BUILDINGS.muro.cost.pietra!
      res.legno += BUILDINGS.torre.cost.legno!
    }
    this.s.v = 4
    this.reindex()
  }

  /** Sostituisce lo stato con quello ricevuto dall'host. */
  apply(state: State) {
    this.s = state
    this.reindex()
  }

  team(owner: number) {
    if (owner === RAIDERS) return 9
    if (this.s.mode === 'sfida') return owner
    return owner === this.s.bot ? 1 : 0
  }
  hostile(a: number, b: number) { return this.team(a) !== this.team(b) }

  /** Battuta del signore avversario. */
  say(key: keyof (typeof LORDS)[LordId]['says']) {
    if (!this.s.lord) return
    const lord = LORDS[this.s.lord]
    this.s.say = { n: (this.s.say?.n ?? 0) + 1, text: `${lord.name}: «${lord.says[key]}»` }
  }

  protected reindex() {
    this.occ.clear()
    for (const b of this.s.buildings) {
      const n = BUILDINGS[b.kind].size, [bx, by] = corner(b)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) this.occ.set(idx(bx + x, by + y), b)
    }
    this.enemyField = null
  }

  protected add(kind: BKind, x: number, y: number, owner: number) {
    this.s.buildings.push({ id: this.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true, owner })
    this.reindex()
  }

  canAfford(c: Cost, p = 0) { return Object.entries(c).every(([r, n]) => this.s.players[p].res[r as Res] >= n) }
  protected pay(c: Cost, p: number) { for (const [r, n] of Object.entries(c)) this.s.players[p].res[r as Res] -= n }

  /** Compra o vende un lotto al mercato. */
  trade(res: Res, sell: boolean, p = 0): string | null {
    const price = PRICES[res]
    if (!price) return 'Merce sconosciuta'
    if (!this.owned(p).some(b => b.kind === 'mercato' && b.active)) return 'Serve un mercato aperto'
    const wallet = this.s.players[p].res
    if (sell ? wallet[res] < LOT : wallet.oro < price[0]) return 'Risorse insufficienti'
    wallet[res] += sell ? -LOT : LOT
    wallet.oro += sell ? price[1] : -price[0]
    return null
  }

  /** La meta della partita: quella della missione, o nessuna. */
  get goal(): Goal | undefined { return this.s.mission === undefined ? undefined : MISSIONS[this.s.mission].goal }
  /** Ondate da superare. */
  get waveCount() { return this.goal ? this.goal.waves ?? 0 : WAVES }

  /** Traguardi di raccolta: [nome, attuale, richiesto]. */
  progress(p = 0): [string, number, number][] {
    const g = this.goal, me = this.s.players[p]
    if (!g) return []
    const rows: [string, number, number | undefined][] = [
      ['abitanti', me.pop, g.pop], ['pane', me.res.pane, g.pane], ['oro', me.res.oro, g.oro], ['spade', me.res.spade, g.spade],
    ]
    return rows.filter((r): r is [string, number, number] => r[2] !== undefined)
  }

  /** null se si può costruire, altrimenti il motivo. */
  buildError(kind: BKind, x: number, y: number, p = 0): string | null {
    const d = BUILDINGS[kind]
    if (onGrid(kind) && (x % 1 || y % 1)) return 'Solo su caselle intere'
    // a mezza casella il terreno sotto è quello di una fila in più
    for (let cy = Math.floor(y); cy < Math.ceil(y) + d.size; cy++)
      for (let cx = Math.floor(x); cx < Math.ceil(x) + d.size; cx++) {
        const ground = inside(cx, cy) ? this.terrain[idx(cx, cy)] : null
        if (ground !== 'erba' && ground !== 'oasi') return 'Spazio occupato'
        if (kind === 'orto' && this.s.desert && ground !== 'oasi') return 'Nel deserto gli orti vanno nelle oasi'
        if (kind !== 'campo' && this.s.units.some(u => u.tile === idx(cx, cy) || idx(Math.round(u.x), Math.round(u.y)) === idx(cx, cy)))
          return 'Spazio occupato'
      }
    for (let j = 0; j < d.size; j++)
      for (let i = 0; i < d.size; i++)
        if (this.occ.has(idx(Math.floor(x) + i, Math.floor(y) + j))) return 'Spazio occupato'
    if (this.s.buildings.some(o => {
      const n = BUILDINGS[o.kind].size
      return x < o.x + n && o.x < x + d.size && y < o.y + n && o.y < y + d.size
    })) return 'Spazio occupato'
    if (this.s.buildings.some(b => this.hostile(p, b.owner) &&
      Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) < 6)) return 'Troppo vicino al nemico'
    if (d.near && !this.touches(Math.floor(x), Math.floor(y), d.size, d.near)) return `Serve vicino a: ${d.near}`
    if (!this.canAfford(d.cost, p)) return 'Risorse insufficienti'
    return null
  }

  protected touches(x: number, y: number, size: number, t: Terrain) {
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

  protected remove(b: Building) {
    // chi stava sulle mura cade
    if (b.kind === 'muro' || b.kind === 'torre')
      for (const u of this.s.units)
        if (this.occ.get(u.tile) === b && !this.hostile(u.owner, b.owner)) u.hp -= UNITS[u.kind].hp * 0.3
    if (b.hp <= 0) this.s.stats[b.owner].razed++
    this.s.buildings = this.s.buildings.filter(o => o !== b)
    this.reindex()
    if (b.kind !== 'rocca' || this.s.over) return
    if (this.s.mode === 'solo') { this.s.over = 'sconfitta'; return }
    this.s.over = 'vittoria'
    this.s.winner = this.team(b.owner) === 0 ? 1 : 0
  }

  protected owned(p: number) { return this.s.buildings.filter(b => b.owner === p) }
  housing(p = 0) { return 8 + this.owned(p).filter(b => b.kind === 'casa').length * 6 }
  soldiers(p = 0) { return this.s.units.filter(u => u.owner === p && u.kind !== 'carovana') }
  crewUsed(p = 0) {
    return this.soldiers(p).reduce((n, u) => n + (UNITS[u.kind].crew ?? 1), 0) +
      this.owned(p).filter(b => b.ballista).length * (UNITS.balista.crew ?? 1)
  }

  /** null se la torre alla casella può montare la balista, altrimenti il motivo. */
  armError(x: number, y: number, p = 0): string | null {
    const b = this.occ.get(idx(x, y)), d = UNITS.balista
    if (this.s.over) return 'Partita finita'
    if (!b || b.kind !== 'torre' || b.owner !== p) return 'Serve una tua torre'
    if (b.ballista) return 'Balista già montata'
    if (!this.owned(p).some(o => o.kind === d.from)) return `Costruisci: ${BUILDINGS[d.from!].name}`
    if (this.s.players[p].pop - this.workers(p) - this.crewUsed(p) < (d.crew ?? 1)) return 'Abitanti liberi insufficienti'
    if (!this.canAfford(d.cost, p)) return 'Risorse insufficienti'
    return null
  }

  arm(x: number, y: number, p = 0): string | null {
    const err = this.armError(x, y, p)
    if (err) return err
    this.pay(UNITS.balista.cost, p)
    this.occ.get(idx(x, y))!.ballista = { cd: 0, aim: 0 }
    return null
  }

  lift(x: number, y: number, p = 0): string | null {
    const b = this.occ.get(idx(x, y))
    if (!b || b.kind !== 'ponte' || b.owner !== p) return 'Serve un tuo ponte'
    if (!b.raised && this.s.units.some(u => u.tile === idx(b.x, b.y))) return 'C’è qualcuno sul ponte'
    b.raised = !b.raised
    this.enemyField = null
    return null
  }

  /** Costo per rimettere a nuovo: metà del costo, in proporzione al danno. */
  repairCost(b: Building): Cost {
    const missing = 1 - b.hp / BUILDINGS[b.kind].hp
    const base = b.kind === 'rocca' ? { pietra: 200, legno: 100 } : BUILDINGS[b.kind].cost
    return Object.fromEntries(Object.entries(base).map(([r, n]) => [r, Math.ceil(n * missing / 2)]))
  }

  repairError(x: number, y: number, p = 0): string | null {
    const b = this.occ.get(idx(x, y))
    if (this.s.over) return 'Partita finita'
    if (!b || b.owner !== p) return 'Niente da riparare'
    if (b.hp >= BUILDINGS[b.kind].hp && !b.fire) return 'È integro'
    if (this.s.units.some(u => this.hostile(p, u.owner) && Math.hypot(u.x - b.x, u.y - b.y) < 6)) return 'Nemici troppo vicini'
    if (!this.canAfford(this.repairCost(b), p)) return 'Risorse insufficienti'
    return null
  }

  repair(x: number, y: number, p = 0): string | null {
    const err = this.repairError(x, y, p)
    if (err) return err
    const b = this.occ.get(idx(x, y))!
    this.pay(this.repairCost(b), p)
    b.hp = BUILDINGS[b.kind].hp
    delete b.fire
    return null
  }

  protected ignite(b: Building) {
    if (FLAMMABLE.includes(b.kind) && !b.fire) b.fire = FIRE.time
  }

  /** Le fiamme consumano l'edificio e saltano a quelli di legno accanto. */
  protected blaze(dt: number) {
    for (const b of this.s.buildings.filter(b => b.fire)) {
      b.hp -= FIRE.dps * dt
      if ((b.fire! -= dt) <= 0) delete b.fire
      const n = BUILDINGS[b.kind].size
      for (const o of this.s.buildings) {
        const m = BUILDINGS[o.kind].size
        if (o !== b && !o.fire && b.x - o.x < m + 1 && o.x - b.x < n + 1 && b.y - o.y < m + 1 && o.y - b.y < n + 1 && this.random() < FIRE.spread * dt) this.ignite(o)
      }
      if (b.hp <= 0) this.remove(b)
    }
  }

  /** Il caso, per incendi e carestie: nei test si può sostituire. */
  random = Math.random

  season() { return SEASONS[Math.floor(this.s.time / SEASON_TIME) % 4] }

  /** null se la porta alla casella può ricevere l'olio, altrimenti il motivo. */
  oilError(x: number, y: number, p = 0): string | null {
    const b = this.occ.get(idx(x, y))
    if (this.s.over) return 'Partita finita'
    if (!b || b.kind !== 'porta' || b.owner !== p) return 'Serve una tua porta'
    if (b.oil) return 'Olio già pronto'
    if (!this.canAfford(OIL.cost, p)) return 'Risorse insufficienti'
    return null
  }

  boil(x: number, y: number, p = 0): string | null {
    const err = this.oilError(x, y, p)
    if (err) return err
    this.pay(OIL.cost, p)
    this.occ.get(idx(x, y))!.oil = { left: OIL.uses, cd: 0 }
    return null
  }
  workers(p = 0) { return this.owned(p).reduce((n, b) => n + (b.active ? BUILDINGS[b.kind].workers ?? 0 : 0), 0) }

  protected blockedTerrain(i: number) { return this.terrain[i] === 'acqua' || this.terrain[i] === 'roccia' }

  protected counted(p: number, k: keyof typeof MOOD) {
    return Math.min(MOOD[k].max, this.owned(p).filter(b => b.kind === k && (!BUILDINGS[k].workers || b.active)).length)
  }

  /** Le voci che fanno l'animo, per il rapporto. */
  mood(p = 0): [string, number][] {
    const { res, tax } = this.s.players[p]
    if (res.pane <= 0) return [['Manca il pane', 0]]
    const list: [string, number][] = [['Base', 75], ['Tasse', -tax * 20]]
    for (const k of Object.keys(MOOD) as (keyof typeof MOOD)[])
      if (this.counted(p, k)) list.push([BUILDINGS[k].name, this.counted(p, k) * MOOD[k].each])
    return list
  }

  /** Valore verso cui tende l'animo. */
  moraleTarget(p = 0) { return Math.max(0, Math.min(100, this.mood(p).reduce((n, [, v]) => n + v, 0))) }

  /** Fattore paura: le gogne fanno lavorare di più, i giardini di meno. */
  zeal(p = 0) { return 1 + this.counted(p, 'giardino') * FEAR.giardino + this.counted(p, 'gogna') * FEAR.gogna }

  protected economy(p: number, dt: number) {
    const s = this.s.players[p]
    let free = s.pop - this.crewUsed(p)
    const zeal = this.zeal(p)
    const harvest = this.season()[1] * ((this.s.famine ?? 0) > this.s.time ? .5 : 1)
    for (const b of this.owned(p)) {
      const d = BUILDINGS[b.kind]
      if (!d.workers) continue
      b.active = free >= d.workers && (b.kind !== 'taverna' || s.res.pane > 0)
      if (!b.active) continue
      free -= d.workers
      if (d.produces) {
        // senza materia prima si produce solo quanto ce n'è
        let out = d.rate! * zeal * dt * (b.kind === 'orto' || b.kind === 'fattoria' ? harvest : 1)
        if (d.needs) {
          out = Math.min(out, s.res[d.needs.res] / d.needs.per)
          s.res[d.needs.res] -= out * d.needs.per
        }
        s.res[d.produces] += out
      } else if (b.kind === 'taverna') s.res.pane -= 0.2 * dt
    }
    s.res.pane = Math.max(0, s.res.pane - s.pop * 0.08 * dt)
    s.res.oro = Math.max(0, s.res.oro + (s.pop * s.tax * 0.06 - this.crewUsed(p) * 0.04) * dt)
    const target = this.moraleTarget(p)
    s.morale += Math.sign(target - s.morale) * Math.min(Math.abs(target - s.morale), 2 * dt)
    if (s.morale >= 50 && s.pop < this.housing(p)) s.pop = Math.min(this.housing(p), s.pop + 0.25 * dt)
    else if (s.morale < 30) s.pop = Math.max(this.crewUsed(p), s.pop - 0.2 * dt)
  }

  /** Le fosse di pece si accendono se un nemico ci passa sopra e c'è un tiratore a portata. */
  protected burnPits(dt: number) {
    const pits = this.s.buildings.filter(b => b.kind === 'pece')
    if (!pits.length) return
    const light = (b: Building) => {
      b.burn = 7
      for (const o of pits)
        if (o.burn === undefined && o.owner === b.owner && Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) === 1) light(o)
    }
    for (const b of pits) {
      if (b.burn === undefined) {
        const trodden = this.s.units.some(u => this.hostile(b.owner, u.owner) && u.tile === idx(b.x, b.y))
        if (trodden && this.s.units.some(u => (u.kind === 'arciere' || u.kind === 'balestriere') &&
          !this.hostile(b.owner, u.owner) && Math.hypot(u.x - b.x, u.y - b.y) <= 10)) light(b)
        continue
      }
      for (const u of this.s.units)
        if (this.hostile(b.owner, u.owner) && Math.hypot(u.x - b.x, u.y - b.y) <= 1.2) u.hp -= 14 * dt
      if ((b.burn -= dt) <= 0) this.remove(b)
    }
  }
}
