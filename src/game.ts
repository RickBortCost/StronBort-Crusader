import { tickFolk, Folk } from './folk'
import { BUILDINGS, OIL, FIRE, FLAMMABLE, SEASONS, SEASON_TIME, CARAVAN, RANKS, RANK_BONUS, UNITS, MAP, WAVES, TOWER_BONUS, KEEP_BONUS, DIFFICULTY, Difficulty, WAVE_PLAN, sight, LORDS, LordId, MOOD, FEAR, MISSIONS, RESOURCES, PRICES, LOT, Goal, BKind, UKind, Cost, Res } from './data'
import { distanceField, findPath, nextStep, idx, inside, DIRS } from './path'
import { think } from './bot'
import { decode } from './maps'

export const SHOT_TIME = 0.3
export type Terrain = 'erba' | 'oasi' | 'acqua' | 'bosco' | 'roccia'
export interface Building { id: number; kind: BKind; x: number; y: number; hp: number; active: boolean; ramp?: boolean; /** Balista montata sulla torre: ricarica e direzione. */ ballista?: { cd: number; aim: number }; /** Calderoni d'olio bollente sulla porta. */ oil?: { left: number; cd: number }; /** Ponte alzato. */ raised?: boolean; /** Secondi di incendio rimasti. */ fire?: number; owner: number; /** Secondi di fuoco rimasti (fosse di pece). */ burn?: number }
export interface Unit {
  id: number; kind: UKind; x: number; y: number; hp: number; cd: number; goal: number | null; owner: number
  /** Casella occupata: mai due unità sulla stessa. */
  tile: number
  /** Dove torna quando non ha più nemici in vista. */
  post: number
  /** Da quanto è bloccata. */
  wait: number
  /** Nemici abbattuti: fanno i veterani. */
  kills?: number
  /** Avanza attaccando chi avvista. */
  amove?: boolean
  /** Le due caselle tra cui fa la ronda: prima quella a cui tornare. */
  patrol?: [number, number]
}
export interface Shot { x1: number; y1: number; x2: number; y2: number; t: number; max: number; kind: UKind }

/** solo: assedio a ondate. conquista: contro il computer. coop: in due contro il computer. sfida: uno contro uno. */
export type Stance = 'attacca' | 'pattuglia'
export type Formation = 'blocco' | 'linea' | 'largo'
export type Mode = 'solo' | 'conquista' | 'coop' | 'sfida'
export interface Stats { recruited: number; lost: number; razed: number }
export interface Player { res: Record<Res, number>; pop: number; morale: number; tax: number; /** Dove vanno le reclute; altrimenti al campo di Marte. */ rally?: [number, number] }
/** Proprietario delle unità dei razziatori. */
export const RAIDERS = -1
export interface State {
  /** Versione del formato: la mappa di prima non è compatibile. */
  v: 4
  mode: Mode
  /** Indice del giocatore comandato dal computer. */
  bot?: number
  lord?: LordId
  /** Terreno scelto o disegnato, in forma compatta (vedi maps.ts). */
  map?: string
  /** Indice della missione della campagna. */
  mission?: number
  desert?: boolean
  /** L'ultimo messaggio del signore avversario. */
  say?: { n: number; text: string }
  stats: Stats[]
  botThink: number; botAttack: number; time: number
  players: Player[]
  buildings: Building[]; units: Unit[]
  wave: number; timer: number; nextId: number
  over: 'vittoria' | 'sconfitta' | null
  /** La squadra che ha abbattuto la rocca avversaria. */
  winner?: number
  difficulty?: Difficulty
  folk?: Folk[]
  /** Fine della carestia, e prossima carovana. */
  famine?: number
  caravan?: number
}

export type Command =
  | { k: 'build'; kind: BKind; x: number; y: number }
  | { k: 'arm'; x: number; y: number }
  | { k: 'oil'; x: number; y: number }
  | { k: 'lift'; x: number; y: number }
  | { k: 'repair'; x: number; y: number }
  | { k: 'rally'; x: number; y: number }
  | { k: 'demolish'; x: number; y: number }
  | { k: 'recruit'; kind: UKind }
  | { k: 'order'; ids: number[]; x: number; y: number; stance?: Stance; form?: Formation }
  | { k: 'stop'; ids: number[] }
  | { k: 'tax'; v: number }
  | { k: 'trade'; res: Res; sell: boolean }

/** Angolo delle rocche; l'ultima, in conquista e coop, è del computer. */
export const KEEPS: Record<Mode, [number, number][]> = {
  solo: [[62, 62]], conquista: [[32, 62], [93, 62]], coop: [[32, 46], [32, 78], [93, 62]], sfida: [[32, 62], [93, 62]],
}

