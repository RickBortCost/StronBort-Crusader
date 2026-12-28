/** L'avversario comandato dal computer: usa gli stessi comandi di un giocatore. */
import { rivalOf } from './intrigue'
import { BOWS, BUILDINGS, CALM, EASE, LORDS, MAP, SEASON_TIME, SIEGE, UNITS, WORD, WORKS, BKind, UKind } from './data'
import type { Bot, Building, Game } from './game'
import { fullHp } from './state'
import type { Spot, Unit } from './state'
import { decodePlan } from './plan'
import { callRelief, follow, LOBS, mine, rocksError, stack, sendSpy } from './tactics'
import { snowOn } from './climate'
import { besieger, encircled, hire, might, scheme, sortie } from './world'
import { manPosts } from './posts'
import { castle, core } from './castle'
import { idx, inside } from './path'
import { around } from './moat'
import { basin, breach, sluiceError, openSluice, torch, torchError, wrecker } from './acque'
import { quarry } from './fauna'
import { outworkError, raiseOutwork, snare } from './barbacane'
import { counter, heard } from './gallerie'
import { called } from './leghe'
import { landing, quaySite } from './porti'
import { gang } from './briganti'
import { inns, outlets } from './carovane'
import { bait, baitError } from './cani'
import { patrol, trust, watch } from './strade'
import { bribe, pay } from './taglie'
import { change, door, knows, openError, speak, threshold, wordError } from './parola'
import { blind, dark, foray, forayError, quiet, targets } from './notte'
export { castle }

/** Ordine di costruzione: quanti edifici di ogni tipo, un passo alla volta. */
const PLAN: [BKind, number][] = [
  ['boscaiolo', 1], ['orto', 1], ['casa', 1], ['cava', 1], ['caserma', 1], ['lanciaio', 1], ['arcaio', 1], ['orto', 2], ['casa', 2], ['boscaiolo', 2],
  ['casa', 3], ['cappella', 1], ['casa', 4], ['orto', 3], ['officina', 1], ['miniera', 1], ['fabbro', 1], ['taverna', 1], ['granaio', 1], ['ospedale', 1], ['orto', 4], ['mercato', 1], ['casa', 6], ['cava', 2], ['orto', 6], ['casa', 8], ['orto', 8], ['casa', 10], ['orto', 10], ['casa', 12],
]

/** Scorte oltre cui si chiude chi le produce, e sotto cui si riapre. */
const GLUT = { high: 600, low: 300 }

/** Le arti nuove: dottrina, fuoco, trappole, spie, sabotatori. */
function craft(g: Game, bot: Bot, own: Building[], keep: Building, gates: { x: number; y: number }[]) {
  const s = g.s, p = bot.p, me = s.players[p], count = (k: BKind) => own.filter(b => b.kind === k).length
  if (g.training() || s.difficulty === 'facilissimo') return
  const way = g.temper(bot).way
  if (!me.doctrine) follow(g, way, p)
  if (!count('caserma')) return
  const front = keep.x > MAP / 2 ? -1 : 1
  // davanti alla porta rivolta al nemico: braciere dentro, pali e trappole fuori
  const gate = gates.find(w => (w.x < keep.x) === (front < 0))
  if (gate && me.res.legno > 70) {
    if (!count('braciere')) for (const [dx, dy] of [[-2, 1], [-2, -1], [-3, 1], [-3, -1]]) if (g.build('braciere', gate.x + dx * front, gate.y + dy, p)) break
    if (way === 'fortezza' && count('pali') < 6) for (const dy of [-4, -3, -2, 2, 3, 4]) if (g.build('pali', gate.x + 3 * front, gate.y + dy, p)) break
    if (way === 'assedio' && count('trappola') < 4) for (const dy of [-1, 1, -2, 2]) if (g.build('trappola', gate.x + 5 * front, gate.y + dy, p)) break
  }
  // circondato da un po', con l'oro in cassa: chiama aiuto
  if ((me.siege ?? 0) > 20) callRelief(g, p)
  if (me.res.pietra > 60) for (const b of own) if (b.kind === 'porta' && !rocksError(g, b.x, b.y, p)) stack(g, b.x, b.y, p)
  const foe = s.buildings.filter(b => b.kind === 'rocca' && g.hostile(p, b.owner)).sort((a, b) => Math.hypot(a.x - keep.x, a.y - keep.y) - Math.hypot(b.x - keep.x, b.y - keep.y))[0]
  if (!foe) return
  // chi tradisce volentieri paga anche spie e sabotatori
  const guile = LORDS[bot.lord].guile
  if (g.temper(bot).betray > .05 && me.res.oro > (guile ? 120 : 260)) {
    // sotto le mura, col buio, serve più la parola d'ordine del fuoco
    if (guile && bot.camp && !me.word && g.sky.dark > .1 && g.random() < .5) sendSpy(g, p, bot.prey ?? foe.owner, 'parola')
    if (g.random() < (guile ? .35 : .1)) sendSpy(g, p, foe.owner, 'sabota')
    const men = s.units.filter(u => u.owner === p && u.kind === 'sabotatore')
    if (men.length < (guile ? 2 : 1) && (guile || g.sky.dark > .2) && g.random() < .15) g.recruit('sabotatore', p)
    const doors = s.buildings.filter(b => b.owner === foe.owner && (b.kind === 'porta' || b.kind === 'granaio' || b.kind === 'pozzo'))
    if ((g.sky.dark > .4 || guile) && doors.length) for (const u of men) if (u.goal === null) { const d = doors[Math.floor(g.random() * doors.length)]; g.order([u.id], Math.floor(d.x), Math.floor(d.y), p) }
  }
  // i trabucchi alternano pietre e fuoco, ma non mentre si apre la breccia
  if (!bot.camp) for (const u of s.units) if (u.owner === p && LOBS.includes(u.kind)) { if (!s.rubble?.length && way === 'assedio' && u.id % 2 && me.res.legno > 80) u.ammo = 'fuoco'; else delete u.ammo }
  // e agli arcieri si danno stoppa e pece, se il legno avanza
  const pitch = (way === 'assedio' || LORDS[bot.lord].level === 'difficile') && me.res.legno > (s.units.some(u => u.owner === p && u.ammo === 'fuoco' && BOWS.includes(u.kind)) ? 90 : 170) && me.res.oro > 40 && g.sky.rain < .4
  for (const u of s.units) if (u.owner === p && BOWS.includes(u.kind)) { if (pitch) u.ammo = 'fuoco'; else delete u.ammo }
}

