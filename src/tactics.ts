/** Arte della guerra: imboscate, viveri, stanchezza, mine, dottrine, spie, soccorsi, vittorie alternative. */
import { WORD, NIGHT, RIDERS, AIMS, AMMO, Ammo, ARROWS, BOWS, BUILDINGS, CAGE, DOCTRINE, DOCTRINES, Doctrine, FIELD, FLAMMABLE, GEAR, MAP, MINE, RELIEF, ROCKS, SIEGE, SPY, SUPPLY, UNITS, WEARY } from './data'
import { HILL } from './climate'
import type { Building, Game, Unit } from './game'
import { idx } from './path'
import { mood, note } from './world'
import { tickTunnels } from './gallerie'
import { edges, type SpyJob } from './state'
import { boon } from './bylaws'
import { ear } from './notte'

const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
const middle = (b: Building) => { const c = (BUILDINGS[b.kind].size - 1) / 2; return { x: b.x + c, y: b.y + c } }
const keepOf = (g: Game, p: number) => g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
const STONE = ['muro', 'porta', 'torre']
/** Le macchine che tirano a parabola: scelgono cosa tirare. */
export const LOBS = ['catapulta', 'trabucco']

/** Da quando ha combattuto l'ultima volta. */
const calm = (g: Game, u: Unit) => g.s.time - (u.fought ?? -1e9)

/** C'è luce lì vicino? */
const lit = (g: Game, x: number, y: number) => g.s.buildings.some(b => (b.kind === 'braciere' || b.fire) && Math.hypot(b.x - x, b.y - y) < 6)

/** `o` è nascosto agli occhi di `team`: nel bosco, o è un sabotatore. */
export function hiddenFrom(g: Game, o: Unit, team: (owner: number) => boolean) {
  if (o.under) return true
  // chi striscia al buio: lo sente solo chi è vicino, e un po' prima chi sta di guardia; dentro la luce di un fuoco lo vedono tutti
  if (o.sneak && g.sky.dark > NIGHT.from && calm(g, o) >= 4)
    return !(lit(g, o.x, o.y) && g.s.units.some(u => u.hp > 0 && team(u.owner) && far(u, o) < NIGHT.torch)) && !g.s.units.some(u => u.hp > 0 && u.kind !== 'carovana' && team(u.owner) && Math.abs(u.x - o.x) < NIGHT.torch && Math.abs(u.y - o.y) < NIGHT.torch && far(u, o) < ear(g, u, o.owner))
  const sneak = o.kind === 'sabotatore'
  if ((!sneak && !(g.s.rules?.tactics && g.terrain[o.tile] === 'bosco' && !UNITS[o.kind].machine)) || calm(g, o) < 4) return false
  const r = sneak ? g.sky.dark > .4 && !lit(g, o.x, o.y) ? 2 : 5 : FIELD.hide
  return !g.s.units.some(u => u.hp > 0 && team(u.owner) && Math.abs(u.x - o.x) < r && Math.abs(u.y - o.y) < r && far(u, o) < r)
}

const embers = (g: Game, u: Unit) => (u.kind === 'arciere' || u.kind === 'giannizzero' || RIDERS.includes(u.kind)) && g.sky.rain < .4 &&
  g.s.buildings.some(b => b.kind === 'braciere' && !g.foes(b.owner, u.owner) && far(b, u) <= GEAR.ember)
/** Frecce incendiarie a comando: non sotto la pioggia. */
export const tarred = (g: Game, u: Unit) => u.ammo === 'fuoco' && BOWS.includes(u.kind) && g.sky.rain < .4
/** Le frecce accese: a comando, o passate nel braciere. */
export const flaming = (g: Game, u: Unit) => tarred(g, u) || embers(g, u)
/** Si accende la freccia; vicino a un braciere non costa niente. Falso se è spenta, o se manca la stoppa: allora si torna alle frecce comuni. */
export function light(g: Game, u: Unit): boolean {
  if (embers(g, u)) return true
  if (!tarred(g, u)) return false
  if (g.canAfford(ARROWS.cost, u.owner)) { g.spend(ARROWS.cost, u.owner); return true }
  delete u.ammo
  note(g, u.owner, 'Stoppa e pece finite: si torna alle frecce comuni')
  return false
}

