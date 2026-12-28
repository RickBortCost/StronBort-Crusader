import { tickFolk } from './folk'
import { tickFauna } from './fauna'
import { feigning, impact, manoeuvre, stick, stride } from './manoeuvres'
import { challenge, duelling, mayStrike, station } from './duel'
import { FEASTS, celebrate } from './feasts'
import { AIMS3, enter, strike } from './joust'
import { INN, NIGHT, WARES, trains, RIDERS, ARROWS, BOWS, BUILDINGS, Difficulty, OIL, FIRE, SEASON_TIME, CARAVAN, RANK_BONUS, UNITS, MAP, TOWER_BONUS, KEEP_BONUS, DIFFICULTY, WAVE_PLAN, MISSIONS, RAID, JAIL, HELP, QUEUE, RUBBLE, RUIN, SEIZE, SIEGE, LORD, HIRE, AMMO, DOCTRINE, DOCTRINES, FIELD, FLAMMABLE, GEAR, SUPPLY, sight, PRICES, UKind, WEARY, FILL, DITCH, BRIDGE } from './data'
import { distanceField, findPath, nextStep, walked, idx, inside, DIRS } from './path'
import { think } from './bot'
import { Realm, Options } from './realm'
import { tickEpisode } from './episodes'
import { quickStart, tickQuick } from './quick'
import { SKILL, skilled } from './skills'
import { skyOf, HILL, MUD } from './climate'
import { drill, enlist } from './queue'
import { escort, halt, plunder } from './carovane'
import { buyWare } from './fiere'
import { compete, move, PLAYS } from './gara'
import { bait } from './cani'
import { change, speak } from './parola'
import { patrol } from './strade'
import { judge, pay } from './taglie'
import { climb, creep, foray, lights, lit } from './notte'
import { fell } from './ospedale'
import { ACTS, cap, decree, perform, RULES, saving, schooled, wrath } from './bylaws'
import { manPosts } from './posts'
import { toll, tollSelf } from './campana'
import { STEWARD, tickSteward } from './steward'
import { dig } from './moat'
import { wallIn } from './cinta'
import { RIVER } from './fiumi'
import { sail, tickBoats } from './porti'
import { boarding, course } from './flotta'
import { command as vassal } from './vassalli'
import { withdraw } from './mastio'
import { summon } from './leghe'
import { breach, cut, foul, openSluice, splashed, torch, wade } from './acque'
import { counter } from './gallerie'
import { raiseOutwork, snare } from './barbacane'
import { callRelief, edge, follow, hiddenFrom, load, loose, mine, sendSpy, stack, topple, wear, flaming, light, tarred } from './tactics'
import { decide, hire, lordFell, note, reply, sortie, talk, tickWorld, usePlan, Talk } from './world'
import { edges, fullHp, gunSpot, SHOT_TIME, State, Mode, Building, Unit, Shot, Stance, Formation, RAIDERS, Command, KEEPS, onGrid, corner, rankOf, isFlat, isOpen } from './state'
export * from './state'
/** Quanto costa, in caselle, calarsi dalle mura con la corda. */
const ROPE = 200
/** Caselle esplorabili in un passo: cento percorsi brevi ci stanno, due attraverso mezza mappa no. */
const WALK = 12000
export type { Options }

/** La partita: il regno più le truppe, gli ordini e la battaglia. */
export class Game extends Realm {
  private paths = new Map<number, { goal: number; path: number[]; age: number }>()
  private taken = new Map<number, Unit>()
  private machines: Unit[] = []
  /** Caselle ancora esplorabili in questo passo: senza limite la partita scatta. */
  private budget = 0
  shots: Shot[] = []
  /** L'ultimo ordine mandava qualcuno su mura senza scale. */
  private grounded = false
  constructor(state?: State, difficulty: Difficulty = 'normale', mode: Mode = 'solo', opts: Options = {}) {
    super(state, difficulty, mode, opts)
    if (!state && this.s.quick) quickStart(this)
  }
  /** Tempo dall'ultimo giro di world.ts, e a quale giro siamo. */
  pulse = 0
  beat = 0
  /** Chi ha il proprio signore vicino. */
  inspired = new Set<number>()
  rank(u: Unit) { return rankOf(u) }

  /** Ci si passa sopra: anche il fossato gelato, e i pali per chi va a piedi. */
  open(b: Building, mounted = false) { return isOpen(b) || b.dig !== undefined || (b.kind === 'fossato' && this.sky.ice && (b.thaw ?? 0) <= this.s.time && !this.dry.has(idx(b.x, b.y))) || (b.kind === 'pali' && !mounted) }
  /** Nel fossato asciutto chi è a piedi si cala, tra i pali. */
  private fords(u: Unit, b: Building) { return b.kind === 'fossato' && this.dry.has(idx(b.x, b.y)) && !UNITS[u.kind].machine && !UNITS[u.kind].mounted }
  /** L'unità entra nella casella di un edificio nemico senza abbatterlo? */
  private entry(u: Unit, b: Building) {
    const d = UNITS[u.kind]
    return this.open(b, d.mounted) || !!b.ramp || (b.ajar ?? 0) > this.s.time || (b.kind === 'fossato' && !!d.digger && !this.s.rules?.tactics) || this.fords(u, b) ||
      (u.kind === 'sabotatore' && b.id !== this.occ.get(u.goal ?? -1)?.id && ['muro', 'palizzata', 'fossato'].includes(b.kind))
  }
  private friendly = new Map<number, (owner: number) => boolean>()
  /** Nascosto agli occhi di quel regno e dei suoi alleati. */
  hidden(o: Unit, from: number) {
    let mine = this.friendly.get(from)
    if (!mine) this.friendly.set(from, mine = owner => !this.foes(from, owner))
    return hiddenFrom(this, o, mine)
  }