/** Finito il fossato: la chiusa e il catino dal lato del nemico, e a chi ha pietra d'avanzo il barbacane. */
function outworks(g: Game, bot: Bot, own: Building[], keep: Building) {
  const s = g.s, p = bot.p, res = s.players[p].res, front = keep.x > MAP / 2 ? -1 : 1, has = (k: BKind) => own.some(b => b.kind === k)
  const gate = own.filter(b => b.kind === 'porta' && b.out === undefined).sort((a, b) => (b.x - a.x) * front)[0]
  if (!gate) return
  if (!has('chiusa') && res.legno > 60 && res.pietra > 50) for (const b of own.filter(b => b.kind === 'fossato' && b.dig === undefined && !g.dry.has(idx(b.x, b.y)) && far(b, gate) > 3 && far(b, gate) < 9).sort((a, b) => far(a, gate) - far(b, gate))) if (basin(g, b).length > 30 && g.build('chiusa', b.x, b.y, p)) break
  if (!has('catino') && res.pietra > 40) for (const [dx, dy] of [[-3, 2], [-3, -2], [-4, 2], [-4, -2], [-4, 0]]) if (g.build('catino', gate.x + dx * front, gate.y + dy, p)) break
  if (res.pietra > 260 && !own.some(b => b.out !== undefined) && !outworkError(g, gate.x, gate.y, p) && raiseOutwork(g, gate.x, gate.y, p, 0) === null) {
    const outer = s.buildings.find(b => b.owner === p && b.out !== undefined)
    if (outer) snare(g, outer.x, outer.y, p)
  }
}
/** Col nemico sotto: si apre la chiusa quando ce n'è abbastanza in mezzo, e si scende nelle gallerie sentite. */
function alarm(g: Game, own: Building[], p: number) {
  for (const b of own) if (b.kind === 'chiusa' && !sluiceError(g, b.x, b.y, p)) {
    const near = g.s.units.filter(u => g.hostile(p, u.owner) && far(u, b) < 14)
    if (near.length < 6) continue
    const under = new Set(basin(g, b))
    if (near.filter(u => under.has(u.tile)).length >= 6) openSluice(g, b.x, b.y, p)
  }
  for (const { man } of heard(g, p)) if (!g.s.units.some(u => u.owner === p && (u.counter === man.id || u.under?.to === man.id))) counter(g, [], man.id, p)
}

const STONES: BKind[] = ['muro', 'porta', 'torre']
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
/** Uomini e macchine che aprono le mura. */
const breaker = (u: Unit) => (UNITS[u.kind].machine && UNITS[u.kind].range > 2) || u.kind === 'geniere'
/** Il campo: oltre il tiro degli archi sulle mura, ma con le catapulte a portata. */
const CAMP = { back: 12, near: 9, muster: 160, breach: 170, full: .75, holes: 3 }
/** Caselle fra la rocca nemica e il raduno di chi non deve aprire mura. */
const RALLY = 27

/** Sceglie il punto da aprire e raduna tutti lì davanti. */
function pitch(g: Game, bot: Bot, keep: Building, prey: Building, free: Unit[]) {
  const p = bot.p, walls = g.s.buildings.filter(b => b.owner === prey.owner && STONES.includes(b.kind))
  // il tratto più vicino a casa, lontano dalle torri
  const towers = walls.filter(b => b.kind === 'torre')
  // dove è già andata male non si ritenta: si cambia lato
  const burnt = (b: Building) => bot.lost?.some(([x, y]) => far(b, { x, y }) < 12) ? 40 : 0
  // dove il muro ha già ceduto si insiste: là è più basso, e i difensori sono stanchi
  const worn = (b: Building) => (bot.hole && bot.hole.of === prey.owner && far(b, { x: bot.hole.at[0], y: bot.hole.at[1] }) < 7 ? 45 : 0) + (1 - b.hp / fullHp(b)) * 12
  // chi assedia insieme si divide i lati
  const taken = (b: Building) => g.s.bots!.some(o => o !== bot && o.camp && o.prey === prey.owner && !g.foes(o.p, p) && far(b, { x: o.camp.at[0], y: o.camp.at[1] }) < 14) ? 30 : 0
  const score = (b: Building) => burnt(b) - worn(b) + taken(b) + far(b, keep) - Math.min(6, ...towers.map(t => far(t, b))) * 1.5 + (b.kind === 'torre' ? 12 : 0)
  const wall = walls.sort((a, b) => score(a) - score(b))[0]
  if (!wall) return false
  const c = { x: prey.x + 1, y: prey.y + 1 }, len = far(wall, c) || 1
  const spot = (r: number): Spot => [Math.round(wall.x + (wall.x - c.x) / len * r), Math.round(wall.y + (wall.y - c.y) / len * r)]
  const at = [CAMP.back, CAMP.back + 3, CAMP.back - 3, CAMP.back + 6].map(spot).find(([x, y]) => inside(x, y) && g.walkCost(idx(x, y)) === 1)
  if (!at || !g.order(free.map(u => u.id), at[0], at[1], p, 'attacca')) return false
  bot.camp = { x: at[0], y: at[1], wall: wall.id, at: [wall.x, wall.y], step: 0, until: g.s.time + CAMP.muster, men: free.length }
  if (g.s.rules?.tactics) {
    const [tx, ty] = spot(CAMP.back + 5)
    if (!g.s.buildings.some(b => b.owner === p && b.kind === 'tenda' && far(b, { x: tx, y: ty }) < 14))
      search: for (const i of [0, 2, -2, 4, -4]) for (const j of [0, 2, -2, 4, -4]) if (g.build('tenda', tx + i, ty + j, p)) break search
    if (g.s.rules.supply && !g.s.units.some(u => u.owner === p && u.kind === 'salmeria')) g.recruit('salmeria', p)
  }
  return true
}

/** Contro chi ha poche mura: raduno a distanza dalla rocca, poi tutti insieme. In fila si muore uno alla volta. */
function rally(g: Game, bot: Bot, keep: Building, prey: Building, free: Unit[]) {
  const len = far(keep, prey) || 1
  if (len < RALLY * 2) return false
  const at = [0, 3, -3, 6, 9].map((r): Spot => [Math.round(prey.x + (keep.x - prey.x) / len * (RALLY + r)), Math.round(prey.y + (keep.y - prey.y) / len * (RALLY + r))])
    .find(([x, y]) => inside(x, y) && g.walkCost(idx(x, y)) === 1)
  if (!at || !g.order(free.map(u => u.id), at[0], at[1], bot.p, 'attacca')) return false
  // le baliste sulle torri fanno metà dei morti: con le macchine si comincia da lì
  const tower = free.some(u => UNITS[u.kind].machine && UNITS[u.kind].range > 2)
    ? g.s.buildings.filter(b => b.owner === prey.owner && b.kind === 'torre' && b.ballista).sort((a, b) => far(a, keep) - far(b, keep))[0] : undefined
  bot.camp = { x: at[0], y: at[1], wall: tower?.id, at: tower ? [tower.x, tower.y] : at, step: 0, until: g.s.time + CAMP.muster, men: free.length }
  return true
}

/** Qualche uomo svelto fa rumore dall'altra parte, per portarci i difensori. Poi torna da sé con gli altri. */
export function feint(g: Game, bot: Bot, prey: Building, free: Unit[]) {
  if (!g.s.rules?.tactics || LORDS[bot.lord].level === 'facile' || g.s.difficulty === 'facilissimo' || free.length < 14 || g.random() > .6) return false
  const camp = bot.camp!, c = { x: prey.x + 1, y: prey.y + 1 }, len = far(camp, c) || 1
  const men = free.filter(u => !breaker(u) && !UNITS[u.kind].machine && !helpers.includes(u.kind)).sort((a, b) => UNITS[b.kind].speed - UNITS[a.kind].speed).slice(0, 5)
  const at = [14, 16, 12, 18].map((r): Spot => [Math.round(c.x - (camp.x - c.x) / len * r), Math.round(c.y - (camp.y - c.y) / len * r)]).find(([x, y]) => inside(x, y) && g.walkCost(idx(x, y)) === 1)
  return men.length === 5 && !!at && !!g.order(men.map(u => u.id), at[0], at[1], bot.p, 'attacca')
}

