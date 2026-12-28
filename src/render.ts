import { fitted } from './cantiere'
import { boroughOf } from './borghi'
import { BOROUGHS, SCOPE } from './data'
import { depth } from './acque'
import { JOUST, riders } from './joust'
import { bout, wound } from './gara'
import { ear } from './notte'
import { DOG, DEN, RUIN, DRENCH, BUILDINGS, MINE, SIEGE, UNITS, MAP, setMap, LORDS, BKind, People, UKind, UDef } from './data'
import { Game, Building, Unit, SHOT_TIME, isFlat, onGrid, rankOf } from './game'
import { fullHp, gunSpot } from './state'
import { idx, inside, stony } from './path'
import { at, C, ellipse, hash, line, summit, poly, toLand, TW, TH, toWorld } from './draw'
import { has, sprite, spriteSlice } from './sprites'
import { blaze, damage, fire, flag, smoke } from './fx'
import { drawGround } from './ground'
import { carriers, houndsOf, monksOf, folkWalkers, walkerOn } from './citizens'
import { bark, bubble as scroll, nameplate } from './bubble'
import { CHIEFS } from './taglie'
import { orders, SPEECH, standing, TINT, wall } from './orders'
import { airOf } from './air'
import { HILL, MUD } from './climate'
import { lights, night, precipitation, torch, torchOn } from './weather'
import { play } from './audio'
import { unknown, unseen } from './fog'
import { afloat, bridgesOf } from './fiumi'
import { fisher, quayOf, seats, wheelOf } from './rive'
import { boom, hullName, hullOf } from './flotta'
import { ahead, boatOf, MOLE_TOP, GATE_TOP, glide, placeOf, spotOf, TOWER_TOP, WALL_TOP } from './smooth'

import { FLATTER, massif, shape } from './land'
import { beasts, KINDS } from './fauna'
import { fbm } from './noise'
import { eye, ground, LIFT } from './tre/eye'
export { toWorld }
export interface Camera { x: number; y: number; zoom: number }
export interface Ghost { kind: BKind; x: number; y: number; ok: boolean; /** Un capo da afferrare. */ end?: boolean }

/** Da pixel dello schermo a coordinate di mappa, con la frazione di casella. */
export function toMap(cam: Camera, w: number, h: number, sx: number, sy: number): [number, number] {
  if (eye.on) return ground(sx, sy)
  const wx = (sx - w / 2) / cam.zoom + cam.x, wy = (sy - h / 2) / cam.zoom + cam.y
  return toLand(wx, wy)
}
export function toTile(cam: Camera, w: number, h: number, sx: number, sy: number): [number, number] {
  const [x, y] = toMap(cam, w, h, sx, sy)
  return [Math.round(x), Math.round(y)]
}

/** Un colore per regno. */
export const OWNER_COLOR = ['#3f9be8', '#f0a030', '#d9483b', '#5fb04a', '#a565c9', '#e6dfc8']
/** Tinte che restano diverse anche per chi confonde rosso e verde. */
export function distinct() { OWNER_COLOR.splice(0, 6, '#4aa8f0', '#d55e00', '#f0e442', '#8a4fa8', '#1f6f5c', '#efe9dc') }
export const colorOf = (owner: number) => OWNER_COLOR[owner] ?? '#ff4a3a'

// --- sprite ---
export const HEIGHT: Record<BKind, number> = {
  campo: 6, taverna: 62, cappella: 96, giardino: 16, gogna: 40, pece: 4,
  fattoria: 40, mulino: 98, forno: 52, miniera: 48, arcaio: 56, lanciaio: 56, fabbro: 60, mercato: 46,
  rocca: 135, casa: 76, boscaiolo: 48, cava: 46, orto: 16, caserma: 74, officina: 62, muro: 54, porta: 72, torre: 100, fossato: 2, ponte: 6, prigione: 44, granaio: 66,
  scala: 50, palizzata: 40, pali: 24, trappola: 2, braciere: 36, stendardo: 70, tenda: 50, pozzo: 44, chiusa: 50, catino: 24, porto: 58, cantiere: 72, faro: 122, ospedale: 78, locanda: 88, casello: 84, canile: 56, cacciatore: 78,
}
/** I disegni sono ritratti dei modelli 3D, già nella loro misura (tools/studio.cjs). */
const UNIT_SCALE = 1
/** I minatori nemici hanno l'aspetto dei genieri. */
export const look = (k: string) => k === 'minatore' ? 'geniere' : k === 'esploratore' ? 'incursore' : k === 'salmeria' ? 'carovana' : k
const CITIZEN_SCALE = 1
/** Quanti effetti disegnare: lo decide la qualità grafica e il tipo di dispositivo. */
export const effects = { citizens: true, ambience: true, weather: true }

const EIGHTH = Math.PI / 4
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Parapetto liscio, merli, beccatelli. */
const GRADES = ['', 'm', 'b']
export function buildingName(b: Building, links: boolean[], way?: { dx: number; dy: number; tower: boolean }, folk?: People) {
  if (folk && (b.kind === 'rocca' || b.kind === 'casa' || b.kind === 'caserma')) return b.kind + FOLK[folk]
  // mura, porte e torri dei popoli lontani: tools/mura.py
  if (b.kind === 'casa') return b.up ? 'casaT' : 'casa'
  if (b.kind === 'pozzo') return b.up ? 'pozzoP' : 'pozzo'
  if (b.kind === 'porto') return b.up ? 'portoP' : 'porto'
  const grade = GRADES[b.up ?? 0] + (folk ? FOLK[folk] : '')
  if (b.kind === 'muro') return 'muro' + links.reduce((m, on, i) => m | (on ? 1 << i : 0), 0) + grade
  if (b.kind === 'porta') return 'porta' + (links[0] || links[2] || !(links[1] || links[3]) ? 0 : 1) + grade
  if (b.kind === 'torre') return 'torre' + grade
  if (b.kind === 'palizzata') return 'palizzata' + links.reduce((m, on, i) => m | (on ? 1 << i : 0), 0)
  if (b.kind === 'scala') return stairName(way)
  if (b.kind === 'chiusa') return 'chiusa' + (links[1] || links[3] ? 'Y' : '') + (b.leak ? 'A' : '')
  return b.kind
}
/** Il disegno comune al posto di quello di un popolo, finché il suo non è arrivato. */
export const common = (name: string) => name.replace(/^(muro\d+[mb]?|porta\d[mb]?|torre[mb]?)(Ottomani|Nord|Steppa)/, '$1')
/** Case e tratti di mura diversi, scelti dal posto: `has` dice quali disegni esistono. */
export function variant(b: Building, name: string, hurt: boolean, has: (n: string) => boolean) {
  const v = Math.floor(hash(b.x, b.y, 61) * 3), other = b.kind === 'casa' ? name + v : hurt ? '' : name + 'v' + v
  return v && has(other) ? other : name
}
/** Verso quale lato sale, e se porta a una torre. */
export const stairName = (way?: { dx: number; dy: number; tower: boolean } | null) => way ? `scala${way.dx > 0 ? 0 : way.dx < 0 ? 1 : way.dy > 0 ? 2 : 3}${way.tower ? 't' : ''}` : 'scala2'

/** Rocche, case e caserme dei popoli lontani hanno forme loro (tools/popoli.py). */
const FOLK: Record<People, string> = { ottomani: 'Ottomani', nord: 'Nord', steppa: 'Steppa' }
export const folkOf = (g: Game, owner: number) => { const lord = g.s.bots?.find(b => b.p === owner)?.lord; return lord ? LORDS[lord].people : g.s.players[owner]?.people }
/** Dove sventola la bandiera: da ovest a est, da nord a sud, quota. */
export const MAST: Record<'rocca' | 'caserma', Record<People | 'noi', [number, number, number]>> = {
  rocca: { noi: [1, 1, 3.78], ottomani: [1, 1, 3.3], nord: [1, 1, 3.8], steppa: [1, .84, 2.86] },
  caserma: { noi: [1.16, -.12, 1.66], ottomani: [-.4, .9, 1.2], nord: [-.26, .66, 1.5], steppa: [.66, .8, 1.5] },
}
/** La bocca del camino. */
export const FLUE: Record<People | 'noi', [number, number, number]> = { noi: [.7, .3, 1.5], ottomani: [.2, .3, 1.75], nord: [.6, .4, 1.3], steppa: [.7, .22, 1.3] }

/** Parti animate di un edificio. */
function decorate(c: C, b: Building, t: number, duo: boolean, folk?: People) {
  const seed = hash(b.x, b.y)
  const team = duo ? OWNER_COLOR[b.owner] : null
  switch (b.kind) {
    case 'rocca':
      if (folk) { const [x, y, z] = MAST.rocca[folk]; flag(c, ...at(b.x + x, b.y + y, z * LIFT), t, team ?? '#8c3b22') }
      else flag(c, ...at(b.x + 1, b.y + 1, 148), t, team ?? '#8c3b22')
      break
    case 'caserma':
      if (folk) { const [x, y, z] = MAST.caserma[folk]; flag(c, ...at(b.x + x, b.y + y, z * LIFT), t + seed * 9, team ?? '#5d3f66') }
      else flag(c, ...at(b.x + .5, b.y + .5, 90), t + seed * 9, team ?? '#5d3f66')
      break
    case 'torre':
      flag(c, ...at(b.x - .2, b.y - .2, 116), t + seed * 9, team ?? '#8c3b22')
      break
    case 'porta': {
      const [px, py] = at(b.x, b.y, GATE_TOP)
      if (team) { line(c, [px, py], [px, py - 26], '#3e2f20', 2); flag(c, px, py - 26, t + seed * 9, team) }
      break
    }
    case 'casa':
      smoke(c, ...at(b.x + .7, b.y + .3, 59), t, seed)
      break
  }
}

// --- effetti visivi, dedotti dai cambiamenti di stato ---
interface Track { kind: UKind; owner: number; x: number; y: number; walk: number; dir: number; /** Verso dove è girato e dove vorrebbe esserlo, in radianti. */ face: number; want: number; idle: number; hp: number; /** Da quanto accusa un colpo. */ hurt: number
  /** Che cosa fa mentre lo accusa, e per quanto lo sposta. */ react?: 'parata' | 'urto'; push: [number, number]; /** Il prossimo colpo è quello di traverso. */ second?: boolean; picked?: boolean; /** Da dove gli è arrivato l'ultimo, e quanto pesante. */ from?: number; heavy?: boolean }
interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; color: string; /** Sangue: cade filato e macchia. */ wet?: boolean; /** Scintilla: una scia di luce che dura un lampo. */ hot?: boolean }
/** Sangue per terra: `r` a macchia finita, `grow` i secondi che ci mette. */
export interface Stain { x: number; y: number; r: number; age: number; life: number; grow: number; seed: number }
interface Corpse { /** È solo ferito: resta finché non lo raccolgono. */ hurt?: number; kind: string; x: number; y: number; age: number; /** Come cade: in avanti, sulla schiena, sul fianco. */ way: number; /** Dov'era voltato. */ face: number; owner?: number; /** Di quanto l'urto lo trascina. */ slide?: [number, number] }
/** Per quanto i caduti restano a terra. */
const REST = 12
const corpseOf = (kind: string, x: number, y: number, face = Math.random() * 6, way = Math.floor(Math.random() * 3)): Corpse => ({ kind, x, y, age: 0, face, way: has(`${look(kind)}_dead2`) ? way : 0 })
/** Chi ha colpito: il nemico vicino che ha appena menato il fendente. */
function striker(g: Game, u: Unit) {
  let best: Unit | null = null, near = 9
  for (const o of g.s.units) {
    const d = UNITS[o.kind], swing = d.cooldown - o.cd, dist = Math.hypot(o.x - u.x, o.y - u.y)
    if (o.cd > 0 && swing < .5 && dist < Math.min(near, d.range + 1.2) && g.hostile(o.owner, u.owner)) { near = dist; best = o }
  }
  return best
}
/** Cade dalla parte opposta a quella da cui è stato colpito. */
function fallWay(face: number, from?: number) {
  if (from === undefined) return Math.floor(Math.random() * 3)
  const side = Math.abs(wrap(from - face))
  return side < .9 ? Math.random() < .75 ? 1 : 2 : side > 2.2 ? 0 : 2
}
const FALL = [['f0', 'f1', 'dead'], ['f2', 'f3', 'dead1'], ['f4', 'f5', 'dead2']]