/** Questi stanno solo su caselle intere; gli altri edifici anche a mezza casella. */
export const onGrid = (k: BKind) => k === 'fossato' || k === 'ponte' || k === 'muro' || k === 'porta' || k === 'torre' || k === 'pece' || k === 'rocca'
/** Casella d'angolo occupata da un edificio. */
export const corner = (b: { x: number; y: number }): [number, number] => [Math.floor(b.x), Math.floor(b.y)]

/** Edifici a filo di terra: ci si cammina sopra. */
export const rankOf = (u: Unit) => RANKS.filter(n => (u.kills ?? 0) >= n).length

export const isFlat = (k: BKind) => k === 'campo' || k === 'pece'
/** Ci si passa sopra: gli edifici a filo di terra e i ponti abbassati. */
export const isOpen = (b: Building) => isFlat(b.kind) || (b.kind === 'ponte' && !b.raised)

/** I salvataggi della mappa da 96 si spostano al centro di quella nuova. */
function enlarge(s: State) {
  const tile = (i: number) => idx(i % 96 + 16, Math.floor(i / 96) + 16)
  for (const b of s.buildings) { b.x += 16; b.y += 16 }
  for (const u of s.units) {
    u.x += 16; u.y += 16
    u.tile = tile(u.tile); u.post = tile(u.post)
    if (u.goal !== null) u.goal = tile(u.goal)
  }
  ;(s as { v: number }).v = 3
}

export function makeTerrain(mode: Mode = 'solo', desert = false): Terrain[] {
  const t: Terrain[] = Array(MAP * MAP).fill('erba')
  const blob = (cx: number, cy: number, r: number, kind: Terrain) => {
    for (let y = 0; y < MAP; y++)
      for (let x = 0; x < MAP; x++)
        if (Math.hypot(x - cx, y - cy) + ((x * 7 + y * 13) % 3) * 0.5 < r) t[idx(x, y)] = kind
  }
  // boschi, rocce e laghi sparsi: quelli di mezzo e la corona esterna
  for (const [x, y, r] of [[64, 24, 7], [46, 34, 4], [82, 96, 5], [64, 104, 7], [24, 24, 6], [104, 102, 6], [102, 26, 5], [26, 102, 5],
    [20, 7, 5], [64, 6, 6], [110, 9, 5], [6, 66, 5], [122, 60, 5], [18, 120, 5], [62, 122, 6], [112, 118, 5]]) blob(x, y, r, 'bosco')
  for (const [x, y, r] of [[78, 32, 4], [50, 96, 4], [10, 40, 3], [116, 88, 3], [92, 7, 3], [36, 120, 3]]) blob(x, y, r, 'roccia')
  for (const [x, y, r] of [[64, 40, 5], [64, 86, 5], [42, 9, 3], [86, 116, 3]]) blob(x, y, r, 'acqua')
  // legno e pietra di ogni rocca, speculari sui due lati e oltre lo spazio delle mura
  for (const [kx, ky] of KEEPS[mode]) {
    const s = kx > MAP / 2 ? -1 : 1
    blob(kx + 1 - s * 18, ky - 8, 4.5, 'bosco')
    blob(kx + 1 + s * 3, ky + 21, 3.5, 'bosco')
    blob(kx + 1 + s * 6, ky - 19, 3.5, 'roccia')
  }
  if (!desert) return t
  // oasi: il solo terreno dove crescono gli orti
  const oasis = (cx: number, cy: number, r: number) => {
    for (let y = 0; y < MAP; y++)
      for (let x = 0; x < MAP; x++)
        if (t[idx(x, y)] === 'erba' && Math.hypot(x - cx, y - cy) + ((x * 5 + y * 3) % 4) * 0.4 < r) t[idx(x, y)] = 'oasi'
  }
  for (const [kx, ky] of KEEPS[mode]) {
    const s = kx > MAP / 2 ? -1 : 1
    blob(kx + 1 - s * 19, ky + 11, 2.2, 'acqua')
    oasis(kx + 1 - s * 15, ky + 11, 8)
  }
  oasis(64, 46, 9); oasis(64, 80, 9)
  return t
}