/** Quanto cambia un colpo di `u` su `o`, oltre a gradi e mura. */
export function edge(g: Game, u: Unit, o: Unit) {
  const d = UNITS[u.kind], t = UNITS[o.kind], way = g.s.players[u.owner]?.doctrine
  let k = 1 - SUPPLY.tired * (u.tired ?? 0) / 100
  if (u.hungry) k *= SUPPLY.weak
  if (way === 'cavalleria' && d.mounted) k *= DOCTRINE.charge
  if (way === 'assedio' && d.machine) k *= DOCTRINE.siege
  if (t.machine && flaming(g, u)) k *= GEAR.scorch
  if (u.ammo === 'carogne') k *= .3
  if (g.s.rules?.tactics) {
    if (d.range > 2 && !d.machine) k *= 1 - FIELD.rainShot * g.sky.rain
    const relief = g.relief!
    if (relief[u.tile] === HILL && relief[o.tile] !== HILL) k *= FIELD.hillEdge
    // il primo colpo dal bosco coglie di sorpresa
    if (g.terrain[u.tile] === 'bosco' && calm(g, u) > FIELD.calm && !d.machine) k *= FIELD.ambush
  }
  if (u.sneak && calm(g, u) > FIELD.calm && !d.machine) k *= NIGHT.edge
  // chiusi fra due porte, sotto il tiro di tutti
  if (d.range > 2 && g.pinned.has(o.id)) k *= CAGE.cross
  if (d.range > 2 && !d.splash && !t.machine) {
    const board = g.s.units.find(p => p.kind === 'pavese' && p.hp > 0 && !g.foes(p.owner, o.owner) && far(p, o) < GEAR.shield)
    if (board) { board.hp -= d.dmg * GEAR.wear; k *= GEAR.cover }
  }
  return k
}

/** Danno a un edificio, contando dottrine e munizioni. */
export function wear(g: Game, u: Unit, b: Building) {
  const d = UNITS[u.kind]
  let k = 1 + WEARY.stone * g.worn() + (g.worn() === 1 ? Math.max(0, g.s.time - WEARY.from - WEARY.fade) / WEARY.rot : 0)
  if (d.machine && g.s.players[u.owner]?.doctrine === 'assedio') k *= DOCTRINE.siege
  if (STONE.includes(b.kind) && g.s.players[b.owner]?.doctrine === 'fortezza') k *= DOCTRINE.wall
  // la stoppa pesa: la freccia accesa buca poco, è il fuoco che fa il danno
  if (u.ammo === 'fuoco') k *= .4
  if (u.ammo === 'carogne') k *= .1
  if (u.hungry && !d.machine) k *= SUPPLY.weak
  return d.dmg * d.siege * k
}

/** Prima del tiro si paga la munizione: se manca si torna alle pietre. Vero se il colpo incendia. */
export function loose(g: Game, u: Unit, b: Building): boolean {
  if (BOWS.includes(u.kind)) return light(g, u) && g.random() < GEAR.burn
  if (!u.ammo) return false
  const cost = AMMO[u.ammo].cost, me = g.s.players[u.owner]
  if (!me || !g.canAfford(cost, u.owner)) { delete u.ammo; if (me) note(g, u.owner, 'Munizioni speciali finite: si torna alle pietre'); return false }
  g.spend(cost, u.owner)
  const them = g.s.players[b.owner]
  if (u.ammo === 'carogne' && them) {
    mood(g, b.owner, 'Peste', -10, 45)
    them.pop = Math.max(g.crewUsed(b.owner) + 1, them.pop - .6)
  }
  return u.ammo === 'fuoco'
}

// --- comandi ---