/** Un passo dell'assedio: raduno, breccia, assalto. Torna false quando è finito. */
function besiege(g: Game, bot: Bot, prey: Building, free: Unit[], open: boolean, size: number): boolean {
  const s = g.s, p = bot.p, camp = bot.camp!, here = { x: camp.x, y: camp.y }
  const send = (men: Unit[], x: number, y: number) => men.length && g.order(men.map(u => u.id), x, y, p, 'attacca')
  if (free.length < 5) return false
  // assalto respinto: si torna al campo, si aspettano i rinforzi e si riprova, ma non all'infinito
  // ma se in piedi si è ancora i più forti si insiste: il difensore ha già perso
  if (camp.step === 2 && (s.time >= camp.until || (free.length < camp.men * .4 && might(g, prey.owner) > might(g, p) * .8))) {
    if ((camp.tries ?? 0) >= CALM.tries) return false
    camp.tries = (camp.tries ?? 0) + 1
    camp.step = 0; camp.until = s.time + CAMP.muster; camp.men = free.length
    send(free, camp.x, camp.y)
    g.say(bot, 'regroup')
    return true
  }
  const away = free.filter(u => u.goal === null && !u.dig && far(u, here) > CAMP.near + 3)
  const ready = free.filter(u => far(u, here) <= CAMP.near)
  if (camp.step === 0) {
    send(away, camp.x, camp.y)
    if ((ready.length < free.length * CAMP.full || (camp.tries && free.length < size * .8)) && s.time < camp.until) return true
    // coi soli superstiti non si torna sotto: si va a casa e si rifà l'esercito
    if (camp.tries && free.length < size * .6) return false
    camp.step = 1; camp.until = s.time + CAMP.breach
    if (camp.wall !== undefined) g.say(bot, 'camp')
    if (!landing(g, p, prey, free.filter(u => !breaker(u)))) feint(g, bot, prey, free)
  }
  let wall = s.buildings.find(b => b.id === camp.wall)
  if (!wall) {
    const spot = { x: camp.at[0], y: camp.at[1] }
    wall = s.buildings.filter(b => b.owner === prey.owner && STONES.includes(b.kind) && far(b, spot) < 4).sort((a, b) => far(a, spot) - far(b, spot))[0]
    if (wall) camp.wall = wall.id
  }
  // un varco di una casella è una trappola: se ne vogliono tre
  const holes = s.rubble?.filter(r => far({ x: r.i % MAP, y: Math.floor(r.i / MAP) }, { x: camp.at[0], y: camp.at[1] }) < 6).length ?? 0
  const through = holes >= CAMP.holes
  if (holes) bot.hole = { of: prey.owner, at: camp.at }
  if (camp.step === 1) {
    const guns = free.filter(u => UNITS[u.kind].machine && UNITS[u.kind].range > 2)
    const picks = free.filter(u => u.kind === 'geniere')
    // finché le macchine tirano non si ha fretta: il tempo si allunga, una volta
    if (guns.length >= 2 && !through && s.time >= camp.until && !camp.long) { camp.long = true; camp.until = s.time + CAMP.breach }
    if (!through && wall && s.time < camp.until && guns.length + picks.length) {
      // tutte le macchine sullo stesso tratto; uno su quattro lancia carogne, se i silos sono pieni
      const sick = s.rules?.tactics && g.temper(bot).way === 'assedio' && s.players[p].res.pane > 200 ? guns.filter(u => LOBS.includes(u.kind))[3] : undefined
      for (const u of guns) if (u === sick) u.ammo = 'carogne'; else delete u.ammo
      const idle = guns.filter(u => u.goal !== idx(Math.floor(wall.x), Math.floor(wall.y)))
      // una macchina sola cade sotto le baliste: si aspettano le compagne, e i pavesi vanno avanti a prendersi i colpi
      const w = wall, close = far(w, here), up = guns.filter(u => far(u, here) <= CAMP.near || far(u, w) < close)
      if (up.length >= Math.min(3, guns.length) || s.time > camp.until - CAMP.breach / 2) send(idle.filter(u => up.includes(u)), Math.floor(w.x), Math.floor(w.y))
      send(idle.filter(u => !up.includes(u) && u.goal === null), camp.x, camp.y)
      const shields = free.filter(u => u.kind === 'pavese'), k = Math.min(1, 7 / (close || 1))
      if (up.some(u => u.goal === idx(Math.floor(w.x), Math.floor(w.y)))) {
        const sx = Math.round(w.x + (camp.x - w.x) * k), sy = Math.round(w.y + (camp.y - w.y) * k)
        send(shields.filter(u => u.goal === null && far(u, { x: sx, y: sy }) > 4), sx, sy)
      }
      const free1 = picks.filter(u => !u.dig)
      if (free1.length) {
        // uno scava la mina, gli altri aspettano al campo; senza mine picconano
        if (!s.rules?.tactics) send(free1, Math.floor(wall.x), Math.floor(wall.y))
        else if (mine(g, free1.map(u => u.id), Math.floor(wall.x), Math.floor(wall.y), p) !== null) send(free1.filter(u => far(u, here) > CAMP.near && u.goal === null), camp.x, camp.y)
      }
      // intanto un paio di uomini svuotano il fossato davanti alla breccia
      if (s.rules?.tactics && !g.sky.ice && !free.some(u => u.breach !== undefined)) {
        const wet = s.buildings.filter(b => b.kind === 'fossato' && b.owner === prey.owner && b.dig === undefined && !b.ramp && !g.dry.has(idx(b.x, b.y)) && far(b, wall!) < 6).sort((a, b) => far(a, here) - far(b, here))[0]
        const men = free.filter(u => wrecker(u) && !u.dig && UNITS[u.kind].range < 3).sort((a, b) => far(a, wall!) - far(b, wall!)).slice(0, 2)
        if (wet && men.length === 2) breach(g, men.map(u => u.id), wet.x, wet.y, p)
      }
      send(away.filter(u => u.breach === undefined && !breaker(u) && u.kind !== 'pavese'), camp.x, camp.y)
      return true
    }
    // mura intere e nessuno che le apra: mandarci gli uomini sarebbe buttarli
    if (s.rules?.tactics && wall && !holes && !open && !guns.length && !picks.length && g.worn() < 1) return false
    camp.step = 2; camp.until = s.time + CAMP.breach; camp.men = free.length
    for (const u of free) { delete u.dig; if (u.ammo === 'carogne') delete u.ammo }
    send(free, prey.x + 1, prey.y + 1)
    bot.sent = free.length
    g.say(bot, through || open ? 'breach' : 'attack')
    return true
  }
  // assalto: nessuno resta indietro finché dura
  send(free.filter(u => u.goal === null && far(u, prey) > 5), prey.x + 1, prey.y + 1)
  return true
}

