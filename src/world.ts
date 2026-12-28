/** Oltre le mura: accerchiamenti, signori in campo, coraggio, luoghi contesi, eventi, trattative, piante. */
import { bridgesOf } from './fiumi'
import { swear, tickVassals } from './vassalli'
import { bind, join, plead, homage, shield, tickLeague } from './leghe'
import { tickWards } from './mastio'
import { BKind, GRADES, LOCKS, BUILDINGS, HEIRS, CHOICES, ChoiceId, FLAMMABLE, GEAR, HIRE, LORD, LORDS, MAP, SMALL, NERVE, PACT, SIEGE, SITES, UNITS, Res, SiteKind, UKind } from './data'
import type { Game, Bot, Spot, Offer, Terrain, Unit } from './game'
import { RAIDERS } from './state'
import { decodePlan } from './plan'
import { growth } from './advice'
import { massif } from './land'
import { SKILL, SKILLS, SkillId, skilled } from './skills'
import { resent, tickTactics } from './tactics'
import { idx, inside } from './path'
import { tickDrills, inDrill } from './manoeuvres'
import { begin, dare, refused, tickDuel } from './duel'
import { tickFeasts } from './feasts'
import { tickJoust } from './joust'
import { tickBridges, tickMoats } from './moat'
import { tickWaters } from './acque'
import { tickSnares } from './barbacane'
import { rivalOf, sow, tickIntrigue } from './intrigue'
import { dread, FAME, fameOf, mercy, renown } from './fame'
import { boon, tickBylaws } from './bylaws'
import { tickBell } from './campana'
import { tickYard } from './cantiere'
import { tickBeacons } from './faro'
import { tickBoroughs } from './borghi'
import { tickFairs } from './fiere'
import { tickCaravans } from './carovane'
import { tickRemarks } from './remarks'
import { refuge, tickDens } from './briganti'
import { tickContest } from './gara'
import { tickDogs } from './cani'
import { tickWords } from './parola'
import { tickRoads } from './strade'
import { tickCaptives } from './taglie'
import { tickNight } from './notte'

const STEP = .5
export const keepOf = (g: Game, p: number) => g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
const fighters = (g: Game, p: number) => g.soldiers(p).filter(u => u.kind !== 'signore' && u.hp > 0)
/** Quanto pesa un esercito. */
export const realmName = (g: Game, p: number) => {
  const bot = g.s.bots?.find(b => b.p === p)
  return bot ? LORDS[bot.lord].name : `Giocatore ${p + 1}`
}
export const weigh = (men: Unit[]) => men.reduce((n, u) => n + u.hp * UNITS[u.kind].dmg / UNITS[u.kind].cooldown / 100, 0)
export const might = (g: Game, p: number) => weigh(fighters(g, p))
/** Quante volte le forze di chi si difende: sotto, un assalto quasi sempre fallisce. Tarato su ventidue assalti simulati contro tutti i signori. */
export const ENOUGH = 2.5
/** Come si legge: «×1,8». */
export const times = (n: number) => `×${n < 10 ? n.toFixed(1).replace('.', ',') : Math.round(n)}`
/** Queste forze a confronto con quelle della rocca nemica più debole. Niente, se la nebbia le nasconde. */
export function odds(g: Game, p: number, men: Unit[]): { to: number; ratio: number } | null {
  if (g.s.rules?.fog || g.s.mode === 'solo' || g.s.training) return null
  const foes = g.s.players.map((_, o) => o).filter(o => !g.s.players[o].out && g.hostile(p, o)).map(to => ({ to, ratio: weigh(men) / Math.max(1, might(g, to)) }))
  return foes.sort((a, b) => b.ratio - a.ratio)[0] ?? null
}

export function note(g: Game, p: number, text: string) {
  const me = g.s.players[p]
  if (me && !g.isBot(p)) me.note = { n: (me.note?.n ?? 0) + 1, text }
}
export function mood(g: Game, p: number, name: string, v: number, time: number) {
  const me = g.s.players[p]
  me.moods = [...(me.moods ?? []).filter(m => m.name !== name), { name, v, until: g.s.time + time }]
}

// --- luoghi contesi ---

