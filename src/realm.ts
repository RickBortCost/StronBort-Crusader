import { boroughCount, boroughHomes } from './borghi'
import { drawn, FAME, fameOf, renown } from './fame'
import { BASE, boon, capped, ration, ruleOf, saving, temperOf, toil } from './bylaws'
import { crewWounded } from './ospedale'
import { rocks } from './briganti'
import { ROADS, FAIR, BOROUGH, BOROUGHS, SQUAD, BELL, TILES, HELP, RUIN, FLEET, People, PEOPLES, GIFT, THAW, WORKS, PRESSED, STONY, WEARY, DITCH, BUILDINGS, OIL, FIRE, FLAMMABLE, SEASONS, SEASON_TIME, UNITS, MAP, setMap, WAVES, Aim, DIFFICULTY, Difficulty, LORDS, LordId, MOOD, FEAR, JAIL, RUBBLE, SIEGE, UNDO, EASE, TREASURE, MISSIONS, TALE, RESOURCES, PRICES, LOT, Goal, BKind, UKind, Cost, Res, PORT, WHEEL, GRADES, LOCKS } from './data'
import { basins } from './fiumi'
import { quaySite } from './porti'
import type { Game } from './game'
import { DIRS, idx, inside, stony } from './path'
import { decode } from './maps'
import { BOASTS, Mood } from './boasts'
import { chooseSites } from './world'
import { digs, lode } from './rese'
import { decodePlan } from './plan'
import { SKILL, SkillId, skilled } from './skills'
import { Sky, reliefOf, skyOf, windOf } from './climate'
import type { QuickState } from './quick'
import { castle } from './castle'
import { dryDitches } from './moat'
import { FOREVER, soaked } from './acque'
import { fullHp, Rules, Terrain, Building, Bot, KEEPS, Mode, Player, RAIDERS, State, layout, keepsOf, onGrid, corner, enlarge, isFlat, isOpen, makeTerrain } from './state'

export interface Options {
  lord?: LordId; lords?: LordId[]
  /** Giocatori umani (di norma due in cooperativa e sfida). */
  humans?: number
  /** Popolo di chi gioca da solo. */
  people?: People
  desert?: boolean; mission?: number; map?: string; training?: boolean
  /** Obiettivi secondari già raggiunti nella campagna. */
  treasure?: number
  /** La fama portata dalla missione prima. */
  fame?: number
  rules?: Rules
  /** Pianta per il castello del primo signore. */
  fort?: string
  /** Dalla mappa delle province. */
  army?: { kind: UKind; kills: number }[]; gold?: number; province?: string; waves?: number; skills?: SkillId[]
  /** Cielo fisso; castelli avversari già in piedi. */
  sky?: 'notte' | 'inverno'; walled?: boolean; ports?: boolean
  quick?: QuickState; week?: number; seed?: number
  /** Forza, attesa e mura dei signori, missione per missione. */
  force?: number[]; wait?: number[]; open?: boolean
  /** Quanto si viene incontro a chi ha già perso qui: da 0 a 3. */
  ease?: number
  aim?: Aim
  /** Lato della mappa: 128 se non detto. */
  size?: number
  /** Il giocatore parte dentro il castello di quel signore. */
  stronghold?: LordId
  /** Missione dall'altra parte, e dopo quanti secondi si è resistito. */
  other?: number; stand?: number
}

export interface Stair { head: number; foot: number; /** Verso il muro. */ dx: number; dy: number; /** Porta a una torre. */ tower: boolean }

/** Il regno: edifici, risorse, animo e difese. Le truppe stanno in Game. */
export class Realm {
  readonly terrain: Terrain[]
  occ = new Map<number, Building>()
  protected enemyField: Float64Array | null = null
  /** Caselle ingombre di macerie: ci si passa piano. */
  debris = new Set<number>()
  /** Caselle coi muri neri di un incendio: ci si scavalca a fatica. */
  charred = new Set<number>()
  /** Caselle dei luoghi contesi: non ci si passa e non ci si costruisce. */
  landmarks = new Set<number>()
  /** Le scale agibili: la casella in cima, sulle mura, e quella ai piedi. */
  stairs = new Map<number, Stair>()
  /** Ai piedi di una scala: di chi è. */
  private feet = new Map<number, number>()
  /** Per ogni regno accerchiato, dove si arriva ancora dalla rocca. */
  reach: (Uint8Array | null)[] = []
  s: State
  /** Il cielo di questo momento, e colline e fango se le regole li prevedono. */
  sky: Sky = { dark: 0, rain: 0, ice: false }
  get relief(): Uint8Array | null { return this.s.rules?.tactics ? reliefOf(this.terrain) : null }
  temper(bot: Bot) { return LORDS[bot.lord].temper }