export function rocksError(g: Game, x: number, y: number, p: number): string | null {
  const b = g.occ.get(idx(x, y))
  if (g.s.over) return 'Partita finita'
  if (!b || b.owner !== p || !STONE.includes(b.kind)) return 'Serve un tuo muro, una porta o una torre'
  if (b.rocks) return 'Massi già pronti'
  return g.canAfford(ROCKS.cost, p) ? null : 'Risorse insufficienti'
}
export function stack(g: Game, x: number, y: number, p: number) {
  const err = rocksError(g, x, y, p)
  if (err) return err
  g.spend(ROCKS.cost, p)
  g.occ.get(idx(x, y))!.rocks = { left: ROCKS.uses, cd: 0 }
  return null
}
/** I massi cadono da soli su chi arriva sotto, se lassù o a ridosso c'è qualcuno. */
export function topple(g: Game, b: Building, dt: number) {
  const r = b.rocks!, at = middle(b)
  r.cd = Math.max(0, r.cd - dt)
  if (r.cd > 0) return
  if (!r.left) return void delete b.rocks
  const reach = ROCKS.radius + at.x - b.x
  const under = g.s.units.filter(u => u.hp > 0 && g.hostile(b.owner, u.owner) && far(u, at) <= reach)
  if (!under.length || !g.s.units.some(u => u.owner === b.owner && !UNITS[u.kind].machine && far(u, at) <= reach + .6)) return
  for (const u of under) u.hp -= ROCKS.dmg
  r.left--
  r.cd = ROCKS.gap
}

export function load(g: Game, ids: number[], v: Ammo, p: number) {
  const chosen = new Set(ids), men = g.s.units.filter(u => u.owner === p && chosen.has(u.id) && (LOBS.includes(u.kind) || (v !== 'carogne' && BOWS.includes(u.kind))))
  if (!men.length) return v === 'carogne' ? 'Servono catapulte o trabucchi' : 'Servono arcieri, balestrieri o catapulte'
  for (const u of men) if (v === 'pietra') delete u.ammo; else u.ammo = v
  return null
}

export function mine(g: Game, ids: number[], x: number, y: number, p: number): string | null {
  const b = g.occ.get(idx(x, y)), chosen = new Set(ids)
  if (!b || !STONE.includes(b.kind) || !g.hostile(p, b.owner)) return 'Scegliete un muro, una porta o una torre nemica'
  if (g.s.units.some(u => u.owner === p && u.dig?.to === b.id)) return 'Qui si scava già'
  const at = middle(b)
  const man = g.s.units.filter(u => u.owner === p && chosen.has(u.id) && u.kind === 'geniere' && !u.dig).sort((a, c) => far(a, at) - far(c, at))[0]
  if (!man) return 'Serve un geniere libero'
  const k = MINE.from / Math.max(MINE.from, far(man, at))
  const spot = g.freeNear(Math.round(at.x + (man.x - at.x) * k), Math.round(at.y + (man.y - at.y) * k), new Set())
  g.order([man.id], spot % MAP, Math.floor(spot / MAP), p)
  man.dig = { to: b.id, t: 0 }
  return null
}

export function doctrineError(g: Game, p: number): string | null {
  const own = g.owned(p)
  if (g.s.players[p].doctrine) return 'Dottrina già scelta'
  if (g.s.time < DOCTRINE.after && !g.training()) return `Dal quarto minuto`
  if (!own.some(b => b.kind === 'caserma') || !own.some(b => b.kind === 'officina')) return 'Servono caserma e officina'
  return g.canAfford(DOCTRINE.cost, p) ? null : 'Risorse insufficienti'
}
export function follow(g: Game, v: Doctrine, p: number) {
  const err = doctrineError(g, p)
  if (err) return err
  g.spend(DOCTRINE.cost, p)
  g.s.players[p].doctrine = v
  note(g, p, `Dottrina: ${DOCTRINES[v].name}`)
  return null
}