/** Posti equi tra i regni: lontani dalle rocche e circa a metà strada. */
export function chooseSites(terrain: Terrain[], keeps: Spot[]): { x: number; y: number; kind: SiteKind }[] {
  const free = (x: number, y: number) => {
    for (let j = -1; j < 3; j++) for (let i = -1; i < 3; i++) if (!inside(x + i, y + j) || terrain[idx(x + i, y + j)] !== 'erba') return false
    return true
  }
  const spots: [number, number, number][] = []
  for (let y = 10; y < MAP - 11; y += 2)
    for (let x = 10; x < MAP - 11; x += 2) {
      const d = keeps.map(([kx, ky]) => Math.hypot(x - kx - .5, y - ky - .5)).sort((a, b) => a - b)
      if (d[0] < 24 || !free(x, y)) continue
      spots.push([keeps.length > 1 ? (d[1] - d[0]) * 2 + d[0] * .4 : Math.abs(d[0] - 30), x, y])
    }
  const kinds = (Object.keys(SITES) as SiteKind[]).filter(k => k !== 'passo'), out: { x: number; y: number; kind: SiteKind }[] = []
  for (const [, x, y] of spots.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1])) {
    if (out.length >= Math.min(6, keeps.length + 1)) break
    if (out.every(o => Math.hypot(o.x - x, o.y - y) > 20)) out.push({ x, y, kind: kinds[out.length % kinds.length] })
  }
  if (MAP > SMALL) for (const [kx, ky] of keeps) {
    // nella mappa grande ogni regno ne ha anche uno vicino a casa
    const from = ([, x, y]: [number, number, number]) => Math.hypot(x - kx - .5, y - ky - .5)
    const own = spots.filter(s => from(s) < 46 && from(s) > 32 && out.every(o => Math.hypot(o.x - s[1], o.y - s[2]) > 20)).sort((a, b) => Math.abs(from(a) - 38) - Math.abs(from(b) - 38))[0]
    if (own) out.push({ x: own[1], y: own[2], kind: kinds[out.length % kinds.length] })
  }
  // una dogana in ogni gola fra i monti: chi la tiene tiene il passo
  if (MAP > SMALL) for (const [x, y] of gaps(terrain, keeps)) if (out.every(o => Math.hypot(o.x - x, o.y - y) > 16)) out.push({ x, y, kind: 'dogana' })
  // i ponti di pietra si contendono sempre
  for (const b of bridgesOf(terrain)) out.push({ x: b.x, y: b.y, kind: 'passo' })
  return out
}

/** Le strettoie fra due monti veri, larghe abbastanza da passarci accanto: due al massimo, una specchio dell'altra. */
export function gaps(terrain: Terrain[], keeps: Spot[]): Spot[] {
  const { deep, top } = massif(terrain), out: [number, number, number][] = []
  if (top < 120) return []
  const reach = (x: number, y: number, dx: number, dy: number) => { for (let d = 1; d <= 9; d++) { const a = x + dx * d, b = y + dy * d; if (!inside(a, b)) return 0; if (deep[idx(a, b)]) { for (let e = d; e < d + 6; e++) if (inside(x + dx * e, y + dy * e) && deep[idx(x + dx * e, y + dy * e)] >= 3.4) return d; return 0 } } return 0 }
  for (let y = 24; y < MAP - 24; y++) for (let x = 24; x < MAP - 24; x++) {
    const near = keeps.map(([a, b]) => Math.hypot(x - a, y - b)).sort((a, b) => a - b)
    if (near[0] < 34) continue
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const a = reach(x, y, dx, dy), b = reach(x, y, -dx, -dy), wide = a + b
      if (!a || !b || wide < 8 || Math.abs(a - b) > 2) continue
      let free = true
      for (let j = -1; j < 3 && free; j++) for (let i = -1; i < 3; i++) if (terrain[idx(x + i, y + j)] !== 'erba' && terrain[idx(x + i, y + j)] !== 'bosco') { free = false; break }
      if (free) out.push([Math.abs((near[1] ?? near[0]) - near[0]) + wide * 2, x, y])
    }
  }
  const best = out.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1])[0]
  if (!best) return []
  const [, x, y] = best, mx = MAP - 2 - x, my = MAP - 2 - y
  // il bosco sotto alla dogana si taglia; la gemella c'è solo se il terreno lo permette
  const twin = Math.hypot(mx - x, my - y) > 20 && [0, 1].every(j => [0, 1].every(i => !deep[idx(mx + i, my + j)] && terrain[idx(mx + i, my + j)] !== 'acqua' && terrain[idx(mx + i, my + j)] !== 'guado'))
  return twin ? [[x, y], [mx, my]] : keeps.length === 1 ? [[x, y]] : []
}

function hold(g: Game) {
  for (const w of g.s.sites ?? []) {
    const near = g.s.units.filter(u => u.hp > 0 && u.kind !== 'carovana' && u.den === undefined && Math.hypot(u.x - w.x - .5, u.y - w.y - .5) < 5)
    const first = near[0]
    if (!first || near.some(u => g.hostile(u.owner, first.owner))) continue
    // chi lo tiene già (o un alleato) lo rassicura; in tregua non si tocca
    if (w.owner >= 0 && !g.hostile(w.owner, first.owner)) { w.grip = 0; continue }
    if (first.owner === RAIDERS) { w.owner = -2; w.grip = 0; continue }
    if (w.by !== first.owner) { w.by = first.owner; w.grip = 0 }
    if ((w.grip += STEP * Math.min(2, .5 + near.length / 4)) < SIEGE.grip) continue
    if (w.owner >= 0) note(g, w.owner, `${SITES[w.kind].name}: perso`)
    w.owner = first.owner
    w.grip = 0
    note(g, w.owner, `${SITES[w.kind].name}: ora è vostro`)
  }
}

// --- accerchiamento ---