export class Game {
  readonly terrain: Terrain[]
  private paths = new Map<number, { goal: number; path: number[]; age: number }>()
  private taken = new Map<number, Unit>()
  /** Percorsi ancora calcolabili in questo passo: senza limite la partita scatta. */
  private budget = 0
  shots: Shot[] = []
  occ = new Map<number, Building>()
  private enemyField: Float64Array | null = null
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
  private widenTowers() {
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

  /** Esegue il comando di un giocatore. Ritorna il motivo del rifiuto, o null. */
  command(p: number, c: Command): string | null {
    // i comandi possono arrivare dalla rete: si controlla tutto
    const tile = (x: unknown, y: unknown) => Number.isInteger(x) && Number.isInteger(y) && inside(x as number, y as number)
    const half = (x: unknown, y: unknown) => Number.isInteger((x as number) * 2) && Number.isInteger((y as number) * 2) && inside(x as number, y as number)
    if (!this.s.players[p] || this.s.over || !c) return 'Comando non valido'
    switch (c.k) {
      case 'build':
        if (!Object.hasOwn(BUILDINGS, c.kind) || c.kind === 'rocca' || !(onGrid(c.kind) ? tile : half)(c.x, c.y)) break
        return this.buildError(c.kind, c.x, c.y, p) ?? (this.build(c.kind, c.x, c.y, p) ? null : 'Impossibile')
      case 'lift':
        if (!tile(c.x, c.y)) break
        return this.lift(c.x, c.y, p)
      case 'repair':
        if (!tile(c.x, c.y)) break
        return this.repair(c.x, c.y, p)
      case 'rally':
        if (!tile(c.x, c.y)) break
        this.s.players[p].rally = [c.x, c.y]
        return null
      case 'oil':
        if (!tile(c.x, c.y)) break
        return this.boil(c.x, c.y, p)
      case 'arm':
        if (!tile(c.x, c.y)) break
        return this.arm(c.x, c.y, p)
      case 'demolish':
        if (!tile(c.x, c.y)) break
        return this.demolish(c.x, c.y, p) ? null : 'Niente da demolire'
      case 'recruit':
        if (!Object.hasOwn(UNITS, c.kind) || UNITS[c.kind].enemy || !UNITS[c.kind].from) break
        return this.recruit(c.kind, p)
      case 'order':
        if (!tile(c.x, c.y) || !Array.isArray(c.ids) || c.ids.length > 500) break
        return this.order(c.ids, c.x, c.y, p, c.stance, c.form) ? null : 'Non raggiungibile'
      case 'stop':
        if (!Array.isArray(c.ids) || c.ids.length > 500) break
        this.stop(c.ids, p)
        return null
      case 'tax':
        if (![0, 1, 2, 3].includes(c.v)) break
        this.s.players[p].tax = c.v
        return null
      case 'trade':
        if (!Object.hasOwn(PRICES, c.res)) break
        return this.trade(c.res, !!c.sell, p)
    }
    return 'Comando non valido'
  }

  private reindex() {
    this.occ.clear()
    for (const b of this.s.buildings) {
      const n = BUILDINGS[b.kind].size, [bx, by] = corner(b)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) this.occ.set(idx(bx + x, by + y), b)
    }
    this.enemyField = null
  }

  private add(kind: BKind, x: number, y: number, owner: number) {
    this.s.buildings.push({ id: this.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true, owner })
    this.reindex()
  }

  canAfford(c: Cost, p = 0) { return Object.entries(c).every(([r, n]) => this.s.players[p].res[r as Res] >= n) }
  private pay(c: Cost, p: number) { for (const [r, n] of Object.entries(c)) this.s.players[p].res[r as Res] -= n }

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

  private owned(p: number) { return this.s.buildings.filter(b => b.owner === p) }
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

  private ignite(b: Building) {
    if (FLAMMABLE.includes(b.kind) && !b.fire) b.fire = FIRE.time
  }