/** Se l'acqua è vicina, un porto: pesce sicuro, navi, e una via per arrivare alle spalle. */
function quay(g: Game, bot: Bot, own: Building[], keep: Building, reserved: Set<number>) {
  if ((bot.quay ?? 90) > g.s.time || own.some(b => b.kind === 'porto') || !own.some(b => b.kind === 'caserma') || !g.canAfford(BUILDINGS.porto.cost, bot.p)) return
  bot.quay = g.s.time + 45
  const best = quaySite(g, keep, bot.p, reserved)
  if (best) g.build('porto', best[0], best[1], bot.p); else bot.quay = g.s.time + 400
}
/** Il faro, quando un nemico è venuto dal mare o le casse sono piene. */
function lamp(g: Game, bot: Bot, own: Building[], reserved: Set<number>) {
  const port = own.find(b => b.kind === 'porto'), me = g.s.players[bot.p]
  if ((bot.quay ?? 0) > g.s.time || !port || own.some(b => b.kind === 'faro') || me.res.pietra < 110 || me.res.legno < 110 || !(me.res.pietra > 260 || g.s.boats?.some(b => g.hostile(bot.p, b.owner)))) return
  bot.quay = g.s.time + 60
  const best = quaySite(g, port, bot.p, reserved, 'faro')
  if (best && Math.hypot(best[0] - port.x, best[1] - port.y) < 20) g.build('faro', best[0], best[1], bot.p); else bot.quay = g.s.time + 400
}
/** Con una galea in mare e le casse piene, il cantiere accanto al porto. */
function yard(g: Game, bot: Bot, own: Building[], reserved: Set<number>) {
  const port = own.find(b => b.kind === 'porto'), me = g.s.players[bot.p]
  if ((bot.quay ?? 0) > g.s.time || !port || me.res.legno < 220 || me.res.pietra < 60 || own.some(b => b.kind === 'cantiere') || !g.s.boats?.some(b => b.owner === bot.p && b.kind === 'guerra')) return
  bot.quay = g.s.time + 60
  const best = quaySite(g, port, bot.p, reserved, 'cantiere')
  if (best && Math.hypot(best[0] - port.x, best[1] - port.y) < 16) g.build('cantiere', best[0], best[1], bot.p); else bot.quay = g.s.time + 400
}

/** Il pane che avanza diventa oro: un esercito fermo a contare i silos non vince. */
function sell(g: Game, p: number, own: Building[]) {
  if (own.some(b => b.kind === 'mercato') && g.s.players[p].res.pane > 450) g.trade('pane', true, p)
}

const FARMS: BKind[] = ['porto', 'orto', 'fattoria', 'mulino', 'forno', 'granaio']
/** Pochi uomini veloci sui campi più lontani dalla rocca: chi li perde ha fame. */
function raid(g: Game, bot: Bot, keep: Building, free: Unit[], every: number) {
  const s = g.s, p = bot.p
  if (s.time < 240 || (bot.raid ?? 0) > s.time) return
  const riders = free.filter(u => u.kind === 'esploratore' && u.goal === null)
  if (riders.length < 3) { if (free.filter(u => u.kind === 'esploratore').length < 4) g.recruit('esploratore', p); return }
  const home = (o: number) => s.buildings.find(b => b.kind === 'rocca' && b.owner === o)
  const prey = s.buildings.filter(b => FARMS.includes(b.kind) && g.hostile(p, b.owner)).map(b => ({ b, k: far(b, keep) - far(b, home(b.owner) ?? b) * 2 })).sort((a, b) => a.k - b.k)[0]?.b
  if (!prey) return
  g.order(riders.map(u => u.id), Math.floor(prey.x), Math.floor(prey.y), p, 'attacca')
  bot.raid = s.time + every
}