let owner: Game | null = null
let lastT = 0
const tracks = new Map<number, Track>()
const known = new Map<number, Building>()
let particles: Particle[] = []
let corpses: Corpse[] = []
let stains: Stain[] = []
export const stainSize = (s: Stain) => s.r * (s.grow ? .25 + .75 * (1 - (1 - Math.min(1, s.age / s.grow)) ** 2) : 1)
function stain(x: number, y: number, r: number, life: number, grow = 0) {
  const b = owner?.occ.get(idx(Math.round(x), Math.round(y)))
  if (!b || isFlat(b.kind)) stains.push({ x, y, r, age: 0, life, grow, seed: Math.random() })
}
/** Schizzo dalla parte opposta a chi ha colpito. */
function spill(x: number, y: number, n: number, from?: number) {
  for (let i = 0; i < n; i++) {
    const a = from === undefined ? Math.random() * Math.PI * 2 : from + Math.PI + (Math.random() - .5) * 1.5, v = .25 + Math.random() ** 2 * 1.5
    particles.push({ x, y, z: 14 + Math.random() * 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: Math.random() * 34, age: 0, life: 2, size: .005 + Math.random() * .007, color: ['#4d0b08', '#3a0806', '#5c100b'][i % 3], wet: true })
  }
}
const fallen = new Set<string>()
/** Macerie che restano dove un edificio è andato giù, finché non si ricostruisce. */
interface Ruin { x: number; y: number; n: number; age: number; name: string }
let ruins: Ruin[] = []
let heardShots = new WeakSet<object>()

function burst(x: number, y: number, n: number, spread: number, z: number, color: string) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = Math.random() * spread
    particles.push({
      x: x + Math.random() - .5, y: y + Math.random() - .5, z: Math.random() * z,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 20 + Math.random() * 60,
      age: 0, life: .5 + Math.random() * .7, size: 2 + Math.random() * 3, color,
    })
  }
}

/** Il colore della polvere: in 3D non sono sassi ma sbuffi. */
export const DUST = '#c2ab80'

/** Ferro contro ferro: qualche scintilla dal punto dell'urto, verso chi para. */
function spark(x: number, y: number, from: number) {
  const px = x + Math.cos(from) * .28, py = y + Math.sin(from) * .28, z = 24 + Math.random() * 10
  for (let i = 4 + Math.floor(Math.random() * 5); i--;) {
    const a = from + Math.PI + (Math.random() - .5) * 2.6, v = .8 + Math.random() * 2.2
    particles.push({ x: px, y: py, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 10 + Math.random() * 90, age: 0, life: .1 + Math.random() * .2, size: 1, color: '#ffc56b', hot: true })
  }
}

function update(g: Game, dt: number) {
  const alive = new Set<number>()
  for (const u of g.s.units) {
    alive.add(u.id)
    const at = placeOf(g, u)
    const p = tracks.get(u.id) ?? { kind: u.kind, owner: u.owner, x: at.x, y: at.y, walk: 0, dir: 1, face: EIGHTH, want: EIGHTH, idle: 0, hp: u.hp, hurt: 0, push: [0, 0] as [number, number] }
    p.hurt = Math.max(0, p.hurt - dt)
    // un colpo serio lo fa vacillare
    const d = UNITS[u.kind], fade = Math.exp(-dt * 6)
    p.push[0] *= fade; p.push[1] *= fade
    if (p.hp - u.hp > 3 && !d.machine) {
      const o = striker(g, u), close = !!o && UNITS[o.kind].range < 2 && !UNITS[o.kind].machine
      p.from = o ? Math.atan2(o.y - u.y, o.x - u.x) : undefined
      p.heavy = !!o && (!!UNITS[o.kind].mounted || !!UNITS[o.kind].machine || o.kind === 'bruto' || o.kind === 'berserker')
      // para chi vede arrivare il colpo e non ne esce malconcio
      const parry = close && !p.heavy && p.hp - u.hp < d.hp * .3 && Math.abs(wrap(p.from! - p.face)) < 1 && Math.random() < .55
      p.react = parry ? 'parata' : 'urto'; p.hurt = parry ? .3 : .38
      const k = d.mounted ? .02 : parry ? .03 : p.heavy ? .17 : .07
      if (p.from !== undefined) p.push = [-Math.cos(p.from) * k, -Math.sin(p.from) * k]
      if (!unseen(u.x, u.y)) { if (parry) { spark(u.x, u.y, p.from!); play('clang') } else spill(u.x, u.y, p.heavy ? 9 : 5, p.from) }
    }
    // tra un colpo e l'altro si sceglie il prossimo
    const swing = d.cooldown - u.cd
    if (u.cd > 0 && swing < .3) p.picked = false
    else if (!p.picked && swing > .5) { p.picked = true; p.second = Math.random() < .45 }
    p.hp = u.hp
    const dx = at.x - p.x, dy = at.y - p.y, moved = Math.hypot(dx, dy)
    if (moved > dt * .15) {
      p.walk += moved * 9
      p.want = Math.atan2(dy, dx)
      p.idle = 0
    } else if ((p.idle += dt) > .1) p.walk = 0
    // ci si gira passando per le direzioni di mezzo, e non si sfarfalla tra due vicine
    const turn = wrap(p.want - p.face), most = dt * (UNITS[u.kind].machine ? 5 : 11)
    p.face = wrap(p.face + Math.max(-most, Math.min(most, turn)))
    if (Math.abs(wrap(p.face - p.dir * EIGHTH)) > EIGHTH * .62) p.dir = (Math.round(p.face / EIGHTH) + 8) % 8
    p.x = at.x; p.y = at.y
    tracks.set(u.id, p)
  }
  for (const [id, p] of tracks) {
    if (alive.has(id)) continue
    tracks.delete(id)
    if (unseen(p.x, p.y)) continue
    play(UNITS[p.kind].machine ? 'crumble' : 'sword')
    if (g.s.wounded?.some(w => w.id === id && w.bed !== undefined)) continue
    if (!UNITS[p.kind].machine) corpses.push({ ...g.s.wounded?.some(w => w.id === id) && { hurt: id }, ...corpseOf(p.kind, p.x, p.y, p.face, fallWay(p.face, p.from)), owner: p.owner, slide: p.from === undefined ? undefined : [-Math.cos(p.from) * (p.heavy ? .55 : .16), -Math.sin(p.from) * (p.heavy ? .55 : .16)] })
    if (UNITS[p.kind].machine) burst(p.x, p.y, 30, .9, 30, '#8b6238')
    else spill(p.x, p.y, 12, p.from)
  }
  for (const p of g.s.folk ?? []) {
    const dead = p.back !== undefined, was = fallen.has(p.key)
    if (dead && !was) {
      fallen.add(p.key)
      // alla prima occhiata chi era già caduto non ricompare
      if (lastT > 0) corpses.push(corpseOf(`popolo_${p.woman ? 'donna' : 'uomo'}`, p.x, p.y))
    } else if (!dead && was) fallen.delete(p.key)
  }
  const standing = new Set<number>()
  for (const b of g.s.buildings) {
    standing.add(b.id)
    if (!known.has(b.id)) {
      const n = BUILDINGS[b.kind].size
      if (owner === g && lastT > 0) {
        burst(b.x + (n - 1) / 2, b.y + (n - 1) / 2, 6 * n, 1.2, 6, DUST)
        play('build')
      }
    }
    known.set(b.id, b)
  }
  for (const [id, b] of known) {
    if (standing.has(id)) continue
    known.delete(id)
    const n = BUILDINGS[b.kind].size, cx = b.x + (n - 1) / 2, cy = b.y + (n - 1) / 2
    burst(cx, cy, 14 * n, 1.6, HEIGHT[b.kind], '#8d877b')
    burst(cx, cy, 10 * n, 1, 10, DUST)
    if (!unseen(cx, cy)) play('crumble')
    if (!isFlat(b.kind)) ruins.push({ x: b.x, y: b.y, n, age: 0, name: b.kind === 'scala' ? 'scala2' : b.kind === 'muro' ? 'muro0' : b.kind === 'palizzata' ? 'palizzata5' : b.kind === 'porta' ? 'porta0' : buildingName(b, [], undefined, folkOf(g, b.owner)) })
  }
  for (const r of ruins) r.age += dt
  ruins = ruins.filter(r => r.age < 1.2 || !g.occ.has(idx(Math.floor(r.x), Math.floor(r.y)))).slice(-60)
  for (const p of particles) {
    p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 160 * dt
    if (p.z < 0) {
      if (p.wet) { p.age = p.life; if (Math.random() < .6) stain(p.x, p.y, .025 + Math.random() * .045, 20) }
      p.z = 0; p.vx = p.vy = p.vz = 0
    }
  }
  particles = particles.filter(p => p.age < p.life).slice(-400)
  for (const s of g.shots) {
    if (heardShots.has(s)) continue
    heardShots.add(s)
    play(s.kind === 'catapulta' || s.kind === 'trabucco' || s.kind === 'mangano' ? 'stone' : 'arrow')
  }
  // i feriti restano a terra finché qualcuno li carica; dopo un salvataggio ricompaiono
  const down = new Map((g.s.wounded ?? []).filter(w => w.bed === undefined && !w.on).map(w => [w.id, w]))
  corpses = corpses.filter(k => k.hurt === undefined || down.has(k.hurt))
  for (const w of down.values()) if (!corpses.some(k => k.hurt === w.id)) corpses.push({ ...corpseOf(w.kind, w.x, w.y, 0, 0), owner: w.owner, hurt: w.id, age: 1 })
  for (const k of corpses) {
    if (k.hurt !== undefined && k.age > 1) k.age = 1
    // l'urto lo trascina mentre cade
    if (k.slide && k.age < .5) { const f = dt * 4 * (1 - k.age / .5); k.x += k.slide[0] * f; k.y += k.slide[1] * f }
    // a terra da poco, sotto il corpo si allarga la pozza
    if (k.age < .5 && k.age + dt >= .5) stain(k.x + (Math.random() - .5) * .12, k.y + (Math.random() - .5) * .12, .24 + Math.random() * .12, 45, 7)
    k.age += dt
  }
  for (const s of stains) s.age += dt
  stains = stains.filter(s => s.age < s.life).slice(-220)
  corpses = corpses.filter(k => k.age < REST).slice(-90)
}

/** Porta avanti passi, polvere e caduti fino a questo fotogramma. */
export function advance(g: Game, t: number) {
  if (owner !== g) { tracks.clear(); known.clear(); particles = []; corpses = []; stains = []; ruins = []; fallen.clear(); heardShots = new WeakSet(); lastT = 0 }
  glide(g, performance.now() / 1000)
  update(g, Math.max(0, Math.min(.1, t - lastT)))
  owner = g; lastT = t
}
/** Quel che c'è in scena oltre alla partita: lo leggono entrambe le viste. */
export const stage = () => ({ tracks, particles, corpses, stains, ruins, rest: REST })