  /** Le fiamme consumano l'edificio e saltano a quelli di legno accanto. */
  private blaze(dt: number) {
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

  /** Stagioni, carestie e carovane. */
  private year(before: number) {
    const s = this.s
    // all'inizio di ogni autunno può arrivare una carestia
    const turn = Math.floor(s.time / SEASON_TIME)
    if (turn !== Math.floor(before / SEASON_TIME) && turn % 4 === 2 && this.random() < .25) s.famine = s.time + 60
    if ((s.caravan ??= s.time + CARAVAN.every) > s.time) return
    s.caravan = s.time + CARAVAN.every
    s.players.forEach((_, p) => {
      const keep = this.owned(p).find(b => b.kind === 'rocca')
      if (p === s.bot || !keep || !this.owned(p).some(b => b.kind === 'mercato')) return
      if (s.units.some(u => u.owner === p && u.kind === 'carovana')) return
      // parte dal bordo più vicino alla rocca
      const edges: [number, number][] = [[1, keep.y], [MAP - 2, keep.y], [keep.x, 1], [keep.x, MAP - 2]]
      edges.sort((a, c) => Math.hypot(a[0] - keep.x, a[1] - keep.y) - Math.hypot(c[0] - keep.x, c[1] - keep.y))
      const free = this.freeNear(edges[0][0], edges[0][1], new Set(s.units.map(u => u.tile)))
      const u = this.spawn('carovana', free % MAP, (free / MAP) | 0, p)
      u.goal = u.post = this.freeNear(keep.x + 1, keep.y + 4, new Set())
    })
  }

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

  /** L'olio si rovescia da solo su chi arriva sotto la porta. */
  private pour(b: Building, dt: number) {
    const oil = b.oil!
    oil.cd = Math.max(0, oil.cd - dt)
    if (b.burn !== undefined && (b.burn -= dt) <= 0) delete b.burn
    if (oil.cd > 0) return
    if (!oil.left) return void delete b.oil
    const under = this.s.units.filter(u => this.hostile(b.owner, u.owner) && Math.hypot(u.x - b.x, u.y - b.y) <= OIL.radius)
    if (!under.length) return
    for (const u of under) u.hp -= OIL.dmg
    oil.left--
    oil.cd = OIL.gap
    b.burn = 1.5
  }

  /** La balista di una torre tira da sola al nemico più vicino. */
  private defend(b: Building, dt: number) {
    const gun = b.ballista!, d = UNITS.balista
    gun.cd = Math.max(0, gun.cd - dt)
    if (gun.cd > 0) return
    const x = b.x + .5, y = b.y + .5
    let foe: Unit | null = null, best = d.range + KEEP_BONUS
    for (const o of this.s.units) {
      const dist = Math.hypot(o.x - x, o.y - y)
      if (o.hp > 0 && dist <= best && this.hostile(b.owner, o.owner)) { best = dist; foe = o }
    }
    if (!foe) return
    const wall = this.wallAt(foe.tile, foe.owner)
    foe.hp -= d.dmg * (wall ? (wall.kind === 'torre' ? 0.35 : 0.5) : 1)
    gun.cd = d.cooldown
    gun.aim = (Math.round(Math.atan2(foe.y - y, foe.x - x) / (Math.PI / 4)) + 8) % 8
    this.shots.push({ x1: x, y1: y, x2: foe.x, y2: foe.y, t: SHOT_TIME, max: SHOT_TIME, kind: 'balista' })
  }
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
    const u = this.spawn(kind, spot % MAP, (spot / MAP) | 0, p)
    this.s.stats[p].recruited++
    // le reclute vanno a schierarsi al campo di Marte
    const field = this.owned(p).find(b => b.kind === 'campo')
    const rally = this.s.players[p].rally
    if (!(rally && this.order([u.id], rally[0], rally[1], p)) && field) this.order([u.id], Math.floor(field.x) + 2, Math.floor(field.y) + 2, p)
    return null
  }

  private freeAround(b: Building): number | null {
    const n = BUILDINGS[b.kind].size, [bx, by] = corner(b)
    const used = new Set(this.s.units.map(u => u.tile))
    for (let r = 1; r < 6; r++)
      for (let j = -r; j < n + r; j++)
        for (let i = -r; i < n + r; i++) {
          const x = bx + i, y = by + j
          if (inside(x, y) && !used.has(idx(x, y)) && this.walkCost(idx(x, y)) === 1) return idx(x, y)
        }
    return null
  }

  spawn(kind: UKind, x: number, y: number, p = 0) {
    const owner = UNITS[kind].enemy ? RAIDERS : p
    const used = new Set(this.s.units.map(u => u.tile))
    let tile = idx(x, y)
    if (used.has(tile)) {
      tile = this.freeNear(x, y, used)
      x = tile % MAP; y = (tile / MAP) | 0
    }
    const u: Unit = { id: this.s.nextId++, kind, x, y, hp: UNITS[kind].hp, cd: 0, goal: null, owner, tile, post: tile, wait: 0 }
    this.s.units.push(u)
    return u
  }

  private blockedTerrain(i: number) { return this.terrain[i] === 'acqua' || this.terrain[i] === 'roccia' }

  /** Casella a terra libera per chiunque: niente edifici tranne porte e campo. */
  private walkCost = (i: number) => {
    if (this.blockedTerrain(i)) return Infinity
    const b = this.occ.get(i)
    return !b || b.kind === 'porta' || isOpen(b) ? 1 : Infinity
  }

  /** Costo per i razziatori: possono sfondare, a caro prezzo. */
  private raidCost = (i: number) => {
    if (this.blockedTerrain(i)) return Infinity
    const b = this.occ.get(i)
    return !b || b.ramp || isOpen(b) ? 1 : 4 + b.hp / 25
  }

  /** Mura o torre amiche. */
  wallAt(i: number, owner: number): Building | null {
    const b = this.occ.get(i)
    return b && (b.kind === 'muro' || b.kind === 'torre') && !this.hostile(owner, b.owner) ? b : null
  }

  private canClimb(kind: UKind) { return !UNITS[kind].machine && !UNITS[kind].mounted }