export function spyError(g: Game, p: number, to: number, v: SpyJob): string | null {
  const me = g.s.players[p], you = g.s.players[to]
  if (!you || you.out || !g.foes(p, to)) return 'Nessuno da spiare'
  if (!g.owned(p).some(b => b.kind === 'taverna' && b.active)) return 'Serve una taverna aperta'
  if (me.spy) return 'Una spia è già in viaggio'
  if ((me.spyBack ?? 0) > g.s.time) return 'Le spie sono appena rientrate'
  if (v === 'parola' && !g.s.buildings.some(b => b.kind === 'porta' && b.owner === to)) return 'Non ha porte'
  return me.res.oro < SPY[v] ? 'Oro insufficiente' : null
}
export function sendSpy(g: Game, p: number, to: number, v: SpyJob) {
  const err = spyError(g, p, to, v)
  if (err) return err
  const me = g.s.players[p]
  me.res.oro -= SPY[v]
  me.spy = { to, v, until: g.s.time + SPY.time }
  return null
}
function spies(g: Game, p: number) {
  const me = g.s.players[p], job = me.spy, t = g.s.time
  if (me.news && me.news.until <= t) delete me.news
  if (!job || job.until > t) return
  delete me.spy
  me.spyBack = t + SPY.again
  const you = g.s.players[job.to]
  if (!you || you.out) return
  const eyes = g.owned(job.to).filter(b => b.kind === 'taverna' && b.active).length
  if (g.random() < SPY.risk * Math.min(3, 1 + eyes)) {
    note(g, p, 'La spia è stata scoperta')
    note(g, job.to, 'Una spia è stata scoperta tra i vostri')
    resent(g, job.to, p)
    return
  }
  if (job.v === 'spia') {
    me.news = { to: job.to, until: t + SPY.news }
    note(g, p, 'La spia è dentro: vedete il suo regno')
    return
  }
  if (job.v === 'parola') { me.word = { to: job.to, until: t + WORD.lasts }; note(g, p, `La spia torna con la parola d’ordine: vale ${WORD.lasts} secondi. Di notte, vicino a una porta, basta dirla`); return }
  const barn = g.owned(job.to).find(b => b.kind === 'granaio'), wood = g.owned(job.to).filter(b => FLAMMABLE.includes(b.kind))
  if (barn && g.random() < .5) { you.res.pane *= .6; note(g, p, 'La spia ha guastato le scorte di pane') }
  else if (wood.length) { g.ignite(wood[Math.floor(g.random() * wood.length)]); note(g, p, 'La spia ha appiccato un incendio') }
  note(g, job.to, 'Qualcuno ha sabotato il vostro regno')
}

/** Un torto si ricorda quanto vuole il carattere del signore. */
export function resent(g: Game, who: number, whom: number) {
  const you = g.s.players[who], bot = g.s.bots?.find(b => b.p === who)
  if (!you) return
  you.grudge = [...new Set([...(you.grudge ?? []), whom])]
  you.resent = { ...you.resent, [whom]: g.s.time + (bot ? g.temper(bot).memory : 300) }
}
function forgive(g: Game, p: number) {
  const me = g.s.players[p]
  for (const [q, t] of Object.entries(me.resent ?? {})) if (t <= g.s.time) {
    delete me.resent![+q]
    me.grudge = me.grudge?.filter(o => o !== +q)
  }
}

export function reliefError(g: Game, p: number): string | null {
  const me = g.s.players[p]
  if (me.siege === undefined) return 'Serve un assedio'
  if (me.relief !== undefined) return 'I soccorsi sono in marcia'
  if ((me.reliefBack ?? 0) > g.s.time) return 'Nessuno può ancora venire'
  return me.res.oro < RELIEF.cost ? 'Oro insufficiente' : null
}
export function callRelief(g: Game, p: number) {
  const err = reliefError(g, p)
  if (err) return err
  const me = g.s.players[p]
  me.res.oro -= RELIEF.cost
  me.relief = g.s.time + RELIEF.time
  me.reliefBack = g.s.time + RELIEF.again
  return null
}
function arrive(g: Game, p: number) {
  const me = g.s.players[p], keep = keepOf(g, p)
  if (me.relief === undefined || me.relief > g.s.time) return
  delete me.relief
  if (!keep) return
  const [x, y] = edges(keep)[0]
  const ids: number[] = []
  for (let i = 0; i < RELIEF.men; i++) {
    const spot = g.freeNear(x, y, new Set(g.s.units.map(u => u.tile)))
    ids.push(g.spawn(i % 4 === 3 ? 'cavaliere' : i % 2 ? 'arciere' : 'lanciere', spot % MAP, Math.floor(spot / MAP), p, true).id)
  }
  g.order(ids, keep.x + 1, keep.y + 5, p, 'attacca')
  note(g, p, 'Arrivano i soccorsi!')
}