export const seedOf = (b: Building) => hash(b.x, b.y)
/** Il secchio di chi corre a spegnere, e l'acqua che vola. */
function pail(c: C, x: number, y: number, full: boolean, toss?: number) {
  const k = toss === undefined ? 0 : Math.min(1, toss / .8)
  const px = x + 2.6, py = y - 7.5 - Math.sin(k * Math.PI) * 4
  line(c, [px - 1.5, py], [px, py - 1.7], '#2a2622', .4); line(c, [px + 1.5, py], [px, py - 1.7], '#2a2622', .4)
  c.fillStyle = '#4b3420'; c.fillRect(px - 1.6, py, 3.2, 1.5); c.fillRect(px - 1.3, py + 1.5, 2.6, 1.3)
  if (full) { c.fillStyle = '#7c969e'; c.fillRect(px - 1.4, py, 2.8, .6) }
  if (k) { c.fillStyle = `rgba(150,185,200,${.8 * (1 - k)})`; for (let i = 0; i < 9; i++) c.fillRect(px + k * (8 + hash(i, 3) * 14), py - k * (10 + hash(i, 5) * 12) + k * k * 16, 1, 1) }
}
/** Quale dei tre ruderi. */
export const ruinOf = (r: { x: number; y: number }) => 'rudere' + Math.floor(hash(r.x, r.y, 5) * 3)
/** Quanto è sollevato chi sta in quella casella. */
function liftAt(g: Game, x: number, y: number) {
  const k = g.occ.get(idx(Math.round(x), Math.round(y)))?.kind
  return k === 'muro' ? WALL_TOP : k === 'torre' ? TOWER_TOP : 0
}

/** Dove appare l'unità (piedi). */
export function unitSpot(g: Game, u: Unit): { x: number; y: number; lift: number } {
  const p = placeOf(g, u), lift = p.lift, [x, y] = toWorld(p.x, p.y)
  return { x, y: y - lift, lift }
}

/** Fumetto dei popolani che chiacchierano. */
function bubble(c: C, x: number, y: number, text: string) {
  ellipse(c, x, y, 10, 8, '#f6efdce6')
  poly(c, [[x - 3, y + 6], [x + 3, y + 6], [x - 1, y + 12]], '#f6efdce6')
  c.fillStyle = '#4a3020'; c.font = 'bold 11px sans-serif'; c.textAlign = 'center'
  c.fillText(text, x, y + 4)
}

/** Da che parte proseguono fossati e ponti vicini. */
export const canal = (g: Game, b: Building) => [[-1, 0], [0, -1], [1, 0], [0, 1]].reduce((m, [dx, dy], i) =>
  m | (['fossato', 'ponte', 'chiusa'].includes(g.occ.get(idx(b.x + dx, b.y + dy))?.kind ?? '') ? 1 << i : 0), 0)

/** Una chiusa sta per il lungo del canale: i lati da cui prosegue, senza quelli di traverso. */
export const sluiced = (g: Game, b: Building) => { const k = canal(g, b); return k & 5 ? [true, false, true, false] : [false, true, false, true] }
export const WAYS = [[-1, 0], [0, -1], [1, 0], [0, 1]]
/** Da che lato il ponte è montato su una porta (0 ovest, 1 nord, 2 est, 3 sud), o −1 se sta da solo: la porta deve passare di lì. */
export const mounted = (g: Game, b: Building) => WAYS.findIndex(([dx, dy], i) => {
  const gate = g.occ.get(idx(b.x + dx, b.y + dy))
  if (gate?.kind !== 'porta') return false
  const wall = (x: number, y: number) => ['muro', 'porta', 'torre', 'palizzata'].includes(g.occ.get(idx(gate.x + x, gate.y + y))?.kind ?? '')
  const along = wall(-1, 0) || wall(1, 0) || !(wall(0, -1) || wall(0, 1))
  return along === (i % 2 === 1)
})

/** Quanto è spesso il ghiaccio, da 0 a 1: i fossati gelano e sgelano in qualche secondo. */
const freezing = new WeakMap<Game, { v: number; t: number; born: number }>()
export function frostOf(g: Game, t: number) {
  const f = freezing.get(g) ?? { v: 0, t, born: t }
  // aprendo una partita già d'inverno il ghiaccio c'è subito
  const step = t - f.born < 1 ? 1 : Math.max(0, Math.min(.2, t - f.t)) / 6
  f.v = Math.max(0, Math.min(1, f.v + (g.sky.ice ? step : -step))); f.t = t
  freezing.set(g, f)
  return f.v
}

/** Fossato: un canale d'acqua scura, continuo tra caselle vicine. */
function moat(c: C, g: Game, b: Building, frost: number) {
  const x0 = b.x - .5, y0 = b.y - .5, [wx0, wy0] = toWorld(b.x, b.y)
  // ancora da finire: la buca si allarga, con la terra tolta di lato
  if (b.full) return sprite(c, 'colmata', ...toWorld(b.x, b.y))
  if (b.dig !== undefined) {
    const pit = (r: number, tint: string) => poly(c, Array.from({ length: 9 }, (_, i) => { const a = i / 9 * 6.283, q = r * (.86 + hash(b.x, b.y, i) * .28); return at(b.x + Math.cos(a) * q, b.y + Math.sin(a) * q) }), tint), k = .2 + b.dig * .8
    pit(.52 * k + .06, '#8a6c4a'); pit(.48 * k, '#5c4630'); pit(.34 * k, '#3a2c1e')
    if (hash(b.x, b.y, 3) > .45) sprite(c, 'sterro', ...toWorld(b.x + .3, b.y - .42), .5 + b.dig * .4)
    return
  }
  if (g.dry.has(idx(b.x, b.y))) {
    // asciutto: il fondo di terra, le pareti in ombra dove il canale finisce, i pali
    const k = canal(g, b), e = .09, side = (i: number) => k & (1 << i) ? 0 : e
    poly(c, [at(x0, y0), at(x0 + 1, y0), at(x0 + 1, y0 + 1), at(x0, y0 + 1)], '#6b5238')
    poly(c, [at(x0 + side(0), y0 + side(1)), at(x0 + 1 - side(2), y0 + side(1)), at(x0 + 1 - side(2), y0 + 1 - side(3)), at(x0 + side(0), y0 + 1 - side(3))], '#3d2e20')
    poly(c, [at(x0 + side(0) * 3, y0 + side(1) * 3), at(x0 + 1 - side(2) * 2, y0 + side(1) * 3), at(x0 + 1 - side(2) * 2, y0 + 1 - side(3) * 2), at(x0 + side(0) * 3, y0 + 1 - side(3) * 2)], '#4d3b28')
    if (b.kind === 'fossato') sprite(c, 'fondoY', wx0, wy0 + 5)
    if (b.up) for (let i = 0; i < 4; i++) if (!(k & (1 << i))) sprite(c, 'argine' + i, wx0, wy0)
    return crossing(c, g, b)
  }
  const m = canal(g, b), broken = (b.thaw ?? 0) > g.s.time, ice = broken ? 0 : frost, [wx, wy] = toWorld(b.x, b.y)
  if (ice < 1) sprite(c, 'fossato' + m, wx, wy)
  if (ice > 0) { c.globalAlpha = ice; sprite(c, 'gelo' + m, wx, wy); c.globalAlpha = 1 }
  if (b.up) for (let i = 0; i < 4; i++) if (!(m & (1 << i))) sprite(c, 'argine' + i, wx, wy)
  // ogni casella ha le sue crepe: la lastra non si ripete
  if (ice > .6) for (let i = 0; i < 2; i++) if (hash(b.x, b.y, 40 + i) > .35) {
    let px = .15 + hash(b.x, b.y, 50 + i) * .7, py = .2 + hash(b.x, b.y, 60 + i) * .6
    const turn = hash(b.x, b.y, 70 + i) * 6.3
    for (let k = 0; k < 3; k++) {
      const a = turn + (hash(b.x + k, b.y, 80 + i) - .5) * 1.6, nx = Math.max(.12, Math.min(.88, px + Math.cos(a) * .2)), ny = Math.max(.12, Math.min(.88, py + Math.sin(a) * .2))
      line(c, at(x0 + px, y0 + py), at(x0 + nx, y0 + ny), k ? '#e9f3f866' : '#e9f3f8aa', 1)
      px = nx; py = ny
    }
  }
  // lastre che galleggiano dove il ghiaccio è stato rotto
  if (broken) for (let i = 0; i < 5; i++) {
    const px = .22 + hash(b.x, b.y, 90 + i) * .56, py = .22 + hash(b.x, b.y, 100 + i) * .56, r = .07 + hash(b.x, i, b.y) * .07
    const pts = [0, 1, 2, 3, 4].map(k => { const a = k * 1.257 + i, q = r * (.75 + hash(k, i, b.x) * .5); return at(x0 + px + Math.cos(a) * q, y0 + py + Math.sin(a) * q) })
    poly(c, pts.map(([x, y]) => [x, y + 1.6] as [number, number]), '#5d7c8c'); poly(c, pts, '#cfdee6')
  }
  // le fascine già gettate
  if (b.kind === 'fossato' && b.hp < fullHp(b)) for (let i = 0, n = Math.ceil((1 - b.hp / fullHp(b)) * 8); i < n; i++) { const [fx, fy] = toWorld(b.x + (hash(b.id, i, 1) - .5) * .3, b.y + (hash(b.id, i, 2) - .5) * .4); sprite(c, hash(b.id, i, 3) > .5 ? 'fascina' : 'fascinaY', fx, fy + 6 - i) }
  crossing(c, g, b)
}
/** La passerella del nemico: assi da una riva all'altra. */
const crossing = (c: C, g: Game, b: Building) => { if (b.ramp) sprite(c, canal(g, b) & 5 ? 'passerellaY' : 'passerella', ...toWorld(b.x, b.y)) }

/** Ponte levatoio: di traverso al canale; alzato sta tra le cose alte. */
/** Il tavolato: l'acqua o il ghiaccio sotto li disegna il fossato. Montato sulla porta ha le catene e il cardine da quel lato. */
function drawbridge(c: C, g: Game, b: Building) {
  const way = mounted(g, b)
  sprite(c, `${way < 0 ? canal(g, b) & 5 ? 'ponte5' : 'ponte10' : 'montato' + way}${b.raised ? 'su' : ''}`, ...toWorld(b.x, b.y))
}