  /**
   * Costo di un passo per un soldato. Gli edifici nemici si possono abbattere;
   * sulle proprie mura si sale solo se la meta è lassù (o per scendere).
   */
  private stepCost(u: Unit, goal: number) {
    const climb = this.canClimb(u.kind) && (!!this.wallAt(goal, u.owner) || !!this.wallAt(u.tile, u.owner))
    return (from: number, to: number) => {
      if (this.blockedTerrain(to)) return Infinity
      const b = this.occ.get(to)
      if (!b || isOpen(b)) return 1
      if (b.kind === 'fossato' && UNITS[u.kind].digger) return 2
      if (this.hostile(u.owner, b.owner)) return b.ramp ? 1 : 4 + b.hp / 25
      if (b.kind === 'porta') return 1
      return climb && this.wallAt(to, u.owner) ? (this.wallAt(from, u.owner) ? 1.01 : 6) : Infinity
    }
  }

  /**
   * Manda i soldati verso una casella. Ognuno riceve un posto suo attorno alla meta
   * (sulle mura se la meta è un muro), così non si sovrappongono.
   */
  stop(ids: number[], p = 0) {
    const chosen = new Set(ids)
    for (const u of this.s.units) {
      if (u.owner !== p || !chosen.has(u.id)) continue
      u.goal = null; u.post = u.tile
      delete u.amove; delete u.patrol
      this.paths.delete(u.id)
    }
  }

  order(ids: number[], x: number, y: number, p = 0, stance?: Stance, form: Formation = 'blocco') {
    if (!inside(x, y)) return false
    const target = idx(x, y)
    const b = this.occ.get(target)
    if (this.blockedTerrain(target)) return false
    const chosen = new Set(ids)
    const units = this.s.units.filter(u => u.owner === p && chosen.has(u.id))
    if (!units.length) return true
    if (b && !isFlat(b.kind) && this.hostile(p, b.owner)) {
      for (const u of units) { u.goal = target; if (stance) u.amove = true; else delete u.amove; delete u.patrol; this.paths.delete(u.id) }
      return true
    }
    const wall = this.wallAt(target, p)
    if (b && !wall && b.kind !== 'porta' && !isOpen(b)) return false
    const used = new Set(this.s.units.filter(u => u.owner >= 0 && !chosen.has(u.id)).map(u => u.goal ?? u.tile))
    const heavy: number[] = []
    const near = (i: number, o: number) => Math.max(Math.abs(i % MAP - o % MAP), Math.abs(((i / MAP) | 0) - ((o / MAP) | 0))) < 2
    const placed: number[] = []
    // la linea si stende di traverso alla direzione di marcia, mischia davanti
    const cx0 = units.reduce((n, u) => n + u.x, 0) / units.length, cy0 = units.reduce((n, u) => n + u.y, 0) / units.length
    const across = Math.abs(x - cx0) >= Math.abs(y - cy0)
    const ahead = Math.sign(across ? x - cx0 : y - cy0) || 1
    const rank = (ok: (i: number) => boolean) => {
      for (let row = 0; row < 8; row++)
        for (let n = 0; n < 17; n++) {
          const k = n % 2 ? (n + 1) / 2 : -n / 2
          const cx = across ? x - ahead * row : x + k, cy = across ? y + k : y - ahead * row
          if (inside(cx, cy) && ok(idx(cx, cy))) return idx(cx, cy)
        }
      return null
    }
    const slot = (u: Unit): number => {
      const high = wall && this.canClimb(u.kind)
      const ok = (i: number) => !used.has(i) && (high && this.wallAt(i, p) ? true : this.walkCost(i) === 1) &&
        (!UNITS[u.kind].machine || !heavy.some(o => near(i, o))) && (form !== 'largo' || !placed.some(o => near(i, o)))
      if (form === 'linea' && !wall) {
        const i = rank(ok)
        if (i !== null) return i
      }
      // prima tutti i posti sulle mura collegate (le porte fanno da passaggio), poi a terra
      if (high) {
        const line = [target], met = new Set(line)
        for (let n = 0; n < line.length && n < 200; n++) {
          const i = line[n]
          if (this.wallAt(i, p) && !used.has(i)) return i
          for (const [dx, dy] of DIRS.slice(0, 4)) {
            const cx = i % MAP + dx, cy = ((i / MAP) | 0) + dy, j = idx(cx, cy)
            if (!inside(cx, cy) || met.has(j) || !(this.wallAt(j, p) || this.occ.get(j)?.kind === 'porta')) continue
            met.add(j); line.push(j)
          }
        }
      }
      // si allarga a partire dalla meta, senza attraversare ostacoli
      const queue = [target], seen = new Set(queue)
      for (let n = 0; n < queue.length && n < 900; n++) {
        const i = queue[n]
        if (ok(i)) return i
        for (const [dx, dy] of DIRS.slice(0, 4)) {
          const cx = i % MAP + dx, cy = ((i / MAP) | 0) + dy, j = idx(cx, cy)
          if (!inside(cx, cy) || seen.has(j) || (this.walkCost(j) !== 1 && !this.wallAt(j, p))) continue
          seen.add(j); queue.push(j)
        }
      }
      return target
    }
    const far = (u: Unit) => Math.hypot(u.x - x, u.y - y)
    const order = form === 'linea' ? (a: Unit, c: Unit) => UNITS[a.kind].range - UNITS[c.kind].range || far(a) - far(c) : (a: Unit, c: Unit) => far(a) - far(c)
    for (const u of units.sort(order)) {
      const i = slot(u)
      used.add(i)
      placed.push(i)
      if (stance) u.amove = true
      else delete u.amove
      if (stance === 'pattuglia') u.patrol = [u.tile, i]
      else delete u.patrol
      if (UNITS[u.kind].machine) heavy.push(i)
      u.goal = u.post = i
      this.paths.delete(u.id)
    }
    return true
  }