// --- vittorie alternative ---

const WORTH: Partial<Record<string, number>> = { giardino: 2, cappella: 7, taverna: 4, stendardo: 3, torre: 3, granaio: 3, mercato: 4 }
/** Prestigio di un regno: quel che si vede da lontano. */
export function renown(g: Game, p: number) {
  const own = new Map<string, number>()
  for (const b of g.owned(p)) own.set(b.kind, (own.get(b.kind) ?? 0) + 1)
  // più di quattro uguali non stupiscono nessuno
  const works = [...own].reduce((n, [k, c]) => n + (WORTH[k] ?? 0) * Math.min(4, c), 0)
  const fame = g.soldiers(p).reduce((n, u) => n + Math.min(7, u.kills ?? 0), 0)
  return Math.floor(works + Math.min(40, fame) + g.s.players[p].pop / 4 + (g.s.sites?.filter(w => w.owner === p).length ?? 0) * 8 + Math.max(0, g.s.players[p].morale - 60) / 4)
}
/** Quanto manca: [attuale, richiesto], del regno migliore della squadra. */
export function aimProgress(g: Game, p: number): [number, number] | null {
  const aim = g.s.aim
  if (!aim || aim === 'rocche') return null
  const mates = g.s.players.map((_, q) => q).filter(q => !g.foes(p, q) && !g.s.players[q].out)
  const need = AIMS[aim].need
  if (aim === 'oro') return [Math.max(0, ...mates.map(q => g.s.players[q].res.oro)), need]
  if (aim === 'prestigio') return [Math.max(0, ...mates.map(q => renown(g, q))), need]
  return [g.s.reign?.[g.team(p)] ?? 0, need]
}
function crown(g: Game, dt: number) {
  const s = g.s
  if (!s.aim || s.aim === 'rocche' || s.over || s.mode === 'solo') return
  const teams = new Set(s.players.map((_, p) => p).filter(p => !s.players[p].out).map(p => g.team(p)))
  if (s.aim === 'luoghi') {
    const all = s.sites?.length ?? 0
    s.reign ??= {}
    for (const t of teams) {
      const held = s.sites?.filter(w => w.owner >= 0 && g.team(w.owner) === t).length ?? 0
      s.reign[t] = all && held >= Math.max(1, all - 1) ? (s.reign[t] ?? 0) + dt : Math.max(0, (s.reign[t] ?? 0) - dt)
    }
  }
  for (const p of s.players.keys()) {
    if (s.players[p].out) continue
    const now = aimProgress(g, p)
    if (now && now[0] >= now[1]) { s.over = 'vittoria'; s.winner = g.team(p); s.won = s.aim; return }
  }
}

// --- fasi dell'assedio ---

export const PHASES = ['Accampamento', 'Bombardamento', 'Breccia', 'Assalto'] as const
/** A che punto è l'assedio di `p` contro la rocca più vicina ai suoi, o null. */
export function siegePhase(g: Game, p: number): { to: number; step: number } | null {
  const men = g.s.units.filter(u => u.owner === p && u.kind !== 'signore' && UNITS[u.kind].dmg)
  for (const keep of g.s.buildings) {
    if (keep.kind !== 'rocca' || !g.hostile(p, keep.owner)) continue
    const at = { x: keep.x + 1, y: keep.y + 1 }, near = men.filter(u => far(u, at) < SIEGE.far + 4)
    if (near.length < SIEGE.least) continue
    const close = (b: { x: number; y: number }, r: number) => far(b, at) < r
    if (near.filter(u => close(u, 9)).length >= 3) return { to: keep.owner, step: 3 }
    if (g.s.rubble?.some(r => close({ x: r.i % MAP, y: Math.floor(r.i / MAP) }, 18))) return { to: keep.owner, step: 2 }
    if (near.some(u => UNITS[u.kind].machine && UNITS[u.kind].range > 2)) return { to: keep.owner, step: 1 }
    return { to: keep.owner, step: 0 }
  }
  return null
}

// --- due volte al secondo ---