  constructor(state?: State, difficulty: Difficulty = 'normale', mode: Mode = 'solo', opts: Options = {}) {
    setMap(state ? state.size : opts.size)
    const vsBot = mode === 'conquista' || mode === 'coop'
    const lords = !vsBot ? [] : opts.lords?.length ? opts.lords
      : [opts.lord ?? (Object.keys(LORDS) as LordId[]).find(k => LORDS[k].level === difficulty) ?? 'fango']
    const easy = difficulty === 'facilissimo'
    if (lords.length && !easy) difficulty = LORDS[lords[0]].level
    const mild = opts.ease ?? 0, d = DIFFICULTY[difficulty], rich = d.res * (1 + mild * HELP.rich) * (1 + (opts.treasure ?? 0) * TREASURE) * (opts.training ? 3 : 1)
    const humans = opts.humans ?? (mode === 'coop' || mode === 'sfida' ? 2 : 1)
    const keeps = layout(mode, humans + lords.length), usual = keeps === KEEPS[mode]
    const player = (): Player => ({
      res: { legno: 100 * rich, pietra: 60 * rich, pane: 80 * rich, oro: 60 * rich,
        ferro: 0, grano: 0, farina: 0, archi: 6, lance: 6, spade: 2 },
      pop: 8, morale: 60, tax: 1,
    })
    this.s = state ?? {
      v: 5, mode, players: keeps.map(player), humans, size: opts.size, keeps: usual && !opts.size ? undefined : keeps, training: opts.training,
      bots: lords.length ? lords.map((lord, i) => ({ p: humans + i, lord, think: i * .35,
        attack: opts.training ? 1e9 : LORDS[lord].firstAttack * (easy ? EASE.wait : 1) + i * 90 + (opts.wait?.[i] ?? 0) + mild * HELP.wait, force: mild ? (opts.force?.[i] ?? 1) * (1 - mild * HELP.force) : opts.force?.[i], open: opts.open })) : undefined,
      springs: opts.rules?.tactics || undefined, time: 0, lord: lords[0], desert: opts.desert, mission: opts.mission, tale: opts.mission === undefined ? undefined : TALE, map: opts.map, sky: opts.sky,
      stats: keeps.map(() => ({ recruited: 0, lost: 0, razed: 0 })),
      buildings: [], units: [], wave: 0, timer: d.firstWave * (1 + mild * HELP.rich), nextId: 1, over: null, difficulty,
      ease: opts.ease || undefined, rules: opts.rules, aim: opts.aim, province: opts.province, waves: opts.waves, other: opts.other, stand: opts.stand, quick: opts.quick && structuredClone(opts.quick), week: opts.week, seed: opts.seed,
      // chi arriva tardi non si lascia trascinare da una lega
      league: opts.wait ? Math.max(...opts.wait) + 420 : undefined,
      arrivals: opts.army?.length ? opts.army : undefined, fort: lords.length ? opts.fort : undefined,
    }
    if (!state && opts.people && Object.hasOwn(PEOPLES, opts.people)) this.s.players[0].people = opts.people
    if (!state && opts.fame) this.s.players[0].fame = opts.fame
    if (!state && opts.gold) this.s.players[0].res.oro += opts.gold
    if (!state && opts.skills?.length) {
      const me = this.s.players[0]
      me.skills = [...opts.skills]
      if (me.skills.includes('capomastro')) { me.res.legno += SKILL.stock; me.res.pietra += SKILL.stock }
    }
    // partite di una campagna precedente: continuano come partite libere, gli obiettivi non sono più quelli
    if (this.s.mission !== undefined && this.s.tale !== TALE) this.s.mission = undefined
    const old = this.s.v as number
    if (old === 2) enlarge(this.s)
    // salvataggi senza le risorse nuove
    for (const p of this.s.players) for (const r of RESOURCES) p.res[r] ??= 0
    this.s.stats ??= this.s.players.map(() => ({ recruited: 0, lost: 0, razed: 0 }))
    // salvataggi di quando il computer era uno solo
    const past = this.s as State & { bot?: number; botThink?: number; botAttack?: number }
    if (past.bot !== undefined && !past.bots) {
      past.bots = [{ p: past.bot, lord: past.lord!, think: past.botThink ?? 0, attack: past.botAttack ?? 0, said: 'start' }]
      past.humans = past.bot
    }
    delete past.bot; delete past.botThink; delete past.botAttack
    this.terrain = this.s.map ? decode(this.s.map) : makeTerrain(this.s.keeps ?? this.s.mode, this.s.desert)
    if (!state) keepsOf(this.s).forEach(([x, y], p) => {
      this.add('rocca', x, y, p)
      // il campo di Marte è subito fuori dalla rocca, verso il centro
      this.add('campo', x > MAP / 2 ? x - 7 : x + 5, y - 1, p)
    })
    if (!state && opts.rules?.world) this.s.sites = chooseSites(this.terrain, keepsOf(this.s)).map(w => ({ ...w, owner: -2, by: -2, grip: 0 }))
    if (!state && this.s.fort) this.fortify(humans)
    if (!state && opts.walled) for (const b of this.s.bots ?? []) {
      this.reindex()
      const keep = this.s.buildings.find(k => k.kind === 'rocca' && k.owner === b.p)!
      for (const w of castle(b.lord, keep)) if (!this.buildError(w.kind, w.x, w.y, b.p)?.startsWith('Spazio')) this.add(w.kind, w.x, w.y, b.p)
    }
    if (!state && opts.ports) for (const keep of this.s.buildings.filter(b => b.kind === 'rocca')) {
      this.reindex()
      const at = quaySite(this as unknown as Game, keep, keep.owner)
      if (!at) continue
      this.add('porto', at[0], at[1], keep.owner)
      if (this.isBot(keep.owner)) this.s.buildings[this.s.buildings.length - 1].chain = FLEET.chain
    }
    // nella lezione sugli assedi il Barone ha poco pane
    if (!state && opts.training && opts.rules?.war) this.s.players[1].res.pane = 30
    if (!state && opts.stronghold) {
      const keep = this.s.buildings.find(b => b.kind === 'rocca')!
      this.reindex()
      for (const w of castle(opts.stronghold, keep)) if (!this.buildError(w.kind, w.x, w.y, 0)?.startsWith('Spazio')) this.add(w.kind, w.x, w.y, 0)
    }
    this.reindex()
    if (old < 4) this.widenTowers()
    // castelli già in piedi e partite di prima delle scale: chi è sulle mura deve poter scendere
    if (!state || old < 5) this.s.players.forEach((_, p) => { while (this.addStair(p, true)); })
    this.s.v = 5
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
    this.reindex()
  }