/** Il campo allagato: un velo d'acqua torbida con l'orlo frastagliato, poi la terra fradicia che asciuga. */
function flooding(c: C, g: Game, t: number, visible: (x: number, y: number) => boolean, unknown: (x: number, y: number) => boolean) {
  for (const f of g.s.floods ?? []) {
    const set = new Set(f.tiles), d = depth(f, g.s.time), mud = Math.min(1, Math.max(0, (f.at + DRENCH.time + DRENCH.mud - g.s.time) / DRENCH.mud * 1.6), (g.s.time - f.at) / 3)
    for (const i of f.tiles) {
      const x = i % MAP, y = (i / MAP) | 0
      if (!visible(x, y) || unknown(x, y) || (g.occ.get(i) && g.occ.get(i)!.kind === 'fossato')) continue
      const side = (dx: number, dy: number) => set.has(idx(x + dx, y + dy)) ? 0 : 1, e = (k: number) => .06 + hash(x + k, y, 71) * .2
      const w = side(-1, 0) * e(0), n = side(0, -1) * e(1), o = side(1, 0) * e(2), s = side(0, 1) * e(3), x0 = x - .5, y0 = y - .5
      const shape = [at(x0 + w, y0 + n * 1.6), at(x0 + w * 1.6 + (w && n ? .16 : 0), y0 + n), at(x0 + 1 - o * 1.6 - (o && n ? .16 : 0), y0 + n), at(x0 + 1 - o, y0 + n * 1.6), at(x0 + 1 - o, y0 + 1 - s * 1.6), at(x0 + 1 - o * 1.6 - (o && s ? .16 : 0), y0 + 1 - s), at(x0 + w * 1.6 + (w && s ? .16 : 0), y0 + 1 - s), at(x0 + w, y0 + 1 - s * 1.6)]
      c.globalAlpha = .5 * mud; poly(c, shape, '#3b2c1c')
      if (d <= 0) continue
      c.globalAlpha = .66 * d; poly(c, shape, '#3a4438')
      // chiaroscuri larghi, poi increspature piatte che scorrono, e l'erba che affiora
      const [px, py] = toWorld(x, y), a = hash(x, y, 72), b = hash(y, x, 73)
      c.globalAlpha = .06 * d; ellipse(c, px + (a - .5) * 40, py + (b - .5) * 18, 20 + 22 * b, 7 + 7 * a, a > .5 ? '#8f9a84' : '#1d231c')
      for (let n = 0; n < 2; n++) {
        const u = hash(x * 3 + n, y, 74), v = hash(x, y * 3 + n, 75), k = (t * (.1 + .08 * u) + v) % 1, wx = px + (u - .5) * 50, wy = py + (v - .5) * 24 - k * 3, l = 5 + 9 * u
        c.globalAlpha = .42 * d * Math.sin(k * Math.PI)
        line(c, [wx - l, wy], [wx - l * .2, wy - 1], '#b6bfae', 1.1); line(c, [wx - l * .2, wy - 1], [wx + l, wy + .4], '#b6bfae', .8)
      }
      if (a > .45) for (let n = 0; n < 4; n++) { const gx = px + (hash(x, n, 76) - .5) * 44, gy = py + (hash(n, y, 77) - .5) * 20; c.globalAlpha = .7 * d; line(c, [gx, gy], [gx + (hash(n, x, 78) - .5) * 4, gy - 4 - 4 * hash(y, n, 79)], n % 2 ? '#7c7a45' : '#5d6638', 1) }
    }
    c.globalAlpha = 1
  }
}
function pit(c: C, b: Building, burning: boolean, t: number) {
  const x0 = b.x - .5, y0 = b.y - .5
  poly(c, [at(x0 + .08, y0 + .08), at(x0 + .92, y0 + .08), at(x0 + .92, y0 + .92), at(x0 + .08, y0 + .92)], burning ? '#3a1606dd' : '#14100ccc')
  const [x, y] = toWorld(b.x, b.y)
  if (burning) { fire(c, x - 9, y, t, hash(b.x, b.y)); fire(c, x + 9, y + 3, t, hash(b.y, b.x)) }
  else ellipse(c, x - 6, y - 1, 7, 3, '#4a3a2c99')
}

/** Il campo di Marte: terra battuta, staccionata e stendardi. */
function field(c: C, b: Building, t: number, color: string) {
  const n = BUILDINGS.campo.size, x0 = b.x - .5, y0 = b.y - .5
  sprite(c, 'campo', ...toWorld(b.x, b.y))
  for (const [px, py] of [at(x0, y0 + n), at(x0 + n, y0)]) {
    line(c, [px, py], [px, py - 34], '#3e2f20', 2)
    flag(c, px, py - 34, t, color)
  }
}

const barHeight = (kind: UKind, d: UDef) =>
  kind === 'torreassedio' ? 92 : kind === 'trabucco' ? 72 : d.machine ? 48 : d.mounted ? 54 : 40

function unit(c: C, g: Game, u: Unit, t: number, selected: boolean, mine: boolean) {
  const { x, y } = unitSpot(g, u)
  const p = tracks.get(u.id), d = UNITS[u.kind]
  if (selected) {
    c.strokeStyle = '#ffe66d'; c.lineWidth = 2
    const r = 13 + Math.sin(t * 6) * 1.5
    c.beginPath(); c.ellipse(x, y, r, r / 2, 0, 0, Math.PI * 2); c.stroke()
    if (u.goal !== null) {
      const [gx, gy] = toWorld(u.goal % MAP, (u.goal / MAP) | 0)
      c.beginPath(); c.ellipse(gx, gy, 8 + (t * 12 % 8), 4 + (t * 6 % 4), 0, 0, Math.PI * 2); c.stroke()
    }
  }
  if (!selected) {
    c.strokeStyle = colorOf(u.owner) + 'cc'; c.lineWidth = 1.2
    c.beginPath(); c.ellipse(x, y, d.machine ? 22 : d.mounted ? 14 : 8, d.machine ? 11 : d.mounted ? 7 : 4, 0, 0, Math.PI * 2); c.stroke()
  }
  // girato verso il bersaglio quando colpisce
  const swing = d.cooldown - u.cd
  const dir = p?.dir ?? 1
  let engaged = u.goal !== null && !!g.occ.get(u.goal) && g.hostile(u.owner, g.occ.get(u.goal)!.owner)
  if (u.cd > 0 && !(p && p.walk > 0)) {
    let best = d.range + 2
    for (const o of g.s.units) {
      const dist = Math.hypot(o.x - u.x, o.y - u.y)
      if (g.hostile(u.owner, o.owner) && dist < best) { best = dist; engaged = true; if (p) p.want = Math.atan2(o.y - u.y, o.x - u.x) }
    }
  }
  const walking = !!p && p.walk > 0
  let frame: string
  if (d.machine) frame = u.cd > 0 && swing < .7 && u.kind !== 'torreassedio' && d.dmg ? (swing < .12 ? 'a0' : 'a1') : 'w' + (walking ? Math.floor(p.walk) % 3 : 0)
  // il colpo arriva in a2; prima si carica, poi si recupera. Le pose dalla quarta in poi stanno in mezzo alle altre
  else if (u.cd > 0 && swing < .44) frame = ['a2', 'a6', 'a3', 'a7'][swing < .14 ? 0 : swing < .24 ? 1 : swing < .34 ? 2 : 3]
  else if (u.cd > 0 && u.cd < .4 && engaged && !walking) frame = ['a5', 'a1', 'a4', 'a0'][Math.floor(u.cd * 10)]
  else if (walking) { const k = Math.floor(p.walk * 2.4) % 16; frame = 'w' + (k % 2 ? 8 + (k >> 1) : k >> 1) } else frame = 'i'
  // le macchine e chi non ha le pose di mezzo usano quelle accanto
  if (!has(`${look(u.kind)}_${dir}_${frame}`)) frame = frame[0] === 'w' ? 'w' + (Number(frame.slice(1)) & 7) : 'a' + (Number(frame[1]) & 3)
  if (p?.hurt) {
    // si piega dalla parte opposta a dove guarda
    const k = Math.sin(Math.min(1, p.hurt / .38) * Math.PI) * .2 * ([7, 0, 1].includes(dir) || dir === 6 ? -1 : 1)
    c.save(); c.translate(x, y); c.transform(1, 0, -k, 1, 0, 0)
    sprite(c, `${look(u.kind)}_${dir}_${frame}`, 0, 0, UNIT_SCALE, colorOf(u.owner))
    c.restore()
  } else sprite(c, `${look(u.kind)}_${dir}_${frame}`, x, y, UNIT_SCALE, colorOf(u.owner))
  if (u.bundle) sprite(c, 'fascina', x, y - 20, .62)
  if (mine && selected) vantage(c, g, u, x + 15, y - barHeight(u.kind, d) - 3)
  if (u.hp < d.hp) bar(c, x, y - barHeight(u.kind, d), u.hp / d.hp)
  if (u.kind === 'signore') {
    // lo stendardo lo fa riconoscere nella mischia
    line(c, [x - 9, y - 6], [x - 9, y - 66], '#3e2f20', 2)
    flag(c, x - 9, y - 66, t, colorOf(u.owner))
  } else if (u.rout !== undefined) {
    c.fillStyle = '#f4efe2'; c.font = 'bold 13px sans-serif'; c.textAlign = 'center'
    c.fillText('⚐', x, y - barHeight(u.kind, d) - 4)
    return
  }
  if (mine && (u.hungry || (u.tired ?? 0) > 60)) {
    // fame e stanchezza dei propri uomini
    ellipse(c, x + 13, y - barHeight(u.kind, d) + 6, 3.2, 3.2, u.hungry ? '#e8572c' : '#e0b23c')
  }
  if (u.dig && u.goal === null && mine) bar(c, x, y - barHeight(u.kind, d) - 8, u.dig.t / MINE.time)
  const rank = rankOf(u)
  if (rank) {
    c.fillStyle = '#ffd75e'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center'
    c.fillText('★'.repeat(rank), x, y - barHeight(u.kind, d) - 3)
  }
}