function dig(g: Game, step: number) {
  tickTunnels(g, step)
  for (const u of g.s.units) {
    if (!u.dig || u.dig.fight || u.goal !== null || u.hp <= 0) continue
    const b = g.s.buildings.find(b => b.id === u.dig!.to)
    if (!b || !g.hostile(u.owner, b.owner) || far(u, middle(b)) > MINE.from + 4) { delete u.dig; continue }
    // un geniere del difensore vicino alle mura trova la galleria
    if (u.dig.t > 6 && g.s.units.some(o => o.hp > 0 && o.owner === b.owner && o.kind === 'geniere' && far(o, middle(b)) < MINE.counter)) {
      delete u.dig
      u.hp -= MINE.hurt
      note(g, u.owner, 'Contromina! La galleria è crollata sui vostri')
      note(g, b.owner, 'La galleria nemica è stata scoperta e fatta crollare')
      continue
    }
    if ((u.dig.t += step) < MINE.time) continue
    delete u.dig
    const at = middle(b)
    const tally = g.s.stats[u.owner]
    if (tally) tally.mines = (tally.mines ?? 0) + 1
    note(g, u.owner, 'La mina ha ceduto: le mura crollano!')
    note(g, b.owner, 'Le mura crollano: scavavano sotto di voi')
    for (const o of g.s.buildings.filter(o => o.owner === b.owner && STONE.includes(o.kind) && far(middle(o), at) <= MINE.blast)) { o.hp = 0; g.remove(o) }
  }
}

/** Trappole: chi ci mette il piede cade; gli esploratori le vedono prima. */
function traps(g: Game) {
  for (const b of g.s.buildings.filter(b => b.kind === 'trappola')) {
    const prey = g.s.units.filter(u => u.hp > 0 && g.hostile(b.owner, u.owner) && far(u, b) < .9)
    if (prey.length) {
      for (const u of prey) u.hp -= GEAR.pit
      note(g, b.owner, 'Una trappola è scattata')
      g.remove(b)
      continue
    }
    for (const u of g.s.units) if (u.kind === 'esploratore' && u.owner >= 0 && g.hostile(b.owner, u.owner) && far(u, b) < GEAR.scout && !b.seen?.includes(g.team(u.owner)))
      b.seen = [...(b.seen ?? []), g.team(u.owner)]
  }
}

/** Lo stendardo lasciato solo passa a chi lo raggiunge. */
function banners(g: Game) {
  for (const b of g.s.buildings) {
    if (b.kind !== 'stendardo') continue
    const near = g.s.units.filter(u => u.hp > 0 && u.owner >= 0 && !UNITS[u.kind].machine && far(u, b) < 1.8)
    const taker = near.find(u => g.hostile(u.owner, b.owner))
    if (!taker || near.some(u => !g.foes(u.owner, b.owner))) continue
    note(g, b.owner, 'Hanno preso il vostro stendardo!')
    b.owner = taker.owner
    note(g, b.owner, 'Lo stendardo nemico è vostro')
  }
}

function healers(g: Game) {
  for (const u of g.s.units) {
    if (u.kind !== 'medico' || u.hp <= 0) continue
    const hurt = g.s.units.filter(o => o !== u && o.hp > 0 && !g.foes(o.owner, u.owner) && !UNITS[o.kind].machine && o.hp < UNITS[o.kind].hp && far(o, u) < 14)
    for (const o of hurt) if (calm(g, o) > 4 && far(o, u) <= GEAR.cure) o.hp = Math.min(UNITS[o.kind].hp, o.hp + GEAR.heal)
    // fermo e senza nessuno da curare, va lui dal ferito più vicino
    if (u.goal !== null || hurt.some(o => far(o, u) <= GEAR.cure)) continue
    const next = hurt.filter(o => calm(g, o) > 4).sort((a, b) => far(a, u) - far(b, u))[0]
    if (next) { const spot = g.freeNear(Math.round(next.x), Math.round(next.y), new Set(g.s.units.map(o => o.tile))); g.order([u.id], spot % MAP, Math.floor(spot / MAP), u.owner) }
  }
}