/** Una carovana nemica che passa vicino: quattro uomini le vanno incontro, e finché non è presa le stanno dietro. */
function waylay(g: Game, bot: Bot, keep: Building, free: Unit[]) {
  const s = g.s, p = bot.p, on = bot.prowl
  if (on) {
    const cart = s.units.find(u => u.id === on.cart && u.hp > 0), ids = on.ids.filter(i => free.some(u => u.id === i))
    if (!cart || !ids.length || far(cart, keep) > PROWL.lose || !g.hostile(p, cart.owner)) { g.order(ids, keep.x + 1, keep.y + 5, p); delete bot.prowl } else g.order(ids, cart.tile % MAP, Math.floor(cart.tile / MAP), p, 'attacca')
    return
  }
  if (s.time < 240 || (bot.prowlAt ?? 0) > s.time || bot.camp) return
  bot.prowlAt = s.time + PROWL.every
  const cart = s.units.filter(u => u.kind === 'carovana' && u.hp > 0 && g.hostile(p, u.owner) && !g.hidden(u, p) && far(u, keep) < PROWL.near).sort((a, b) => far(a, keep) - far(b, keep))[0]
  const men = cart && free.filter(u => u.goal === null && !UNITS[u.kind].machine && u.kind !== 'medico' && !g.wallAt(u.tile, p)).sort((a, b) => UNITS[b.kind].speed - UNITS[a.kind].speed || far(a, cart) - far(b, cart)).slice(0, PROWL.men)
  if (!men || men.length < 3) return
  bot.prowl = { ids: men.map(u => u.id), cart: cart.id }
  g.order(bot.prowl.ids, cart.tile % MAP, Math.floor(cart.tile / MAP), p, 'attacca')
}
/** Un covo che insidia le strade di casa: ci va chi basta, e si torna col bottino. */
function rid(g: Game, bot: Bot, keep: Building, free: Unit[]) {
  const s = g.s, p = bot.p, on = bot.rid
  if (on) {
    const den = s.dens?.find(d => d.id === on.den), men = free.filter(u => on.ids.includes(u.id))
    if (!den || men.length < 3 || bot.camp) { g.order(men.map(u => u.id), keep.x + 1, keep.y + 5, p); delete bot.rid; return }
    g.order(men.filter(u => u.goal === null && far(u, den) > 4).map(u => u.id), den.x, den.y + 2, p, 'attacca')
    return
  }
  if (!s.dens?.length || (bot.ridAt ?? 0) > s.time || bot.camp || bot.prowl) return
  bot.ridAt = s.time + 20
  const den = s.dens.filter(d => far(d, keep) < 62 && !s.bots!.some(o => o.rid?.den === d.id)).sort((a, b) => far(a, keep) - far(b, keep))[0]
  if (!den) return
  const need = gang(g, den).length * 2 + 1, men = free.filter(u => u.goal === null && !UNITS[u.kind].machine && u.kind !== 'medico' && far(u, keep) < 26 && !g.wallAt(u.tile, p)).sort((a, b) => b.hp - a.hp).slice(0, need)
  if (men.length < need) return
  bot.rid = { ids: men.map(u => u.id), den: den.id }
  g.order(bot.rid.ids, den.x, den.y + 2, p, 'attacca')
}
/** Una locanda a metà della strada che fanno le carovane. */
function hostel(g: Game, bot: Bot, own: Building[]) {
  const s = g.s, p = bot.p, me = s.players[p], market = own.find(b => b.kind === 'mercato' && b.active)
  if (!market || (bot.innAt ?? 0) > s.time || me.res.legno < 130 || me.res.pietra < 60 || own.some(b => b.kind === 'locanda')) return
  bot.innAt = s.time + 90
  const to = inns(g, p).length ? undefined : outlets(g, p, market)[0]
  if (!to) return
  const at = (f: number, i: number, j: number): Spot => [Math.round(market.x + (to.tile % MAP - market.x) * f) + i, Math.round(market.y + (((to.tile / MAP) | 0) - market.y) * f) + j]
  for (const f of [.5, .42, .6]) for (const i of [0, 3, -3, 6, -6]) for (const j of [0, 3, -3, 6, -6]) { const [x, y] = at(f, i, j); if (inside(x, y) && far(market, { x, y }) > 12 && g.build('locanda', x, y, p)) return }
}
/** Il canile accanto alle mura, il casello sulla strada, e gli uomini che la tengono sicura; una parola d'ordine nuova quando pare a loro. */
function roads(g: Game, bot: Bot, own: Building[], keep: Building) {
  const s = g.s, p = bot.p, me = s.players[p], lord = LORDS[bot.lord], front = keep.x > MAP / 2 ? -1 : 1, posts = own.filter(b => b.kind === 'casello')
  if ((bot.roadAt ?? 0) > s.time) return
  bot.roadAt = s.time + 25
  const sharp = lord.level === 'difficile' || !!lord.guile
  if (s.rules?.tactics) {
    // chi è furbo la cambia ogni tanto, e gli altri solo quando l'hanno già pagata cara
    if (dark(g) && g.random() < (sharp ? .12 : .03) && me.res.oro > 90 && !wordError(g, p)) change(g, p)
    if (!own.some(b => b.kind === 'canile') && me.res.legno > 110 && me.res.pane > 90 && own.filter(b => b.kind === 'muro').length > 12)
      search: for (const i of [4, 5, 6, 3, 7]) for (const j of [3, -3, 5, -5, 0, 7]) if (g.build('canile', keep.x + i * front, keep.y + j, p)) break search
  }
  // i briganti si comprano se le strade contano e l'oro avanza
  const den = s.dens?.find(d => !d.pay && far(d, keep) < 60)
  if (den && !bot.rid && (lord.guile || lord.temper.betray > .1) && me.res.oro > 220 + bribe(g, den) && s.units.some(u => u.owner === p && u.trip) && g.random() < .25) pay(g, p, den.id)
  const post = posts[0]
  if (post) { if (!bot.camp && !watch(g, post).length && trust(post) < .5 && g.soldiers(p).length > 14) patrol(g, p, post); return }
  const market = own.find(b => b.kind === 'mercato' && b.active), to = market && me.res.legno > 120 && me.res.pietra > 90 ? outlets(g, p, market)[0] : undefined
  if (!market || !to) return
  const dx = to.tile % MAP - keep.x, dy = ((to.tile / MAP) | 0) - keep.y, n = Math.hypot(dx, dy) || 1
  for (const r of [15, 18, 21]) for (const i of [0, 3, -3, 6, -6]) { const x = Math.round(keep.x + dx / n * r - dy / n * i), y = Math.round(keep.y + dy / n * r + dx / n * i); if (inside(x, y) && g.build('casello', x, y, p)) return }
}
/** La notte: torce se il nemico è vicino, sortite contro le macchine, e chi sa farlo manda i rampini sotto il muro meno guardato. */
function vigil(g: Game, bot: Bot, keep: Building, free: Unit[]) {
  const s = g.s, p = bot.p, me = s.players[p], lord = LORDS[bot.lord], sly = lord.level === 'difficile' || !!lord.guile
  if (!dark(g)) { delete me.lights; delete bot.creep; return }
  const close = s.units.some(u => u.kind !== 'carovana' && u.owner !== p && g.hostile(p, u.owner) && far(u, keep) < 42)
  if (close && me.res.legno > 60) me.lights = true; else delete me.lights
  if (lord.level !== 'facile' && targets(g, p).length && !forayError(g, p)) foray(g, p)
  const on = bot.creep
  if (on) {
    const went = free.filter(u => on.ids.includes(u.id)).map(u => u.id)
    if (went.length && !baitError(g, p, went)) bait(g, p, went)
    if (on.door) {
      const b = s.buildings.find(b => b.id === on.at), men = free.filter(u => on.ids.includes(u.id))
      if ((b?.ajar ?? 0) > s.time) { const prey = s.buildings.find(k => k.kind === 'rocca' && k.owner === b!.owner); if (prey) g.order(free.filter(u => on.ids.includes(u.id) || far(u, b!) < 20).map(u => u.id), prey.x + 1, prey.y + 1, p, 'attacca'); delete bot.creep; return }
      if (men.length < 2 || !b || on.until < s.time || !knows(g, p, b.owner)) { delete bot.creep; return }
      if (men.some(u => far(u, b) < WORD.near - 1) && !openError(g, p, went)) speak(g, p, went)
      return
    }
    const men = free.filter(u => on.ids.includes(u.id)), wall = s.buildings.find(b => b.id === on.at)
    if (men.length < 2 || !wall || on.until < s.time || !men.some(u => u.sneak || wall.ramp)) { delete bot.creep; return }
    // la via è aperta: gli altri dietro
    if (wall.ramp && bot.prey !== undefined) { const prey = s.buildings.find(b => b.kind === 'rocca' && b.owner === bot.prey); if (prey) g.order(free.filter(u => on.ids.includes(u.id) || far(u, wall) < 16).map(u => u.id), prey.x + 1, prey.y + 1, p, 'attacca'); delete bot.creep }
    return
  }
  if (!sly || !bot.camp || bot.camp.step === 2 || (bot.creepAt ?? 0) > s.time || bot.prey === undefined || free.length < 11) return
  bot.creepAt = s.time + 40
  // chi sa la parola non ha bisogno di corde
  const gate = knows(g, p, bot.prey) ? door(g, p, [bot.camp]) : undefined
  if (gate && far(gate, bot.camp) < 40) {
    const few = free.filter(u => quiet(u.kind) && UNITS[u.kind].range < 2 && far(u, bot.camp!) < 14 && (u.fought ?? -9) < s.time - 8).slice(0, 3), at = threshold(g, gate, bot.camp)
    if (few.length > 1) { const ids = few.map(u => u.id); bot.creep = { ids, at: gate.id, until: s.time + 70, door: true }; for (const u of few) u.sneak = true; g.order(ids, at % MAP, (at / MAP) | 0, p); return }
  }
  const men = free.filter(u => quiet(u.kind) && UNITS[u.kind].range < 2 && u.kind !== 'geniere' && far(u, bot.camp!) < 12 && (u.fought ?? -9) < s.time - 8).sort((a, b) => b.hp - a.hp).slice(0, 5), wall = men.length > 3 ? blind(g, p, bot.prey, bot.camp) : undefined
  if (!wall) return
  bot.creep = { ids: men.map(u => u.id), at: wall.id, until: s.time + 70 }
  for (const u of men) u.sneak = true
  g.order(bot.creep.ids, wall.x, wall.y, p)
}
const PROWL = { every: 12, near: 48, lose: 65, men: 4 }