/** Dalla rocca si riesce ancora a uscire? Se no, le caselle ancora raggiungibili. */
export function encircled(g: Game, p: number): Uint8Array | null {
  const keep = keepOf(g, p)
  if (!keep) return null
  const cx = keep.x + 1, cy = keep.y + 1
  const foes = g.s.units.filter(u => u.hp > 0 && u.kind !== 'carovana' && g.hostile(p, u.owner) && Math.hypot(u.x - cx, u.y - cy) < SIEGE.far + 6)
  if (foes.length < SIEGE.least) return null
  const seen = new Uint8Array(MAP * MAP), R = SIEGE.zone
  for (const u of foes)
    for (let y = Math.ceil(u.y - R); y <= u.y + R; y++)
      for (let x = Math.ceil(u.x - R); x <= u.x + R; x++)
        if (inside(x, y) && Math.hypot(x - u.x, y - u.y) <= R) seen[idx(x, y)] = 2
  const queue: number[] = []
  for (let j = -1; j < 4; j++) for (let i = -1; i < 4; i++) if (inside(keep.x + i, keep.y + j)) { seen[idx(keep.x + i, keep.y + j)] = 1; queue.push(idx(keep.x + i, keep.y + j)) }
  for (let n = 0; n < queue.length; n++) {
    const x = queue[n] % MAP, y = (queue[n] / MAP) | 0
    if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) >= SIEGE.far || !x || !y || x === MAP - 1 || y === MAP - 1) return null
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = idx(x + dx, y + dy), b = g.occ.get(i)
      if (seen[i] || g.blockedTerrain(i) || (b && g.foes(p, b.owner))) continue
      seen[i] = 1
      queue.push(i)
    }
  }
  return seen.map(v => v === 1 ? 1 : 0)
}

function siege(g: Game, p: number, dt: number) {
  const me = g.s.players[p], was = me.siege !== undefined
  g.reach[p] = encircled(g, p)
  if (!g.reach[p]) {
    if (was) { delete me.siege; note(g, p, 'L’assedio è rotto') }
    return
  }
  me.siege = (me.siege ?? 0) + dt
  if (!was) note(g, p, 'Siete accerchiati: raccolti e carovane sono tagliati')
  // chi è alla fame, o dentro da troppo, si arrende
  const bot = g.s.bots?.find(b => b.p === p), hungry = me.res.pane <= 0
  if (!bot || me.siege < SIEGE.hunger / 2) return
  const winner = besieger(g, p)
  if (me.siege <= (hungry ? SIEGE.hunger : SIEGE.yield) * (winner === null ? 1 : mercy(g, winner, hungry))) return
  if (winner === null || g.isBot(winner) || g.s.offers?.some(o => o.from === p)) return
  if ((me.talk ?? 0) > g.s.time) return
  me.talk = g.s.time + 90
  offer(g, { from: p, to: winner, kind: 'resa', oro: Math.floor(me.res.oro / 2) })
  const fame = fameOf(g, winner)
  g.speak(bot, fame >= FAME.kind ? 'Dicono che mantenete la parola. Vi apro le porte: non fatemi pentire.' : fame <= FAME.crude ? 'Apro perché non c’è più pane, non perché mi fidi di voi.' : 'Basta. Aprirò le porte, se risparmiate i miei.')
}