/** Le feste: palco, tavolata o altare, con chi ci sta sopra e attorno. Come nella vista 3D (tre/scene.ts). */
const STAGE_TOP = 12
function stageplay(c: C, g: Game, p: number, t: number): [number, () => void][] {
  const f = g.s.players[p].feast!, [x, y] = f.spot!, mid = x + y + 1, left = f.until - g.s.time, dye = colorOf(p)
  const beat = (rate: number, off = 0) => ['a0', 'a1', 'a2', 'a3'][Math.floor((t * rate + off) % 1 * 4)]
  const man = (depth: number, name: string, dx: number, dy: number, lift = 0, fall = 0, seen = 1): [number, () => void] => [depth, () => {
    const [px, py] = toWorld(x + .5 + dx, y + .5 + dy)
    c.save(); c.globalAlpha = seen; c.translate(px, py - lift); if (fall) c.transform(Math.cos(fall * 1.45), -Math.sin(fall * 1.45), Math.sin(fall * 1.45), Math.cos(fall * 1.45), 0, 0)
    sprite(c, name, 0, 0, UNIT_SCALE, dye); c.restore()
  }]
  const z = g.s.players[p].contest
  if (z) {
    const now = g.s.time, k = bout(z, now), other = z.guest === undefined ? '#8d8478' : colorOf(z.guest), at = (dx: number, dy: number, up = 0): [number, number] => { const [px, py] = toWorld(x + dx, y + dy); return [px, py - up] }
    const who = (depth: number, name: string, dx: number, dy: number, whose: string, fall = 0): [number, () => void] => [depth, () => { const [px, py] = at(dx, dy); c.save(); c.translate(px, py); if (fall) c.transform(Math.cos(fall * 1.45), -Math.sin(fall * 1.45), Math.sin(fall * 1.45), Math.cos(fall * 1.45), 0, 0); sprite(c, name, 0, 0, UNIT_SCALE, whose); c.restore() }]
    if (z.v === 'lotta') return [[x + y - .7, () => sprite(c, 'garaL', ...at(0, 0))], ...[0, 1].map(i => { const s = i ? 1 : -1, dx = s * (.42 - .26 * k.clash); return who(x + y + .1 + dx, `popolo_uomo_${i ? 4 : 0}_${k.clash ? 'w' + Math.floor(t * 9) % 8 : 'i'}`, dx, 0, i ? other : dye, k.fall[i]) })]
    const man = g.s.units.find(u => u.id === z.hero), bow = man && has(`${look(man.kind)}_4_a0`) && UNITS[man.kind].range > 2 ? look(man.kind) : 'arciere'
    return [[x + y - 2.4, () => sprite(c, 'gara', ...at(0, 0))], ...[0, 1].flatMap(i => {
      const dy = i ? -.36 : .36, [oy, oz] = z.last ? wound(z.last[i], z.run, i) : [0, 0], from = at(1.9, dy, 24), to = at(-1.75, dy + oy, 17 + oz * 39), v = k.flew[i], tip: [number, number] = [from[0] + (to[0] - from[0]) * v, from[1] + (to[1] - from[1]) * v - Math.sin(v * Math.PI) * 9], dx = (from[0] - to[0]) * .1, dz = (from[1] - to[1]) * .1
      return [who(x + y + 2 + dy, `${i ? 'arciere' : bow}_4_${k.draw[i] && k.draw[i] < 1 ? 'a' + Math.min(3, Math.floor(k.draw[i] * 4)) : 'i'}`, 2, dy, i ? other : dye), [x + y + 3, () => { if (z.last && v > 0) line(c, tip, [tip[0] + dx, tip[1] + dz], '#e6dfcc', 1.6) }] as [number, () => void]]
    })]
  }
  if (f.v === 'fiera' && g.s.players[p].bazaar?.spot[0] === x) return []
  if (f.v === 'processione') return [[mid, () => sprite(c, 'sacello', ...toWorld(x, y))]]
  if (f.joust) {
    const j = f.joust, now = g.s.time, at = (dx: number, dy: number, up = 0): [number, number] => { const [px, py] = toWorld(x + dx, y + dy); return [px, py - up] }
    return [[x + y, () => {
      for (let i = -3; i <= 3; i++) line(c, at(i, 0), at(i, 0, 12), '#4a3820', 2)
      for (const h of [5, 11]) for (let i = -3; i < 3; i++) line(c, at(i, 0, h), at(i + 1, 0, h), i % 2 ? '#8c2f22' : '#d8c9a2', 2.4)
      for (const s of [-1, 1]) for (const d of [-1, 1]) { const px = s * (JOUST.half + .5), [a, b] = at(px, d, 48); line(c, at(px, d), [a, b], '#4c3820', 1.6); poly(c, [[a, b], [a + 15, b + 4], [a, b + 9]], s > 0 ? dye : '#c9992f') }
    }], ...riders(j, now).map((r, i): [number, () => void] => {
      const dx = r.x * JOUST.half, dy = i ? .42 : -.42, step = Math.floor(r.gallop * 2.75) % 8, broken = j.step === 'fine' || (j.step === 'corsa' && !!j.last?.[i] && JOUST.run - (j.until - now) > JOUST.hit), len = broken ? .45 : 1.25
      return [x + y + dx + dy, () => {
        sprite(c, `cavaliere_${r.way > 0 ? 0 : 4}_${r.gallop ? 'w' + step : 'i'}`, ...at(dx, dy), UNIT_SCALE, i ? '#8d8478' : dye)
        line(c, at(dx - r.way * .2, dy, 20), at(dx + r.way * (.1 + len * r.low), dy * (1 - r.low * .5), 21 + len * (1 - r.low) * 30), i ? '#cfcabb' : '#e3c98a', 1.8)
        if (r.fall > .5) sprite(c, `spadaccino_${has('spadaccino_dead') ? 'dead' : '2_i'}`, ...at(dx - r.way * .9, dy + (i ? .4 : -.4)), UNIT_SCALE, i ? '#8d8478' : dye)
      }]
    })]
  }
  if (f.v !== 'piazza') {
    const a = t * 1.7, step = Math.floor(t * 10) % 8
    return [[mid - .5, () => sprite(c, 'tavolata', ...toWorld(x, y))], man(mid - 1.9, `geniere_2_${beat(2.4)}`, -1.35, -.5),
      ...[0, Math.PI].map((o, i) => man(mid + 1.95 + Math.sin(a + o) * .5, `popolo_${i ? 'donna' : 'uomo'}_${(Math.round((a + o) / (Math.PI / 4)) + 2) % 8}_w${step}`, 1.75 + Math.cos(a + o) * .28, .2 + Math.sin(a + o) * .28))]
  }
  const blow = left < 5.2 && left > 4.4, k = Math.min(3, Math.floor((5.2 - left) / .5 * 4)), fall = left <= 4.7 ? Math.min(1, (4.7 - left) / .7) : 0
  return [[mid - 1, () => sprite(c, 'palco', ...toWorld(x, y))], man(mid + .01, `popolo_uomo_2_i`, .2, -.16, STAGE_TOP, fall, left < 1.6 ? Math.max(0, left - .6) : 1), man(mid + .02, `bruto_0_${blow ? 'a' + k : 'i'}`, -.28, -.02, STAGE_TOP),
    ...[-1, 1].map(s => man(mid + .5 + s * .86, `geniere_2_${left > 5.2 ? beat(3.2, s * .25 + .25) : 'i'}`, s * .86, .62))]
}

/** In altura, nel fango o nascosto: si vede accanto a chi è selezionato. */
function vantage(c: C, g: Game, u: Unit, x: number, y: number) {
  const ground = g.relief?.[u.tile], foe = g.s.players.findIndex((o, p) => !o.out && g.foes(u.owner, p))
  if (foe >= 0 && g.hidden(u, foe)) {
    ellipse(c, x, y, 7.5, 7.5, '#12200fdd')
    poly(c, [[x - 5, y + 3.5], [x, y - 6], [x + 5, y + 3.5]], '#7fc05a'); line(c, [x, y + 3], [x, y + 6], '#8a6a42', 2)
  } else if (ground === HILL && !UNITS[u.kind].machine) {
    ellipse(c, x, y, 7.5, 7.5, '#2a2110dd')
    poly(c, [[x - 5.5, y + 4], [x - 1, y - 5], [x + 5.5, y + 4]], '#f0c95a')
  } else if (ground === MUD) {
    ellipse(c, x, y, 7.5, 7.5, '#1d1610dd'); ellipse(c, x, y + 1, 5, 2.6, '#a07a4c')
  }
}

/** Bordi delle colline e del fango, casella per casella. */
const rims = new WeakMap<Uint8Array, [number, number, number, number, number][]>()
function rim(c: C, relief: Uint8Array, visible: (x: number, y: number) => boolean) {
  let edges = rims.get(relief)
  if (!edges) {
    rims.set(relief, edges = [])
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
      const k = relief[idx(x, y)]
      if (k) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        if (!inside(x + dx, y + dy) || relief[idx(x + dx, y + dy)] !== k) {
          const mx = x + dx / 2, my = y + dy / 2, ax = dy ? .5 : 0, ay = dx ? .5 : 0
          edges.push([mx - ax, my - ay, mx + ax, my + ay, k])
        }
    }
  }
  for (const [x0, y0, x1, y1, k] of edges) if (visible(x0, y0)) line(c, at(x0, y0), at(x1, y1), k === HILL ? '#f0d27a66' : '#6a4a2c55', 1.4)
}

function bar(c: C, x: number, y: number, f: number) {
  c.fillStyle = '#000a'; c.fillRect(x - 13, y - 1, 26, 5)
  c.fillStyle = f > .5 ? '#7bd14f' : '#e8572c'; c.fillRect(x - 12, y, 24 * Math.max(0, f), 3)
}