/** Quando non succede niente un signore fa due chiacchiere; e la prima neve la commenta. Uno alla volta, senza affollarsi. */
function gossip(g: Game, bot: Bot) {
  const s = g.s
  bot.chat ??= s.time + 100 + bot.p * 45
  if (s.time < bot.chat || (s.hushed ?? 0) > s.time) return
  bot.chat = s.time + 170 + bot.p * 23 % 60
  s.hushed = s.time + 40
  const cold = snowOn(s) > .3 && bot.told?.winter !== Math.floor(s.time / (SEASON_TIME * 4))
  g.say(bot, cold ? 'winter' : 'idle')
  if (cold) bot.told!.winter = Math.floor(s.time / (SEASON_TIME * 4))
}

/** Chi non combatte: pochi bastano. */
const helpers: UKind[] = ['medico', 'pavese']

export function think(g: Game, bot: Bot, dt: number) {
  const s = g.s, p = bot.p, easy = s.difficulty === 'facilissimo'
  const level = easy ? { ...LORDS[bot.lord], income: 0, army: Math.ceil(LORDS[bot.lord].army * EASE.army),
    think: LORDS[bot.lord].think * EASE.think, gap: LORDS[bot.lord].gap * EASE.wait } : { ...LORDS[bot.lord] }
  level.gap *= CALM.gap
  if (bot.force) { level.army = Math.max(4, Math.round(level.army * bot.force)); level.income *= bot.force }
  const wallet = s.players[p].res
  for (const r of ['legno', 'pietra', 'oro'] as const) wallet[r] += level.income * dt
  bot.attack -= dt
  if ((bot.think -= dt) > 0) return
  bot.think = level.think
  if (!bot.said) g.say(bot, 'start')
  gossip(g, bot)
  scheme(g, bot)

  const own = s.buildings.filter(b => b.owner === p)
  const keep = own.find(b => b.kind === 'rocca')
  if (!keep) return
  const count = (k: BKind) => own.filter(b => b.kind === k).length
  const planned = s.fort && bot === s.bots![0] ? decodePlan(s.fort, keep)?.filter(i => i.kind === 'muro' || i.kind === 'torre' || i.kind === 'porta' || i.kind === 'scala') : null
  const walls = planned ?? (bot.open ? [] : castle(bot.lord, keep))
  const reserved = new Set(walls.flatMap(w => w.kind === 'torre'
    ? [idx(w.x, w.y), idx(w.x + 1, w.y), idx(w.x, w.y + 1), idx(w.x + 1, w.y + 1)] : [idx(w.x, w.y)]))
  /** Il tracciato delle mura: il fossato non ci passa mai, nemmeno dove manca ancora un pezzo. */
  const line = new Set(reserved)
  // fuori dalle mura si lascia il posto al fossato
  // chi sa difendersi tiene il posto anche per una seconda cerchia, attorno alla rocca
  const field = own.find(b => b.kind === 'campo'), ward = s.rules?.tactics && !planned && walls.length > 20 && level.level === 'difficile' && !easy && field ? core(keep, field) : []
  if (s.rules?.tactics) for (const i of [...reserved]) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
    const x = i % MAP + k, y = Math.floor(i / MAP) + j
    if (inside(x, y) && Math.hypot(x - keep.x - 1, y - keep.y - 1) > Math.hypot(i % MAP - keep.x - 1, Math.floor(i / MAP) - keep.y - 1)) reserved.add(idx(x, y))
  }
  for (const w of ward) for (const [i, j] of w.kind === 'torre' ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]) reserved.add(idx(w.x + i, w.y + j))
  // a borgo finito, con le scorte che traboccano, boscaioli e cavatori prendono le armi; se le scorte calano si riapre
  const lazy = easy || level.level === 'facile'
  const glut = (k: BKind) => !lazy && (k === 'boscaiolo' ? wallet.legno > GLUT.low : k === 'cava' && wallet.pietra > GLUT.low)
  const next = PLAN.find(([k, n]) => count(k) < n && !glut(k))
  if (!next && !lazy) for (const [k, r] of [['boscaiolo', 'legno'], ['cava', 'pietra']] as const) {
    const idle = wallet[r] > GLUT.high && own.find(b => b.kind === k)
    if (idle) { g.demolish(Math.floor(idle.x), Math.floor(idle.y), p); own.splice(own.indexOf(idle), 1); break }
  }
  if (next) place(g, p, keep, next[0], reserved)
  // coi primi orti in piedi, se nei boschi c'è selvaggina, anche loro mandano a caccia
  if (s.rules?.world && !easy && !g.training() && s.mission === undefined && count('orto') >= 2 && !count('cacciatore') && wallet.legno > 60 && quarry(g, keep.x, keep.y) >= 4) place(g, p, keep, 'cacciatore', reserved)
  quay(g, bot, own, keep, reserved)
  if (s.rules?.tactics) { yard(g, bot, own, reserved); lamp(g, bot, own, reserved) }
  if (s.rules?.world && !easy) hostel(g, bot, own)
  if (!easy && !g.training() && !s.quick) roads(g, bot, own, keep)
  sell(g, p, own)
  // le mura salgono quando c'è già la caserma, poche pietre alla volta
  // a guerra logora non c'è più chi muri
  if (count('caserma') && g.worn() < 1 && g.random() >= g.worn() * .93) {
    let laid = 0
    for (const w of walls) {
      if (laid >= 3) break
      // un fosso scavato sul tracciato lascerebbe la cinta aperta
      for (const [i, j] of w.kind === 'torre' ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]) {
        const b = g.occ.get(idx(w.x + i, w.y + j))
        if (b?.kind === 'fossato' && b.owner === p) g.demolish(w.x + i, w.y + j, p)
      }
      if (!g.occ.has(idx(w.x, w.y)) && g.build(w.kind, w.x, w.y, p)) laid++
    }
    // finito il giro, le scale per chi lo difende
    if (!laid) g.addStair(p)
    // finita la prima, la seconda; se in mezzo c'è già una casa non si comincia nemmeno
    if (!laid && ward.length && wallet.pietra > 90 && ward.every(w => { const b = g.occ.get(idx(w.x, w.y)); return !b || STONES.includes(b.kind) || b.kind === 'scala' }))
      for (const w of ward) { if (laid >= 3) break; if (!g.occ.has(idx(w.x, w.y)) && g.build(w.kind, w.x, w.y, p)) laid++ }
    if (count('pece') < level.pits) {
      const gate = walls.find(w => w.kind === 'porta' && (w.x < keep.x) === (keep.x > MAP / 2))
      const step = keep.x > MAP / 2 ? -1 : 1
      if (gate) for (const [dx, dy] of [[2, 0], [2, 1], [2, -1], [3, 0], [3, 1], [3, -1]])
        if (g.build('pece', gate.x + dx * step, gate.y + dy, p)) break
    }
  }

  const army = g.soldiers(p).filter(u => u.kind !== 'signore')
  // con il tempo gli eserciti crescono: nessuna partita resta in stallo
  // un signore facile resta piccolo: col tempo non deve diventare pari agli altri
  const small = level.level === 'facile'
  const size = Math.round(level.army * (easy ? 1 : Math.min(small ? 1.4 : 2.2, 1 + Math.max(0, s.time - 600) / 1200 + (bot.beaten ?? 0) * .2)))
  const walled = level.level !== 'facile' && s.buildings.filter(b => g.hostile(p, b.owner) && STONES.includes(b.kind)).length >= 12
  const crews = army.filter(breaker).length
  // contro le mura servono macchine e genieri, prima della prossima spada
  // chi affama tiene le macchine per ultime
  const patient = !!level.raids && s.time < 1500
  // il treno d'assedio: tre trabucchi, che tirano da oltre le baliste, prima di altri spadaccini
  const guns = army.filter(u => UNITS[u.kind].machine && UNITS[u.kind].range > 2).length
  const train = walled && !patient && !easy && !level.raids && s.rules?.tactics && guns < 3 && army.length >= size * .5 && own.some(b => b.kind === 'officina')
  // un trabucco vuole quattro uomini: finché manca, i nuovi arrivati non vanno ad altri
  const wanted = train ? 'trabucco' : walled && !patient && army.length >= 5 && crews < 6 ? (['catapulta', 'geniere', 'trabucco'] as const)[crews % 3] : level.units[army.length % level.units.length]
  // se la voce di turno costa troppo si ripiega sulle altre
  // prima chi lavora: senza braccia nei campi l'esercito muore di fame
  const demand = own.reduce((n, b) => n + (BUILDINGS[b.kind].workers ?? 0), 0)
  const spare = s.players[p].pop - g.crewUsed(p) - demand
  // si ripiega su chi manca di più: un esercito di soli arcieri cade in mischia
  const share = (k: UKind) => army.filter(u => u.kind === k).length
  const others = easy || level.level === 'facile' ? level.units : [...level.units].sort((a, b) => share(a) - share(b))
  // i mercenari non tolgono il posto alle reclute
  const sworn = lazy ? army.length : army.filter(u => !u.hired).length
  if (sworn < size * CALM.spare && (spare >= 1 || army.length < 6)) [wanted, ...train && bot.attack > -150 ? [] : others].some(k => (!helpers.includes(k) || share(k) < 3) && (k !== 'geniere' || share(k) < 4) && g.recruit(k, p) === null)

  // oro fermo in cassa: mercenari, e macchine loro contro le mura
  if (!easy && level.level !== 'facile' && wallet.oro > (level.guile ? 220 : 450)) {
    const paid = army.filter(u => u.hired)
    hire(g, walled && paid.filter(u => u.kind === 'mangano').length < 2 ? 'mangano' : walled && !paid.some(u => u.kind === 'ariete') ? 'ariete' : paid.length % 2 ? 'incursore' : 'bruto', p)
  }

  for (const tower of own) if (tower.kind === 'torre') g.arm(tower.x, tower.y, p)

  // arcieri di guardia sulle torri
  const guards = new Set<number>()
  // quando la guerra ha svuotato i borghi si scende dalle torri e si gioca tutto
  const allIn = g.worn() > .5 && !easy
  for (const tower of allIn ? [] : own.filter(b => b.kind === 'torre')) {
    const spot = idx(tower.x, tower.y)
    const guard = army.find(u => u.post === spot) ?? army.find(u => (u.kind === 'arciere' || u.kind === 'giannizzero') && !guards.has(u.id) && u.goal === null)
    if (!guard) continue
    guards.add(guard.id)
    if (guard.post !== spot) g.order([guard.id], tower.x, tower.y, p)
  }
  const able = army.filter(u => !guards.has(u.id) && u.kind !== 'sabotatore' && u.kind !== 'salmeria')
  if (s.rules?.tactics && !easy && !g.training()) vigil(g, bot, keep, able)
  // chi è fuori in silenzio non riceve altri ordini
  const away = new Set([...bot.creep?.ids ?? [], ...s.players[p].foray?.ids ?? []]), free = able.filter(u => !away.has(u.id))

  // difese d'assedio: fossato davanti al lato rivolto al nemico, olio sulle porte, riparazioni
  if (count('caserma') && (count('officina') || s.rules?.tactics) && wallet.legno > 60) {
    if (s.rules?.tactics) {
      // finite le mura, il fossato tutto attorno, coi ponti alle porte e i pozzi
      if (level.level !== 'facile' && !easy && wallet.legno > 100 && (bot.moat ?? 0) <= s.time && walls.length && walls.filter(w => g.occ.has(idx(w.x, w.y))).length > walls.length * .85) {
        const works = around(g, p)
        let laid = 0
        for (const w of works) if (laid < 8 && wallet.legno > 70 && !line.has(idx(w.x, w.y)) && g.build(w.kind, w.x, w.y, p)) laid++
        bot.moat = s.time + (works.length ? 4 : 45)
        if (!works.length) outworks(g, bot, own, keep)
      }
    } else {
      const front = keep.x > MAP / 2 ? -1 : 1
      let dug = 0
      for (let dy = 3; dy <= 7 && dug < 2; dy++)
        for (const side of [-dy, dy + 1])
          if (dug < 2 && level.walls !== 'nessuno' && g.build('fossato', keep.x + 1 + front * 14, keep.y + 1 + side, p)) dug++
    }
    for (const gate of own) if (gate.kind === 'porta') { g.boil(gate.x, gate.y, p); if (!torchError(g, gate.x, gate.y, p)) torch(g, gate.x, gate.y, p) }
    if (s.rules?.tactics) alarm(g, own, p)
  }
  for (const b of own) if (b.hp < fullHp(b) * .6 || b.fire) g.repair(Math.floor(b.x), Math.floor(b.y), p)
  // con la pietra che avanza si abbelliscono e si rinforzano le mura, a partire dalle porte
  if (s.rules?.tactics && wallet.pietra > 160) {
    const next = own.filter(b => WORKS[b.kind] && b.kind !== 'fossato' && (b.kind !== 'pozzo' || (s.players[p].pop > 30 && !own.some(o => o.kind === 'pozzo' && o.up))) && (b.up ?? 0) < WORKS[b.kind]!.length).sort((a, b) => +(b.kind === 'pozzo') - +(a.kind === 'pozzo') || (a.up ?? 0) - (b.up ?? 0) || +(b.kind === 'porta') - +(a.kind === 'porta'))[0]
    if (next) g.improve(next.x, next.y, p)
  }

  if (keep.hp < BUILDINGS.rocca.hp / 2 && bot.said !== 'losing') g.say(bot, 'losing')
  // chiuso in trappola e con uomini abbastanza, prova a rompere il cerchio
  if ((s.players[p].siege ?? 0) > 25) {
    const foe = besieger(g, p)
    if (foe !== null && might(g, p) > might(g, foe) * .5 && sortie(g, p) === null) { g.say(bot, 'sortie'); return }
  }
  if (s.rules?.tactics) craft(g, bot, own, keep, walls.filter(w => w.kind === 'porta'))
  const near = s.units.find(u => u.kind !== 'carovana' && g.hostile(p, u.owner) && !g.hidden(u, p) && Math.hypot(u.x - keep.x, u.y - keep.y) < 16)
  if (near) {
    if (bot.said !== 'threatened' && bot.said !== 'losing') g.say(bot, 'threatened')
    if (wallet.oro > 220) hire(g, 'bruto', p)
    // con le mura in piedi i tiratori salgono, e tirano da lassù; gli altri vanno incontro a chi arriva
    const high = (u: Unit) => u.goal !== null ? !!g.wallAt(u.goal, p) : !!g.wallAt(u.tile, p)
    const shots = easy ? [] : free.filter(u => UNITS[u.kind].range > 2 && !UNITS[u.kind].machine && !UNITS[u.kind].mounted && !high(u))
    if (shots.length && own.some(b => b.kind === 'scala')) manPosts(g, p, shots)
    const home = free.filter(u => u.goal === null && !(!easy && high(u)) && (!bot.camp || far(u, keep) < 32))
    g.order(home.map(u => u.id), near.tile % MAP, (near.tile / MAP) | 0, p, 'attacca', 'linea')
    if (!bot.camp) return
  }
  if (level.raids && !easy) raid(g, bot, keep, free, level.raids * CALM.raid)
  if (!easy) { waylay(g, bot, keep, free); rid(g, bot, keep, free) }
  // qualcuno tiene i luoghi contesi, senza sguarnire la rocca
  const idleHome = free.filter(u => u.goal === null && !UNITS[u.kind].machine && Math.hypot(u.x - keep.x, u.y - keep.y) < 20)
  if (idleHome.length >= 5 && bot.attack > 40) {
    const site = s.sites?.filter(w => !(w.owner >= 0 && !g.hostile(p, w.owner)) && !free.some(u => Math.hypot(u.x - w.x, u.y - w.y) < 6 || (u.goal !== null && Math.hypot(u.goal % MAP - w.x, Math.floor(u.goal / MAP) - w.y) < 6)))
      .sort((a, b) => Math.hypot(a.x - keep.x, a.y - keep.y) - Math.hypot(b.x - keep.x, b.y - keep.y))[0]
    if (site) g.order(idleHome.slice(0, 3).map(u => u.id), site.x, site.y + (site.kind === 'passo' ? 0 : 2), p, 'attacca')
  }
  // la preda: vicina, ma anche debole; finché cade non si cambia idea
  const rival = rivalOf(g, bot), call = called(g, bot)
  const ease = (b: Building) => Math.hypot(b.x - keep.x, b.y - keep.y) + Math.min(60, might(g, b.owner) * 1.5) - (b.owner === bot.prey ? 25 : 0) - (b.owner === rival ? 90 : 0) - (b.owner === call ? 400 : 0)
  const prey = s.buildings.filter(b => b.kind === 'rocca' && g.hostile(p, b.owner)).sort((a, b) => ease(a) - ease(b))[0]
  if (!prey) return
  if (prey.hp < BUILDINGS.rocca.hp / 2 && bot.said !== 'winning') g.say(bot, 'winning')
  const target = idx(prey.x + 1, prey.y + 1)
  const marching = free.filter(u => u.goal === target)
  bot.prey = prey.owner
  const cx = prey.x + 1, cy = prey.y + 1
  // al guado conta il villaggio, non la rocca
  if (s.quick?.id === 'guado') {
    const w = s.sites![0], idle = free.filter(u => u.goal === null && Math.hypot(u.x - w.x, u.y - w.y) > 6)
    if (idle.length >= 4 || w.owner === p) g.order(idle.map(u => u.id), w.x, w.y + 3, p, 'attacca')
    return
  }
  const near2 = (u: { x: number; y: number }, r: number) => Math.hypot(u.x - cx, u.y - cy) < r
  const foot = free.filter(u => !UNITS[u.kind].machine)
  // la pausa si conta da quando l'attacco finisce, non da quando parte: chi si difende deve poter ricostruire
  if (bot.sent && (marching.length || free.some(u => near2(u, 26)))) bot.attack = Math.max(bot.attack, level.gap)
  if (bot.camp) {
    const gone = !s.buildings.some(b => b.id === prey.id && b.owner === bot.prey)
    if (!gone && besiege(g, bot, prey, free, !!s.rubble?.some(r => near2({ x: r.i % MAP, y: Math.floor(r.i / MAP) }, 16)), size)) return
    if (!gone) { bot.beaten = (bot.beaten ?? 0) + 1; if (bot.hole?.at !== bot.camp.at) bot.lost = [...(bot.lost ?? []), bot.camp.at].slice(-3) }
    delete bot.camp
    bot.attack = Math.max(bot.attack, level.gap)
    if (!gone) {
      delete bot.sent
      g.order(free.map(u => u.id), Math.floor(keep.x) + 1, Math.floor(keep.y) + 5, p)
      // chi ha retto alla breccia si merita un riconoscimento, una volta
      g.say(bot, bot.told?.tenuta === undefined && !g.isBot(prey.owner) ? 'tenuta' : 'retreat')
    }
    return
  }
  if (bot.ring !== undefined) {
    // il cerchio si stringe quando dentro si ha fame, si apre una breccia o passa troppo tempo
    const breach = s.rubble?.some(r => near2({ x: r.i % MAP, y: Math.floor(r.i / MAP) }, 16))
    if (foot.length < SIEGE.full * .7) delete bot.ring
    else if (s.time < bot.ring && s.players[prey.owner].res.pane > 0 && !breach) return
    else {
      delete bot.ring
      g.order(free.map(u => u.id), cx, cy, p, 'attacca')
      bot.attack = level.gap; bot.sent = free.length
      g.say(bot, 'attack')
      return
    }
  }
  // un assalto finito male si richiama prima di perdere tutti
  if (bot.sent && marching.length && free.length < bot.sent * .3 && might(g, prey.owner) > might(g, p) && prey.hp > BUILDINGS.rocca.hp * .35) {
    delete bot.sent
    g.order(marching.map(u => u.id), Math.floor(keep.x) + 1, Math.floor(keep.y) + 5, p)
    g.say(bot, 'retreat')
    return
  }
  // una breccia ancora aperta affretta l'assalto
  const open = s.rubble?.some(r => near2({ x: r.i % MAP, y: Math.floor(r.i / MAP) }, 16))
  if (open && bot.attack > level.gap / 2 && free.length >= size * .7) bot.attack = level.gap / 2
  const walls2 = s.buildings.filter(b => b.owner === prey.owner && (b.kind === 'muro' || b.kind === 'porta')).length
  if (bot.attack <= 0 && s.rules?.war && level.siege && walls2 >= 12 && foot.length >= SIEGE.full && !free.some(breaker) && !open && !encircled(g, prey.owner) && g.surround(foot.map(u => u.id), prey.owner, p) === null) {
    bot.ring = s.time + level.siege
    bot.attack = level.gap
    g.say(bot, 'siege')
    return
  }
  // chi non può più crescere non aspetta oltre
  // senza macchine contro le mura si aspetta, ma non per sempre
  const shut = walled && walls2 >= 12 && !open && !free.some(breaker) && !!s.rules?.tactics && !easy
  if (bot.attack <= 0 && !((train || shut) && bot.attack > (shut ? -400 : -150) && call === undefined) && (free.length >= size || (call !== undefined && s.time < s.joint!.at + 60 && free.length >= Math.max(8, size * .5)) || (spare < 1 && free.length >= (bot.beaten && bot.attack > -240 ? size : level.army)) || (allIn && free.length >= level.army * .8))) {
    // castello murato e chiuso: prima il campo, poi la breccia, poi tutti insieme
    if (walled && walls2 >= 12 && !open && free.some(breaker) && pitch(g, bot, keep, prey, free)) {
      bot.attack = level.gap
      g.say(bot, 'march')
      return
    }
    if (level.level !== 'facile' && !easy && !open && rally(g, bot, keep, prey, free)) { bot.attack = level.gap; return }
    bot.sent = free.length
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