  /** Il castello di una pianta condivisa, già in piedi. */
  private fortify(p: number) {
    const [x, y] = keepsOf(this.s)[p], me = this.s.players[p].res
    for (const i of decodePlan(this.s.fort, { x, y }) ?? []) {
      const n = BUILDINGS[i.kind].size, bx = Math.floor(i.x), by = Math.floor(i.y)
      let ok = true
      for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
        const t = idx(bx + k, by + j)
        if (!inside(bx + k, by + j) || this.occ.has(t) || this.blockedTerrain(t) || this.terrain[t] === 'bosco') ok = false
      }
      if (ok) this.add(i.kind, i.x, i.y, p)
    }
    for (const r of ['legno', 'pietra', 'pane', 'oro', 'archi', 'lance'] as const) me[r] *= 3
    this.s.players[p].pop = 8 + this.owned(p).filter(b => b.kind === 'casa').length * 6
  }

  /** Sostituisce lo stato con quello ricevuto dall'host. */
  apply(state: State) {
    this.s = state
    this.sky = skyOf(state)
    this.reindex()
  }

  team(owner: number) {
    if (owner === RAIDERS) return 9
    const side = this.s.sides?.[owner]
    if (side) return side.team
    if (this.s.mode === 'sfida') return owner
    return this.isBot(owner) ? 1 : 0
  }
  isBot(owner: number) { return !!this.s.bots && owner >= this.s.humans! }
  /** Di squadre diverse, anche se in tregua. */
  foes(a: number, b: number) { return this.team(a) !== this.team(b) }
  hostile(a: number, b: number) {
    return this.foes(a, b) && !(this.s.pacts?.length && this.s.pacts.some(t => (t.a === a && t.b === b) || (t.a === b && t.b === a)))
  }
  training() { return !!this.s.training }

  /** Battuta del signore avversario. */
  say(bot: Bot, key: Mood) {
    if (key === 'start' || key === 'attack' || key === 'threatened' || key === 'winning' || key === 'losing') bot.said = key
    const all = BOASTS[bot.lord][key], n = (this.s.say?.n ?? 0) + bot.p * 5 + Math.floor(this.s.time / 7)
    // una battuta non ancora incisa si tace, ma l'occasione è passata
    if (!all.length) { bot.told = { ...bot.told, [key]: 0 }; return }
    // la stessa battuta non torna due volte di fila
    let i = n % all.length
    if (all.length > 1 && bot.told?.[key] === i) i = (i + 1) % all.length
    bot.told = { ...bot.told, [key]: i }
    this.speak(bot, all[i])
    if (key === 'attack') this.s.say!.horn = true
  }

  /** Una frase del signore fuori copione. */
  speak(bot: Bot, text: string) {
    this.s.say = { n: (this.s.say?.n ?? 0) + 1, text: `${LORDS[bot.lord].name}: «${text}»`, lord: bot.lord }
  }

  reindex() {
    // il ponte di pietra si attraversa: gli altri luoghi ingombrano
    this.landmarks = new Set(this.s.sites?.filter(w => w.kind !== 'passo').flatMap(w => [idx(w.x, w.y), idx(w.x + 1, w.y), idx(w.x, w.y + 1), idx(w.x + 1, w.y + 1)]))
    for (const i of rocks(this.s.dens)) this.landmarks.add(i)
    this.debris = new Set(this.s.rubble?.map(r => r.i))
    this.charred = new Set(this.s.ruins?.flatMap(r => Array.from({ length: r.n * r.n }, (_, k) => idx(Math.floor(r.x) + k % r.n, Math.floor(r.y) + ((k / r.n) | 0)))))
    this.occ.clear()
    for (const b of this.s.buildings) {
      const n = BUILDINGS[b.kind].size, [bx, by] = corner(b)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) this.occ.set(idx(bx + x, by + y), b)
    }
    this.stairs.clear(); this.feet.clear()
    for (const b of this.s.buildings) {
      const way = b.kind === 'scala' && this.stairWay(b.x, b.y, b.owner)
      if (way) { this.stairs.set(idx(b.x, b.y), way); this.feet.set(way.foot, b.owner) }
    }
    this.enemyField = null
    this.waters()
  }

  /** Mura o torre amiche. */
  wallAt(i: number, owner: number): Building | null {
    const b = this.occ.get(i)
    return b && (b.kind === 'muro' || b.kind === 'torre') && !this.foes(owner, b.owner) ? b : null
  }

  /** Come starebbe una scala in quella casella: appoggiata a un muro (o a una torre), coi piedi liberi dall'altra parte. */
  stairWay(x: number, y: number, p: number): Stair | null {
    let best: Stair | null = null
    for (const [dx, dy] of DIRS.slice(0, 4)) {
      if (!inside(x + dx, y + dy) || !inside(x - dx, y - dy)) continue
      const head = idx(x + dx, y + dy), foot = idx(x - dx, y - dy), wall = this.wallAt(head, p), below = this.occ.get(foot)
      if (!wall || this.blockedTerrain(foot) || (below && !isOpen(below) && !(below.kind === 'porta' && !this.foes(p, below.owner)))) continue
      if (!best || (best.tower && wall.kind === 'muro')) best = { head, foot, dx, dy, tower: wall.kind === 'torre' }
    }
    return best
  }

  /** Le caselle di mura e torri che si raggiungono in quota da lì; le porte fanno da passaggio. */
  heights(i: number, p: number): Set<number> {
    const line = [i], met = new Set(line)
    for (let n = 0; n < line.length; n++) for (const [dx, dy] of DIRS.slice(0, 4)) {
      const x = line[n] % MAP + dx, y = ((line[n] / MAP) | 0) + dy, j = idx(x, y)
      if (!inside(x, y) || met.has(j)) continue
      if (this.wallAt(j, p)) { met.add(j); line.push(j) }
      else if (this.occ.get(j)?.kind === 'porta' && !this.foes(p, this.occ.get(j)!.owner)) {
        const k = idx(x + dx, y + dy)
        if (inside(x + dx, y + dy) && !met.has(k) && this.wallAt(k, p)) { met.add(k); line.push(k) }
      }
    }
    return met
  }
  /** Una scala porta su quelle mura? */
  climbable(top: Set<number>, p: number) {
    for (const [i, w] of this.stairs) if (top.has(w.head) && !this.foes(p, this.occ.get(i)!.owner)) return true
    return false
  }

  /** Il posto migliore per una scala su quelle mura: dal lato della rocca, e lontano dalle altre. */
  stairSpot(p: number, top: Iterable<number>, near?: { x: number; y: number }): [number, number] | null {
    const keep = this.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
    const others = [...this.stairs.keys()].map(i => [i % MAP, (i / MAP) | 0])
    let best: [number, number] | null = null, most = -Infinity
    for (const w of top) {
      const wx = w % MAP, wy = (w / MAP) | 0
      for (const [dx, dy] of DIRS.slice(0, 4)) {
        const x = wx + dx, y = wy + dy
        if (!inside(x, y) || this.occ.has(idx(x, y))) continue
        const err = this.buildError('scala', x, y, p)
        if (err && err !== 'Risorse insufficienti') continue
        const way = this.stairWay(x, y, p)!
        const home = keep ? Math.hypot(x - keep.x - 1, y - keep.y - 1) : 0, wall = keep ? Math.hypot(way.head % MAP - keep.x - 1, ((way.head / MAP) | 0) - keep.y - 1) : 0
        const score = (home < wall ? 40 : 0) + (near ? -4 * Math.hypot(x - near.x, y - near.y) : Math.min(24, ...others.map(([a, b]) => Math.hypot(a - x, b - y))) - home * .1) + (this.occ.get(way.head)!.kind === 'muro' ? 2 : 0)
        if (score > most) { most = score; best = [x, y] }
      }
    }
    return best
  }

  /** Una scala per il muro toccato, nel punto più comodo lì vicino. */
  stairTo(x: number, y: number, p: number): string | null {
    const b = this.occ.get(idx(x, y))
    if (!b || b.owner !== p || !this.wallAt(idx(x, y), p)) return 'Serve un tuo muro'
    if (!this.canAfford(BUILDINGS.scala.cost, p)) return 'Risorse insufficienti'
    const spot = this.stairSpot(p, this.heights(idx(x, y), p), { x, y })
    if (!spot) return 'Nessun posto per una scala'
    return this.raiseBy(this.s.time, 'scala', spot[0], spot[1], p) ? null : 'Impossibile'
  }

  /** Mette una scala dove le mura ne hanno bisogno: una ogni trenta caselle. Vero se l'ha messa. */
  addStair(p: number, free = false): boolean {
    const met = new Set<number>()
    for (const b of this.owned(p)) {
      const at = idx(b.x, b.y)
      if ((b.kind !== 'muro' && b.kind !== 'torre') || met.has(at)) continue
      const top = this.heights(at, p)
      for (const i of top) met.add(i)
      if (top.size < 3) continue
      let have = 0
      for (const w of this.stairs.values()) if (top.has(w.head)) have++
      if (have >= Math.ceil(top.size / 30)) continue
      // ai piedi delle torri, dove sta la guardia; la prima è quella più lontana dalle scale che ci sono già
      const far = (t: Building) => Math.min(99, ...[...this.stairs.keys()].map(i => Math.hypot(i % MAP - t.x, ((i / MAP) | 0) - t.y)))
      const tower = this.owned(p).filter(t => t.kind === 'torre' && top.has(idx(t.x, t.y))).sort((a, b) => far(b) - far(a))[0]
      const spot = this.stairSpot(p, top, tower)
      if (!spot) continue
      if (free) { this.add('scala', spot[0], spot[1], p); return true }
      if (this.build('scala', spot[0], spot[1], p)) return true
    }
    return false
  }

  protected add(kind: BKind, x: number, y: number, owner: number) {
    const n = BUILDINGS[kind].size
    if (this.s.rubble) this.s.rubble = this.s.rubble.filter(r => r.i % MAP < Math.floor(x) || r.i % MAP >= x + n || Math.floor(r.i / MAP) < Math.floor(y) || Math.floor(r.i / MAP) >= y + n)
    if (this.s.ruins) { this.s.ruins = this.s.ruins.filter(r => x >= r.x + r.n || r.x >= x + n || y >= r.y + r.n || r.y >= y + n); if (!this.s.ruins.length) delete this.s.ruins }
    this.s.buildings.push({ id: this.s.nextId++, kind, x, y, hp: BUILDINGS[kind].hp, active: true, owner })
    this.reindex()
  }

  canAfford(c: Cost, p = 0) { return Object.entries(c).every(([r, n]) => this.s.players[p].res[r as Res] >= n) }
  /** Quanto costa lì: sulle fondamenta di un proprio edificio bruciato si spende la metà. */
  costAt(kind: BKind, x: number, y: number, p = 0): Cost {
    const cost = BUILDINGS[kind].cost
    return this.s.ruins?.some(r => r.kind === kind && r.owner === p && r.x === x && r.y === y) ? Object.fromEntries(Object.entries(cost).map(([r, n]) => [r, Math.ceil(n * RUIN.save)])) : cost
  }
  spend(c: Cost, p: number) { this.pay(c, p) }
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
  get waveCount() { return this.goal ? this.goal.waves ?? 0 : this.s.waves ?? WAVES }

  /** Traguardi di raccolta: [nome, attuale, richiesto]. */
  progress(p = 0): [string, number, number][] {
    const g = this.goal, me = this.s.players[p]
    if (!g) return []
    const rows: [string, number, number | undefined][] = [
      ['abitanti', me.pop, g.pop], ['pane', me.res.pane, g.pane], ['oro', me.res.oro, g.oro], ['spade', me.res.spade, g.spade],
      ['macchine catturate', this.s.stats[p].seized ?? 0, g.catture], ['prigionieri', this.s.stats[p].jailed ?? 0, g.prigionieri],
    ]
    return rows.filter((r): r is [string, number, number] => r[2] !== undefined)
  }

  /** L'obiettivo secondario della missione è (ancora) rispettato? */
  bonusMet(p = 0) {
    const b = this.s.mission === undefined ? undefined : MISSIONS[this.s.mission].bonus
    if (!b) return false
    const st = this.s.stats[p], me = this.s.players[p]
    return this.s.time <= (b.time ?? Infinity) && st.lost <= (b.lost ?? Infinity) && st.razed <= (b.razed ?? Infinity) &&
      (st.seized ?? 0) >= (b.catture ?? 0) && (st.jailed ?? 0) >= (b.prigionieri ?? 0) && (st.mines ?? 0) >= (b.mine ?? 0) && me.res.oro >= (b.oro ?? 0) && me.pop >= (b.pop ?? 0)
  }

  /** Pezzi di muro propri che una porta o una torre prenderebbe il posto di. */
  swapped(kind: BKind, x: number, y: number, p: number): Building[] {
    if (kind !== 'porta' && kind !== 'torre' && kind !== 'chiusa') return []
    const n = BUILDINGS[kind].size, out: Building[] = []
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const b = inside(x + i, y + j) ? this.occ.get(idx(x + i, y + j)) : undefined
      if (b?.kind === (kind === 'chiusa' ? 'fossato' : 'muro') && b.owner === p && !b.ramp && !b.full) out.push(b)
    }
    return out
  }

  /** Costruzione con ripensamento: per qualche secondo si può annullare. */
  raiseBy(gesture: number, kind: BKind, x: number, y: number, p: number) {
    const me = this.s.players[p], walls = this.swapped(kind, x, y, p).map(w => ({ kind: w.kind === 'muro' ? undefined : w.kind, id: w.id, x: w.x, y: w.y, hp: w.hp, up: w.up }))
    const before = { ...me.res }
    if (!this.build(kind, x, y, p)) return false
    const cost: Cost = {}
    for (const r of Object.keys(BUILDINGS[kind].cost) as Res[]) cost[r] = before[r] - me.res[r]
    // il gesto scade tutto insieme
    for (const r of me.recent ?? []) if (r.g === gesture) r.until = this.s.time + UNDO
    me.recent = [...(me.recent ?? []), { id: this.s.buildings[this.s.buildings.length - 1].id, g: gesture, until: this.s.time + UNDO, cost, walls: walls.length ? walls : undefined }].slice(-200)
    return true
  }
  /** Quel che un "annulla" toglierebbe adesso. */
  undoable(p: number) {
    const list = (this.s.players[p].recent ?? []).filter(r => r.until > this.s.time && this.s.buildings.some(b => b.id === r.id))
    const last = list[list.length - 1]
    return last ? list.filter(r => r.g === last.g) : []
  }
  undo(p: number): string | null {
    const me = this.s.players[p], list = this.undoable(p)
    if (!list.length) return 'Niente da annullare'
    for (const r of list) {
      const b = this.s.buildings.find(b => b.id === r.id)!
      if (b.hp < fullHp(b) || b.up || b.ballista || b.oil || b.rocks) continue
      this.s.buildings = this.s.buildings.filter(o => o !== b)
      for (const [k, n] of Object.entries(r.cost)) me.res[k as Res] += n
      for (const w of r.walls ?? []) { this.add(w.kind ?? 'muro', w.x, w.y, p); Object.assign(this.s.buildings[this.s.buildings.length - 1], { id: w.id, hp: w.hp, up: w.up }) }
    }
    me.recent = me.recent!.filter(r => !list.includes(r) && r.until > this.s.time)
    if (!me.recent.length) delete me.recent
    this.reindex()
    return null
  }

  /** Con la regola dei gradi: questo edificio non si può ancora alzare. Il computer segue il suo ordine e non ne ha bisogno. */
  locked(kind: BKind, p = 0) { return !!this.s.rules?.ages && !this.isBot(p) && (LOCKS[kind] ?? 0) > (this.s.players[p]?.grade ?? 0) }
  /** null se si può costruire, altrimenti il motivo. */
  buildError(kind: BKind, x: number, y: number, p = 0): string | null {
    const d = BUILDINGS[kind], swap = this.swapped(kind, x, y, p)
    const own = (b?: Building) => !!b && swap.includes(b)
    if (this.locked(kind, p)) return `Serve il grado di ${GRADES[LOCKS[kind]!]}`
    if (onGrid(kind) && (x % 1 || y % 1)) return 'Solo su caselle intere'
    // a mezza casella il terreno sotto è quello di una fila in più
    for (let cy = Math.floor(y); cy < Math.ceil(y) + d.size; cy++)
      for (let cx = Math.floor(x); cx < Math.ceil(x) + d.size; cx++) {
        const ground = inside(cx, cy) ? this.terrain[idx(cx, cy)] : null
        if ((ground !== 'erba' && ground !== 'oasi') || this.landmarks.has(idx(cx, cy))) return 'Spazio occupato'
        if (kind === 'orto' && this.s.desert && ground !== 'oasi') return 'Nel deserto gli orti vanno nelle oasi'
        if (kind !== 'campo' && !own(this.occ.get(idx(cx, cy))) && this.s.units.some(u => u.tile === idx(cx, cy) || idx(Math.round(u.x), Math.round(u.y)) === idx(cx, cy)))
          return 'Spazio occupato'
      }
    for (let j = 0; j < d.size; j++)
      for (let i = 0; i < d.size; i++)
        if (this.occ.has(idx(Math.floor(x) + i, Math.floor(y) + j)) && !own(this.occ.get(idx(Math.floor(x) + i, Math.floor(y) + j)))) return 'Spazio occupato'
    if (this.s.buildings.some(o => {
      const n = BUILDINGS[o.kind].size
      return !own(o) && x < o.x + n && o.x < x + d.size && y < o.y + n && o.y < y + d.size
    })) return 'Spazio occupato'
    if (this.s.buildings.some(b => this.foes(p, b.owner) &&
      Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) < 6)) return 'Troppo vicino al nemico'
    if (d.near && !this.touches(Math.floor(x), Math.floor(y), d.size, d.near)) return `Serve vicino a: ${d.near}`
    if ((kind === 'porto' || kind === 'cantiere' || kind === 'faro') && !this.basin(x, y)) return 'Serve un’acqua più grande: un fiume, un lago o il mare'
    if (kind === 'casello') {
      if (this.s.buildings.some(b => b.kind === 'rocca' && Math.hypot(b.x - x, b.y - y) < ROADS.away)) return `Va sulla strada, ad almeno ${ROADS.away} caselle dalle rocche`
      if (this.s.buildings.some(b => b.kind === 'casello' && Math.hypot(b.x - x, b.y - y) < ROADS.apart)) return 'C’è già un casello qui vicino'
    }
    if (kind === 'chiusa' && !swap.length) return 'Va messa su un tratto di fossato'
    if (kind === 'scala' && !this.stairWay(x, y, p)) return 'Serve accanto a un muro, con posto ai piedi'
    if (!isFlat(kind) && kind !== 'ponte') for (let j = 0; j < d.size; j++) for (let i = 0; i < d.size; i++) {
      const whose = this.feet.get(idx(Math.floor(x) + i, Math.floor(y) + j))
      if (whose !== undefined && !this.foes(whose, p)) return 'Ai piedi di una scala'
    }
    if (STONY.includes(kind) && this.pressed(x, y, p)) return 'Nemici troppo vicini'
    if (!this.canAfford(this.costAt(kind, x, y, p), p)) return 'Risorse insufficienti'
    return null
  }

  protected touches(x: number, y: number, size: number, t: Terrain) {
    for (let j = -2; j < size + 2; j++)
      for (let i = -2; i < size + 2; i++)
        if (inside(x + i, y + j) && (this.terrain[idx(x + i, y + j)] === t || (t === 'roccia' && stony(this.terrain[idx(x + i, y + j)])))) return true
    return false
  }

  /** Lo specchio d'acqua navigabile accanto a un edificio 2×2, o 0. */
  basin(x: number, y: number, reach = 2) {
    const { of, size } = basins(this.terrain)
    let best = 0
    for (let j = -reach; j < 2 + reach; j++) for (let i = -reach; i < 2 + reach; i++) { const a = Math.floor(x) + i, b = Math.floor(y) + j, n = inside(a, b) ? of[idx(a, b)] : 0; if (n && size[n] >= PORT.least && size[n] > size[best]) best = n }
    return best
  }
  /** Il mulino che gira con l'acqua: d'inverno perenne la ruota è ferma nel ghiaccio. */
  wheel(b: Building) { return b.kind === 'mulino' && this.s.sky !== 'inverno' && this.basin(b.x, b.y, 1) > 0 }
  /** Quanto rende la pesca, da 0 a 1: conta la grandezza dell'acqua, e il ghiaccio. */
  catch(b: Building) { return Math.min(1, .4 + .6 * basins(this.terrain).size[this.basin(b.x, b.y)] / PORT.full) * (this.s.sky === 'inverno' || this.sky.ice ? PORT.ice : 1) }
  /** Chi riscuote il pedaggio su quella casella di ponte. */
  toll(i: number) {
    if (this.terrain[i] !== 'arcata') return -2
    const x = i % MAP, y = (i / MAP) | 0
    return this.s.sites?.find(w => w.kind === 'passo' && Math.abs(w.x - x) < 5 && Math.abs(w.y - y) < 5)?.owner ?? -2
  }

  build(kind: BKind, x: number, y: number, p = 0) {
    if (this.s.over || kind === 'rocca' || this.buildError(kind, x, y, p)) return false
    this.pay(this.costAt(kind, x, y, p), p)
    const old = this.swapped(kind, x, y, p)
    if (old.length) {
      // le pietre del muro si riusano; chi c'era sopra resta dov'è
      for (const w of old) for (const [r, n] of Object.entries(BUILDINGS[w.kind].cost)) this.s.players[p].res[r as Res] += n * w.hp / fullHp(w)
      this.s.buildings = this.s.buildings.filter(b => !old.includes(b))
    }
    this.add(kind, x, y, p)
    if (this.s.rules?.tactics) {
      const b = this.s.buildings[this.s.buildings.length - 1]
      if (kind === 'fossato') { b.dig = 0; if (this.dry.size) this.waters() }
      if (kind === 'ponte') b.auto = true
    }
    return true
  }

  demolish(x: number, y: number, p = 0) {
    const b = this.occ.get(idx(x, y))
    if (!b || b.kind === 'rocca' || b.owner !== p) return false
    this.remove(b)
    return true
  }

  remove(b: Building) {
    // chi stava sulle mura cade
    if (b.kind === 'muro' || b.kind === 'torre')
      for (const u of this.s.units)
        if (this.occ.get(u.tile) === b && !this.foes(u.owner, b.owner)) u.hp -= UNITS[u.kind].hp * 0.3
    if (b.hp <= 0) this.s.stats[b.owner].razed++
    if (b.hp <= 0 && (b.kind === 'muro' || b.kind === 'porta' || b.kind === 'torre')) this.crumble(b)
    if (b.hp <= 0 && b.fire) this.scorch(b)
    this.s.buildings = this.s.buildings.filter(o => o !== b)
    // tolta la chiusa resta il fossato; se l'ha abbattuta il nemico, l'argine è rotto
    if (b.kind === 'chiusa') { this.add('fossato', b.x, b.y, b.owner); if (b.hp <= 0) this.s.buildings[this.s.buildings.length - 1].leak = FOREVER }
    this.reindex()
    if (b.kind !== 'rocca' || this.s.over) return
    if (this.s.mode === 'solo') { this.s.over = 'sconfitta'; return }
    // chi perde la rocca esce; vince la squadra che resta sola
    this.s.players[b.owner].out = true
    const left = new Set(this.s.buildings.filter(o => o.kind === 'rocca').map(o => this.team(o.owner)))
    if (left.size <= 1) { this.s.over = 'vittoria'; this.s.winner = [...left][0]; return }
    // caduti tutti i giocatori, i signori che restano hanno vinto anche se si fanno guerra
    if (this.s.bots?.length && this.s.players.every((o, p) => o.out || this.isBot(p))) { this.s.over = 'vittoria'; this.s.winner = [...left][0]; return }
    for (const u of this.s.units) if (u.owner === b.owner) u.hp = 0
    this.s.buildings = this.s.buildings.filter(o => o.owner !== b.owner)
    this.reindex()
  }

  /** Il muro crolla: ferisce chi è a ridosso e lascia una breccia ingombra di macerie. */
  private crumble(b: Building) {
    const n = BUILDINGS[b.kind].size
    this.s.rubble ??= []
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) this.s.rubble.push({ i: idx(b.x + x, b.y + y), t: this.s.time + RUBBLE.time })
    const c = (n - 1) / 2
    for (const u of this.s.units) if (Math.hypot(u.x - b.x - c, u.y - b.y - c) <= c + 1) u.hp -= RUBBLE.dmg
  }

  /** Abitanti senza lavoro né armi. */
  hands(p = 0) { return this.s.players[p].pop - this.workers(p) - this.crewUsed(p) }
  jailRoom(p = 0) { return this.owned(p).filter(b => b.kind === 'prigione').length * JAIL.room }

  /** Prigionieri: riscatto in oro, oppure accolti tra gli abitanti. */
  freePrisoners(how: 'riscatto' | 'accogli', p = 0): string | null {
    const me = this.s.players[p], n = me.prisoners ?? 0
    if (!n) return 'Nessun prigioniero'
    if (how === 'riscatto') { me.res.oro += n * JAIL.ransom; me.prisoners = 0; return null }
    const take = Math.min(n, Math.floor(this.housing(p) - me.pop), Math.floor(me.res.pane / JAIL.bread))
    if (take < 1) return me.res.pane < JAIL.bread ? 'Serve pane' : 'Mancano case'
    me.pop += take
    renown(this, p, 'accolti')
    me.prisoners = n - take
    me.res.pane -= take * JAIL.bread
    return null
  }

  owned(p: number) { return this.s.buildings.filter(b => b.owner === p) }
  housing(p = 0) { return 8 + this.owned(p).filter(b => b.kind === 'casa').length * 6 }
  soldiers(p = 0) { return this.s.units.filter(u => u.owner === p && u.kind !== 'carovana') }
  crewUsed(p = 0) {
    return this.soldiers(p).concat(this.s.boats?.flatMap(b => b.owner === p ? b.men ?? [] : []) ?? []).reduce((n, u) => n + (u.hired ? 0 : UNITS[u.kind].crew ?? 1), 0) +
      this.owned(p).filter(b => b.ballista).length * (UNITS.balista.crew ?? 1) +
      this.owned(p).filter(b => b.kind === 'pozzo' && b.up).length * SQUAD.crew + crewWounded(this, p)
  }

  /** null se la torre alla casella può montare la balista, altrimenti il motivo. */
  armError(x: number, y: number, p = 0): string | null {
    const b = this.occ.get(idx(x, y)), d = UNITS.balista
    if (this.s.over) return 'Partita finita'
    if (!b || b.kind !== 'torre' || b.owner !== p) return 'Serve una tua torre'
    if (b.ballista) return 'Balista già montata'
    if (!this.owned(p).some(o => o.kind === d.from)) return `Costruisci: ${BUILDINGS[d.from!].name}`
    if (this.hands(p) < (d.crew ?? 1)) return 'Abitanti liberi insufficienti'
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

  lift(x: number, y: number, p = 0, auto?: boolean, all = false): string | null {
    const first = this.occ.get(idx(x, y))
    if (all && first?.kind === 'ponte' && first.owner === p) {
      const raised = auto === undefined ? !first.raised : undefined
      let err: string | null = null
      for (const b of this.s.buildings) if (b.kind === 'ponte' && b.owner === p && (raised === undefined || !!b.raised !== raised)) err = this.lift(b.x, b.y, p, auto) ?? err
      return err
    }
    if (auto !== undefined) {
      if (first?.kind !== 'ponte' || first.owner !== p) return 'Serve un tuo ponte'
      if (auto) first.auto = true; else delete first.auto
      delete first.hold
      return null
    }
    const b = this.occ.get(idx(x, y))
    if (!b || b.kind !== 'ponte' || b.owner !== p) return 'Serve un tuo ponte'
    if (!b.raised && this.s.units.some(u => u.tile === idx(b.x, b.y))) return 'C’è qualcuno sul ponte'
    b.raised = !b.raised
    delete b.auto   // mosso a mano, resta come lo si è messo
    this.enemyField = null
    return null
  }

  /** Fin dove si ripara: a guerra logora una rocca ferita non torna più come nuova, e chi l'ha battuta non ricomincia da capo. */
  mendable(b: Building) { return fullHp(b) * (b.kind === 'rocca' ? 1 - WEARY.keep * this.worn() : 1) }

  /** Costo per rimettere a nuovo: metà del costo, in proporzione al danno. */
  repairCost(b: Building): Cost {
    const missing = Math.max(0, this.mendable(b) - b.hp) / fullHp(b)
    const base = b.kind === 'rocca' ? { pietra: 200, legno: 100 } : BUILDINGS[b.kind].cost
    const cheap = (skilled(this.s.players[b.owner], 'capomastro') ? SKILL.repair : 1) * (this.s.players[b.owner]?.doctrine === 'fortezza' ? .7 : 1)
    return Object.fromEntries(Object.entries(base).map(([r, n]) => [r, Math.ceil(n * missing / 2 * cheap)]))
  }

  /** Nemici sotto le mura: non si mura e non si ripara sotto i loro occhi. */
  pressed(x: number, y: number, p: number) {
    return !!this.s.rules?.tactics && this.s.units.some(u => u.hp > 0 && this.hostile(p, u.owner) && u.kind !== 'sabotatore' && u.kind !== 'esploratore' && Math.abs(u.x - x) < PRESSED && Math.abs(u.y - y) < PRESSED)
  }
  /** Da 0 a 1: quanto la guerra ha logorato mura e difensori. */
  worn() { return (1 - this.weary()) / (1 - WEARY.floor) }
  /** Da 1 a `WEARY.floor`: più la guerra dura, meno gente torna a riempire i vuoti. */
  weary() {
    return this.s.rules?.tactics && this.s.rules.war && this.s.mode === 'conquista' ? Math.max(WEARY.floor, 1 - Math.max(0, this.s.time - WEARY.from) / WEARY.fade) : 1
  }
  repairError(x: number, y: number, p = 0): string | null {
    const b = this.occ.get(idx(x, y))
    if (this.s.over) return 'Partita finita'
    if (!b || b.owner !== p) return 'Niente da riparare'
    if (b.hp >= fullHp(b) && !b.fire) return 'È integro'
    if (b.hp >= this.mendable(b) && !b.fire) return 'La guerra l’ha logorata: più di così non regge'
    if (this.s.units.some(u => this.hostile(p, u.owner) && Math.hypot(u.x - b.x, u.y - b.y) < (this.sky.dark > .4 ? 3 : 6))) return 'Nemici troppo vicini'
    if (!b.fire && this.pressed(x, y, p)) return 'Nemici troppo vicini'
    if (!b.fire && this.s.units.some(u => UNITS[u.kind].machine && UNITS[u.kind].range > 2 && this.hostile(p, u.owner) && Math.hypot(u.x - b.x, u.y - b.y) < UNITS[u.kind].range + 1)) return 'Sotto il tiro delle macchine nemiche'
    if (!this.canAfford(this.repairCost(b), p)) return 'Risorse insufficienti'
    return null
  }

  repair(x: number, y: number, p = 0): string | null {
    const err = this.repairError(x, y, p)
    if (err) return err
    const b = this.occ.get(idx(x, y))!
    this.pay(this.repairCost(b), p)
    b.hp = Math.max(b.hp, this.mendable(b))
    delete b.fire
    return null
  }

  /** Il giro di mura a cui appartiene un pezzo: muri, porte e torri che si toccano, dal più vicino. */
  circuit(b: Building): Building[] {
    // i tetti: tutte le case del regno, dalla più vicina
    if (b.kind === 'casa' || b.kind === 'pozzo' || b.kind === 'porto') return this.owned(b.owner).filter(o => o.kind === b.kind).sort((o, w) => Math.hypot(o.x - b.x, o.y - b.y) - Math.hypot(w.x - b.x, w.y - b.y))
    const out = [b], met = new Set(out)
    for (let n = 0; n < out.length; n++) {
      const w = out[n], size = BUILDINGS[w.kind].size
      for (let j = -1; j <= size; j++) for (let i = -1; i <= size; i++) {
        const o = inside(w.x + i, w.y + j) ? this.occ.get(idx(w.x + i, w.y + j)) : undefined
        // le rive non c'entrano con le mura; il canale prosegue sotto i ponti
        if (o && !met.has(o) && o.owner === b.owner && (b.kind === 'fossato' ? o.kind === 'fossato' || o.kind === 'ponte' : WORKS[o.kind] && o.kind !== 'fossato' && o.kind !== 'casa' && o.kind !== 'pozzo' && o.kind !== 'porto')) { met.add(o); out.push(o) }
      }
    }
    return out
  }

  /** Che cosa si può aggiungere a un pezzo, o a tutto il giro cominciando dai pezzi rimasti indietro. */
  worksFor(b: Building, all = false): { name: string; list: Building[]; cost: Cost } | null {
    if (!WORKS[b.kind]) return null
    const ring = (all ? this.circuit(b) : [b]).filter(w => WORKS[w.kind] && w.dig === undefined)
    if (!ring.length) return null
    const level = Math.min(...ring.map(w => w.up ?? 0))
    const list = ring.filter(w => (w.up ?? 0) === level), next = WORKS[b.kind]![level]
    if (!next) return null
    const cost: Cost = {}
    for (const w of list) for (const [r, n] of Object.entries(WORKS[w.kind]![level].cost) as [Res, number][]) cost[r] = (cost[r] ?? 0) + n
    return { name: next.name, list, cost }
  }

  improveError(x: number, y: number, p = 0, all = false): string | null {
    const b = this.occ.get(idx(x, y))
    if (this.s.over) return 'Partita finita'
    if (!b || b.owner !== p || !WORKS[b.kind]) return 'Serve un tuo muro, una porta, una torre, un fossato, una casa, un pozzo o un porto'
    const works = this.worksFor(b, all)
    if (!works) return b.dig !== undefined ? 'Prima va finito lo scavo' : 'Già al massimo'
    // con tutto il giro si arriva fin dove bastano le scorte
    if (!works.list.some(w => this.canAfford(WORKS[w.kind]![w.up ?? 0].cost, p) && !this.pressed(w.x, w.y, p)))
      return works.list.every(w => this.pressed(w.x, w.y, p)) ? 'Nemici troppo vicini' : 'Risorse insufficienti'
    return null
  }

  improve(x: number, y: number, p = 0, all = false): string | null {
    const err = this.improveError(x, y, p, all)
    if (err) return err
    for (const w of this.worksFor(this.occ.get(idx(x, y))!, all)!.list) {
      const { cost } = WORKS[w.kind]![w.up ?? 0]
      if (!this.canAfford(cost, p) || this.pressed(w.x, w.y, p)) continue
      this.pay(cost, p)
      // il danno resta quello che era
      const before = fullHp(w)
      w.up = (w.up ?? 0) + 1
      w.hp += fullHp(w) - before
      if (w.kind === 'porto' && w.up === 2) w.ballista = { cd: 0, aim: 0 }
    }
    this.enemyField = null
    return null
  }

  /** Un ostacolo è comparso o sparito: chi attacca rifà i conti. */
  /** Le strade dei razziatori vanno ricontate. */
  stale() { this.enemyField = null }
  rethink() { this.enemyField = null; this.waters() }
  /** Le caselle di fossato rimaste senz'acqua. */
  dry = new Set<number>()
  protected waters() { this.dry = this.s.springs ? dryDitches(this.s.buildings, this.occ, this.terrain, this.s.time) : new Set(); this.flooded = soaked(this.s.floods, this.s.time) }
  /** Campi allagati: 1 sott'acqua, 2 fango. */
  flooded = new Map<number, 1 | 2>()
  /** Chiusi nel recinto di un barbacane. */
  pinned = new Set<number>()

  /** Il canale a cui appartiene una casella di fossato, senza quelle su cui c'è qualcuno. */
  private canalOf(b: Building) {
    const out = [b], met = new Set(out)
    for (let n = 0; n < out.length; n++) for (const [dx, dy] of DIRS.slice(0, 4)) {
      const o = inside(out[n].x + dx, out[n].y + dy) ? this.occ.get(idx(out[n].x + dx, out[n].y + dy)) : undefined
      if (o && !met.has(o) && o.owner === b.owner && (o.kind === 'fossato' || o.kind === 'ponte' || o.kind === 'chiusa')) { met.add(o); out.push(o) }
    }
    const busy = new Set(this.s.units.map(u => u.tile))
    return out.filter(o => o.kind === 'fossato' && o.dig === undefined && !this.dry.has(idx(o.x, o.y)) && !busy.has(idx(o.x, o.y)) && (o.thaw ?? 0) <= this.s.time)
  }
  thawing(b: Building): Cost { return { legno: this.canalOf(b).length * THAW.cost } }
  thawError(x: number, y: number, p = 0): string | null {
    const b = this.occ.get(idx(x, y))
    if (this.s.over) return 'Partita finita'
    if (!b || b.kind !== 'fossato' || b.owner !== p) return 'Serve un tuo fossato'
    if (!this.sky.ice) return 'Non è gelato'
    if (this.dry.has(idx(x, y))) return 'È asciutto'
    if (!this.canalOf(b).length) return 'Già rotto'
    if (this.pressed(x, y, p)) return 'Nemici troppo vicini'
    if (!this.canAfford(this.thawing(b), p)) return 'Risorse insufficienti'
    return null
  }
  /** Rompe il ghiaccio di tutto il canale: per un po' torna a fermare il nemico. */
  thaw(x: number, y: number, p = 0): string | null {
    const err = this.thawError(x, y, p)
    if (err) return err
    const b = this.occ.get(idx(x, y))!
    this.pay(this.thawing(b), p)
    for (const o of this.canalOf(b)) o.thaw = this.s.time + THAW.time
    this.enemyField = null
    return null
  }

  ignite(b: Building) {
    // sotto la pioggia non prende
    if (!FLAMMABLE.includes(b.kind) || b.fire || this.sky.rain >= .4) return
    // sulle tegole le scintille si spengono, quasi sempre
    if (b.kind === 'casa' && b.up && this.random() < TILES.safe) return
    b.fire = FIRE.time
  }

  /** Le fiamme consumano l'edificio; le scintille saltano ai vicini, lontano solo sottovento. */
  protected blaze(dt: number) {
    const burning = this.s.buildings.filter(b => b.fire)
    if (!burning.length) return
    const wind = windOf(this.s.time), dry = 1 - this.sky.rain * .7
    for (const b of burning) {
      b.hp -= FIRE.dps * dry * dt
      const left = b.fire! - dt * (1 + this.sky.rain * 3) * (this.s.buildings.some(w => w.kind === 'pozzo' && w.owner === b.owner && Math.hypot(w.x - b.x, w.y - b.y) < DITCH.douse) ? 1.4 : 1)
      if (left > 0 || b.hp <= 0) b.fire = Math.max(.01, left); else delete b.fire
      const n = BUILDINGS[b.kind].size
      for (const o of this.s.buildings) {
        if (o === b || o.fire || !FLAMMABLE.includes(o.kind)) continue
        const m = BUILDINGS[o.kind].size, gap = Math.max(b.x - o.x - m, o.x - b.x - n, b.y - o.y - m, o.y - b.y - n)
        if (gap >= FIRE.reach) continue
        // sottovento le scintille volano, controvento quasi no
        const dx = o.x + m / 2 - b.x - n / 2, dy = o.y + m / 2 - b.y - n / 2, along = (dx * wind.x + dy * wind.y) / (Math.hypot(dx, dy) || 1) * wind.force
        const luck = gap < 1 ? 1 + along * .6 : Math.max(0, along) * (1 - gap / FIRE.reach)
        if (luck > 0 && this.random() < FIRE.spread * luck * dt) this.ignite(o)
      }
      if (b.hp <= 0) this.remove(b)
    }
  }
  /** Bruciato fino in fondo: restano i muri neri. */
  private scorch(b: Building) {
    const n = BUILDINGS[b.kind].size
    if (n !== 2 || b.kind === 'tenda' || b.kind === 'orto') return
    this.s.ruins = [...(this.s.ruins ?? []), { kind: b.kind, x: b.x, y: b.y, n, owner: b.owner, t: this.s.time }].slice(-RUIN.most)
    const me = this.s.players[b.owner]
    if (me && !this.isBot(b.owner)) me.note = { n: (me.note?.n ?? 0) + 1, text: `${BUILDINGS[b.kind].name}: resta un rudere. Ricostruire lì costa la metà` }
  }

  /** Il caso, per incendi e carestie: nei test si può sostituire. */
  random = () => {
    if (this.s?.seed === undefined) return Math.random()
    // mulberry32: lo stato del caso viaggia con la partita
    let t = this.s.seed = (this.s.seed + 0x6D2B79F5) | 0
    t = Math.imul(t ^ t >>> 15, t | 1)
    t ^= t + Math.imul(t ^ t >>> 7, t | 61)
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }

  season(): readonly [string, number] {
    // un inverno che non finisce: ci si è attrezzati, e i campi rendono qualcosa di più
    return this.s.sky === 'inverno' ? ['Inverno', .8] : SEASONS[Math.floor(this.s.time / SEASON_TIME) % 4]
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
  workers(p = 0) { return this.owned(p).reduce((n, b) => n + (b.active ? BUILDINGS[b.kind].workers ?? 0 : 0), 0) }

  /** `foot`: d'inverno perenne i laghi reggono chi cammina, ma non ci si costruisce. */
  blockedTerrain(i: number, foot = false) { return (this.terrain[i] === 'acqua' && !(foot && this.s.sky === 'inverno')) || stony(this.terrain[i]) || this.landmarks.has(i) }
  /** Granai che contano: al massimo due. */
  granaries(p: number) { return Math.min(2, this.owned(p).filter(b => b.kind === 'granaio').length) }

  protected counted(p: number, k: keyof typeof MOOD) {
    return Math.min(MOOD[k].max, this.owned(p).filter(b => b.kind === k && (!BUILDINGS[k].workers || b.active)).length)
  }

  /** Le voci che fanno l'animo, per il rapporto. */
  mood(p = 0): [string, number][] {
    const { res, tax, siege, moods } = this.s.players[p]
    if (res.pane <= 0) return [['Manca il pane', 0]]
    const list: [string, number][] = [['Base', 75], ['Tasse', -tax * 20]]
    for (const k of Object.keys(MOOD) as (keyof typeof MOOD)[])
      if (this.counted(p, k)) list.push([BUILDINGS[k].name, this.counted(p, k) * MOOD[k].each])
    if (siege !== undefined) list.push(['Assedio', SIEGE.mood + this.granaries(p) * SIEGE.granary])
    if (this.s.players[p].bell !== undefined) list.push(['Campana a martello', BELL.mood])
    for (const m of moods ?? []) list.push([m.name, m.v])
    const bells = boroughCount(this, p, 'cappella')
    if (bells) list.push([BOROUGHS.cappella.name, bells * BOROUGH.mood])
    list.push(...temperOf(this, p))
    const known = Math.round(fameOf(this, p) / FAME.mood)
    if (known) list.push(['Fama', known])
    return list
  }

  /** Valore verso cui tende l'animo. */
  moraleTarget(p = 0) { return Math.max(0, Math.min(100, this.mood(p).reduce((n, [, v]) => n + v, 0))) }

  /** Fattore paura: le gogne fanno lavorare di più, i giardini di meno. */
  zeal(p = 0) { return 1 + this.counted(p, 'giardino') * FEAR.giardino + this.counted(p, 'gogna') * FEAR.gogna + (this.s.players[p].prisoners ?? 0) * JAIL.zeal * BASE.zeal[ruleOf(this.s.players[p], 'lavori')] + toil(this, p) }

  protected economy(p: number, dt: number) {
    const s = this.s.players[p]
    if (s.out) return
    if (s.prisoners) {
      s.prisoners = Math.min(s.prisoners, this.jailRoom(p))
      s.res.pane = Math.max(0, s.res.pane - s.prisoners * JAIL.eat * (ruleOf(s, 'lavori') ? 1 : .5) * dt)
    }
    let free = s.pop - this.crewUsed(p)
    const zeal = this.zeal(p)
    const harvest = (s.people === 'nord' ? Math.max(1, this.season()[1]) : this.season()[1]) * ((this.s.famine ?? 0) > this.s.time ? .5 : 1)
    const shut = s.siege !== undefined, reach = this.reach[p]
    const thrift = !!s.rules && this.granaries(p) > 0 && saving(s), loaf = BASE.loaf[ruleOf(s, 'farina')]
    for (const b of this.owned(p)) {
      const d = BUILDINGS[b.kind]
      if (!d.workers) continue
      // con la campana che suona sono tutti nella rocca
      b.active = s.bell === undefined && free >= d.workers && (b.kind !== 'taverna' || (s.res.pane > 0 && !thrift)) && !(s.caps && capped(s, b))
      if (!b.active) continue
      free -= d.workers
      if (d.produces) {
        // senza materia prima si produce solo quanto ce n'è
        let out = d.rate! * zeal * dt * (b.kind === 'orto' || b.kind === 'fattoria' ? harvest * (shut ? SIEGE.harvest : 1) : b.kind === 'boscaiolo' && s.people === 'nord' ? GIFT.wood : 1)
        if (b.kind === 'porto') out *= this.catch(b)
        else if (digs(b.kind)) out *= lode(this.terrain, b.x, b.y)
        else if (b.kind === 'mulino' && this.wheel(b)) out *= WHEEL.rate
        // fuori dal cerchio non si lavora, ma dal mare il pesce arriva lo stesso
        if (shut && b.kind !== 'porto' && reach && !reach[idx(Math.floor(b.x), Math.floor(b.y))]) out = 0
        if (d.needs) {
          out = Math.min(out, s.res[d.needs.res] / d.needs.per)
          s.res[d.needs.res] -= out * d.needs.per
        }
        if (b.kind === 'forno') out *= loaf
        if (boon(this, p, d.produces)) out *= 2
        if ((b.kind === 'orto' || b.kind === 'fattoria') && boon(this, p, 'sementi')) out *= FAIR.crop
        s.res[d.produces] += out
      } else if (b.kind === 'taverna') s.res.pane -= 0.2 * BASE.ale[ruleOf(s, 'mescita')] * dt
    }
    s.res.pane = Math.max(0, s.res.pane - s.pop * 0.08 * BASE.eat[s.rules ? ration(this, p) : 2] * (s.people === 'steppa' ? GIFT.bread : 1) * (shut ? 1 - this.granaries(p) * SIEGE.ration : 1) * dt)
    s.res.oro = Math.max(0, s.res.oro + (s.pop * s.tax * 0.06 * (skilled(s, 'esattore') ? SKILL.tax : 1) - this.crewUsed(p) * 0.04) * dt)
    if (!shut) s.res.oro += boroughHomes(this, p, 'mercato') * BOROUGH.gold * dt
    const target = this.moraleTarget(p)
    s.morale += Math.sign(target - s.morale) * Math.min(Math.abs(target - s.morale), 2 * dt)
    if (s.morale >= 50 && s.pop < this.housing(p) && !shut) s.pop = Math.min(this.housing(p), s.pop + 0.25 * (1 + boroughCount(this, p, 'taverna') * BOROUGH.grow) * this.weary() * drawn(this, p) * dt)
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
        if (trodden && this.s.units.some(u => (u.kind === 'arciere' || u.kind === 'balestriere' || u.kind === 'giannizzero') &&
          !this.hostile(b.owner, u.owner) && Math.hypot(u.x - b.x, u.y - b.y) <= 10)) light(b)
        continue
      }
      for (const u of this.s.units)
        if (this.hostile(b.owner, u.owner) && Math.hypot(u.x - b.x, u.y - b.y) <= 1.2) u.hp -= 14 * dt
      if ((b.burn -= dt) <= 0) this.remove(b)
    }
  }
}