export function draw(c: C, g: Game, cam: Camera, w: number, h: number, dpr: number, selected: Set<number>, ghosts: Ghost[], t: number,
  focus: Building | null = null, viewer = 0) {
  setMap(g.s.size)
  advance(g, t)

  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.fillStyle = '#17130f'; c.fillRect(0, 0, w, h)
  c.translate(w / 2, h / 2); c.scale(cam.zoom, cam.zoom); c.translate(-cam.x, -cam.y)
  const form = shape(g, 'mesh' in c, FLATTER)
  drawGround(c, g.terrain, cam.x - w / 2 / cam.zoom, cam.y - h / 2 / cam.zoom, w / cam.zoom, h / cam.zoom, g.s.desert, cam.zoom, g.relief, form)
  const frost = frostOf(g, t)
  if (g.s.sky === 'inverno' && frost > 0) {      // i laghi gelati
    c.beginPath()
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) if (g.terrain[idx(x, y)] !== 'arcata' && afloat(g.terrain[idx(x, y)])) {
      const [px, py] = toWorld(x, y)
      if (Math.abs(px - cam.x) > w / 2 / cam.zoom + TW || Math.abs(py - cam.y) > h / 2 / cam.zoom + TH) continue
      c.moveTo(px, py - TH / 2); c.lineTo(px + TW / 2, py); c.lineTo(px, py + TH / 2); c.lineTo(px - TW / 2, py); c.closePath()
    }
    c.globalAlpha = .72 * frost; c.fillStyle = '#b9cdd6'; c.fill(); c.globalAlpha = 1
  }
  const hiddenBuilding = (b: Building) => g.foes(viewer, b.owner) && unknown(b.x, b.y)
  for (const b of g.s.buildings)
    if (hiddenBuilding(b)) continue
    else if (b.kind === 'campo') field(c, b, t, g.s.mode !== 'solo' ? colorOf(b.owner) : '#8c3b22')
    else if (b.kind === 'trappola') { if (!g.hostile(viewer, b.owner) || b.seen?.includes(g.team(viewer))) sprite(c, 'trappola', ...toWorld(b.x, b.y)) }
    // le fosse nemiche si scoprono solo quando bruciano
    else if (b.kind === 'pece' && (b.burn !== undefined || !g.hostile(viewer, b.owner))) pit(c, b, b.burn !== undefined, t)
    else if (b.kind === 'fossato') { moat(c, g, b, frost); if (b.burn !== undefined) { const [x, y] = toWorld(b.x, b.y); fire(c, x - 9, y, t, hash(b.x, b.y)); fire(c, x + 9, y + 3, t, hash(b.y, b.x)) } }
    else if (b.kind === 'chiusa') moat(c, g, b, frost)
    else if (b.kind === 'ponte') { moat(c, g, b, frost); if (mounted(g, b) < 0) drawbridge(c, g, b) }
  flooding(c, g, t, (x, y) => { const [wx, wy] = toWorld(x, y); return Math.abs(wx - cam.x) < w / 2 / cam.zoom + TW && Math.abs(wy - cam.y) < h / 2 / cam.zoom + TH }, unknown)
  if (focus) {
    const n = BUILDINGS[focus.kind].size, x0 = focus.x - .5, y0 = focus.y - .5
    poly(c, [at(x0, y0), at(x0 + n, y0), at(x0 + n, y0 + n), at(x0, y0 + n)], '#ffe66d55')
  }

  const visible = (x: number, y: number) => {
    const [wx, wy] = toWorld(x, y)
    return Math.abs(wx - cam.x) < w / 2 / cam.zoom + TW * 2 && Math.abs(wy - cam.y) < h / 2 / cam.zoom + TW * 3
  }

  // con qualcuno da muovere si vede dove conviene metterlo
  if (selected.size && g.s.rules?.tactics && g.relief) rim(c, g.relief, visible)

  const routes = effects.citizens ? carriers(g) : []
  // terra bruciata e sassi dei crolli
  for (const r of ruins) {
    // le mura lasciano la breccia, che sta nella simulazione
    if (r.name === 'muro0' || r.name === 'porta0' || r.name === 'torre') continue
    if (!visible(r.x, r.y)) continue
    const [mx, my] = toWorld(r.x + (r.n - 1) / 2, r.y + (r.n - 1) / 2)
    ellipse(c, mx, my, 26 * r.n, 13 * r.n, '#1a120a66')
    for (let i = 0; i < 7 * r.n; i++) {
      const [px, py] = toWorld(r.x - .4 + hash(i, r.x, 2) * (r.n - .2), r.y - .4 + hash(i, r.y, 3) * (r.n - .2))
      sprite(c, 'roccia' + i % 3, px, py, .16 + hash(i, r.x, 4) * .14)
    }
  }

  // con le regole tattiche il cielo è quello della partita, uguale per tutti
  const air = airOf(g, t, effects.weather), dusk = air.dusk < .004 ? 0 : air.dusk
  const items: [number, () => void][] = [], steep = massif(g.terrain).deep
  // si scorrono solo le caselle nella vista: x - y e x + y stanno tra questi limiti
  const across = w / cam.zoom / TW + 4, down = h / cam.zoom / TH + 6
  const d0 = cam.x / (TW / 2) - across, d1 = cam.x / (TW / 2) + across, s0 = cam.y / (TH / 2) - down, s1 = (cam.y + summit()) / (TH / 2) + down
  for (let y = Math.max(0, Math.floor((s0 - d1) / 2)), last = Math.min(MAP - 1, (s1 - d0) / 2); y <= last; y++)
    for (let x = Math.max(0, Math.ceil(Math.max(d0 + y, s0 - y))), end = Math.min(MAP - 1, d1 + y, s1 - y); x <= end; x++) {
      const k = g.terrain[idx(x, y)]
      if (!visible(x, y)) continue
      if (k === 'erba' && !g.s.desert && hash(x, y, 26) < (fbm(x / 11, y / 11, 70) - .54) * 1.2 && !g.occ.has(idx(x, y))) {
        const gx = x + hash(x, y, 27) - .5, gy = y + hash(x, y, 28) - .5
        items.push([gx + gy, () => sprite(c, 'fiori' + (fbm(x / 9, y / 9, 71) > .55 ? 0 : fbm(x / 9, y / 9, 72) > .5 ? 1 : 2), ...toWorld(gx, gy), .8 + hash(x, y, 29) * .5)])
      }
      if (k === 'erba' || k === 'oasi') {
        // cespugli e canne, dove non si è costruito
        const h = hash(x, y, 21)
        if (g.occ.has(idx(x, y)) || (g.s.desert && k === 'erba')) continue
        const shore = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => inside(x + dx, y + dy) && g.terrain[idx(x + dx, y + dy)] === 'acqua')
        if (h > (shore ? .6 : .045)) continue
        const gx = x + (shore ? shore[0] * .4 : hash(x, y, 22) - .5), gy = y + (shore ? shore[1] * .4 : hash(x, y, 23) - .5)
        items.push([gx + gy, () => sprite(c, (shore ? 'canna' : 'cespuglio') + Math.floor(hash(x, y, 24) * 3), ...toWorld(gx, gy), .8 + hash(x, y, 25) * .4)])
        continue
      }
      if (k === 'arcata') continue
      if (k === 'bosco') items.push([x + y, () => tree(c, x, y, t, g.s.desert)])
      else if (stony(k) && steep[idx(x, y)] > 2.2) {
        // dentro ai monti: pochi massi, e pini finché non si è in alto
        const r = hash(x, y, 41)
        if (r < .13) items.push([x + y, () => sprite(c, 'roccia' + Math.floor(hash(x, y, 7) * 3), ...toWorld(x, y), .9 + hash(x, y, 9) * .7)])
        else if (r < (k === 'rupe' ? .16 : steep[idx(x, y)] < 9 ? .13 + (fbm(x / 8, y / 8, 73) - .36) : .13)) items.push([x + y, () => sprite(c, g.s.desert ? 'cespuglio0' : 'pino' + Math.floor(hash(x, y, 45) * 4), ...toWorld(x, y), .6 + hash(x, y, 46) * .3)])
      } else if (stony(k)) items.push([x + y, () => {
        const [wx, wy] = toWorld(x + (hash(x, y, 5) - .5) * .3, y + (hash(x, y, 6) - .5) * .3)
        sprite(c, 'roccia' + Math.floor(hash(x, y, 7) * 3), wx, wy, .8 + hash(x, y, 9) * .4)
      }])
      else {
        // riflessi sull'acqua
        const f = Math.sin(t * 1.5 + hash(x, y) * 7)
        if (f > 0) {
          const [wx, wy] = toWorld(x, y), ox = hash(x, y, 8) * 24 - 12 + f * 4
          line(c, [wx + ox - 7 * f, wy], [wx + ox + 7 * f, wy], `rgba(200,215,225,${f * .22})`, 1)
        }
      }
    }

  // i battenti si aprono quando si avvicina un amico, o per mano di un sabotatore
  const ajar = (b: Building) => (b.ajar ?? 0) > g.s.time || g.s.units.some(u => Math.abs(u.x - b.x) < 1.7 && Math.abs(u.y - b.y) < 1.7 && !g.foes(u.owner, b.owner) && !g.wallAt(u.tile, u.owner))
  const wallish = (x: number, y: number) => {
    const k = g.occ.get(idx(x, y))?.kind
    return inside(x, y) && (k === 'muro' || k === 'porta' || k === 'torre' || k === 'palizzata')
  }
  for (const b of g.s.buildings) {
    const d = BUILDINGS[b.kind], n = d.size, way = b.kind === 'ponte' ? mounted(g, b) : -1
    // montato sulla porta si disegna con lei: davanti o dietro, secondo il lato
    if (way >= 0 && visible(b.x, b.y) && !hiddenBuilding(b)) items.push([b.x + b.y - (way < 2 ? .55 : .1), () => drawbridge(c, g, b)])
    if (isFlat(b.kind) || b.kind === 'fossato' || b.kind === 'ponte' || !visible(b.x, b.y) || hiddenBuilding(b)) continue
    // chi passa sotto l'arco sta dietro la facciata
    items.push([b.x + b.y + (n - 1) + (b.kind === 'porta' ? .4 : 0), () => {
      const links = b.kind === 'chiusa' ? sluiced(g, b) : [wallish(b.x - 1, b.y), wallish(b.x, b.y - 1), wallish(b.x + 1, b.y), wallish(b.x, b.y + 1)]
      const hit = g.s.units.some(u => u.cd > UNITS[u.kind].cooldown - .2 && g.hostile(u.owner, b.owner) &&
        u.x > b.x - 1.2 && u.x < b.x + n + .2 && u.y > b.y - 1.2 && u.y < b.y + n + .2)
      const [ox, oy] = toWorld(b.x, b.y)
      const duo = g.s.mode !== 'solo'
      // le mura non hanno il bordo colorato, che si vedrebbe attraverso il fossato: di chi sono lo dicono le bandiere
      if (duo && !['muro', 'porta', 'torre', 'scala', 'chiusa'].includes(b.kind)) {
        const x0 = b.x - .5, y0 = b.y - .5
        c.strokeStyle = OWNER_COLOR[b.owner]; c.lineWidth = 2
        c.beginPath()
        for (const [px, py] of [at(x0, y0), at(x0 + n, y0), at(x0 + n, y0 + n), at(x0, y0 + n)]) c.lineTo(px, py)
        c.closePath(); c.stroke()
      }
      const top = fullHp(b), name = variant(b, buildingName(b, links, b.kind === 'scala' ? g.stairs.get(idx(b.x, b.y)) : undefined, folkOf(g, b.owner)), b.hp < top * .55, has), broken = b.hp < top * .55 && has(name + 'Rotto')
      sprite(c, broken ? name + 'Rotto' : b.kind === 'porta' && ajar(b) ? name + 'A' : name, ox, oy)
      if (dusk > .12 && torchOn(b, !!g.s.players[b.owner]?.lights)) torch(c, ...at(b.x + (b.kind === 'porta' ? .42 : b.kind === 'torre' ? .5 : .2), b.y + (b.kind === 'porta' ? .42 : b.kind === 'torre' ? .5 : .2), b.kind === 'porta' ? 44 : b.kind === 'torre' ? TOWER_TOP + 8 : 60), t, seedOf(b))
      if (b.oil) {
        // il calderone, e l'olio che cola quando viene rovesciato
        const [px, py] = at(b.x, b.y, GATE_TOP + 2)
        ellipse(c, px, py, 9, 6, '#2a2622'); ellipse(c, px, py - 3, 7, 3, '#c9781f')
        if (b.burn !== undefined) { fire(c, ox - 12, oy + 4, t, hash(b.x, b.y)); fire(c, ox + 12, oy + 6, t, hash(b.y, b.x)) }
      }
      decorate(c, b, t, duo, folkOf(g, b.owner))
      if (b.kind === 'faro' && b.active && !b.fire) { const [fx, fy] = at(b.x + .56, b.y + .44, 95); c.save(); c.translate(fx, fy); const call = b.signal && b.signal[0] <= g.s.time ? 1.5 : .6; c.scale(call, call); fire(c, 0, 0, t, seedOf(b)); c.restore(); if (call > 1) smoke(c, ...at(b.x + .56, b.y + .44, 120), t, seedOf(b), true) }
      const quarter = b.kind === 'casa' ? boroughOf(g, b) : null
      if (quarter) { const [qx, qy] = at(b.x + .1, b.y + 1.1, 34); line(c, [qx, qy], [qx, qy - 22], '#3e2f20', 1.6); flag(c, qx, qy - 22, t + seedOf(b) * 9, BOROUGHS[quarter].color) }
      if (b.rocks) for (let i = 0; i < Math.min(4, b.rocks.left); i++) {
        const [px, py] = at(b.x + (n - 1) / 2 + (i - 1.5) * .17, b.y + (n - 1) / 2 + .1, b.kind === 'torre' ? TOWER_TOP : b.kind === 'porta' ? GATE_TOP : WALL_TOP)
        ellipse(c, px, py - 3, 5, 4.2, '#6d675c'); ellipse(c, px - 1.4, py - 4.6, 2.4, 1.6, '#a39b8b')
      }
      if (b.kind === 'braciere') fire(c, ox, oy - 23, t, seedOf(b))
      if (b.kind === 'stendardo') flag(c, ...at(b.x, b.y, 66), t, colorOf(b.owner))
      if (b.kind === 'tenda') flag(c, ...at(b.x + .5, b.y + .5, 54), t, colorOf(b.owner))
      if (b.ballista) {
        const fired = b.ballista.cd > UNITS.balista.cooldown - .4
        sprite(c, `balista_${b.ballista.aim}_${fired ? 'a1' : 'w0'}`, ...at(...gunSpot(b), b.kind === 'porto' ? MOLE_TOP : TOWER_TOP), UNIT_SCALE)
      }
      if (b.ramp) sprite(c, 'rampa', ox, oy)
      damage(c, b, n, HEIGHT[b.kind], top, t, !broken)
      if (b.fire) blaze(c, ...at(b.x + (n - 1) / 2, b.y + (n - 1) / 2), n, HEIGHT[b.kind], t, b.id)
      if (hit) for (const k of [.2, .8]) {
        const [px, py] = at(b.x + k, b.y + 1 - k, HEIGHT[b.kind] * .4)
        ellipse(c, px, py, 2, 2, '#ffd34d')
      }
      const [cx, cy] = toWorld(b.x + (n - 1) / 2, b.y + (n - 1) / 2)
      if (!b.active) {
        c.fillStyle = '#fff'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'
        c.fillText('z', cx, cy - HEIGHT[b.kind] - 6 - (t * 8 % 8))
        c.fillText('z', cx + 8, cy - HEIGHT[b.kind] - 14 - (t * 8 % 8))
      }
      if (b.hp < top) bar(c, cx, cy - HEIGHT[b.kind] - 8, b.hp / top)
    }])
  }

  // l'edificio crolla a pezzi: ogni spicchio cade per conto suo
  for (const r of ruins)
    if (r.age < 1.2) items.push([r.x + r.y + r.n - 1, () => {
      const f = r.age / 1.2
      const [x, y] = toWorld(r.x, r.y)
      c.globalAlpha = 1 - f * f
      for (let i = 0; i < 6; i++) {
        const late = hash(r.x, r.y, i) * .35, k = Math.max(0, f - late) / (1 - late)
        spriteSlice(c, r.name, x + (i - 2.5) * k * 9, y + k * k * (34 + 30 * hash(r.y, i)), i, 6)
      }
      c.globalAlpha = 1
    }])

  for (const [p, me] of g.s.players.entries()) if (me.feast?.spot && visible(...me.feast.spot)) items.push(...stageplay(c, g, p, t))

  const people = effects.citizens ? routes.map(r => walkerOn(r, t)) : []
  people.push(...folkWalkers(g, t))
  for (const k of monksOf(g, t)) if (visible(k.x, k.y)) items.push([k.x + k.y, () => {
    const dir = Math.round(k.face / EIGHTH) & 7, cx = k.x + Math.cos(k.face) * .6, cy = k.y + Math.sin(k.face) * .6
    const cart = () => {
      sprite(c, Math.abs(Math.cos(k.face)) >= Math.abs(Math.sin(k.face)) ? 'carretta' : 'carrettaY', ...toWorld(cx, cy))
      if (k.man) { const [mx, my] = toWorld(cx, cy); sprite(c, `${look(k.man.kind)}_dead`, mx, my - 9, UNIT_SCALE * .8, colorOf(k.man.owner)) }
    }
    if (k.cart && cx + cy < k.x + k.y) cart()
    sprite(c, `medico_${dir}_${k.step === undefined ? 'i' : 'w' + Math.floor(k.step * 8) % 8}`, ...toWorld(k.x, k.y), UNIT_SCALE, colorOf(k.owner))
    if (k.cart && cx + cy >= k.x + k.y) cart()
  }])
  for (const k of houndsOf(g, t)) if (visible(k.x, k.y)) items.push([k.x + k.y, () => {
    const dir = Math.round(k.face / EIGHTH) & 7, [px, py] = toWorld(k.x, k.y)
    sprite(c, k.eats ? `canem_${dir}_i` : k.step === undefined && !k.bark ? `canes_${dir}_i` : `cane_${dir}_w${k.step === undefined ? 0 : Math.floor(k.step * (k.run ? 17 : 10)) % 4}`, px, py, 1.12 + k.luck * .16)
    if (k.hears && g.hostile(viewer, k.owner) && g.s.units.some(u => u.sneak && selected.has(u.id))) { c.strokeStyle = '#f0b23a99'; c.lineWidth = 1.6; c.beginPath(); c.ellipse(px, py, DOG.hear * 45, DOG.hear * 22.5, 0, 0, Math.PI * 2); c.stroke() }
  }], [1e6, () => { if (k.bark) { const [px, py] = toWorld(k.x, k.y); bark(c, px, py - 26, t) } }])
  for (const k of beasts(g, t)) if (visible(k.x, k.y)) items.push([k.x + k.y, () => {
    const dir = Math.round(k.face / EIGHTH) & 7, idle = KINDS[k.kind].still ?? k.model + 'p'
    // un giro di passo ogni mezzo secondo di cammino: quattro disegni
    sprite(c, k.down ? k.model + 't' : k.step === undefined ? `${idle}_${dir}_i` : `${k.model}_${dir}_w${Math.floor(k.step * 8) % 4}`, ...toWorld(k.x, k.y), .94 + k.luck * .14)
  }])
  for (const p of g.s.folk ?? []) if (p.game && p.back === undefined && visible(p.x, p.y)) { const s = spotOf(g, p); items.push([s.x + s.y + .01, () => { const [px, py] = toWorld(s.x, s.y); sprite(c, p.game + 't', px, py - 20, .5) }]) }
  for (const u of g.s.units) if (u.boss !== undefined && u.den !== undefined && visible(u.x, u.y) && !unseen(u.x, u.y) && !g.hidden(u, viewer)) items.push([1e6, () => { const p = placeOf(g, u), [px, py] = toWorld(p.x, p.y); nameplate(c, CHIEFS[u.boss!].name, px, py - 58) }])
  for (const w of g.s.wounded ?? []) if (w.bed === undefined && !w.on && !g.foes(viewer, w.owner) && visible(w.x, w.y)) items.push([1e5, () => {
    const [x, y] = toWorld(w.x, w.y), Y = y - 22 + Math.sin(t * 2 + w.id)
    ellipse(c, x, Y, 6.5, 6.5, '#efe7d3'); c.fillStyle = '#b8322a'; c.fillRect(x - 1.4, Y - 4.4, 2.8, 8.8); c.fillRect(x - 4.4, Y - 1.4, 8.8, 2.8)
  }])
  g.s.players.forEach((me, p) => {
    const z = me.bazaar
    if (!z || !visible(...z.spot)) return
    const [x, y] = [z.spot[0] + .5, z.spot[1] + .5]
    items.push([x + y - .6, () => { sprite(c, 'bazar', ...toWorld(x, y)); const [fx, fy] = toWorld(x, y - .02); flag(c, fx, fy - 48, t, colorOf(p)) }])
    items.push([x + y - .5, () => { sprite(c, 'popolo_uomo_2_i', ...toWorld(x - .42, y + .02), CITIZEN_SCALE) }])
  })
  for (const p of people) {
    const { gx, gy } = p
    if (!visible(gx, gy)) continue
    items.push([gx + gy, () => { sprite(c, p.name, p.x, p.y, CITIZEN_SCALE); if (p.pail) pail(c, p.x, p.y, p.pail === 'pieno', p.toss) }])
    if (p.say) items.push([1e6, () => bubble(c, p.x, p.y - 46, p.say!)])
  }

  // ponti di pietra, barche, pontili e ruote
  for (const b of bridgesOf(g.terrain)) if (visible(b.x, b.y)) items.push([b.x + b.y - 4.6, () => sprite(c, b.way === 'x' ? 'arcata' : 'arcataY', ...toWorld(b.x, b.y))])
  const craft = (name: string, x: number, y: number, face: number, depth = 0) => items.push([x + y + depth, () => sprite(c, name + (Math.abs(Math.cos(face)) >= Math.abs(Math.sin(face)) ? '' : 'Y'), ...toWorld(x, y))])
  for (const b of g.s.buildings) if ((b.kind === 'porto' || b.kind === 'mulino') && visible(b.x, b.y) && !hiddenBuilding(b)) {
    const wheel = b.kind === 'mulino' ? wheelOf(g, b) : null
    if (wheel) craft('ruota', wheel.x, wheel.y, wheel.turn)
    if (b.kind !== 'porto') continue
    for (const p of quayOf(g, b)?.pier ?? []) craft('molo', p.x, p.y, p.turn, -.6)
    const boat = g.s.sky === 'inverno' || unseen(b.x, b.y) ? null : fisher(g, b, t)
    if (boat) craft('barchino', boat.x, boat.y, boat.face)
  }
  for (const b of g.s.boats ?? []) {
    const p = boatOf(g, b)
    if (!visible(p.x, p.y) || (g.foes(viewer, b.owner) && unseen(p.x, p.y))) continue
    const under = g.terrain[idx(Math.round(p.x), Math.round(p.y))] === 'arcata' ? -9 : 0, dir = Math.round(p.face / (Math.PI / 4)) & 7
    craft(hullName(g, b), p.x, p.y, p.face, under)
    items.push([p.x + p.y + under + .1, () => {
      seats(b.men?.length ?? 0).map(([a, o], i) => [p.x + Math.cos(p.face) * a - Math.sin(p.face) * o, p.y + Math.sin(p.face) * a + Math.cos(p.face) * o, i]).sort((q, r) => q[0] + q[1] - r[0] - r[1]).forEach(([x, y, i]) => sprite(c, `${look(b.men![i].kind)}_${dir}_i`, ...toWorld(x, y), UNIT_SCALE))
      const [px, py] = toWorld(p.x, p.y)
      if (b.kind === 'guerra' && fitted(g, b.owner, 'mangano')) sprite(c, `catapulta_${dir}_w0`, ...((q: [number, number]): [number, number] => [q[0], q[1] - 12])(toWorld(p.x + Math.cos(p.face) * .5, p.y + Math.sin(p.face) * .5)), UNIT_SCALE * .8)
      flag(c, px, py - 40, t, colorOf(b.owner))
      if (b.hp < hullOf(g, b)) bar(c, px, py - 50, b.hp / hullOf(g, b))
      if (b.burn !== undefined) { fire(c, px - 14, py - 10, t, b.id); fire(c, px + 12, py - 8, t, b.id + .5) }
    }])
  }

  for (const p of g.s.pyres ?? []) if (p.until > g.s.time && visible(p.x, p.y)) items.push([p.x + p.y + 1, () => { const [px, py] = toWorld(p.x, p.y); for (let i = 0; i < 3; i++) fire(c, px - 14 + i * 14, py - 4 + (i % 2) * 6, t, p.x + i) }])
  for (const b of g.s.buildings) if (b.chain && visible(b.x, b.y)) for (const [x, y, w] of boom(g, b)) if (!(g.foes(viewer, b.owner) && unseen(x, y))) craft('catena', x, y, w, -.3)

  for (const d of g.s.dens ?? []) if (visible(d.x, d.y) && !unknown(d.x, d.y)) items.push([d.x + d.y + 1, () => {
    sprite(c, 'covo', ...toWorld(d.x, d.y))
    if (!unseen(d.x, d.y)) { const [px, py] = at(d.x + .52, d.y + .72); c.save(); c.translate(px, py); c.scale(.6, .6); fire(c, 0, 0, t, d.id); c.restore(); if (d.grip > 0) bar(c, ...at(d.x + .5, d.y + .5, 62), d.grip / DEN.hold) }
  }])
  // chi striscia vede fin dove lo sentono
  if (g.s.units.some(u => u.sneak && selected.has(u.id))) for (const u of g.s.units) if (u.owner >= 0 && u.kind !== 'carovana' && g.hostile(viewer, u.owner) && visible(u.x, u.y) && !unseen(u.x, u.y) && !g.hidden(u, viewer)) items.push([-1e5, () => {
    const [px, py] = toWorld(u.x, u.y), r = ear(g, u) * 45
    c.strokeStyle = '#e8572c88'; c.lineWidth = 1.6; c.beginPath(); c.ellipse(px, py, r, r / 2, 0, 0, Math.PI * 2); c.stroke()
  }])
  for (const w of g.s.sites ?? []) if (visible(w.x, w.y)) items.push([w.x + w.y + 1, () => {
    const span = w.kind === 'passo' && bridgesOf(g.terrain).find(b => b.x === w.x && b.y === w.y)
    if (!span) sprite(c, w.kind, ...toWorld(w.x, w.y))
    const [px, py] = span ? at(w.x + (span.way === 'x' ? 4.37 : -1.34), w.y + (span.way === 'x' ? -1.34 : 4.37), 16) : at(w.x + 1.35, w.y - .35)
    line(c, [px, py], [px, py - 46], '#3e2f20', 2.5)
    flag(c, px, py - 46, t, w.owner >= 0 && !unseen(w.x, w.y) ? colorOf(w.owner) : '#b9b2a0')
    // presa in corso
    if (w.grip > 0 && !unseen(w.x, w.y)) bar(c, ...at(w.x + .5, w.y + .5, 62), w.grip / SIEGE.grip)
  }])
  for (const u of g.s.units) {
    if (g.foes(viewer, u.owner) && (unseen(u.x, u.y) || g.hidden(u, viewer))) continue
    const { x: ux, y: uy, lift } = placeOf(g, u), i = idx(Math.round(ux), Math.round(uy)), on = lift ? g.occ.get(i) : undefined
    // chi è su una torre, un muro o una scala va disegnato sopra, anche dalle caselle dietro
    const depth = on?.kind === 'torre' ? on.x + on.y + 1.1 : on && (on.kind === 'muro' || on.kind === 'scala' || on.kind === 'porta') ? on.x + on.y + .5 : ux + uy + .1
    items.push([depth, () => unit(c, g, u, t, selected.has(u.id), !g.foes(viewer, u.owner))])
  }
  for (const r of g.s.rubble ?? []) {
    const x = r.i % MAP, y = (r.i / MAP) | 0
    if (visible(x, y)) items.push([x + y - .3, () => {
      c.globalAlpha = Math.max(0, Math.min(1, (r.t - g.s.time) / 6))
      sprite(c, 'macerie' + Math.floor(hash(x, y, 31) * 3), ...toWorld(x, y))
      c.globalAlpha = 1
    }])
  }
  for (const r of g.s.ruins ?? []) if (visible(r.x, r.y) && !(g.foes(viewer, r.owner) && unknown(r.x, r.y))) items.push([r.x + r.y + r.n - 1.4, () => {
    const [px, py] = toWorld(r.x, r.y), age = g.s.time - r.t
    c.save(); c.globalAlpha = .38; ellipse(c, px, py + 16, 46, 23, '#120c07'); c.globalAlpha = .28; ellipse(c, px + 9, py + 20, 30, 14, '#120c07'); c.restore()
    sprite(c, ruinOf(r), px, py)
    if (age < RUIN.smoke && effects.ambience) { c.save(); c.globalAlpha = 1 - age / RUIN.smoke; smoke(c, px, py + 6, t, r.x * .13 % 1, true); c.restore() }
  }])
  for (const k of corpses) if (!unseen(k.x, k.y))
    items.push([k.x + k.y - .2, () => {
      const [x, y] = toWorld(k.x, k.y)
      c.globalAlpha = Math.min(1, (REST - k.age) / 3)
      const folk = k.kind.startsWith('popolo')
      sprite(c, `${look(k.kind)}_${FALL[k.way][folk || k.age > .34 ? 2 : k.age < .16 ? 0 : 1]}`, x, y, UNIT_SCALE, k.owner === undefined ? undefined : colorOf(k.owner))
      c.globalAlpha = 1
    }])
  // sangue per terra: chiazze irregolari, sotto a tutto il resto
  for (const s of stains) if (!unseen(s.x, s.y)) {
    const [x, y] = toWorld(s.x, s.y), r = stainSize(s) * TW * .5, dry = Math.min(1, s.age / 25), n = s.grow ? 7 : 1
    c.globalAlpha = Math.min(1, (s.life - s.age) / 8) * (.62 - .2 * dry)
    for (let i = 0; i < n; i++) { const a = i * 2.4 + s.seed * 9, k = i ? .3 + hash(i, s.seed * 99 | 0) * .45 : 0, q = r * (i ? .3 + hash(i, s.seed * 77 | 0) * .35 : .62); ellipse(c, x + Math.cos(a) * r * k, y + Math.sin(a) * r * k * .5, q, q * .5, dry > .5 ? '#2e0d08' : '#420a07') }
  }
  c.globalAlpha = 1
  items.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f())

  for (const p of particles) {
    const [px, py] = at(p.x, p.y, p.z)
    c.globalAlpha = 1 - p.age / p.life
    if (p.hot) { ellipse(c, px, py, .7, .7, p.color); continue }
    if (p.wet) { c.globalAlpha = .9; ellipse(c, px, py, .9, 1.3, p.color) } else ellipse(c, px, py, p.size, p.size * .8, p.color)
  }
  c.globalAlpha = 1

  // la terra smossa delle gallerie: la propria sempre, quella nemica solo da vicino
  for (const u of g.s.units) {
    const over = u.dig && u.goal === null && g.s.buildings.find(b => b.id === u.dig!.to)
    if (!over || (g.foes(viewer, u.owner) && (unseen(u.x, u.y) || !g.s.units.some(o => !g.foes(viewer, o.owner) && Math.hypot(o.x - u.x, o.y - u.y) < 5)) && !(u.dig!.heard && !g.foes(viewer, over.owner)))) continue
    const f = u.dig!.t / MINE.time
    for (let i = 0; i < 8 * f; i++) {
      const [mx, my] = toWorld(u.x + (over.x - u.x) * i / 8 + (hash(i, u.id) - .5) * .4, u.y + (over.y - u.y) * i / 8 + (hash(u.id, i) - .5) * .4)
      ellipse(c, mx, my, 11, 5, '#4b3825aa'); ellipse(c, mx - 2, my - 2, 7, 3, '#7a603faa')
    }
  }

  // proiettili in volo, con parabola
  for (const s of g.shots) {
    if (unseen(s.x1, s.y1) && unseen(s.x2, s.y2)) continue
    const f = Math.min(1, 1 - (s.t - ahead()) / s.max)
    let [ax, ay] = toWorld(s.x1, s.y1)
    ay -= liftAt(g, s.x1, s.y1)
    const [bx, by] = toWorld(s.x2, s.y2)
    const stone = s.kind === 'catapulta' || s.kind === 'trabucco' || s.kind === 'mangano' || s.kind === 'fromboliere'
    const arc = s.kind === 'balista' || s.kind === 'balestriere' ? 6 : s.max > SHOT_TIME ? 90 : 26
    const point = (k: number): [number, number] =>
      [ax + (bx - ax) * k, ay - 20 + (by - ay + 6) * k - Math.sin(k * Math.PI) * arc]
    const head = point(f)
    if (stone) {
      const r = s.kind === 'fromboliere' ? 2 : s.kind === 'trabucco' ? 6 : 4.5
      ellipse(c, head[0], head[1], r, r, '#5c574d')
      ellipse(c, head[0] - r * .3, head[1] - r * .3, r * .5, r * .5, '#a29c8e')
    } else {
      line(c, point(Math.max(0, f - .18)), head, '#f4e7c3', s.kind === 'balista' ? 3 : 1.8)
      if (s.hot) { ellipse(c, head[0], head[1], 4.5, 4.5, '#ff8a2a88'); ellipse(c, head[0], head[1], 2.4, 2.4, '#ffd98a') }
      else ellipse(c, head[0], head[1], 1.8, 1.8, '#444')
    }
  }

  // la risposta ai comandi: cerchi, bandiera e chi parla
  for (const s of standing(g)) if (visible(s.x, s.y)) {
    const [x, y0] = toWorld(s.x, s.y), y = y0 - (g.wallAt(idx(s.x, s.y), viewer) ? WALL_TOP : 0), k = wall() - s.at, v = Math.min(1, k / .75), r = 10 + (1 - v) ** 2 * 40
    c.strokeStyle = TINT[s.call]; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, r, r / 2, 0, 0, Math.PI * 2); c.stroke()
    if (s.call !== 'no') { line(c, [x, y], [x, y - 34], '#2c2016', 2); poly(c, [[x, y - 34], [x + 15, y - 29], [x, y - 23]], TINT[s.call]) }
  }
  const said = orders.words, saidAge = said ? wall() - said.at : 9, voice = said && saidAge < SPEECH && g.s.units.find(u => u.id === said.id)
  if (voice) { const s = unitSpot(g, voice); c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0); scroll(c, said!.text, (s.x - cam.x) * cam.zoom + w / 2, (s.y - 34 - cam.y) * cam.zoom + h / 2, w, saidAge); c.restore() }

  // ombre di nuvole in movimento
  for (let i = 0; effects.ambience && i < 4; i++) {
    const span = MAP * TW
    const x = ((t * (9 + i * 2) + hash(i, 1) * span) % (span + 600)) - span / 2 - 300
    ellipse(c, x, hash(i, 2) * MAP * TH, 220 + i * 30, 90 + i * 12, '#00000012')
  }

  if (dusk > 0 || effects.weather) {
    c.save()
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (dusk > 0) night(c, g, w, h, t, dusk, cam, visible)
    if (effects.weather) precipitation(c, w, h, t, air.rain, !!g.s.desert, air.snow)
    c.restore()
    if (dusk > 0 && effects.weather) lights(c, g, t, dusk, visible)
  }

  // la pianta che si sta costruendo
  for (const i of g.s.players[viewer]?.plan ?? []) {
    const n = BUILDINGS[i.kind].size, x0 = i.x - .5, y0 = i.y - .5
    if (visible(i.x, i.y)) poly(c, [at(x0 + .06, y0 + .06), at(x0 + n - .06, y0 + .06), at(x0 + n - .06, y0 + n - .06), at(x0 + .06, y0 + n - .06)], '#cfe4ff44')
  }

  const [ghost] = ghosts
  const spread = ghosts.length === 1 ? ghost : focus && !g.foes(viewer, focus.owner) ? focus : null
  if (spread && SCOPE[spread.kind]) {
    const n = BUILDINGS[spread.kind].size, r = SCOPE[spread.kind]!.r
    const spot = (k: number) => at(spread.x + (n - 1) / 2 + r * Math.cos(k * Math.PI / 48), spread.y + (n - 1) / 2 + r * Math.sin(k * Math.PI / 48))
    // a tratti, e segue i rilievi
    for (let k = 0; k < 96; k++) if (k % 4 < 3) line(c, spot(k), spot(k + 1), '#ffe9b0cc', 2)
  }
  if (ghosts.length === 1) {
    // la griglia a mezza casella attorno al punto in cui si costruisce
    const n = BUILDINGS[ghost.kind].size
    if (!onGrid(ghost.kind)) {
      const x0 = ghost.x - 2, y0 = ghost.y - 2, x1 = ghost.x + n + 1, y1 = ghost.y + n + 1
      for (let v = 0; v <= n + 3; v += .5) {
        const color = v % 1 ? 'rgba(255,240,200,0.14)' : 'rgba(255,240,200,0.3)'
        line(c, at(x0 + v - .5, y0 - .5), at(x0 + v - .5, y1 - .5), color, .8)
        line(c, at(x0 - .5, y0 + v - .5), at(x1 - .5, y0 + v - .5), color, .8)
      }
    }
  }

  for (const ghost of ghosts) if (ghost.kind === 'campo') {
    const n = BUILDINGS.campo.size, x0 = ghost.x - .5, y0 = ghost.y - .5
    poly(c, [at(x0, y0), at(x0 + n, y0), at(x0 + n, y0 + n), at(x0, y0 + n)], ghost.ok ? '#8fe36a88' : '#e8572c99')
  } else {
    const n = BUILDINGS[ghost.kind].size
    const x0 = ghost.x - .5, y0 = ghost.y - .5
    poly(c, [at(x0, y0), at(x0 + n, y0), at(x0 + n, y0 + n), at(x0, y0 + n)], ghost.ok ? '#8fe36a88' : '#e8572c99')
    c.globalAlpha = .6
    const joined = (dx: number, dy: number, bit: number) => ghosts.some(o => o.x === ghost.x + dx && o.y === ghost.y + dy) || wallish(ghost.x + dx, ghost.y + dy) ? bit : 0
    const name = ghost.kind === 'muro' || ghost.kind === 'palizzata' ? `${ghost.kind}${joined(-1, 0, 1) | joined(0, -1, 2) | joined(1, 0, 4) | joined(0, 1, 8)}` : ghost.kind === 'porta' ? 'porta0' : ghost.kind === 'scala' ? stairName(g.stairWay(ghost.x, ghost.y, viewer)) : ghost.kind
    sprite(c, name, ...toWorld(ghost.x, ghost.y))
    c.globalAlpha = 1
    if (ghost.end) {
      const [ex, ey] = toWorld(ghost.x, ghost.y), r = 20 + Math.sin(t * 5) * 2
      c.strokeStyle = '#ffe66d'; c.lineWidth = 3
      c.beginPath(); c.ellipse(ex, ey, r, r / 2, 0, 0, Math.PI * 2); c.stroke()
    }
  }
  ;(c as C & { flush?: () => void }).flush?.()
}

function tree(c: C, x: number, y: number, t: number, desert?: boolean) {
  const [wx, wy] = toWorld(x + (hash(x, y, 1) - .5) * .45, y + (hash(x, y, 2) - .5) * .45)
  const name = desert ? 'palma' + Math.floor(hash(x, y, 4) * 3) : hash(x, y, 4) < .25 ? 'quercia' + Math.floor(hash(x, y, 5) * 2) : 'pino' + Math.floor(hash(x, y, 6) * 4)
  c.save()
  c.translate(wx, wy)
  if (effects.ambience) c.transform(1, 0, Math.sin(t * 1.3 + x * .7 + y * .4) * .018, 1, 0, 0)
  sprite(c, name, 0, 0, .9 + hash(x, y, 3) * .3)
  c.restore()
}