/** Il regno che tiene più uomini attorno alla rocca. */
export function besieger(g: Game, p: number): number | null {
  const keep = keepOf(g, p), count = new Map<number, number>()
  if (!keep) return null
  for (const u of g.s.units)
    if (u.owner >= 0 && g.hostile(p, u.owner) && Math.hypot(u.x - keep.x, u.y - keep.y) < SIEGE.far + 6) count.set(u.owner, (count.get(u.owner) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** Sortita: per poco tutti colpiscono più forte e nessuno fugge. */
export function sortie(g: Game, p: number): string | null {
  const me = g.s.players[p], keep = keepOf(g, p)
  if (me.siege === undefined || !keep) return 'Serve un assedio da rompere'
  if ((me.sortie ?? -1e9) + SIEGE.again > g.s.time) return 'Gli uomini devono riprendere fiato'
  const men = fighters(g, p).filter(u => !UNITS[u.kind].machine && Math.hypot(u.x - keep.x, u.y - keep.y) < 20)
  if (!men.length) return 'Nessun soldato nel castello'
  const foe = g.s.units.filter(u => g.hostile(p, u.owner)).sort((a, b) => Math.hypot(a.x - keep.x, a.y - keep.y) - Math.hypot(b.x - keep.x, b.y - keep.y))[0]
  if (!foe) return 'Nessun nemico in vista'
  me.sortie = g.s.time + SIEGE.sortie
  for (const u of men) { delete u.rout; u.fear = 0 }
  g.order(men.map(u => u.id), foe.tile % MAP, (foe.tile / MAP) | 0, p, 'attacca', 'linea')
  return null
}

// --- il signore e il coraggio ---

function lords(g: Game) {
  const s = g.s
  s.players.forEach((me, p) => {
    const keep = keepOf(g, p)
    if (me.out || !keep) return
    const lord = s.units.find(u => u.owner === p && u.kind === 'signore')
    if (lord) {
      // si cura alla rocca, ma non mentre combatte
      const top = UNITS.signore.hp * (skilled(me, 'corazza') ? SKILL.hp : 1)
      if (skilled(me, 'medico'))
        for (const u of fighters(g, p)) if (!UNITS[u.kind].machine && u.hp < UNITS[u.kind].hp && Math.hypot(u.x - lord.x, u.y - lord.y) < LORD.aura && (u.fear ?? 0) < 20) u.hp = Math.min(UNITS[u.kind].hp, u.hp + SKILL.cure * STEP)
      if (lord.hp > 0 && Math.hypot(lord.x - keep.x - 1, lord.y - keep.y - 1) < 6 && !s.units.some(u => g.hostile(p, u.owner) && Math.hypot(u.x - lord.x, u.y - lord.y) < 9)) lord.hp = Math.min(top, lord.hp + LORD.heal * STEP)
    } else if ((me.lordBack ?? 0) <= s.time) {
      const spot = g.freeNear(keep.x + 1, keep.y + 4, new Set(s.units.map(u => u.tile)))
      const heir = !!me.lordBack && !!s.rules?.tactics
      if (heir) {
        // l'erede porta una dote sua al posto di quella dell'erede di prima
        const free = (Object.keys(SKILLS) as SkillId[]).filter(k => !me.skills?.includes(k)), names = HEIRS.filter(n => n !== me.heir?.name)
        if (free.length) me.heir = { name: names[Math.floor(g.random() * names.length)], skill: free[Math.floor(g.random() * free.length)] }
      }
      const born = g.spawn('signore', spot % MAP, (spot / MAP) | 0, p)
      if (skilled(me, 'corazza')) born.hp *= SKILL.hp
      if (me.lordBack) { delete me.lordBack; note(g, p, heir && me.heir ? `${me.heir.name} prende il comando. Dote: ${SKILLS[me.heir.skill].name}` : 'Il vostro signore è di nuovo in piedi') }
    }
  })
}

export function lordFell(g: Game, p: number) {
  const me = g.s.players[p]
  if (!me || me.out) return
  me.lordBack = g.s.time + LORD.back
  mood(g, p, 'Signore caduto', LORD.mood, LORD.back)
  for (const u of fighters(g, p)) u.fear = Math.min(95, (u.fear ?? 0) + LORD.shock)
  note(g, p, 'Il vostro signore è caduto: l’animo crolla')
  for (const [q] of g.s.players.entries()) if (g.hostile(p, q)) note(g, q, 'Un signore nemico è caduto')
}

function nerve(g: Game) {
  const s = g.s
  g.inspired.clear()
  const heads = s.units.filter(u => u.kind === 'signore' && u.hp > 0), banners = s.buildings.filter(b => b.kind === 'stendardo')
  for (const u of s.units) {
    const d = UNITS[u.kind]
    if (d.machine || u.kind === 'signore' || u.hp <= 0) continue
    if (heads.some(l => !g.foes(l.owner, u.owner) && Math.hypot(l.x - u.x, l.y - u.y) < LORD.aura + (skilled(s.players[l.owner], 'stendardo') ? SKILL.aura : 0))) g.inspired.add(u.id)
    if (u.rout !== undefined) {
      if (u.rout > s.time) continue
      delete u.rout
      u.post = u.tile
    }
    if (u.kind === 'bruto') continue
    let foes = 0, mates = 1, sides = 0, terror = 0
    for (const o of s.units) {
      if (o === u || o.hp <= 0 || o.kind === 'carovana' || o.sneak || Math.abs(o.x - u.x) > NERVE.near || Math.abs(o.y - u.y) > NERVE.near) continue
      if (!g.hostile(u.owner, o.owner)) mates++
      else { foes++; terror = Math.max(terror, dread(g, o.owner)); sides |= 1 << ((o.x > u.x ? 1 : 0) + (o.y > u.y ? 2 : 0)) }
    }
    const threat = foes - mates * NERVE.odds, all = sides.toString(2).replace(/0/g, '').length > 2
    let step = threat > 0 ? Math.min(NERVE.most, threat * NERVE.each) + (all ? NERVE.flank : 0) + (u.hp < d.hp * .4 ? NERVE.hurt : 0) + terror : -NERVE.calm
    if (step > 0) step -= (g.inspired.has(u.id) ? NERVE.lord : 0) + g.rank(u) * NERVE.vet + (g.wallAt(u.tile, u.owner) ? NERVE.wall : 0) +
      (banners.some(b => !g.foes(b.owner, u.owner) && Math.hypot(b.x - u.x, b.y - u.y) < GEAR.banner) ? GEAR.nerve : 0)
    if (step > 0 && skilled(s.players[u.owner], 'tempra')) step *= SKILL.fear
    if ((s.players[u.owner]?.sortie ?? 0) > s.time || boon(g, u.owner, 'veglia') || inDrill(g, u, 'scudi') || inDrill(g, u, 'fuga')) step = -100
    u.fear = Math.max(0, Math.min(100, (u.fear ?? 0) + step))
    if (u.fear < 100) { if (!u.fear) delete u.fear; continue }
    // in rotta: chi ha una rocca corre lì, i razziatori verso il bordo
    u.fear = 40
    u.rout = s.time + NERVE.time
    u.goal = null
    delete u.amove; delete u.patrol
    const keep = keepOf(g, u.owner)
    const edge: [number, number] = [u.x < MAP / 2 ? 2 : MAP - 3, u.y < MAP / 2 ? 2 : MAP - 3]
    u.post = keep ? g.freeNear(keep.x + 1, keep.y + 4, new Set()) : refuge(g, u) ?? g.freeNear(...edge, new Set())
  }
}

// --- mercenari ---

export function hire(g: Game, kind: UKind, p: number): string | null {
  const cost = HIRE.cost[kind], me = g.s.players[p], keep = keepOf(g, p)
  if (!cost || !keep) return 'Nessuno risponde'
  if (g.s.units.filter(u => u.owner === p && u.hired).length >= HIRE.most) return `Al massimo ${HIRE.most} mercenari`
  if (me.siege !== undefined) return 'Accerchiati: i mercenari non passano'
  if (me.res.oro < cost) return 'Oro insufficiente'
  me.res.oro -= cost
  const spot = g.freeNear(keep.x + 1, keep.y + 4, new Set(g.s.units.map(u => u.tile)))
  const u = g.spawn(kind, spot % MAP, (spot / MAP) | 0, p, true)
  g.s.stats[p].recruited++
  const field = me.rally ?? g.owned(p).filter(b => b.kind === 'campo').map((b): Spot => [Math.floor(b.x) + 2, Math.floor(b.y) + 2])[0]
  if (field) g.order([u.id], field[0], field[1], p)
  return null
}

function wages(g: Game, p: number) {
  const me = g.s.players[p], men = g.s.units.filter(u => u.owner === p && u.hired)
  me.res.oro = Math.max(0, me.res.oro - men.length * HIRE.wage * STEP)
  if (!men.length || me.res.oro > 0) { delete me.unpaid; return }
  if ((me.unpaid = (me.unpaid ?? 0) + STEP) < HIRE.patience) return
  me.unpaid = 0
  g.s.units = g.s.units.filter(u => u !== men[0])
  note(g, p, 'Senza paga un mercenario se ne va')
}

// --- eventi ---

function happen(g: Game, p: number) {
  const s = g.s, me = s.players[p]
  if (me.event) { if (me.event.until <= s.time) decide(g, p, CHOICES[me.event.id].options.length - 1); return }
  if ((me.eventAt ??= s.time + 150) > s.time) return
  me.eventAt = s.time + 150 + g.random() * 120
  const all = Object.keys(CHOICES) as ChoiceId[]
  const ids = all.filter(id => id !== me.lastEvent && (id !== 'incendio' || g.owned(p).some(b => FLAMMABLE.includes(b.kind))) && (id !== 'peste' || me.pop > 14))
  const id = ids[Math.floor(g.random() * ids.length)]
  me.event = { id, until: s.time + 40 }
  me.lastEvent = id
}

export function decide(g: Game, p: number, v: number): string | null {
  const s = g.s, me = s.players[p]
  if (!me.event) return 'Niente da decidere'
  const id = me.event.id, o = CHOICES[id].options[v]
  if (!o) return 'Scelta non valida'
  if (o.cost && !g.canAfford(o.cost, p)) return 'Risorse insufficienti'
  for (const [r, n] of Object.entries(o.cost ?? {}) as [Res, number][]) me.res[r] -= n
  for (const [r, n] of Object.entries(o.gain ?? {}) as [Res, number][]) me.res[r] += n
  if (id === 'profughi') renown(g, p, v ? 'porte' : 'profughi')
  if (id === 'peste' && !v) renown(g, p, 'cura')
  if (id === 'festa' && !v) renown(g, p, 'festa')
  if (o.pop) me.pop = Math.max(g.crewUsed(p) + 1, me.pop + (o.pop < 0 && o.pop > -1 ? me.pop * o.pop : o.pop))
  if (o.mood) mood(g, p, CHOICES[id].title, o.mood, 100)
  const keep = keepOf(g, p)!
  if (o.fire) {
    const wood = g.owned(p).filter(b => FLAMMABLE.includes(b.kind))
    if (wood.length) g.ignite(wood[Math.floor(g.random() * wood.length)])
  }
  if (o.bandits) for (let i = 0; i < o.bandits; i++) {
    const side = keep.x > MAP / 2 ? Math.min(MAP - 4, keep.x + 62) : Math.max(3, keep.x - 62), spot = g.freeNear(side, keep.y + i - 2, new Set(s.units.map(u => u.tile)))
    g.spawn('predone', spot % MAP, (spot / MAP) | 0)
  }
  if (o.men) for (let i = 0; i < o.men; i++) {
    const spot = g.freeNear(keep.x + 1, keep.y + 4, new Set(s.units.map(u => u.tile)))
    g.spawn('lanciere', spot % MAP, (spot / MAP) | 0, p, true)
  }
  delete me.event
  return null
}

// --- trattative ---

export function offer(g: Game, o: Omit<Offer, 'id' | 'until'>) {
  g.s.offers = [...(g.s.offers ?? []), { ...o, id: g.s.nextId++, until: g.s.time + 60 }]
}
export const truce = (g: Game, a: number, b: number) => g.s.pacts?.find(t => (t.a === a && t.b === b) || (t.a === b && t.b === a))
export function agree(g: Game, a: number, b: number, time: number) {
  g.s.pacts = [...(g.s.pacts ?? []).filter(t => t !== truce(g, a, b)), { a, b, until: g.s.time + time }]
  // chi stava assalendo l'altro si ferma
  for (const u of g.s.units) {
    if ((u.owner !== a && u.owner !== b) || u.goal === null) continue
    const at = g.occ.get(u.goal)
    if (at && at.owner !== u.owner && (at.owner === a || at.owner === b)) g.stop([u.id], u.owner)
  }
}

export type Talk = 'tregua' | 'tributo' | 'pretendi' | 'aiuto' | 'rompi' | 'resa' | 'zizzania' | 'lega' | 'omaggio' | 'protezione' | 'giura'
export function talk(g: Game, p: number, to: number, v: Talk): string | null {
  const s = g.s, me = s.players[p], you = s.players[to]
  if (you && !you.out && v === 'lega') return bind(g, p, to)
  if (you && !you.out && v === 'giura') return swear(g, p, to)
  if (!you || you.out || !g.foes(p, to)) return 'Nessuno con cui trattare'
  const bot = s.bots?.find(b => b.p === to), pact = truce(g, p, to)
  const answer = (text: string) => bot && g.speak(bot, text)
  if (v === 'rompi') {
    if (!pact) return 'Nessuna tregua da rompere'
    s.pacts = s.pacts!.filter(t => t !== pact)
    // chi rompe il patto smette anche di pagare, o di riscuotere
    s.dues = s.dues?.filter(d => !((d.from === p && d.to === to) || (d.from === to && d.to === p)))
    mood(g, p, 'Parola tradita', PACT.shame, 90)
    renown(g, p, 'tradimento')
    resent(g, to, p)
    if (bot) g.say(bot, 'tradito')
    note(g, to, 'La tregua è stata rotta')
    return null
  }
  if (v === 'zizzania') return sow(g, p, to)
  if (v === 'omaggio') return homage(g, p, to)
  if (v === 'protezione') return shield(g, p, to)
  if (v === 'aiuto') {
    if (!bot || !pact) return 'Serve prima una tregua'
    if (!s.bots!.some(b => b !== bot && !s.players[b.p].out && g.hostile(p, b.p))) return 'Non c’è un nemico comune'
    if (me.res.oro < PACT.help) return 'Oro insufficiente'
    me.res.oro -= PACT.help
    you.res.oro += PACT.help
    s.sides = { ...s.sides, [to]: { team: g.team(p), until: s.time + PACT.ally } }
    s.pacts = s.pacts!.filter(t => t !== pact)
    bot.attack = Math.min(bot.attack, 20)
    answer('Il vostro oro parla bene. I miei uomini marciano con voi.')
    return null
  }
  if (pact) return 'C’è già una tregua'
  if (v === 'resa' && me.siege === undefined) return 'Non siete assediati'
  if ((me.talk ?? 0) > s.time) return 'Aspettate la risposta dei messi'
  const gold = v === 'tributo' ? PACT.gift : v === 'resa' ? Math.max(PACT.gift / 2, Math.floor(me.res.oro / 2)) : 0
  if (me.res.oro < gold) return 'Oro insufficiente'
  me.talk = s.time + (bot ? 45 : 20)
  if (!bot) {
    if (v === 'pretendi') return 'Si pretende solo dai signori'
    offer(g, { from: p, to, kind: 'tregua', oro: gold })
    return null
  }
  if (you.grudge?.includes(p)) { answer('Con chi tradisce non si parla.'); return null }
  const mine = might(g, p), theirs = might(g, to)
  if (v === 'pretendi') {
    if (mine < theirs * PACT.fear * Math.max(.6, 1 + fameOf(g, p) / FAME.tribute) + 5) { answer('Pretendete? Con quell’esercito?'); return null }
    const pay = Math.min(150, Math.floor(you.res.oro * .7))
    you.res.oro -= pay
    me.res.oro += pay
    agree(g, p, to, PACT.time / 2)
    // chi è stato umiliato non lo dimentica
    if (s.rules?.tactics) resent(g, to, p)
    answer(`Eccovi ${pay} monete. Ora lasciatemi in pace.`)
    return null
  }
  if (!gold && mine < theirs * PACT.respect * (1 - fameOf(g, p) / FAME.truce) && g.random() > .2) { answer('Una tregua? Prima datemi una ragione per temervi.'); return null }
  me.res.oro -= gold
  you.res.oro += gold
  agree(g, p, to, PACT.time)
  answer(gold ? 'Accetto il vostro oro. Per ora.' : 'Sia tregua. Ho altri conti da regolare.')
  return null
}

export function reply(g: Game, p: number, id: number, yes: boolean): string | null {
  const s = g.s, o = s.offers?.find(o => o.id === id && o.to === p)
  if (!o) return 'Offerta scaduta'
  s.offers = s.offers!.filter(x => x !== o)
  const from = s.players[o.from], me = s.players[p]
  if (o.kind === 'duello') {
    if (yes && !s.duel) { begin(g, o.from, p); return null }
    refused(g, p, o.from)
    const dared = s.bots?.find(b => b.p === o.from)
    if (dared) g.say(dared, 'codardo')
    return null
  }
  if (!yes) { note(g, o.from, 'Offerta respinta'); return null }
  const pay = Math.min(o.oro, Math.floor(from.res.oro))
  if (pay < o.oro) return 'Non ha più l’oro promesso'
  from.res.oro -= pay
  me.res.oro += pay
  if (o.kind === 'vassallo') return swear(g, p, o.from)
  if (o.kind === 'lega') { join(g, p, o.from); note(g, p, `${realmName(g, o.from)} combatte con voi`); return null }
  if (o.kind === 'tregua') {
    agree(g, p, o.from, PACT.time)
    note(g, o.from, 'Tregua accettata')
    return null
  }
  // la resa consegna anche le scorte
  for (const r of ['legno', 'pietra', 'pane', 'ferro'] as const) me.res[r] += Math.floor(from.res[r] / 2)
  mood(g, p, 'Resa ottenuta', 10, 120)
  renown(g, p, 'resa')
  const keep = keepOf(g, o.from)
  if (keep) g.remove(keep)
  return null
}

function treaties(g: Game) {
  const s = g.s
  for (const t of s.pacts ?? []) if (t.until <= s.time) for (const p of [t.a, t.b]) { note(g, p, 'La tregua è finita'); renown(g, p, 'parola') }
  if (s.pacts) s.pacts = s.pacts.filter(t => t.until > s.time && !s.players[t.a].out && !s.players[t.b].out)
  if (s.offers) s.offers = s.offers.filter(o => o.until > s.time && !s.players[o.from].out)
  for (const [p, side] of Object.entries(s.sides ?? {})) {
    const bot = s.bots?.find(b => b.p === +p)
    if (side.until > s.time || !bot || rivalOf(g, bot) !== null && !g.s.players.some((_, q) => !g.isBot(q) && g.team(q) === side.team)) continue
    delete s.sides![+p]
    g.speak(bot, 'I patti finiscono. Guardatevi le spalle.')
  }
}

/** Contro chi è troppo forte i signori uniscono oro e assalti. */
function league(g: Game, bot: Bot) {
  const s = g.s, mates = s.bots!.filter(b => !s.players[b.p].out && !g.foes(b.p, bot.p))
  if (mates.length < 2 || (s.league ?? 300) > s.time) return
  const foe = s.players.map((_, p) => p).find(p => g.hostile(bot.p, p) && !s.players[p].out && mates.every(b => might(g, p) > might(g, b.p) * 1.5) && might(g, p) > 15)
  if (foe === undefined) return
  s.league = s.time + 300
  const rich = [...mates].sort((a, b) => s.players[b.p].res.oro - s.players[a.p].res.oro)[0], poor = [...mates].sort((a, b) => might(g, a.p) - might(g, b.p))[0]
  const gift = Math.floor(s.players[rich.p].res.oro / 3)
  s.players[rich.p].res.oro -= gift; s.players[poor.p].res.oro += gift
  const when = Math.min(60, ...mates.map(b => b.attack))
  for (const b of mates) b.attack = when
  g.speak(bot, 'Nessuno di noi basta. Insieme, sì: marciamo tutti.')
}

/** Il signore in difficoltà chiede tregua; quello molto più forte la rompe. */
export function scheme(g: Game, bot: Bot) {
  const s = g.s, me = s.players[bot.p], keep = keepOf(g, bot.p)
  if (!keep || g.training()) return
  for (const t of s.pacts ?? []) {
    const other = t.a === bot.p ? t.b : t.b === bot.p ? t.a : null
    if (other === null || t.until - s.time > PACT.time * .6) continue
    if (might(g, bot.p) > 8 && might(g, other) < might(g, bot.p) * (s.rules?.tactics && g.temper(bot).betray > .1 ? .8 : .4) && g.random() < (s.rules?.tactics ? g.temper(bot).betray : .05)) {
      s.pacts = s.pacts!.filter(x => x !== t)
      g.speak(bot, 'La tregua? Era solo inchiostro.')
      return
    }
  }
  if (s.rules?.tactics) league(g, bot)
  const rival = rivalOf(g, bot)
  if (rival !== null) plead(g, bot, rival)
  if (keep.hp > BUILDINGS.rocca.hp * .4 || (me.talk ?? 0) > s.time || me.res.oro < 80) return
  const foe = besieger(g, bot.p)
  if (foe === null || g.isBot(foe) || me.grudge?.includes(foe)) return
  me.talk = s.time + 120
  offer(g, { from: bot.p, to: foe, kind: 'tregua', oro: 80 })
  g.speak(bot, 'Ottanta monete, e i vostri uomini tornano a casa.')
}

// --- piante ---

export function usePlan(g: Game, p: number, code: unknown): string | null {
  const me = g.s.players[p], keep = keepOf(g, p)
  if (code === '') { delete me.plan; return null }
  const items = keep && decodePlan(code, keep)
  if (!items) return 'Pianta non valida'
  const seen = new Set<string>()
  me.plan = items.filter(i => {
    const key = `${i.x},${i.y}`, dup = seen.has(key)
    seen.add(key)
    return !dup && inside(Math.floor(i.x), Math.floor(i.y))
  })
  return null
}
/** Un edificio alla volta, il primo che si può pagare. */
function raise(g: Game, p: number) {
  const me = g.s.players[p]
  if (!me.plan) return
  me.plan = me.plan.filter(i => {
    const b = g.occ.get(idx(Math.floor(i.x), Math.floor(i.y)))
    return !(b && b.owner === p && b.kind === i.kind)
  })
  const i = me.plan.find(i => g.canAfford(BUILDINGS[i.kind].cost, p) && !g.buildError(i.kind, i.x, i.y, p))
  if (i) g.build(i.kind, i.x, i.y, p)
  if (!me.plan.length) { delete me.plan; note(g, p, 'La pianta è completa') }
}

/** Il castello sale di grado: non si torna indietro, e si festeggia. */
function climb(g: Game, p: number) {
  const me = g.s.players[p], now = growth(g, p).n, was = me.grade ?? 0
  if (now <= was) return
  me.grade = now
  mood(g, p, 'Un castello più grande', 5, 100)
  const open = (Object.keys(LOCKS) as BKind[]).filter(k => LOCKS[k]! > was && LOCKS[k]! <= now).map(k => BUILDINGS[k].name)
  note(g, p, `Ora siete: ${GRADES[now]}.${open.length ? ` Si possono costruire: ${open.join(', ')}` : ''}`)
}

// --- tutto insieme, due volte al secondo ---

export function tickWorld(g: Game, dt: number) {
  const s = g.s, rules = s.rules
  if (rules?.world)
    for (const w of s.sites ?? []) {
      const me = s.players[w.owner]
      if (!me || me.out || me.siege !== undefined) continue
      for (const [r, n] of Object.entries(SITES[w.kind].gives) as [Res, number][]) me.res[r] += n * dt
    }
  if ((g.pulse += dt) < STEP) return
  g.pulse -= STEP
  if (s.arrivals) {
    for (const a of s.arrivals) {
      const keep = keepOf(g, 0)!, spot = g.freeNear(keep.x + 1, keep.y + 5, new Set(s.units.map(u => u.tile)))
      const u = g.spawn(a.kind, spot % MAP, (spot / MAP) | 0)
      if (a.kills) u.kills = a.kills
      s.players[0].pop += UNITS[a.kind].crew ?? 1
    }
    delete s.arrivals
  }
  treaties(g)
  tickLeague(g)
  if (g.beat === 0) tickVassals(g)
  if (g.beat === 0 && rules?.ages) s.players.forEach((me, p) => { if (!me.out && !g.isBot(p)) climb(g, p) })
  if (rules?.war) { lords(g); nerve(g) }
  if (rules?.world) hold(g)
  g.beat = (g.beat + 1) % 4
  tickBell(g, STEP)
  tickTactics(g, STEP, g.beat)
  tickDrills(g, g.beat)
  tickDuel(g)
  tickMoats(g, STEP)
  tickWaters(g, STEP)
  tickSnares(g)
  if (g.s.rules?.tactics) tickBridges(g)
  s.players.forEach((me, p) => { if (me.feast?.joust) tickJoust(g, p); if (me.contest) tickContest(g, p) })
  if (!g.beat) {
    tickFeasts(g)
    tickBylaws(g, STEP * 4)
    tickYard(g, STEP * 4)
    tickBeacons(g)
    tickBoroughs(g)
    tickFairs(g)
    tickCaravans(g)
    tickDens(g)
    tickCaptives(g)
    tickRoads(g)
    if (rules?.tactics) { tickDogs(g); tickNight(g); tickWords(g) }
    tickWards(g)
    tickIntrigue(g, STEP * 4)
    // le frecce si strappano via, una alla volta
    for (const u of s.units) if (u.stuck && g.random() < .12 && !--u.stuck) delete u.stuck
    for (const bot of s.bots ?? []) if (!s.players[bot.p].out) { tickRemarks(g, bot); if (rules?.war) dare(g, bot) }
  }
  s.players.forEach((me, p) => {
    if (me.out) return
    if (rules?.war && !g.beat) siege(g, p, STEP * 4)
    if (rules?.world && !g.isBot(p)) happen(g, p)
    if (me.recent && !(me.recent = me.recent.filter(r => r.until > s.time)).length) delete me.recent
    if (me.moods) { me.moods = me.moods.filter(m => m.until > s.time); if (!me.moods.length) delete me.moods }
    raise(g, p)
    wages(g, p)
  })
}