  private spawnWave() {
    const n = ++this.s.wave
    const d = DIFFICULTY[this.s.difficulty ?? 'normale']
    const [kx, ky] = KEEPS.solo[0]
    this.s.stats[RAIDERS] ??= { recruited: 0, lost: 0, razed: 0 }
    const side = n % 4
    const army = WAVE_PLAN.filter(([kind]) => d.foes.includes(kind)).flatMap(([kind, count]) =>
      Array<UKind>(Math.floor(count(kind === 'predone' ? n : n + d.early) * d.enemies * Math.min(1, .4 + n * .15))).fill(kind))
    army.forEach((kind, i) => {
      const a = -13 + (i % 28), edge = 28 + ((i / 28) | 0)
      const [x, y] = [[a, -edge], [edge, a], [a, edge], [-edge, a]][side]
      const free = this.freeNear(kx + 1 + x, ky + 1 + y, new Set(this.s.units.map(u => u.tile)))
      this.spawn(kind, free % MAP, (free / MAP) | 0)
    })
  }

  private freeNear(x: number, y: number, used: Set<number>) {
    for (let r = 0; r < MAP; r++)
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          const cx = x + i, cy = y + j
          if (inside(cx, cy) && !used.has(idx(cx, cy)) && this.walkCost(idx(cx, cy)) === 1) return idx(cx, cy)
        }
    return 0
  }

  private counted(p: number, k: keyof typeof MOOD) {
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

  private economy(p: number, dt: number) {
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
  private burnPits(dt: number) {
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

  tick(dt: number) {
    const s = this.s
    if (s.over) return
    s.time += dt
    this.year(s.time - dt)
    this.blaze(dt)
    s.players.forEach((_, p) => this.economy(p, dt))
    if (s.bot !== undefined) think(this, dt)

    const waves = s.mode === 'solo'
    if (waves && s.wave < this.waveCount) {
      s.timer -= dt
      if (s.timer <= 0) { this.spawnWave(); s.timer = DIFFICULTY[s.difficulty ?? 'normale'].gap }
    }
    for (const sh of this.shots) sh.t -= dt
    this.shots = this.shots.filter(sh => sh.t > 0)

    this.burnPits(dt)
    this.taken = new Map(s.units.map(u => [u.tile, u]))
    this.budget = 3
    for (const b of s.buildings) {
      if (b.ballista) this.defend(b, dt)
      if (b.oil) this.pour(b, dt)
    }
    tickFolk(this, dt)
    for (const u of s.units) if (u.hp > 0) this.act(u, dt)
    for (const u of s.units) if (u.hp <= 0 && s.stats[u.owner]) s.stats[u.owner].lost++
    s.units = s.units.filter(u => u.hp > 0)

    const raided = s.wave >= this.waveCount && !s.units.some(u => u.owner === RAIDERS)
    const gathered = this.progress().every(([, have, need]) => have >= need)
    // le missioni di conquista finiscono solo abbattendo la rocca
    if (waves && !s.over && raided && gathered) s.over = 'vittoria'
  }

  private act(u: Unit, dt: number) {
    const d = UNITS[u.kind]
    u.cd = Math.max(0, u.cd - dt)
    if (u.kind === 'carovana') return this.haul(u, dt)
    const high = this.wallAt(u.tile, u.owner)
    const ranged = d.range > 2
    // chi è in mischia colpisce anche in diagonale
    const range = !ranged ? 1.5 : d.range + (!high || d.machine ? 0 : high.kind === 'torre' ? KEEP_BONUS : TOWER_BONUS)
    const look = sight(d) + (high ? TOWER_BONUS : 0)

    let foe: Unit | null = null, best = range
    let seen: Unit | null = null, seenAt = look
    if (!d.structures)
      for (const o of this.s.units) {
        if (o.hp <= 0 || !this.hostile(u.owner, o.owner)) continue
        const dist = Math.hypot(o.x - u.x, o.y - u.y)
        // da terra, corpo a corpo, non si arriva a chi sta sulle mura
        if (!ranged && !high && this.wallAt(o.tile, o.owner)) continue
        if (dist < seenAt) { seenAt = dist; seen = o }
        if (dist <= best && dist >= (d.minRange ?? 0) && (ranged || high || !this.wallBetween(u, o))) { best = dist; foe = o }
      }
    if (foe) {
      // prima finisce il passo: non resta a cavallo di due caselle
      this.settle(u, dt)
      if (u.cd === 0) {
        this.strike(u, foe)
        u.cd = d.cooldown
      }
      return
    }
    if (this.settle(u, dt)) return

    if (u.owner === RAIDERS) return this.raid(u, dt)
    const aimed = u.goal === null ? undefined : this.occ.get(u.goal)
    const target = aimed && !isFlat(aimed.kind) && this.hostile(u.owner, aimed.owner) ? aimed : undefined
    // chi tira da lontano colpisce l'edificio ordinato; le macchine ferme scelgono da sole
    if (ranged && (target || (d.machine && u.goal === null)) && this.bombard(u, range, target)) return
    if (u.goal === null && u.patrol) {
      u.goal = u.post = u.patrol[0]
      u.patrol.reverse()
    }
    if (u.goal !== null) {
      if (u.amove && seen && !d.machine && !high) return this.travel(u, seen.tile, dt, true)
      return this.travel(u, u.goal, dt)
    }
    // fermo: va incontro a chi avvista, ma senza allontanarsi troppo dal suo posto
    const home = Math.hypot(u.post % MAP - u.x, ((u.post / MAP) | 0) - u.y)
    if (seen && !d.machine && !high && home < look * 1.5) return this.travel(u, seen.tile, dt, true)
    if (u.post !== u.tile) this.travel(u, u.post, dt)
  }

  /** La carovana va al mercato e lascia l'oro; il nemico può fermarla. */
  private haul(u: Unit, dt: number) {
    if (this.settle(u, dt)) return
    if (u.goal !== null) return this.travel(u, u.goal, dt)
    this.s.players[u.owner].res.oro += CARAVAN.gold
    this.s.units = this.s.units.filter(o => o !== u)
  }

  /** Completa il passo verso la casella occupata. Vero se si sta ancora muovendo. */
  private settle(u: Unit, dt: number) {
    const tx = u.tile % MAP, ty = (u.tile / MAP) | 0
    const dx = tx - u.x, dy = ty - u.y, len = Math.hypot(dx, dy)
    if (len < 1e-6) return false
    // salire e scendere dalle mura è lento
    const from = idx(Math.round(u.x), Math.round(u.y))
    const climbing = !!this.wallAt(u.tile, u.owner) !== !!this.wallAt(from, u.owner)
    const go = UNITS[u.kind].speed * dt * (climbing ? 0.5 : 1)
    if (len <= go) { u.x = tx; u.y = ty }
    else { u.x += dx / len * go; u.y += dy / len * go }
    return true
  }

  /** Occupa la casella successiva, se è libera. */
  private claim(u: Unit, i: number) {
    if (this.taken.has(i)) return false
    this.taken.delete(u.tile)
    this.taken.set(i, u)
    u.tile = i
    u.wait = 0
    return true
  }

  /** Due che si sbarrano la strada si scambiano il posto. */
  private swap(u: Unit, i: number) {
    const o = this.taken.get(i)
    if (!o || this.hostile(u.owner, o.owner) || o.x !== i % MAP || o.y !== ((i / MAP) | 0)) return
    const mine = u.tile
    this.taken.set(mine, o); this.taken.set(i, u)
    if (o.post === o.tile) o.post = mine
    o.tile = mine; u.tile = i; u.wait = 0
    this.paths.delete(o.id)
  }

  private travel(u: Unit, goal: number, dt: number, chasing = false) {
    const stop = () => { if (!chasing) { u.goal = null; u.post = u.tile } this.paths.delete(u.id) }
    if (u.tile === goal) return stop()
    let route = this.paths.get(u.id)
    if (route) route.age += dt
    const cost = this.stepCost(u, goal)
    // un muro appena costruito taglia il percorso
    if (route?.path.length && cost(u.tile, route.path[0]) === Infinity) route.path = []
    if (!route || (route.goal !== goal && route.age > 0.5) || !route.path.length) {
      if (this.budget <= 0) return
      this.budget--
      this.paths.set(u.id, route = { goal, path: findPath(u.tile, goal, cost), age: 0 })
      // meta irraggiungibile: ci si ferma il più vicino possibile
      if (!route.path.length) return stop()
    }
    const next = route.path[0]
    const b = this.occ.get(next)
    if (b && !isOpen(b) && this.hostile(u.owner, b.owner) && !b.ramp && !(b.kind === 'fossato' && UNITS[u.kind].digger)) return this.batter(u, b)
    if (this.claim(u, next)) { route.path.shift(); this.settle(u, dt); return }
    u.wait += dt
    const other = this.taken.get(next)!
    // il posto d'arrivo è preso da chi non si muoverà
    if (next === goal && other.goal === null && !chasing) return stop()
    // sulle mura non si passa oltre un compagno fermo: lui prende il posto più lontano, io il suo
    if (!chasing && u.wait > 0.3 && other.goal === null && other.owner === u.owner && this.wallAt(next, u.owner) && this.wallAt(goal, u.owner)) {
      other.goal = other.post = goal
      u.goal = u.post = next
      u.wait = 0
      this.paths.delete(u.id); this.paths.delete(other.id)
    } else if (u.wait > 1.2) { this.swap(u, next); this.paths.delete(u.id) }
    else if (u.wait > 0.3 && route.age > 0.5 && this.budget > 0) {
      this.budget--
      // gira attorno a chi ingombra
      const around = (from: number, to: number) => cost(from, to) + (to !== goal && this.taken.has(to) ? 6 : 0)
      this.paths.set(u.id, { goal, path: findPath(u.tile, goal, around), age: 0 })
    }
  }

  /** Colpo ravvicinato a un edificio. */
  private batter(u: Unit, b: Building) {
    // la scala appoggiata resta: il muro diventa un passaggio
    if (u.kind === 'scalatore') {
      if (b.kind === 'muro') { b.ramp = true; u.hp = 0; this.enemyField = null }
      return
    }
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
    const high = !!this.wallAt(u.tile, u.owner)
    const hit = (o: Unit) => {
      const t = UNITS[o.kind]
      // le mura riparano; dall'alto, in mischia, si colpisce a metà
      const wall = this.wallAt(o.tile, o.owner)
      const cover = wall && !high ? (wall.kind === 'torre' ? 0.35 : 0.5) : d.range < 2 && high && !wall ? 0.5 : 1
      const alive = o.hp > 0
      o.hp -= d.dmg * (1 + RANK_BONUS * rankOf(u)) * cover * (d.pierce ? 1 : 1 - (t.armor ?? 0)) * (t.mounted ? d.antiCavalry ?? 1 : 1)
      if (alive && o.hp <= 0) {
        const before = rankOf(u)
        u.kills = (u.kills ?? 0) + 1
        if (rankOf(u) > before) u.hp = Math.min(d.hp, u.hp + d.hp / 2)
      }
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
      if (!this.hostile(u.owner, b.owner) || isFlat(b.kind) || ((b.kind === 'fossato' || b.kind === 'ponte') && !only)) continue
      const [x, y] = centre(b)
      const dist = Math.hypot(x - u.x, y - u.y)
      if (dist <= best && dist >= (d.minRange ?? 0)) { best = dist; target = b }
    }
    if (!target) return false
    if (u.cd === 0) {
      this.shoot(u, ...centre(target))
      target.hp -= d.dmg * d.siege
      if ((u.kind === 'catapulta' || u.kind === 'trabucco' || u.kind === 'mangano') && this.random() < FIRE.ignite) this.ignite(target)
      u.cd = d.cooldown
      if (target.hp <= 0) this.remove(target)
    }
    return true
  }

  private wallBetween(a: Unit, b: Unit) {
    const k = this.occ.get(idx(Math.round((a.x + b.x) / 2), Math.round((a.y + b.y) / 2)))
    return k?.kind === 'muro' || k?.kind === 'porta'
  }

  private raid(u: Unit, dt: number) {
    if (u.kind === 'mangano' && this.bombard(u, UNITS.mangano.range)) return
    if (!this.enemyField) {
      const keep = [...this.occ].filter(([, b]) => b.kind === 'rocca').map(([i]) => i)
      this.enemyField = distanceField(keep, this.raidCost)
    }
    const x = u.tile % MAP, y = (u.tile / MAP) | 0
    const free = (i: number) => this.taken.has(i)
    const step = nextStep(this.enemyField, x, y, this.raidCost, free) ?? nextStep(this.enemyField, x, y, this.raidCost)
    if (!step) return
    const i = idx(step[0], step[1])
    const b = this.occ.get(i)
    if (!b || b.ramp || isOpen(b) || (b.kind === 'fossato' && UNITS[u.kind].digger)) {
      if (this.claim(u, i)) this.settle(u, dt)
      else if ((u.wait += dt) > 1.5) this.swap(u, i)
      return
    }
    // la torre d'assedio si accosta al muro e diventa un passaggio
    if (u.kind === 'torreassedio' && b.kind === 'muro') {
      b.ramp = true
      u.hp = 0
      this.enemyField = null
      return
    }
    this.batter(u, b)
  }
}