function tents(g: Game, step: number) {
  for (const b of g.s.buildings) if (b.kind === 'tenda')
    for (const u of g.s.units)
      if (!g.foes(u.owner, b.owner) && !UNITS[u.kind].machine && u.hp > 0 && u.hp < UNITS[u.kind].hp && calm(g, u) > FIELD.calm && far(u, b) < SUPPLY.camp) u.hp = Math.min(UNITS[u.kind].hp, u.hp + step)
}

function supply(g: Game, step: number) {
  const s = g.s
  const homes = s.buildings.filter(b => b.kind === 'rocca' || b.kind === 'tenda' || (b.kind === 'locanda' && b.active)), carts = s.units.filter(u => u.kind === 'salmeria' && u.hp > 0)
  const hungry = new Map<number, Unit>()
  for (const u of s.units) {
    const me = s.players[u.owner]
    if (!me || me.out || u.hp <= 0 || UNITS[u.kind].machine) continue
    // stanchezza
    const busy = calm(g, u) < 3
    const home = homes.find(b => !g.foes(b.owner, u.owner) && far(b, u) < (b.kind === 'rocca' ? SUPPLY.home : SUPPLY.camp))
    const rate = busy ? 1.2 : u.goal !== null ? UNITS[u.kind].mounted ? .2 : .3 : home ? -5 : -2
    const tired = Math.max(0, Math.min(100, (u.tired ?? 0) + (rate > 0 && boon(g, u.owner, 'pellicce') ? 0 : rate) * step))
    if (tired) u.tired = Math.round(tired * 10) / 10; else delete u.tired
    // viveri: da casa e dalla tenda si mangia del regno, lontano dal carro
    u.fed ??= s.time
    const eat = SUPPLY.eat * step
    if (home?.kind === 'rocca' || s.sites?.some(w => w.owner >= 0 && !g.foes(w.owner, u.owner) && far(w, u) < 8)) u.fed = s.time
    else if (home && me.res.pane > eat) { me.res.pane -= eat; u.fed = s.time }
    else {
      const cart = carts.find(c => c.owner === u.owner && (c.load ?? 0) > eat && far(c, u) < SUPPLY.cart)
      if (cart) { cart.load! -= eat; u.fed = s.time }
    }
    const without = s.time - u.fed
    if (without > 15 && !hungry.has(u.owner)) hungry.set(u.owner, u)
    if (without < SUPPLY.grace) { delete u.hungry; continue }
    if (!u.hungry && !s.units.some(o => o.owner === u.owner && o.hungry)) note(g, u.owner, 'Truppe senza viveri: mandate una salmeria o piantate un accampamento')
    u.hungry = true
    u.hp = Math.max(Math.min(u.hp, UNITS[u.kind].hp * SUPPLY.floor), u.hp - .5 * step)
  }
  // i carri fanno la spola da soli
  for (const c of carts) {
    const me = s.players[c.owner], keep = keepOf(g, c.owner)
    if (!me || !keep) continue
    c.load ??= 0
    const home = far(c, keep) < 12
    if (home && c.load < SUPPLY.load && me.res.pane > 30) { const n = Math.min(10, SUPPLY.load - c.load, me.res.pane - 30); c.load += n; me.res.pane -= n }
    if (c.goal !== null) continue
    if (c.load < 2 && !home) { const spot = g.freeNear(keep.x + 1, keep.y + 5, new Set()); g.order([c.id], spot % MAP, Math.floor(spot / MAP), c.owner); continue }
    const who = hungry.get(c.owner)
    if (!who || c.load < SUPPLY.load * .5 || far(who, c) < SUPPLY.cart - 2) continue
    const spot = g.freeNear(Math.round(who.x), Math.round(who.y), new Set(s.units.map(u => u.tile)))
    g.order([c.id], spot % MAP, Math.floor(spot / MAP), c.owner)
  }
}

export function tickTactics(g: Game, step: number, beat: number) {
  dig(g, step)
  traps(g)
  if (beat % 2) return
  // il resto basta una volta al secondo
  banners(g)
  healers(g); healers(g)
  tents(g, step * 2)
  if (g.s.rules?.supply) supply(g, step * 2)
  g.s.players.forEach((me, p) => { if (!me.out) { spies(g, p); arrive(g, p); forgive(g, p) } })
  crown(g, step * 2)
}