  /** Esegue il comando di un giocatore. Ritorna il motivo del rifiuto, o null. */
  command(p: number, c: Command): string | null {
    // i comandi possono arrivare dalla rete: si controlla tutto
    const tile = (x: unknown, y: unknown) => Number.isInteger(x) && Number.isInteger(y) && inside(x as number, y as number)
    const half = (x: unknown, y: unknown) => Number.isInteger((x as number) * 2) && Number.isInteger((y as number) * 2) && inside(x as number, y as number)
    if (!this.s.players[p] || this.s.players[p].out || this.s.over || !c) return 'Comando non valido'
    switch (c.k) {
      case 'build':
        if (!Object.hasOwn(BUILDINGS, c.kind) || c.kind === 'rocca' || !(onGrid(c.kind) ? tile : half)(c.x, c.y)) break
        return this.buildError(c.kind, c.x, c.y, p) ?? (this.raiseBy(Number.isFinite(c.g) ? c.g! : 0, c.kind, c.x, c.y, p) ? null : 'Impossibile')
      case 'giro':
        return dig(this, p, c.wide === 2 ? 2 : 1, Number.isFinite(c.g) ? c.g! : 0)
      case 'undo':
        // chi annulla non vuole rivedere lo stesso edificio un attimo dopo
        if (this.s.players[p].steward !== undefined) this.s.players[p].steward = this.s.time + STEWARD.sulk
        return this.undo(p)
      case 'posts':
        return manPosts(this, p)
      case 'steward':
        if (c.on === true) this.s.players[p].steward = this.s.time; else delete this.s.players[p].steward
        return null
      case 'drill':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || !this.s.rules?.tactics) break
        return manoeuvre(this, p, c.ids)
      case 'duel':
        if (!Number.isInteger(c.to)) break
        return challenge(this, p, c.to)
      case 'feast':
        if (!Object.hasOwn(FEASTS, c.v)) break
        return celebrate(this, p, c.v)
      case 'joust':
        if (![c.hero, c.to, c.bet].every(Number.isInteger)) break
        return enter(this, p, c.hero, c.to, c.bet)
      case 'lance':
        if (!Object.hasOwn(AIMS3, c.v)) break
        return strike(this, p, c.v)
      case 'rule':
        if (!Object.hasOwn(RULES, c.id) || !Number.isInteger(c.v)) break
        return decree(this, p, c.id, c.v)
      case 'cap':
        if (!Object.hasOwn(this.s.players[p].res, c.res)) break
        return cap(this, p, c.res, c.v, c.sell === true)
      case 'deed':
        if (!Object.hasOwn(ACTS, c.v) || !Number.isInteger(c.x) || !Number.isInteger(c.y) || !inside(c.x, c.y)) break
        return perform(this, p, c.v, this.occ.get(idx(c.x, c.y)))
      case 'surround':
        if (!Array.isArray(c.ids) || c.ids.length > 500) break
        return this.surround(c.ids, c.to, p)
      case 'lift':
        if (!tile(c.x, c.y)) break
        return this.lift(c.x, c.y, p, typeof c.auto === 'boolean' ? c.auto : undefined, c.all === true)
      case 'cinta':
        return wallIn(this, p, c.size, Number.isFinite(c.g) ? c.g! : 0, c.land === true)
      case 'sluice':
        if (!tile(c.x, c.y)) break
        return openSluice(this, c.x, c.y, p)
      case 'breach':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || !tile(c.x, c.y) || !this.s.rules?.tactics) break
        return breach(this, c.ids, c.x, c.y, p)
      case 'torch':
        if (!tile(c.x, c.y)) break
        return torch(this, c.x, c.y, p)
      case 'counter':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || !Number.isInteger(c.to)) break
        return counter(this, c.ids, c.to, p)
      case 'barbacane':
        if (!tile(c.x, c.y)) break
        return raiseOutwork(this, c.x, c.y, p, Number.isFinite(c.g) ? c.g! : 0)
      case 'snare':
        if (!tile(c.x, c.y)) break
        return snare(this, c.x, c.y, p)
      case 'repair':
        if (!tile(c.x, c.y)) break
        return this.repair(c.x, c.y, p)
      case 'improve':
        if (!tile(c.x, c.y)) break
        return this.improve(c.x, c.y, p, c.all === true)
      case 'stair':
        if (!tile(c.x, c.y)) break
        return this.stairTo(c.x, c.y, p)
      case 'thaw':
        if (!tile(c.x, c.y)) break
        return this.thaw(c.x, c.y, p)
      case 'rally':
        if (!tile(c.x, c.y)) break
        this.s.players[p].rally = [c.x, c.y]
        return null
      case 'oil':
        if (!tile(c.x, c.y)) break
        return this.boil(c.x, c.y, p)
      case 'rocks':
        if (!tile(c.x, c.y)) break
        return stack(this, c.x, c.y, p)
      case 'ammo':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || !Object.hasOwn(AMMO, c.v)) break
        return load(this, c.ids, c.v, p)
      case 'mine':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || !tile(c.x, c.y)) break
        return mine(this, c.ids, c.x, c.y, p)
      case 'doctrine':
        if (!Object.hasOwn(DOCTRINES, c.v)) break
        return follow(this, c.v, p)
      case 'spy':
        if (!Number.isInteger(c.to) || (c.v !== 'spia' && c.v !== 'sabota' && c.v !== 'parola')) break
        return sendSpy(this, p, c.to, c.v)
      case 'relief':
        return callRelief(this, p)
      case 'arm':
        if (!tile(c.x, c.y)) break
        return this.arm(c.x, c.y, p)
      case 'demolish':
        if (!tile(c.x, c.y)) break
        return this.demolish(c.x, c.y, p) ? null : 'Niente da demolire'
      case 'prisoners':
        if (c.v !== 'riscatto' && c.v !== 'accogli') break
        return this.freePrisoners(c.v, p)
      case 'recruit':
        if (!Object.hasOwn(UNITS, c.kind) || !trains(c.kind, this.s.players[p].people)) break
        return this.recruit(c.kind, p)
      case 'queue':
        if (!Object.hasOwn(UNITS, c.kind) || !trains(c.kind, this.s.players[p].people) || !Number.isInteger(c.n) || c.n < 0 || c.n > QUEUE.most) break
        return enlist(this, c.kind, c.n, p)
      case 'hire':
        if (!Object.hasOwn(HIRE.cost, c.kind)) break
        return hire(this, c.kind, p)
      case 'choice':
        if (!Number.isInteger(c.v)) break
        return decide(this, p, c.v)
      case 'talk':
        if (!Number.isInteger(c.to) || !(['tregua', 'tributo', 'pretendi', 'aiuto', 'rompi', 'resa', 'zizzania', 'lega', 'omaggio', 'protezione', 'giura'] as Talk[]).includes(c.v)) break
        return talk(this, p, c.to, c.v)
      case 'joint':
        if (!Number.isInteger(c.on)) break
        return summon(this, p, c.on)
      case 'sail':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || !tile(c.x, c.y)) break
        return sail(this, c.ids, c.x, c.y, p)
      case 'fleet':
        if (!tile(c.x, c.y)) break
        return course(this, p, c.x, c.y)
      case 'board':
        if (typeof c.on !== 'boolean') break
        return boarding(this, p, c.on)
      case 'escort':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || !Number.isInteger(c.to)) break
        return escort(this, p, c.ids, c.to)
      case 'ware':
        if (!Object.hasOwn(WARES, c.v)) break
        return buyWare(this, p, c.v)
      case 'match':
        if (!Object.hasOwn(PLAYS, c.v) || !Number.isInteger(c.hero) || !Number.isInteger(c.to)) break
        return compete(this, p, c.v, c.hero, c.to)
      case 'move':
        return move(this, p, c.v)
      case 'sneak':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || typeof c.on !== 'boolean' || !this.s.rules?.tactics) break
        return creep(this, c.ids, c.on, p)
      case 'lights':
        if (typeof c.on !== 'boolean' || !this.s.rules?.tactics) break
        return lights(this, c.on, p)
      case 'foray':
        if (!this.s.rules?.tactics) break
        return foray(this, p)
      case 'bribe':
        if (!Number.isInteger(c.den)) break
        return pay(this, p, c.den)
      case 'judge':
        if (c.v !== 'taglia' && c.v !== 'assolda' && c.v !== 'giura') break
        return judge(this, p, c.v)
      case 'watch':
        if (!tile(c.x, c.y)) break
        return patrol(this, p, this.occ.get(idx(c.x, c.y)))
      case 'word':
        if (!this.s.rules?.tactics) break
        return change(this, p)
      case 'speak':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || !this.s.rules?.tactics) break
        return speak(this, p, c.ids)
      case 'bait':
        if (!Array.isArray(c.ids) || c.ids.length > 500 || !this.s.rules?.tactics) break
        return bait(this, p, c.ids)
      case 'bell':
        if (typeof c.on !== 'boolean') break
        return c.auto === true ? tollSelf(this, p, c.on) : toll(this, p, c.on)
      case 'vassal':
        if (!Number.isInteger(c.to) || !['decima', 'leva', 'dono', 'libera'].includes(c.v) || (c.n !== undefined && !Number.isInteger(c.n))) break
        return vassal(this, p, c.to, c.v, c.n)
      case 'fallback':
        if (typeof c.auto === 'boolean') { if (c.auto) this.s.players[p].fall = true; else delete this.s.players[p].fall; return null }
        return withdraw(this, p)
      case 'reply':
        return reply(this, p, c.id, !!c.yes)
      case 'sortie':
        return sortie(this, p)
      case 'plan':
        return usePlan(this, p, c.code)
      case 'order': {
        if (!tile(c.x, c.y) || !Array.isArray(c.ids) || c.ids.length > 500) break
        // toccare un luogo conteso vuol dire andarci accanto
        const spot = this.landmarks.has(idx(c.x, c.y)) ? this.freeNear(c.x, c.y, new Set()) : idx(c.x, c.y)
        const gone = this.order(c.ids, spot % MAP, (spot / MAP) | 0, p, c.stance, c.form)
        if (gone) this.column(c.ids, p)
        return gone ? this.grounded ? 'Per salire serve una scala accanto a queste mura' : null : 'Non raggiungibile'
      }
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
      if (this.isBot(p) || !keep || !this.owned(p).some(b => b.kind === 'mercato') || s.players[p].siege !== undefined) return
      if (s.units.some(u => u.owner === p && u.kind === 'carovana' && !u.trip)) return
      // parte dal bordo più vicino alla rocca
      const free = this.freeNear(...edges(keep)[0], new Set(s.units.map(u => u.tile)))
      const u = this.spawn('carovana', free % MAP, (free / MAP) | 0, p)
      u.goal = u.post = this.freeNear(keep.x + 1, keep.y + 4, new Set())
    })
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
    splashed(this, b)
    oil.left--
    oil.cd = OIL.gap
    b.burn = 1.5
  }

  /** La balista di una torre tira da sola al nemico più vicino. */
  private defend(b: Building, dt: number) {
    const gun = b.ballista!, d = UNITS.balista
    gun.cd = Math.max(0, gun.cd - dt)
    if (gun.cd > 0) return
    const [x, y] = gunSpot(b)
    let foe: Unit | null = null, best = d.range + KEEP_BONUS
    for (const o of this.s.units) {
      const dist = Math.hypot(o.x - x, o.y - y)
      if (o.hp > 0 && !o.under && dist <= best && this.hostile(b.owner, o.owner) && !(o.sneak && this.hidden(o, b.owner)) && !(this.s.duel && duelling(this, o))) { best = dist; foe = o }
    }
    if (!foe) return
    const wall = this.wallAt(foe.tile, foe.owner)
    foe.hp -= d.dmg * (wall ? (wall.kind === 'torre' ? 0.35 : 0.5) : 1)
    gun.cd = d.cooldown
    gun.aim = (Math.round(Math.atan2(foe.y - y, foe.x - x) / (Math.PI / 4)) + 8) % 8
    this.shots.push({ x1: x, y1: y, x2: foe.x, y2: foe.y, t: SHOT_TIME, max: SHOT_TIME, kind: 'balista' })
  }

  recruit(kind: UKind, p = 0): string | null {
    const d = UNITS[kind]
    const from = d.from!
    const barracks = this.owned(p).find(b => b.kind === from)
    if (this.s.over) return 'Partita finita'
    if (!barracks) return `Costruisci: ${BUILDINGS[from].name}`
    if (this.hands(p) < (d.crew ?? 1)) return 'Abitanti liberi insufficienti'
    if (!this.canAfford(d.cost, p)) return 'Risorse insufficienti'
    const spot = this.freeAround(barracks)
    if (spot === null) return `${BUILDINGS[from].name}: uscita bloccata`
    if (d.cost.pane && saving(this.s.players[p])) return 'La scorta di pane non si tocca'
    this.pay(d.cost, p)
    const u = this.spawn(kind, spot % MAP, (spot / MAP) | 0, p)
    schooled(this, p, u)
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

  spawn(kind: UKind, x: number, y: number, p = 0, hired = false) {
    const owner = UNITS[kind].enemy && !hired ? RAIDERS : p
    const used = new Set(this.s.units.map(u => u.tile))
    let tile = idx(x, y)
    if (used.has(tile)) {
      tile = this.freeNear(x, y, used)
      x = tile % MAP; y = (tile / MAP) | 0
    }
    const u: Unit = { id: this.s.nextId++, kind, x, y, hp: UNITS[kind].hp, cd: 0, goal: null, owner, tile, post: tile, wait: 0 }
    if (hired) u.hired = true
    this.s.units.push(u)
    return u
  }

  /** Casella a terra libera per chiunque: niente edifici tranne porte e campo. */
  walkCost = (i: number) => {
    if (this.blockedTerrain(i, true)) return Infinity
    const b = this.occ.get(i)
    return !b || b.kind === 'porta' || this.open(b) ? 1 : Infinity
  }

  /** Costo per i razziatori: possono sfondare, a caro prezzo. */
  private raidCost = (i: number) => {
    if (this.blockedTerrain(i, true)) return Infinity
    const b = this.occ.get(i)
    if (b?.kind === 'fossato' && b.burn !== undefined) return 9
    if (b && this.dry.has(i) && b.kind === 'fossato' && !b.ramp) return 5
    return !b || b.ramp || this.open(b) || (b.ajar ?? 0) > this.s.time ? (this.debris.has(i) ? 1.6 : this.charred.has(i) ? 3 : 1) : 4 + b.hp / 25
  }

  /** Porte, ponti e scale, e la casella subito fuori: ci si passa, non ci si ferma. Le macchine, larghe, lasciano libero anche di lato. */
  private doorway(i: number, wide = false) {
    if (this.stairs.has(i)) return true
    for (const w of this.stairs.values()) if (w.foot === i) return true
    const x = i % MAP, y = (i / MAP) | 0
    const door = (dx: number, dy: number) => {
      const k = inside(x + dx, y + dy) ? this.occ.get(idx(x + dx, y + dy))?.kind : undefined
      return k === 'porta' || k === 'ponte'
    }
    return door(0, 0) || DIRS.slice(0, wide ? 8 : 4).some(([dx, dy]) => door(dx, dy))
  }

  /** Il posto libero più vicino fuori dal passaggio. */
  private aside(u: Unit) {
    const wide = !!UNITS[u.kind].machine, queue = [u.tile], seen = new Set(queue)
    for (let n = 0; n < queue.length && n < 200; n++) {
      const i = queue[n]
      if (i !== u.tile && !this.taken.has(i) && !this.doorway(i, wide)) return i
      for (const [dx, dy] of DIRS.slice(0, 4)) {
        const x = i % MAP + dx, y = ((i / MAP) | 0) + dy, j = idx(x, y)
        if (!inside(x, y) || seen.has(j) || this.walkCost(j) !== 1) continue
        seen.add(j); queue.push(j)
      }
    }
    return null
  }

  canClimb(kind: UKind) { return !UNITS[kind].machine && !UNITS[kind].mounted }

  /**
   * Costo di un passo per un soldato. Gli edifici nemici si possono abbattere;
   * sulle proprie mura si sale solo se la meta è lassù (o per scendere), e solo dalle scale.
   */
  private stepCost(u: Unit, goal: number) {
    const climb = this.canClimb(u.kind) && (!!this.wallAt(goal, u.owner) || !!this.wallAt(u.tile, u.owner))
    // una scala si imbocca dai piedi o dalla cima, mai di lato
    const own = (i: number) => { const w = this.stairs.get(i); return w && !this.foes(u.owner, this.occ.get(i)!.owner) ? w : undefined }
    return (from: number, to: number) => {
      if (this.blockedTerrain(to, true)) return Infinity
      const leaving = own(from), taking = own(to)
      if (leaving && to !== leaving.foot && to !== leaving.head) return Infinity
      if (taking) return climb && (from === taking.foot || from === taking.head) ? 1.5 : Infinity
      if (leaving && to === leaving.head) return 1.5
      const up = this.wallAt(from, u.owner)
      if (climb && this.wallAt(to, u.owner)) return up ? 1.01 : Infinity
      // senza scale ci si cala con la corda: mai per salire, e solo se non c'è altro modo
      if (up) return !this.occ.has(to) ? ROPE : Infinity
      const b = this.occ.get(to)
      if (!b || this.open(b, UNITS[u.kind].mounted)) {
        // le trappole già scoperte si aggirano
        if (b?.seen?.includes(this.team(u.owner))) return 6
        // nelle fascine che bruciano non ci si butta
        if (b?.kind === 'fossato' && b.burn !== undefined) return 9
        const ground = this.terrain[to]
        if (ground === 'guado') return 1.8
        if (ground === 'arcata' && this.barred(u.owner, to)) return 2
        return this.debris.has(to) ? 1.6 : this.charred.has(to) ? 3 : 1
      }
      if (u.kind === 'sabotatore' && to !== goal && ['muro', 'palizzata', 'fossato'].includes(b.kind)) return 5
      if (b.kind === 'fossato' && UNITS[u.kind].digger) return 2
      if (this.hostile(u.owner, b.owner) && !b.ramp && this.fords(u, b)) return 4
      if (this.hostile(u.owner, b.owner)) return b.ramp || (b.ajar ?? 0) > this.s.time ? 1 : 4 + b.hp / 25
      // in tregua non si passa e non si abbatte
      if (this.foes(u.owner, b.owner)) return Infinity
      return b.kind === 'porta' ? 1 : b.kind === 'ponte' && b.auto ? 4 : Infinity
    }
  }
  /** In quota si passa sopra le porte, da un muro all'altro. */
  private over = (u: Unit) => (from: number, gate: number, to: number) => {
    const b = this.occ.get(gate)
    return b?.kind === 'porta' && !this.foes(u.owner, b.owner) && !!this.wallAt(from, u.owner) && !!this.wallAt(to, u.owner)
  }
  private seek(u: Unit, goal: number, cost: (from: number, to: number) => number) {
    const path = findPath(u.tile, goal, cost, this.canClimb(u.kind) ? this.over(u) : undefined)
    this.budget -= walked
    return path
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
      delete u.amove; delete u.patrol; delete u.dig; delete u.counter; delete u.breach; delete u.guard
      this.paths.delete(u.id)
    }
  }

  /** Dispone i soldati in cerchio attorno a una rocca nemica, oltre le sue mura. */
  surround(ids: number[], to: number, p = 0): string | null {
    const keep = this.s.buildings.find(b => b.kind === 'rocca' && b.owner === to)
    if (!keep || !this.hostile(p, to)) return 'Nessuna rocca da accerchiare'
    const chosen = new Set(ids), cx = keep.x + 1, cy = keep.y + 1
    const units = this.s.units.filter(u => u.owner === p && chosen.has(u.id) && u.kind !== 'signore' && !UNITS[u.kind].machine)
    if (units.length < SIEGE.least) return `Servono almeno ${SIEGE.least} uomini a piedi o a cavallo`
    // gli angoli si contano da dove sta il gruppo: metà gira da una parte, metà dall'altra
    const mid = Math.atan2(units.reduce((n, u) => n + u.y - cy, 0), units.reduce((n, u) => n + u.x - cx, 0))
    const turn = (u: Unit) => { const d = Math.atan2(u.y - cy, u.x - cx) - mid; return Math.atan2(Math.sin(d), Math.cos(d)) }
    units.sort((a, b) => turn(a) - turn(b))
    // in tanti si può stare più larghi, lontano dalle torri
    const ring = Math.max(SIEGE.ring, Math.min(SIEGE.wide, units.length * SIEGE.zone * 1.6 / (Math.PI * 2)))
    const on = (a: number, r: number, used: Set<number>) => {
      const at = (v: number) => Math.max(1, Math.min(MAP - 2, Math.round(v)))
      return this.freeNear(at(cx + Math.cos(a) * r), at(cy + Math.sin(a) * r), used)
    }
    const used = new Set<number>()
    units.forEach((u, i) => {
      const from = turn(u), to = ((i + .5) / units.length - .5) * Math.PI * 2, legs = Math.floor(Math.abs(to - from) / .6)
      // si gira attorno al castello, non attraverso
      const route = Array.from({ length: legs }, (_, k) => on(mid + from + (to - from) * (k + 1) / (legs + 1), SIEGE.wide, new Set()))
      const spot = on(mid + to, ring, used)
      used.add(spot)
      route.push(spot)
      u.goal = u.post = route.shift()!
      delete u.leg
      if (route.length) u.route = route; else delete u.route
      delete u.amove; delete u.patrol
      this.paths.delete(u.id)
    })
    return units.length < SIEGE.full ? `Cerchio troppo largo: servono ${SIEGE.full} uomini` : null
  }

  order(ids: number[], x: number, y: number, p = 0, stance?: Stance, form: Formation = 'blocco') {
    if (!inside(x, y)) return false
    const target = idx(x, y)
    const b = this.occ.get(target)
    if (this.blockedTerrain(target, true)) return false
    const chosen = new Set(ids)
    const units = this.s.units.filter(u => u.owner === p && chosen.has(u.id))
    if (!units.length) return true
    for (const u of units) { delete u.dig; delete u.work; delete u.march; delete u.counter; delete u.breach; delete u.guard }
    if (b && !isFlat(b.kind) && this.hostile(p, b.owner)) {
      for (const u of units) { u.goal = target; if (stance) u.amove = true; else delete u.amove; delete u.patrol; this.paths.delete(u.id) }
      return true
    }
    const wall = this.wallAt(target, p), top = wall ? this.heights(target, p) : new Set<number>(), stairs = !!wall && this.climbable(top, p)
    this.grounded = !!wall && !stairs && units.some(u => this.canClimb(u.kind) && !top.has(u.tile))
    if (b && !wall && (b.kind !== 'porta' || this.foes(p, b.owner)) && !this.open(b)) return false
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
      // uno solo può anche fermarsi in un passaggio, se glielo si dice
      if (units.length === 1 && this.walkCost(target) === 1 && !used.has(target)) return target
      const high = wall && this.canClimb(u.kind) && (stairs || top.has(u.tile))
      const ok = (i: number) => !used.has(i) && (high && this.wallAt(i, p) ? true : this.walkCost(i) === 1 && !this.doorway(i, UNITS[u.kind].machine)) &&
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

  /** Chi parte insieme arriva insieme: tutti al passo del più lento del gruppo. */
  private column(ids: number[], p: number) {
    const chosen = new Set(ids), men = this.s.units.filter(u => u.owner === p && chosen.has(u.id) && u.goal !== null)
    const slow = Math.min(...men.map(u => UNITS[u.kind].speed))
    for (const u of men) if (UNITS[u.kind].speed > slow) u.march = slow
  }

  private spawnWave() {
    const n = ++this.s.wave
    const d = DIFFICULTY[this.s.difficulty ?? 'normale']
    const [kx, ky] = KEEPS.solo[0]
    this.s.stats[RAIDERS] ??= { recruited: 0, lost: 0, razed: 0 }
    const side = n % 4
    const army = WAVE_PLAN.filter(([kind]) => d.foes.includes(kind)).flatMap(([kind, count]) =>
      Array<UKind>(Math.floor(count(kind === 'predone' ? n : n + d.early) * d.enemies * (1 - (this.s.ease ?? 0) * HELP.force) * Math.min(1, .4 + n * .15))).fill(kind))
    // dei predoni comuni ne cambia uno su sei
    const from = this.s.mission === undefined ? undefined : MISSIONS[this.s.mission].raiders, raid = from && RAID[from]
    army.forEach((kind, i) => {
      const a = -13 + (i % 28), edge = 28 + ((i / 28) | 0)
      const [x, y] = [[a, -edge], [edge, a], [a, edge], [-edge, a]][side]
      const free = this.freeNear(kx + 1 + x, ky + 1 + y, new Set(this.s.units.map(u => u.tile)))
      this.spawn((kind === 'predone' && i % 6 !== 1 ? undefined : raid?.[kind]) ?? kind, free % MAP, (free / MAP) | 0, RAIDERS)
    })
    // davanti a un castello col fossato gli uomini a piedi arrivano con le fascine
    if (this.s.rules?.tactics && this.s.buildings.some(b => b.kind === 'fossato'))
      for (const u of this.s.units.slice(-army.length)) if (u.owner === RAIDERS && !UNITS[u.kind].machine && !UNITS[u.kind].mounted && !UNITS[u.kind].digger && u.kind !== 'sabotatore') u.bundle = true
  }

  freeNear(x: number, y: number, used: Set<number>) {
    for (let r = 0; r < MAP; r++)
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          const cx = x + i, cy = y + j
          if (inside(cx, cy) && !used.has(idx(cx, cy)) && this.walkCost(idx(cx, cy)) === 1) return idx(cx, cy)
        }
    return 0
  }

  tick(dt: number) {
    const s = this.s
    if (s.over) return
    s.time += dt
    const ice = this.sky.ice
    this.sky = skyOf(s)
    if (ice !== this.sky.ice) { this.enemyField = null; this.paths.clear() }
    this.year(s.time - dt)
    this.blaze(dt)
    s.players.forEach((_, p) => this.economy(p, dt))
    for (const b of s.bots ?? []) if (!s.players[b.p].out) think(this, b, dt)
    tickWorld(this, dt)
    tickEpisode(this, dt)
    drill(this, dt)
    tickSteward(this)
    if (s.rubble?.some(r => r.t < s.time)) { s.rubble = s.rubble.filter(r => r.t >= s.time); this.reindex() }

    const waves = s.mode === 'solo'
    // se mancano ancora catture o prigionieri i razziatori continuano ad arrivare
    const gathered = () => this.progress().every(([, have, need]) => have >= need)
    if (waves && (s.wave < this.waveCount || ((this.goal?.catture || this.goal?.prigionieri) && !gathered()))) {
      s.timer -= dt
      if (s.timer <= 0) { this.spawnWave(); s.timer = DIFFICULTY[s.difficulty ?? 'normale'].gap }
    }
    for (const sh of this.shots) sh.t -= dt
    this.shots = this.shots.filter(sh => sh.t > 0)

    this.burnPits(dt)
    this.taken = new Map(s.units.map(u => [u.tile, u]))
    this.machines = s.units.filter(u => UNITS[u.kind].machine)
    this.budget = WALK
    for (const b of s.buildings) {
      if (b.ballista) this.defend(b, dt)
      if (b.oil) this.pour(b, dt)
      if (b.rocks) topple(this, b, dt)
    }
    tickFolk(this, dt)
    tickFauna(this, dt)
    if (s.boats) tickBoats(this, dt)
    for (const u of s.units) if (u.hp > 0) this.act(u, dt)
    for (const u of s.units) if (u.hp <= 0) {
      if (u.kind === 'carovana' && !s.quick) plunder(this, u)
      // chi cade vicino a un ospedale può essere solo ferito
      if (fell(this, u)) continue
      if (s.stats[u.owner]) s.stats[u.owner].lost++
      // chi cade era un abitante: il vuoto si riempie solo con il tempo
      const home = s.rules?.tactics && !u.hired && u.kind !== 'signore' && u.kind !== 'carovana' ? s.players[u.owner] : undefined
      if (home) home.pop = Math.max(8, home.pop - (UNITS[u.kind].crew ?? 1))
      if (u.kind === 'signore') lordFell(this, u.owner)
    }
    s.units = s.units.filter(u => u.hp > 0)

    if (s.quick) return tickQuick(this, dt)
    // dall'altra parte della storia basta reggere fino all'ora stabilita
    if (s.stand !== undefined && s.time >= s.stand && !s.over && !s.players[0].out) { s.over = 'vittoria'; s.winner = this.team(0); return }
    const raided = s.wave >= this.waveCount && !s.units.some(u => u.owner === RAIDERS && u.den === undefined)
    // le missioni di conquista finiscono solo abbattendo la rocca
    if (waves && !s.over && raided && gathered()) s.over = 'vittoria'
  }

  private act(u: Unit, dt: number) {
    const d = UNITS[u.kind]
    u.cd = Math.max(0, u.cd - dt)
    if (u.under) return   // sotto terra ci pensa gallerie.ts
    if (u.kind === 'carovana') return this.haul(u, dt)
    const high = this.wallAt(u.tile, u.owner)
    const ranged = d.range > 2
    // chi è in mischia colpisce anche in diagonale
    const hill = this.relief?.[u.tile] === HILL
    // le torce sulle mura ridanno a chi veglia quasi tutta la vista del giorno
    const gloom = this.sky.dark * (high && lit(this, u.owner) ? NIGHT.keen : 1)
    const range = !ranged ? 1.5 : (d.range + (!high || d.machine ? 0 : high.kind === 'torre' ? KEEP_BONUS : TOWER_BONUS) + (hill && !high ? FIELD.hillRange : 0)) * (1 - FIELD.nightRange * gloom)
    const look = (sight(d) + (high ? TOWER_BONUS : hill ? FIELD.hillView : 0)) * (d.machine ? 1 : 1 - FIELD.nightView * gloom)

    if (this.s.duel && duelling(this, u)) {
      if (this.settle(u, dt)) return
      const at = station(this, u), foe = this.s.duel.step === 1 && this.s.units.find(o => o !== u && duelling(this, o))
      if (this.s.duel.step === 2) { if (u.goal !== null) this.travel(u, u.goal, dt) }
      else if (at !== null) this.travel(u, at, dt, true)
      else if (foe && u.cd === 0) { this.strike(u, foe); u.cd = d.cooldown * (.85 + this.random() * .5) }
      return
    }
    if (feigning(this, u) && u.rout === undefined) {
      const prey = RIDERS.includes(u.kind) && u.cd === 0 && this.s.units.find(o => o.hp > 0 && this.hostile(u.owner, o.owner) && Math.hypot(o.x - u.x, o.y - u.y) <= d.range && mayStrike(this, u, o))
      if (prey) { this.strike(u, prey); u.cd = d.cooldown }
      if (!this.settle(u, dt) && u.goal !== null) this.travel(u, u.goal, dt)
      return
    }
    if (u.rout !== undefined) {
      if (!this.settle(u, dt)) this.travel(u, u.post, dt, true)
      return
    }

    let foe: Unit | null = null, best = range
    let seen: Unit | null = null, seenAt = look
    if (!d.structures)
      for (const o of this.s.units) {
        if (o.hp <= 0 || !this.hostile(u.owner, o.owner) || (this.s.duel && duelling(this, o))) continue
        const dist = Math.hypot(o.x - u.x, o.y - u.y)
        // da terra, corpo a corpo, non si arriva a chi sta sulle mura
        if (!ranged && !high && this.wallAt(o.tile, o.owner)) continue
        if (dist >= Math.max(best, seenAt) || this.hidden(o, u.owner)) continue
        if (dist < seenAt) { seenAt = dist; seen = o }
        if (dist <= best && dist >= (d.minRange ?? 0) && (ranged || high || !this.wallBetween(u, o))) { best = dist; foe = o }
      }
    // l'arciere a cavallo tira senza fermarsi
    if (foe && RIDERS.includes(u.kind) && u.goal !== null && !u.amove) {
      if (u.cd === 0) { this.strike(u, foe); u.cd = d.cooldown }
      foe = null
    }
    // all'attacco tiene le distanze da chi combatte in mischia
    if (foe && RIDERS.includes(u.kind) && u.goal !== null && UNITS[foe.kind].range < 2) {
      const dx = u.x - foe.x, dy = u.y - foe.y, near = Math.hypot(dx, dy) || 1
      if (near < 3.4) {
        if (u.cd === 0) { this.strike(u, foe); u.cd = d.cooldown }
        for (const turn of [0, .8, -.8, 1.5, -1.5]) {
          const a = Math.atan2(dy, dx) + turn, x = Math.round(u.x + Math.cos(a) * 4), y = Math.round(u.y + Math.sin(a) * 4)
          if (inside(x, y) && !this.blockedTerrain(idx(x, y), true) && !this.occ.has(idx(x, y))) return this.travel(u, idx(x, y), dt, true)
        }
      }
    }
    // all'attacco, visto il nemico, ognuno torna al suo passo; in semplice marcia il gruppo resta unito fino all'arrivo
    if (u.march !== undefined && (u.goal === null ? !u.patrol : (seen || foe) && (u.amove || this.assaults(u)))) delete u.march
    if (foe) {
      // prima finisce il passo: non resta a cavallo di due caselle
      const going = this.settle(u, dt)
      if (u.cd === 0) {
        this.strike(u, foe)
        u.cd = d.cooldown
      }
      // chi tira in marcia non si pianta nella porta: dietro c'è la fila. E chi deve salire sulle mura sale: in cima alla scala bloccherebbe gli altri a terra
      if (!going && ranged && !d.machine && u.goal !== null && (this.doorway(u.tile) || this.wallAt(u.goal, u.owner))) this.travel(u, u.goal, dt)
      return
    }
    if (this.settle(u, dt)) { if (!(dt = this.spare)) return }

    if (u.owner === RAIDERS && !u.hunt) return this.raid(u, dt)
    const aimed = u.goal === null ? undefined : this.occ.get(u.goal)
    const target = aimed && !isFlat(aimed.kind) && this.hostile(u.owner, aimed.owner) ? aimed : undefined
    // chi tira da lontano colpisce l'edificio ordinato; le macchine ferme scelgono da sole
    if (ranged && (target || ((d.machine || tarred(this, u)) && u.goal === null)) && this.bombard(u, range, target)) return
    if (u.route) {
      // un altro ordine cancella il giro
      if (u.post !== u.leg) { if (u.leg === undefined) u.leg = u.post; else { delete u.route; delete u.leg } }
      if (u.route && Math.hypot(u.x - u.post % MAP, u.y - Math.floor(u.post / MAP)) < 2.5) {
        u.goal = u.post = u.leg = u.route.shift()!
        this.paths.delete(u.id)
        if (!u.route.length) { delete u.route; delete u.leg }
      }
    }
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
    if (this.s.quick?.id === 'scorta') return
    if (u.trip) return halt(this, u)
    this.s.players[u.owner].res.oro += CARAVAN.gold
    this.s.units = this.s.units.filter(o => o !== u)
  }

  /** Ha l'ordine di abbattere un edificio nemico. */
  private assaults(u: Unit) { const b = u.goal === null ? undefined : this.occ.get(u.goal); return !!b && !isFlat(b.kind) && this.hostile(u.owner, b.owner) }

  /** Sul ponte tenuto da un nemico le stanghe sono abbassate. */
  private barred(p: number, i: number) { const o = this.toll(i); return o >= 0 && this.hostile(o, p) }

  /** Velocità, contando terreno, pioggia, stanchezza e dottrina. */
  private pace(u: Unit) {
    const d = UNITS[u.kind], heavy = d.machine || d.mounted
    let v = d.speed * (1 - SUPPLY.tired * (u.tired ?? 0) / 100) * stride(this, u)
    if (u.sneak) v *= NIGHT.pace
    if (u.trip?.fresh && u.trip.fresh > this.s.time) v *= INN.haste
    if (d.mounted && this.s.players[u.owner]?.doctrine === 'cavalleria') v *= DOCTRINE.ride
    if (heavy && this.relief) v *= this.relief[u.tile] === MUD && !this.sky.ice ? FIELD.mud : this.sky.rain > .4 ? FIELD.wet : 1
    const ground = this.terrain[u.tile]
    if (ground === 'guado' && this.s.sky !== 'inverno' && !this.sky.ice) v *= RIVER.wade
    else if (ground === 'arcata' && this.barred(u.owner, u.tile)) v *= RIVER.toll
    const wet = this.flooded.get(u.tile)
    if (wet) v *= wade(u, wet)
    return Math.min(v, u.march ?? 9)
  }

  private spare = 0
  /** Completa il passo verso la casella occupata. Vero se si sta ancora muovendo. */
  private settle(u: Unit, dt: number) {
    this.spare = 0
    const tx = u.tile % MAP, ty = (u.tile / MAP) | 0
    const dx = tx - u.x, dy = ty - u.y, len = Math.hypot(dx, dy)
    if (len < 1e-6) return false
    // sulle scale si va piano, calarsi con la corda è ancora più lento
    const from = idx(Math.round(u.x), Math.round(u.y)), stairs = this.stairs.has(u.tile) || this.stairs.has(from)
    const rope = !stairs && !this.wallAt(u.tile, u.owner) && !!this.wallAt(from, u.owner)
    const go = this.pace(u) * dt * (this.dry.has(u.tile) && this.occ.get(u.tile)?.kind === 'fossato' && !this.occ.get(u.tile)!.ramp ? DITCH.slow : stairs ? .6 : rope ? .3 : this.debris.has(u.tile) ? RUBBLE.slow : this.charred.has(u.tile) ? RUIN.slow : 1)
    // quel che avanza del passo serve per la casella dopo: senza, ci si inchioda a ogni casella
    if (len <= go) { u.x = tx; u.y = ty; this.spare = dt * (1 - len / go) }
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
    const b = this.dry.has(i) ? this.occ.get(i) : undefined
    if (b?.kind === 'fossato' && !b.ramp && this.hostile(u.owner, b.owner)) u.hp -= DITCH.stakes
    return true
  }

  /** Spinto via: cede il posto, se quello dietro è libero. */
  yieldTo(o: Unit, to: number) {
    if (this.taken.get(o.tile) !== o || !this.claim(o, to)) return false
    if (o.goal === null) o.post = to
    this.paths.delete(o.id)
    return true
  }

  /** Due che si sbarrano la strada si scambiano il posto. */
  private swap(u: Unit, i: number): boolean {
    const o = this.taken.get(i)
    if (!o || this.hostile(u.owner, o.owner) || o.x !== i % MAP || o.y !== ((i / MAP) | 0)) return false
    // chi va dalla stessa parte ed è in moto passerà da sé: scambiarsi con lui farebbe girare la fila in tondo
    if (o.goal !== null && this.paths.get(o.id)?.path[0] !== u.tile && o.wait < 2.5) return false
    o.wait = 0
    const mine = u.tile
    this.taken.set(mine, o); this.taken.set(i, u)
    if (o.post === o.tile) o.post = mine
    o.tile = mine; u.tile = i; u.wait = 0
    // chi era fermo e finisce spinto in un passaggio ne esce
    if (o.goal === null && this.doorway(mine)) { const free = this.aside(o); if (free !== null) o.goal = o.post = free }
    this.paths.delete(o.id)
    return true
  }

  /** Un'altra macchina in marcia è già davanti, a ridosso della casella. */
  private crowded(u: Unit, next: number) {
    const gap = (a: number, b: number) => Math.max(Math.abs(a % MAP - b % MAP), Math.abs(((a / MAP) | 0) - ((b / MAP) | 0)))
    return this.machines.some(o => o !== u && o.goal !== null && !this.hostile(u.owner, o.owner) && gap(o.tile, next) < 2 && gap(o.tile, next) < gap(o.tile, u.tile))
  }

  private travel(u: Unit, goal: number, dt: number, chasing = false) {
    const stop = () => {
      this.paths.delete(u.id)
      if (chasing) return
      // chi si fermerebbe in un passaggio si fa da parte
      const free = u.tile !== goal && this.doorway(u.tile) ? this.aside(u) : null
      u.goal = free
      u.post = free ?? u.tile
    }
    if (u.tile === goal) return stop()
    let route = this.paths.get(u.id)
    if (route) route.age += dt
    const cost = this.stepCost(u, goal)
    // un muro appena costruito taglia il percorso
    if (route?.path.length) {
      const to = route.path[0], gap = to - u.tile, two = gap === 2 || gap === -2 || gap === 2 * MAP || gap === -2 * MAP
      if (two ? !this.over(u)(u.tile, u.tile + gap / 2, to) : cost(u.tile, to) === Infinity) route.path = []
    }
    if (!route || (route.goal !== goal && route.age > 0.5) || !route.path.length) {
      if (this.budget <= 0) return
      this.paths.set(u.id, route = { goal, path: this.seek(u, goal, cost), age: 0 })
      this.gather(u, route.path)
      // meta irraggiungibile: ci si ferma il più vicino possibile
      if (!route.path.length) return stop()
    }
    const next = route.path[0]
    const b = this.occ.get(next)
    if (b && this.hostile(u.owner, b.owner) && !this.entry(u, b)) return this.batter(u, b, dt)
    // il ponte alzato si abbassa per chi torna
    if (b?.kind === 'ponte' && b.raised && b.auto) { delete b.raised; b.hold = this.s.time + BRIDGE.hold; this.enemyField = null; return }
    // le macchine passano una alla volta, senza salirsi addosso
    if (UNITS[u.kind].machine && u.wait < 2 && this.crowded(u, next)) { u.wait += dt; return }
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
    } else if (u.wait > 1.2 && this.swap(u, next)) this.paths.delete(u.id)
    // in fila si aspetta: rifare la strada a ogni passo costa e non fa avanzare
    else if (u.wait > 0.3 && route.age > Math.max(0.5, Math.min(3, u.wait)) && this.budget > 0) {
      // gira attorno a chi ingombra
      const around = (from: number, to: number) => cost(from, to) + (to !== goal && this.taken.has(to) ? 6 : 0)
      this.paths.set(u.id, { goal, path: this.seek(u, goal, around), age: 0 })
    }
  }

  /** Chi troverà un fossato sulla strada si carica una fascina, che intanto ripara. */
  private gather(u: Unit, path: number[]) {
    const d = UNITS[u.kind]
    if (!this.s.rules?.tactics || d.machine || d.mounted || d.digger || u.kind === 'sabotatore' || u.kind === 'signore') return
    const at = path.findIndex(i => { const b = this.occ.get(i); return b?.kind === 'fossato' && !b.ramp && this.hostile(u.owner, b.owner) && !this.open(b) && !this.dry.has(i) })
    if (at >= FILL.from) u.bundle = true
    else if (at < 0) delete u.bundle
  }

  /** Il fossato si colma a fascine e a palate; i genieri ci stendono una passerella. */
  private fillUp(u: Unit, b: Building, dt: number) {
    const d = UNITS[u.kind]
    if (u.breach === b.id) {
      if (!cut(this, u, b, dt)) return
      delete u.breach
      u.goal = null; u.post = u.tile
      this.paths.delete(u.id)
      return
    }
    if (d.digger) {
      if ((u.work = (u.work ?? 0) + dt) < FILL.plank) return
      delete u.work
      b.ramp = true; this.enemyField = null
      return
    }
    if (u.cd > 0) return
    b.hp -= u.bundle ? FILL.bundle : d.machine || d.mounted ? FILL.clumsy : FILL.spade
    delete u.bundle
    u.cd = FILL.gap
    if (b.hp > 0) return
    // colmo: ci si passa finché chi lo difende non lo riscava
    b.hp = fullHp(b); b.dig = 0; b.full = true; delete b.ramp
    this.rethink()
  }

  /** Colpo ravvicinato a un edificio. */
  private batter(u: Unit, b: Building, dt: number) {
    if (u.kind === 'sabotatore') return this.sabotage(u, b, dt)
    if (u.sneak && climb(this, u, b, dt)) return
    if ((b.kind === 'fossato' || u.breach === b.id) && this.s.rules?.tactics) return this.fillUp(u, b, dt)
    // la scala appoggiata resta: il muro diventa un passaggio
    if (u.kind === 'torreassedio' && b.kind === 'muro') {
      b.ramp = true; u.hp = 0; this.enemyField = null
      return
    }
    if (u.kind === 'scalatore') {
      if (b.kind === 'muro') { b.ramp = true; u.hp = 0; this.enemyField = null }
      return
    }
    if (u.cd > 0) return
    b.hp -= wear(this, u, b)
    u.cd = UNITS[u.kind].cooldown
    if (b.kind === 'pali' && UNITS[u.kind].mounted) u.hp -= GEAR.spikes
    if (b.hp <= 0) this.remove(b)
  }

  /** Quattro secondi di lavoro: apre la porta, guasta il granaio, o appicca il fuoco. */
  private sabotage(u: Unit, b: Building, dt: number) {
    if ((u.work = (u.work ?? 0) + dt) < 4) return
    delete u.work
    u.goal = null; u.post = u.tile; u.fought = this.s.time
    this.paths.delete(u.id)
    const them = this.s.players[b.owner]
    if (b.kind === 'porta') { b.ajar = this.s.time + 40; this.enemyField = null }
    else if (b.kind === 'pozzo') foul(this, b)
    else if (b.kind === 'granaio' && them) them.res.pane *= .5
    else if (b.kind === 'ponte') { delete b.raised; delete b.auto }
    else if (FLAMMABLE.includes(b.kind) && this.sky.rain < .4) this.ignite(b)
    else b.hp -= fullHp(b) * .2
    note(this, b.owner, b.kind === 'porta' ? 'Tradimento! Una porta è stata aperta' : b.kind === 'pozzo' ? 'Hanno avvelenato un pozzo: il fossato si svuota' : 'Un sabotatore è dentro il castello')
    note(this, u.owner, b.kind === 'porta' ? 'La porta è aperta per quaranta secondi' : b.kind === 'pozzo' ? 'Il pozzo è avvelenato' : 'Il sabotatore ha colpito')
    if (b.hp <= 0) this.remove(b)
  }

  private shoot(u: Unit, x: number, y: number, hot = false) {
    const max = UNITS[u.kind].splash || u.kind === 'mangano' ? SHOT_TIME * 3 : SHOT_TIME
    this.shots.push({ x1: u.x, y1: u.y, x2: x, y2: y, t: max, max, kind: u.kind, ...hot && { hot } })
  }

  private strike(u: Unit, target: Unit) {
    const d = UNITS[u.kind]
    const high = !!this.wallAt(u.tile, u.owner)
    const hit = (o: Unit) => {
      if (o.under || !mayStrike(this, u, o)) return
      const t = UNITS[o.kind]
      // le mura riparano; dall'alto, in mischia, si colpisce a metà
      const wall = this.wallAt(o.tile, o.owner)
      const cover = wall && !high ? (wall.kind === 'torre' ? 0.35 : 0.5) + WEARY.cover * this.worn() : d.range < 2 && high && !wall ? 0.5 : 1
      // la fascina ripara chi la porta; sul fondo del fossato non c'è riparo
      const lie = d.range <= 2 ? 1 : o.bundle ? FILL.cover : this.dry.has(o.tile) && this.occ.get(o.tile)?.kind === 'fossato' ? DITCH.open : 1
      const alive = o.hp > 0, hand = d.range <= 2 && !d.machine && !!this.s.players[u.owner]
      stick(this, u, o)
      const dmg = lie * d.dmg * edge(this, u, o) * impact(this, u, o) * wrath(this, u.owner, d.range <= 2) * (1 + RANK_BONUS * rankOf(u)) * cover * (this.inspired.has(u.id) ? LORD.edge + (skilled(this.s.players[u.owner], 'stendardo') ? SKILL.edge : 0) : 1) * ((this.s.players[u.owner]?.sortie ?? 0) > this.s.time ? SIEGE.edge : 1) * (d.pierce ? 1 : 1 - (t.armor ?? 0)) * (t.mounted ? d.antiCavalry ?? 1 : 1)
      // una macchina malridotta, raggiunta a piedi, cambia padrone
      if (alive && hand && t.machine && o.kind !== 'carovana' && o.hp - dmg <= t.hp * SEIZE && this.hands(u.owner) >= (t.crew ?? 1)) return this.seize(u, o)
      o.hp -= dmg
      o.fought = this.s.time
      if (alive && o.hp <= 0) {
        const before = rankOf(u), me = this.s.players[u.owner]
        if (hand && !t.machine && (me.prisoners ?? 0) < this.jailRoom(u.owner) && this.random() < JAIL.chance) {
          me.prisoners = (me.prisoners ?? 0) + 1
          this.s.stats[u.owner].jailed = (this.s.stats[u.owner].jailed ?? 0) + 1
        }
        u.kills = (u.kills ?? 0) + 1
        if (rankOf(u) > before) u.hp = Math.min(d.hp, u.hp + d.hp / 2)
      }
    }
    if (d.splash) {
      for (const o of this.s.units)
        if (this.hostile(u.owner, o.owner) && Math.hypot(o.x - target.x, o.y - target.y) <= d.splash) hit(o)
    } else hit(target)
    u.fought = this.s.time
    delete u.sneak
    if (d.range > 2) this.shoot(u, target.x, target.y, UNITS[target.kind].machine && BOWS.includes(u.kind) && light(this, u))
  }

  private seize(u: Unit, o: Unit) {
    if (this.s.stats[o.owner]) this.s.stats[o.owner].lost++
    this.s.stats[u.owner].seized = (this.s.stats[u.owner].seized ?? 0) + 1
    o.hp = Math.max(o.hp, UNITS[o.kind].hp * SEIZE)
    o.owner = u.owner
    o.goal = null; o.post = o.tile; o.cd = UNITS[o.kind].cooldown
    delete o.amove; delete o.patrol; delete o.hired
    this.paths.delete(o.id)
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
      if (!this.hostile(u.owner, b.owner) || isFlat(b.kind) || ((b.kind === 'fossato' || b.kind === 'ponte' || (u.ammo === 'fuoco' && (!FLAMMABLE.includes(b.kind) || (b.fire && !d.machine)))) && !only)) continue
      const [x, y] = centre(b)
      const dist = Math.hypot(x - u.x, y - u.y)
      if (dist <= best && dist >= (d.minRange ?? 0)) { best = dist; target = b }
    }
    if (!target) return false
    if (u.cd === 0) {
      this.shoot(u, ...centre(target), flaming(this, u))
      const lit = loose(this, u, target)
      target.hp -= wear(this, u, target)
      if (lit) this.ignite(target)
      if ((u.kind === 'catapulta' || u.kind === 'trabucco' || u.kind === 'mangano') && this.random() < FIRE.ignite) this.ignite(target)
      u.cd = d.cooldown * (tarred(this, u) ? ARROWS.slow : 1)
      if (target.hp <= 0) this.remove(target)
    }
    return true
  }

  private wallBetween(a: Unit, b: Unit) {
    const k = this.occ.get(idx(Math.round((a.x + b.x) / 2), Math.round((a.y + b.y) / 2)))
    return k?.kind === 'muro' || k?.kind === 'porta' || k?.kind === 'palizzata'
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
    if (!b || this.entry(u, b)) {
      if (this.claim(u, i)) this.settle(u, dt)
      else if ((u.wait += dt) > 1.5) this.swap(u, i)
      return
    }
    this.batter(u, b, dt)
  }
}
