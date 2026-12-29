/** La vista 3D: lo stesso campo di render.ts, con modelli veri, ombre e un occhio che gira. */
import type { Thrift } from '../guasti'
import { boroughOf } from '../borghi'
import { BOROUGHS, SCOPE } from '../data'
import { fitted } from '../cantiere'
import { JOUST, riders } from '../joust'
import { settings } from '../settings'
import { bark, bubble, nameplate } from '../bubble'
import { CHIEFS } from '../taglie'
import { NOD, orders, SPEECH, standing, TINT, wall } from '../orders'
import { BOARD, DEN, DOG, RUIN, trains, People, BKind, BUILDINGS, DRENCH, FIELD, MAP, MINE, setMap, SIEGE, UNITS } from '../data'
import type { Building, Game, Unit } from '../game'
import { isFlat, onGrid, rankOf, SHOT_TIME } from '../game'
import { fullHp, gunSpot } from '../state'
import { idx, inside, stony } from '../path'
import { fbm, noise } from '../noise'
import { beasts, KINDS } from '../fauna'
import { hash, PEAK, rise, summit } from '../draw'
import { type Air, airOf } from '../air'
import { crests, foliage, height, windOf } from '../climate'
import { depth as waterAt } from '../acque'
import { parseColour } from '../glcanvas'
import { carriers, houndsOf, monksOf, folkWalkers, walkerOn } from '../citizens'
import { torchOn } from '../weather'
import { unknown, unseen, veilBits } from '../fog'
import { afloat, bridgesOf } from '../fiumi'
import { fisher, quayOf, seats, wading, wheelOf } from '../rive'
import { boom, crewOf, hullName } from '../flotta'
import { tarred } from '../tactics'
import { bout, wound } from '../gara'
import { ear } from '../notte'
import { ahead, boatOf, spotOf, MOLE_TOP, footing, GATE_TOP, placeOf, TOWER_TOP, WALL_TOP } from '../smooth'
import { form, massif, shape } from '../land'
import { advance, buildingName, canal, mounted, WAYS, Camera, colorOf, common, DUST, effects, FLUE, folkOf, frostOf, Ghost, HEIGHT, look, MAST, OWNER_COLOR, ruinOf, seedOf, stairName, stage, stainSize, variant } from '../render'
import { aim, at, axes, eye, LIFT, masked, lookFrom, M4, multiply, project, vp } from './eye'
import { catalogue, Figure, GL, instanced, loadFigure, loadModel, Model, picture, Program, programs, dropFigure } from './gl'
import { createSqueezer } from './squeeze'
import { createPost } from './post'
import * as S from './shaders'

const SHOTS_HIGH = ['catapulta', 'mangano', 'trabucco']
const CHUNK = 16, CELLS = 32
const TREE = /^(pino|quercia|palma)\d/
/** Le altre misure della figura rispetto al modello. */
/** Una casella è circa tre metri: un uomo ne occupa sei decimi in altezza. */
const MAN = .95, FOLK = 1.15
interface Batch { n: number; data: Float32Array; /** Da che byte comincia nell'invio del fotogramma. */ at: number }
const batch = (): Batch => ({ n: 0, data: new Float32Array(256), at: 0 })
function append(b: Batch, block: Float32Array) {
  if (b.n + block.length > b.data.length) { const d = new Float32Array(Math.max(b.data.length * 2, b.n + block.length)); d.set(b.data); b.data = d }
  b.data.set(block, b.n); b.n += block.length
}
function put(b: Batch, ...v: number[]) {
  if (b.n + v.length > b.data.length) { const d = new Float32Array(b.data.length * 2); d.set(b.data); b.data = d }
  b.data.set(v, b.n); b.n += v.length
}

/** Cosa ha disegnato l'ultimo fotogramma, per le prove. */
export const drawn = { tris: 0, calls: 0, figures: 0, models: 0, /** Riquadri nascosti dai monti. */ masked: 0 }

export async function createScene(canvas: HTMLCanvasElement, over: HTMLCanvasElement, fine: boolean, smooth: boolean, thrift: Thrift = 0) {
  const got = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: settings.fps === 'libero' ? 'high-performance' : 'default' })
  if (!got) return null
  const gl: GL = got
  const list = await catalogue(), SHADOW = fine ? 2048 : 1024
  const squeeze = createSqueezer(gl)
  // immagini intere pesano il quadruplo: chi risparmia le prende grandi la metà, e torna in pari
  const side = fine ? 1024 : thrift && squeeze.name === 'intere' ? 256 : 512
  const stream = gl.createBuffer()!
  const P: Record<string, Program> = await programs(gl, {
    ground: [S.GROUND_V, S.GROUND_F], grass: [S.GRASS_V, S.GRASS_F], water: [S.WATER_V, S.WATER_F], model: [S.STATIC_V, S.STATIC_F], modelShadow: [S.STATIC_SHADOW_V, S.STATIC_SHADOW_F],
    figure: [S.FIGURE_V, S.FIGURE_F], figureShadow: [S.FIGURE_SHADOW_V, S.EMPTY_F], groundShadow: [S.GROUND_SHADOW_V, S.EMPTY_F], mark: [S.MARK_V, S.MARK_F], puff: [S.PUFF_V, S.PUFF_F], sky: [S.FULL_V, S.SKY_F],
    leafDepth: [S.STATIC_V, S.LEAF_DEPTH_F], leaf: [S.STATIC_V, '#define READY\n' + (fine ? '#define FINE\n' : '') + S.STATIC_F],
  })

  const post = smooth ? createPost(gl, fine) : null, bare = gl.createVertexArray()!

  // --- immagini comuni ---
  const heap = squeeze.pile(side, list.sheets.length), sheets = heap.texture
  await Promise.all(list.sheets.map(async (s, i) => { const im = await picture(s.file, side); heap.lay(i, im); im.close() }))
  heap.finish()
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, sheets)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic')
  if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4)
  const soil = ['erba', 'secca', 'bosco', 'roccia', 'sabbia', 'fango'].map(k => list.sheets.findIndex(s => s.file === `suolo-${k}.webp`))

  const plain = (filter: number) => {
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter)
    return t
  }
  const heights = plain(gl.NEAREST), kinds = plain(gl.LINEAR), veil = plain(gl.LINEAR), lamps = plain(gl.LINEAR), depth = plain(gl.LINEAR)
  gl.bindTexture(gl.TEXTURE_2D, depth)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  // le ombre di ciò che sta fermo restano pronte in una seconda lastra: ogni fotogramma la si copia e ci si aggiunge chi si muove
  const stillDepth = plain(gl.NEAREST)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW)
  const [dim, still] = [depth, stillDepth].map(t => {
    const f = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0)
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE)
    return f
  })
  const cover = plain(gl.LINEAR), worn = plain(gl.LINEAR), grain = plain(gl.LINEAR)
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(65536).map((_, i) => hash(i & 255, i >> 8, 91) * 256))
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  // --- griglie ---
  const grid = (n: number, sets: number) => {
    const v = new Float32Array((n + 1) ** 2 * 2), e = new Uint16Array(n * n * 6)
    for (let j = 0, o = 0; j <= n; j++) for (let i = 0; i <= n; i++) { v[o++] = i / n; v[o++] = j / n }
    for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; for (const k of [a, b, a + 1, a + 1, b, b + 1]) e[o++] = k }
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, e, gl.STATIC_DRAW)
    instanced(gl, vao, stream, 5, sets)
    return { vao, count: e.length }
  }
  const land = grid(CELLS, 1), patch = grid(8, 3), puff = grid(6, 3), sheet = grid(8, 2)
  gl.bindVertexArray(null)

  // --- modelli, caricati quando servono ---
  const models = new Map<string, Model | null>(), men = new Map<string, Figure | null>()
  const known = new Set(list.models), actors = new Set(list.men)
  /** Organi mobili: per ogni modello perno e tipo, asse e quantità, ritmo, come li vuole il programma. */
  const gears = new Map(Object.entries(list.moves ?? {}).map(([name, rows]) => {
    const pivot = new Float32Array(32), hinge = new Float32Array(32), pace = new Float32Array(32)
    rows.forEach(([kind, x, y, z, a, b, c, amount, rate, phase, pause], i) => { pivot.set([x, y, z, kind], i * 4); hinge.set([a, b, c, amount], i * 4); pace.set([rate, phase, pause, 0], i * 4) })
    return [name, { n: rows.length, pivot, hinge, pace, /** Segue un'apertura, non il tempo. */ door: rows.some(r => r[0] > 3) }] as const
  }))
  /** A che punto è il lavoro di ogni edificio: parte e si ferma con dolcezza. */
  const toil = new Map<number, { at: number; go: number }>()
  function working(b: Building, on: boolean, dt: number, door: boolean) {
    let w = toil.get(b.id)
    if (!w) toil.set(b.id, w = door ? { at: +on, go: 0 } : { at: hash(b.id, 5) * 40, go: +on })
    if (door) w.at = on ? Math.min(1, w.at + dt * 1.3) : Math.max(0, w.at - dt * .9)
    else { w.go += ((on ? 1 : 0) - w.go) * Math.min(1, dt * .9); w.at += dt * w.go }
    return door ? w.at * w.at * (3 - 2 * w.at) : w.at
  }
  let pending = 0
  const fetchOnce = <T>(map: Map<string, T | null>, name: string, load: () => Promise<T>) => {
    if (map.has(name)) return map.get(name)!
    map.set(name, null); pending++
    load().then(m => map.set(name, m), e => { console.warn(e); setTimeout(() => map.delete(name), 5000) }).finally(() => pending--)
    return null
  }
  const model = (name: string) => known.has(name) ? fetchOnce(models, name, () => loadModel(gl, name, stream)) : null
  /** Finché il disegno voluto non è arrivato si mostra quello di base: mai un buco nelle mura. */
  const usable = (name: string) => {
    if (model(name)) return name
    const whole = name.replace(/(Rotto|A)$/, ''), base = whole.replace(/v\d$/, '').replace(/^casa\d$/, 'casa'), plain = base.replace(/^(muro\d+|porta\d|torre)[mb](?=$|O|N|S)/, '$1')
    return [whole, base, common(whole), plain, common(plain)].find(n => n !== name && model(n)) ?? name
  }
  /** Sotto questa grandezza di casella basta la maglia di mezzo. */
  const close = () => at.px >= (fine ? 72 : 100)
  const man = (name: string) => {
    if (!actors.has(name)) return null
    const m = fetchOnce(men, name, () => loadFigure(gl, name, stream, side, squeeze, thrift > 1 || !close()))
    seenAt.set(name, performance.now())
    // avvicinandosi arriva la figura intera, e finché non c'è resta quella leggera
    if (m?.light && thrift < 2 && close() && !finer.has(name) && finer.size < 2) {
      finer.add(name)
      loadFigure(gl, name, stream, side, squeeze).then(whole => { dropFigure(gl, m); men.set(name, whole); finer.delete(name); shade.key = '' }, () => setTimeout(() => finer.delete(name), 5000))
    }
    return m
  }
  const finer = new Set<string>(), seenAt = new Map<string, number>()
  /** Chi non è più in campo da un po' se ne va dalla memoria: se torna, si richiede. */
  function thin(idle = 90_000) {
    for (const [name, m] of men) if (m && !finer.has(name) && performance.now() - (seenAt.get(name) ?? 0) > idle) { dropFigure(gl, m); men.delete(name) }
  }
  /** Milioni di byte sulla scheda grafica, a spanne: per la nota dei guasti. */
  function heft() {
    let n = list.sheets.length * side * side * 4 / 3 * (squeeze.name === 'intere' ? 4 : 1) + SHADOW * SHADOW * 8 + canvas.width * canvas.height * 12
    for (const m of men.values()) n += m?.bytes ?? 0
    return `${Math.round(n / 1e6)} MB ${squeeze.name}, ${men.size} figure`
  }

  /** Quanto ci mette davvero la scheda grafica, dove il browser lo dice. */
  const clock = (() => {
    const q = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
    let open: WebGLQuery | null = null, running = false, ms = 0
    return {
      begin() {
        if (!q || gl.isContextLost()) return
        if (open && gl.getQueryParameter(open, gl.QUERY_RESULT_AVAILABLE)) {
          const v = gl.getQueryParameter(open, gl.QUERY_RESULT) / 1e6
          if (!gl.getParameter(q.GPU_DISJOINT_EXT) && v > 0 && v < 1000) ms = ms ? ms * .7 + v * .3 : v
          gl.deleteQuery(open); open = null
        }
        if (!open) { open = gl.createQuery(); gl.beginQuery(q.TIME_ELAPSED_EXT, open!); running = true }
      },
      end() { if (running) { gl.endQuery(q!.TIME_ELAPSED_EXT); running = false } },
      ms: () => ms,
    }
  })()

  const CHIEF: Record<People, string> = { ottomani: 'pascia', nord: 'jarl', steppa: 'khan' }
  /** Il modello di chi è in campo: i signori venuti da lontano hanno il loro. */
  function dress(g: Game, kind: string, owner: number) {
    if (kind !== 'signore') return look(kind)
    const lord = g.s.bots?.find(b => b.p === owner)?.lord
    const chief = lord ?? CHIEF[folkOf(g, owner)!]
    return chief && actors.has(chief) ? chief : kind
  }
  /** Chiede in anticipo ciò che la partita ha in campo; poi, a rete libera e uno per volta, chi vi si può reclutare. */
  function prepare(g: Game, me: number, more: boolean) {
    for (const b of g.s.buildings) if (!['fossato', 'pece', 'ponte', 'muro', 'palizzata', 'scala'].includes(b.kind)) usable(buildingName(b, [false, false, false, false], undefined, folkOf(g, b.owner)))
    for (const u of g.s.units) man(dress(g, u.kind, u.owner))
    for (const k of actors) if (k.startsWith('popolo')) man(k)
    // chi risparmia al massimo carica solo chi è in campo
    if (!more || pending || thrift > 1 || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return thrift ? thin() : undefined
    const own = new Set(g.s.buildings.filter(b => b.owner === me && b.active).map(b => b.kind))
    for (const k of Object.keys(UNITS) as (keyof typeof UNITS)[]) if (own.has(UNITS[k].from as BKind) && trains(k, g.s.players[me]?.people) && actors.has(look(k))) { if (!men.has(look(k))) return void man(look(k)); seenAt.set(look(k), performance.now()) }
    if (thrift) thin()
  }

  // --- il terreno ---
  let groundKey = '', groundOf: unknown = null, size = 0
  /** Quanto è scavata ogni casella, da 0 a 1. */
  let dug = new Float32Array(0)
  /** Le buche nuove si ritoccano da sole: rifare tutto il terreno a ogni palata farebbe scattare la vista. */
  function trenches(g: Game, whole: boolean) {
    if (whole) dug = new Float32Array(MAP * MAP)
    const now = new Map<number, number>(), side = MAP * 2 + 1
    for (const b of g.s.buildings) if (b.kind === 'fossato' || b.kind === 'ponte' || b.kind === 'chiusa') now.set(idx(b.x, b.y), b.dig === undefined ? 1 : Math.ceil(b.dig * 4) / 4 * .8)
    const fresh = new Set<number>()
    for (const [i, v] of now) if (dug[i] !== v) { dug[i] = v; fresh.add(i) }
    for (const i of trench) if (!now.has(i)) { dug[i] = 0; fresh.add(i) }
    trench = new Set(now.keys())
    if (!fresh.size) return
    const deep = (x: number, y: number) => inside(x, y) ? dug[idx(x, y)] : 0, spot = new Float32Array(9)
    gl.bindTexture(gl.TEXTURE_2D, heights)
    for (const i of fresh) {
      const x = i % MAP, y = (i / MAP) | 0
      for (let q = 0; q < 3; q++) for (let p = 0; p < 3; p++) {
        const u = x + (p - 1) / 2, v = y + (q - 1) / 2, a = Math.floor(u), b = Math.floor(v), c = Math.ceil(u), d = Math.ceil(v), k = Math.min(deep(a, b), deep(c, b), deep(a, d), deep(c, d))
        // scavata al centro delle caselle e dove due si toccano
        spot[q * 3 + p] = k ? rise(u, v) / LIFT - .55 * k : bed[(y * 2 + q) * side + x * 2 + p]
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x * 2, y * 2, 3, 3, gl.RED, gl.FLOAT, spot)
    }
  }
  /** Quanto si è scesi nel fossato asciutto: la discesa è graduale. */
  /** Quanto sono gelate le acque in questo fotogramma. */
  let frostNow = 0
  function sunk(g: Game, x: number, y: number) {
    let most = 0
    if (!g.dry.size) return wading(g.terrain, x, y) * .13 * (1 - frostNow)
    for (let j = Math.floor(y); j <= Math.ceil(y); j++) for (let i = Math.floor(x); i <= Math.ceil(x); i++) {
      const b = g.occ.get(idx(i, j))
      if (b?.kind === 'fossato' && !b.ramp && g.dry.has(idx(i, j))) most = Math.max(most, Math.min(1, 1.5 - Math.max(Math.abs(i - x), Math.abs(j - y)) * 1.7))
    }
    return Math.max(0, most) * .5 + wading(g.terrain, x, y) * .13 * (1 - frostNow)
  }
  let trench = new Set<number>(), bed = new Float32Array(0)
  function landscape(g: Game) {
    const version = shape(g, true)
    const key = version + ':' + MAP
    if (key === groundKey && groundOf === g.terrain) return trenches(g, false)
    const n = MAP * 2 + 1, h = new Float32Array(n * n)
    const crag = massif(g.terrain).deep
    const low = (x: number, y: number) => inside(x, y) && afloat(g.terrain[idx(x, y)]) ? 1 : 0, ford = (x: number, y: number) => inside(x, y) && g.terrain[idx(x, y)] === 'guado' ? 1 : 0
    // la riva segue l'acqua sfumata, non le caselle: le punte si assottigliano e spariscono, i prati non si allagano mai
    let lake = Float32Array.from(g.terrain, t => afloat(t) ? 1 : 0)
    for (const step of [1, MAP]) {
      const out = new Float32Array(MAP * MAP)
      for (let i = 0; i < MAP * MAP; i++) out[i] = ((lake[i - step] ?? 0) + lake[i] + (lake[i + step] ?? 0)) / 3
      lake = out
    }
    const full = (x: number, y: number) => inside(x, y) ? lake[idx(x, y)] : 0
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i / 2 - .5, y = j / 2 - .5, a = Math.floor(x), b = Math.floor(y), c = Math.ceil(x), d = Math.ceil(y)
      let v = rise(x, y) / LIFT + (hash(i, j, 5) - .5) * .016
      // la roccia dei monti è spezzata: spigoli e canaloni, più forti dove si è lontani dal bordo
      const rock = inside(a, b) && inside(c, d) ? Math.min(crag[idx(a, b)], crag[idx(c, b)], crag[idx(a, d)], crag[idx(c, d)]) : 0
      if (rock > .9 && v > .3) v += ((1 - Math.abs(noise(x / 2.3, y / 2.3, 61) * 2 - 1)) * .75 + (hash(i, j, 62) - .5) * .3 - .35) * Math.min(1, rock / 3)
      const wet = (low(a, b) + low(c, b) + low(a, d) + low(c, d)) / 4
      if (wet) {
        const near = (full(a, b) + full(c, b) + full(a, d) + full(c, d)) / 4 + (hash(i, j, 9) - .5) * .12, deep = wet * Math.max(0, Math.min(1, (near - .3) / .42))
        // nel guado il fondo è a un palmo, coi sassi che quasi affiorano
        const shoal = (ford(a, b) + ford(c, b) + ford(a, d) + ford(c, d)) / 4
        v = Math.min(v, .02) - deep * ((.38 + hash(i >> 2, j >> 2) * .2) * (1 - shoal) + (.17 + hash(i, j, 31) * .09) * shoal)
      }
      h[j * n + i] = v
    }
    gl.bindTexture(gl.TEXTURE_2D, heights)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, n, n, 0, gl.RED, gl.FLOAT, h)
    if (groundOf !== g.terrain) {
      const k = new Uint8Array(MAP * MAP * 4)
      g.terrain.forEach((t, i) => { k[i * 4] = t === 'bosco' ? 255 : 0; k[i * 4 + 1] = stony(t) ? 255 : 0; k[i * 4 + 2] = afloat(t) ? 255 : 0; k[i * 4 + 3] = t === 'oasi' ? 255 : 0 })
      gl.bindTexture(gl.TEXTURE_2D, kinds)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MAP, MAP, 0, gl.RGBA, gl.UNSIGNED_BYTE, k)
    }
    // quanto è fitto il bosco attorno a ogni casella, e la quota del suolo
    let wood = Float32Array.from(g.terrain, t => t === 'bosco' ? g.s.desert ? .35 : 1 : 0)
    for (let pass = 0; pass < 2; pass++) for (const step of [1, MAP]) {
      const out = new Float32Array(MAP * MAP)
      for (let i = 0; i < MAP * MAP; i++) out[i] = ((wood[i - step] ?? 0) + wood[i] + (wood[i + step] ?? 0)) / 3
      wood = out
    }
    // ai piedi dei monti si vede meno cielo: gole e valli restano in penombra, per quanto è alto l'orizzonte attorno
    if (summit() > PEAK) {
      const { deep } = massif(g.terrain)
      for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
        const i = idx(x, y)
        if (deep[i] > 3) continue
        const here = rise(x, y)
        let shut = 0
        for (let a = 0; a < 8; a++) {
          const c = Math.cos(a * Math.PI / 4), z = Math.sin(a * Math.PI / 4)
          let steep = 0
          for (const d of [1.5, 3, 5, 8]) steep = Math.max(steep, (rise(x + c * d, y + z * d) - here) / LIFT / d)
          shut += Math.min(1, steep)
        }
        wood[i] = Math.max(wood[i], Math.min(.85, shut / 8 * 1.5))
      }
    }
    const both = new Float32Array(MAP * MAP * 2)
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { both[idx(x, y) * 2] = wood[idx(x, y)]; both[idx(x, y) * 2 + 1] = rise(x, y) / LIFT }
    gl.bindTexture(gl.TEXTURE_2D, cover)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, MAP, MAP, 0, gl.RG, gl.FLOAT, both)
    groundKey = key; groundOf = g.terrain; size = MAP; bed = h; trench = new Set()
    trenches(g, true)
  }

  /** Terra calpestata: un alone attorno agli edifici, due punti per casella. */
  let wornKey = ''
  function trodden(g: Game) {
    const own = g.s.buildings.filter(b => !isFlat(b.kind) && b.kind !== 'fossato' && b.kind !== 'fattoria')
    let sum = MAP
    for (const b of own) sum = (sum * 31 + b.id * 7 + b.x * 263 + b.y) | 0
    const key = own.length + ':' + sum
    if (key === wornKey) return
    wornKey = key
    const n = MAP * 2, k = new Uint8Array(n * n)
    const spot = (x: number, y: number, r: number, v: number, half = 0) => {   // coordinate in caselle
      for (let j = Math.max(0, Math.floor((y - half - r + .5) * 2)); j <= Math.min(n - 1, (y + half + r + .5) * 2); j++) for (let i = Math.max(0, Math.floor((x - half - r + .5) * 2)); i <= Math.min(n - 1, (x + half + r + .5) * 2); i++) {
        const d = Math.hypot(Math.max(0, Math.abs(i / 2 - .25 - x) - half), Math.max(0, Math.abs(j / 2 - .25 - y) - half)), a = 255 * v * Math.max(0, 1 - d / r)
        if (a > k[j * n + i]) k[j * n + i] = a
      }
    }
    for (const b of own) {
      const size = BUILDINGS[b.kind].size, half = size / 2, x = b.x + half - .5, y = b.y + half - .5, thin = ['muro', 'torre', 'palizzata', 'scala'].includes(b.kind)
      spot(x, y, thin ? .8 : 1.15, thin ? .62 : .95, half)
    }
    gl.bindTexture(gl.TEXTURE_2D, worn)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, k)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
  }
  // un ciuffo: nove fili, ognuno un triangolo
  const tuft = gl.createVertexArray()!
  gl.bindVertexArray(tuft); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: 9 }, (_, i) => { const x = (hash(i, 1) - .5) * .3, y = (hash(i, 2) - .5) * .3; return [x, y, 0, -1, x, y, 0, 1, x, y, 1, 0] }).flat()), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null)

  const nearWood = (g: Game, x: number, y: number) => { for (let j = -2; j <= 2; j += 2) for (let i = -2; i <= 2; i += 2) if (inside(x + i, y + j) && g.terrain[idx(x + i, y + j)] === 'bosco') return true; return false }
  /** Quanto è fiorito il prato in quel punto: a macchie. */
  const meadow = (g: Game, x: number, y: number) => g.s.desert ? 0 : Math.max(0, fbm(x / 11, y / 11, 70) - .54) * 3.4
  /** Che cosa sta sulla pietra: massi ai piedi, ghiaioni, pini finché non si è troppo in alto. */
  function alpine(g: Game, x: number, y: number, sheer: boolean): Omit<Plant, 'turn' | 'loose'>[] {
    const { high, deep } = massif(g.terrain), i = idx(x, y), h = high[i], h7 = hash(x, y, 7), rock = (scale: number) => ({ x: x + (hash(x, y, 5) - .5) * .5, y: y + (hash(x, y, 6) - .5) * .5, name: 'roccia' + Math.floor(h7 * 3), scale, sway: 0 })
    let thick = 0
    for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) if (inside(x + k, y + j)) thick = Math.max(thick, deep[idx(x + k, y + j)])
    // un gruppo di sassi resta un gruppo di sassi
    if (thick < 3.2 && !sheer) return [rock(.8 + hash(x, y, 9) * .4)]
    const out: Omit<Plant, 'turn' | 'loose'>[] = [], r = hash(x, y, 41), foot = deep[i] < 1.6
    if (r < (foot ? .42 : sheer ? .04 : .07)) out.push(rock((foot ? .7 : .9) + hash(x, y, 9) * .7))
    const green = fbm(x / 8, y / 8, 73), pine = sheer ? deep[i] > 3.4 && green > .56 ? .13 : .012 : h < 165 ? (green - .36) * 1.5 * (1 - h / 180) : 0
    if (hash(x, y, 42) < pine) out.push({ x: x + (hash(x, y, 43) - .5) * .6, y: y + (hash(x, y, 44) - .5) * .6, name: g.s.desert ? 'cespuglio' + Math.floor(hash(x, y, 45) * 3) : 'pino' + Math.floor(hash(x, y, 45) * 4), scale: .55 + hash(x, y, 46) * .4, sway: .8 })
    else if (hash(x, y, 47) < (sheer ? .09 : .06) && h < 200) out.push({ x, y, name: 'cespuglio' + Math.floor(hash(x, y, 48) * 3), scale: .7 + hash(x, y, 49) * .4, sway: 1 })
    return out
  }

  /** Alberi, sassi, cespugli e canne: non cambiano mai, si dividono a riquadri. */
  interface Plant { x: number; y: number; name: string; scale: number; turn: number; sway: number; loose: boolean }
  const gardens = new WeakMap<object, Plant[][]>()
  function garden(g: Game) {
    let out = gardens.get(g.terrain)
    if (out) return out
    const wide = Math.ceil(MAP / CHUNK)
    gardens.set(g.terrain, out = Array.from({ length: wide * wide }, () => []))
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
      const k = g.terrain[idx(x, y)], home = out[Math.floor(y / CHUNK) * wide + Math.floor(x / CHUNK)], turn = hash(x, y, 77) * 6.28
      if (k === 'bosco') {
        const name = g.s.desert ? 'palma' + Math.floor(hash(x, y, 4) * 3) : hash(x, y, 4) < .25 ? 'quercia' + Math.floor(hash(x, y, 5) * 2) : 'pino' + Math.floor(hash(x, y, 6) * 4)
        home.push({ x: x + (hash(x, y, 1) - .5) * .45, y: y + (hash(x, y, 2) - .5) * .45, name, scale: .9 + hash(x, y, 3) * .3, turn, sway: 1, loose: false })
        // il sottobosco: felci e cespugli, ogni tanto un tronco caduto
        const under = hash(x, y, 31)
        if (!g.s.desert && under < .2) home.push({ x: x + (hash(x, y, 32) - .5) * .9, y: y + (hash(x, y, 33) - .5) * .9, name: under < .018 ? 'tronco' + Math.floor(hash(x, y, 34) * 2) : 'cespuglio' + Math.floor(hash(x, y, 34) * 3), scale: .7 + hash(x, y, 35) * .4, turn: hash(x, y, 36) * 6.28, sway: under < .018 ? 0 : 1.4, loose: true })
      } else if (stony(k)) {
        for (const p of alpine(g, x, y, k === 'rupe')) home.push({ ...p, turn, loose: false })
      }
      else if (!afloat(k) && !(g.s.desert && k === 'erba')) {
        const shore = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => inside(x + dx, y + dy) && g.terrain[idx(x + dx, y + dy)] === 'acqua'), h = hash(x, y, 21)
        const wild = shore ? 0 : meadow(g, x, y)
        if (wild) {
          const f = hash(x, y, 26)
          if (f < wild * .5) home.push({ x: x + hash(x, y, 27) - .5, y: y + hash(x, y, 28) - .5, name: 'fiori' + (fbm(x / 9, y / 9, 71) > .55 ? 0 : fbm(x / 9, y / 9, 72) > .5 ? 1 : 2), scale: .8 + hash(x, y, 29) * .5, turn, sway: 2, loose: true })
        }
        if (h > (shore ? .6 : .11 + (nearWood(g, x, y) ? .17 : 0))) continue
        home.push({ x: x + (shore ? shore[0] * .4 : hash(x, y, 22) - .5), y: y + (shore ? shore[1] * .4 : hash(x, y, 23) - .5), name: (shore ? 'canna' : 'cespuglio') + Math.floor(hash(x, y, 24) * 3), scale: .8 + hash(x, y, 25) * .4, turn, sway: 1.6, loose: true })
      }
    }
    return out
  }

  let topsKey = '', topsOf = new Float32Array(0)
  /** Il punto più alto di ogni riquadro. */
  function tops(g: Game, wide: number) {
    const key = groundKey + '|' + wide
    if (key === topsKey && size === MAP) return topsOf
    topsKey = key; topsOf = new Float32Array(wide * wide)
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) { const i = Math.floor(y / CHUNK) * wide + Math.floor(x / CHUNK), h = rise(x, y) / LIFT; if (h > topsOf[i]) topsOf[i] = h }
    void g
    return topsOf
  }

  /** Le piante di un riquadro già pronte da spedire, divise per modello: si rifanno solo se cambia il suolo o si costruisce. */
  type Blocks = [string, Float32Array, boolean][]
  let blocks: (Blocks | undefined)[] = [], blocksKey = ''
  function planted(g: Game, i: number): Blocks {
    const key = `${groundKey}|${g.s.buildings.length}|${g.s.nextId}|${effects.ambience}`
    if (key !== blocksKey || blocksOf !== g.terrain) { blocksKey = key; blocksOf = g.terrain; blocks = [] }
    return blocks[i] ??= (() => {
      const by = new Map<string, { b: Batch; loose: boolean }>()
      for (const p of garden(g)[i]) {
        if (p.loose && g.occ.has(idx(Math.round(p.x), Math.round(p.y)))) continue
        let o = by.get(p.name); if (!o) by.set(p.name, o = { b: batch(), loose: p.loose })
        put(o.b, p.x, y0(p.x, p.y), p.y, p.turn, p.scale, 0, effects.ambience ? p.sway : 0, 1)
      }
      return [...by].map(([name, o]) => [name, o.b.data.slice(0, o.b.n), o.loose])
    })()
  }
  let blocksOf: unknown = null

  // --- lotti del fotogramma ---
  const solid = new Map<string, Batch>(), troops = new Map<string, Batch>(), plants = new Map<string, Batch>(), /** Alberi oltre il conto di quelli interi: bastano le fette. */ copse = new Map<string, Batch>(), cast = new Map<string, Batch>(), ghostly = batch()
  /** La mappa delle ombre: dove è centrata, quanto copre, e cosa conteneva quando è stata fatta. */
  const shade = { x: -1e9, z: 0, y: 0, R: 0, key: '', fresh: false, }
  let far = false, turn = 0
  let castKey = 0
  const marks = batch(), puffs = batch(), waters = batch(), chunks = batch(), /** Riquadri con monti, che gettano ombra. */ dunes = batch()
  const into = (map: Map<string, Batch>, name: string) => { let b = map.get(name); if (!b) map.set(name, b = batch()); return b }
  const rgb = (s: string) => parseColour(s).slice(0, 3).map(v => v ** 1) as [number, number, number]
  const y0 = (x: number, z: number, lift = 0) => (rise(x, z) + lift) / LIFT

  function add(name: string, x: number, z: number, o: { turn?: number; /** Verso di chi ha organi mobili: lì `turn` è il tempo di lavoro. */ heading?: number; scale?: number; sink?: number; sway?: number; alpha?: number; lift?: number } = {}) {
    if (!model(name)) return false
    put(into(solid, name), x, y0(x, z, o.lift), z, o.turn ?? 0, o.scale ?? 1, o.sink ?? 0, o.sway ?? 0, o.heading === undefined ? o.alpha ?? 1 : 2 + ((o.heading % 6.28318) + 6.28318) % 6.28318)
    return true
  }
  /** Una figura tra due pose. */
  function stand(name: string, x: number, z: number, lift: number, turn: number, a: number, b: number, f: number, scale: number, lean = 0, alpha = 1, flash = 0, whose = -1, seed = 0) {
    const m = man(name)
    if (!m) return void put(marks, x, z, .16, .16, .1, .08, .06, .55, 2, 0, lift ? y0(x, z, lift) : 0, 0)
    a = Math.min(a, m.poses - 1); b = Math.min(b, m.poses - 1)
    put(into(troops, name), x, y0(x, z, lift), z, turn, a, b, f, scale, lean, alpha, flash, Math.min(whose, 7) + hash(seed, 7) * .99)
  }
  const mark = (form: number, x: number, z: number, rx: number, rz: number, c: string, a: number, line = .05, lift = 0) => put(marks, x, z, rx, rz, ...rgb(c), a, form, line, lift ? y0(x, z, lift) : 0, 0)
  const ball = (x: number, y: number, z: number, r: number, c: [number, number, number], a: number, form = 0) => put(puffs, x, y, z, r, 0, 0, 0, form, ...c, a)
  const ribbon = (a: number[], b: number[], w: number, c: string, al = 1) => put(puffs, a[0], a[1], a[2], w, b[0], b[1], b[2], 2, ...rgb(c), al)
  function flag(x: number, y: number, z: number, c: string, pole = 0) {
    if (pole) ribbon([x, y - pole, z], [x, y + .02, z], .022, '#2c2016')
    // panno tinto: smorto, e di notte in ombra come il resto
    const [r, v, b] = rgb(c), grey = (r + v + b) / 3, light = .62 * (1 - .6 * shadeNow)
    put(puffs, x, y - .14, z, .27, .52 * Math.cos(.6), 0, -.52 * Math.sin(.6), 3, (grey + (r - grey) * .72) * light, (grey + (v - grey) * .72) * light, (grey + (b - grey) * .72) * light, 1)
  }
  /** Fumo: chiaro dai camini, nero di fuliggine e acceso dal basso sopra un incendio (`soot`). */
  /** Il vento di adesso: piega fumo e scintille. */
  let gust = windOf(0)
  function smoke(x: number, y: number, z: number, t: number, seed: number, thick = 1, soot = 0) {
    const N = soot ? 7 : 6, light = 1 - .45 * shadeNow, [r, v, b] = soot ? [.13, .115, .105] : [.62, .6, .57]
    for (let i = 0; i < N; i++) {
      const f = (t * (soot ? .26 : .3) + i / N + seed) % 1, up = soot ? 1.9 : 1.05
      put(puffs, x + f * (.45 + soot * .5) * gust.x * gust.force + Math.sin((f + seed) * 9) * .06, y + f * up, z + f * (.45 + soot * .5) * gust.y * gust.force, .1 + f * (.28 + soot * .34),
        (i * .37 + seed) % 1, f, soot, 5, r * light, v * light, b * light, (soot ? .62 : .5) * Math.min(1, f * (soot ? 3.5 : 7)) * (1 - f) * thick)
    }
  }
  /** Un lembo di fuoco: `along` è la direzione del fronte (niente: verso chi guarda), `wide` quante lingue ci stanno. */
  const lick = (x: number, y: number, z: number, w: number, tall: number, seed: number, force: number, wide: number, along = [0, 0]) => put(puffs, x, y, z, w, seed, tall, force, 4, 0, along[0], along[1], wide)
  /** Faville: tratti sottili che il vento porta via, ognuno col suo passo. */
  function sparks(x: number, y: number, z: number, t: number, seed: number, big: number, n: number) {
    for (let i = 0; i < n; i++) {
      const pace = .35 + .5 * hash(i, 5), at = t * pace + hash(i, seed * 31), f = at % 1, k = Math.floor(at), h = (a: number) => hash(i + k * 7, seed * 13 + a)
      const px = x + (h(1) - .5) * big + f * (.2 + h(2) * .9) + Math.sin(t * 4 + i) * .06, py = y + f * (1 + 1.8 * h(3)) * big, pz = z + (h(4) - .5) * big + f * (h(6) - .5) * .8, r = .008 + .009 * h(7)
      put(puffs, px, py, pz, r, px - .035 * h(2) - .01, py - .06 * h(3) - .02, pz, 2, 1, .55 - .3 * f, .12, -(1 - f) * (.5 + .5 * Math.sin(t * 17 + i * 5)))
    }
  }
  /** Il fuoco piccolo: bracieri, torce, barche, fossi di pece. */
  function fire(x: number, y: number, z: number, t: number, seed: number, big = 1) {
    if (big <= .02) return
    const large = big > .5, flare = .8 + .35 * hash(Math.floor(t * 7 + seed * 9), 3)
    ball(x, y + .25 * big, z, 1.05 * big, [1, .36, .08], -(.08 + .18 * shadeNow) * flare)
    if (large) smoke(x, y + .5 * big, z, t, seed, .8, 1)
    lick(x, y - .06 * big, z, (large ? .46 : .34) * big, large ? 2.5 : 2.9, (seed * 7.3) % 1, 1.1, large ? 1.5 : .8)
    if (large) { lick(x + .1 * big, y - .05, z + .1 * big, .3 * big, 2, (seed * 3.1 + .4) % 1, 1, 1.1); sparks(x, y + .3 * big, z, t, seed, .7 * big, 4) }
  }
  /** Un incendio: prende il colmo e le gronde, esce dalle finestre, annerisce il tetto e alza una colonna di fumo. */
  function blaze(x: number, y: number, z: number, n: number, high: number, t: number, id: number) {
    // tutto un passo verso la camera, sulla stessa linea di vista: non affonda nel tetto
    const cp = Math.cos(eye.pitch), v = [Math.sin(eye.yaw) * cp, Math.sin(eye.pitch), Math.cos(eye.yaw) * cp], near = n * .62, h = (i: number, k: number) => hash(id * 7 + i, k)
    const X = x + v[0] * near, Y = y + v[1] * near, Z = z + v[2] * near
    for (let i = 0; i < 5; i++) put(puffs, X + (h(i, 1) - .5) * n * .5, Y + high * (.45 + .4 * h(i, 2)), Z + (h(i, 3) - .5) * n * .5, n * (.22 + .2 * h(i, 4)), h(i, 5), .3, 0, 5, .035, .028, .022, .85)
    for (let i = 0; i < 11; i++) {
      const f = (t * .15 + i / 11 + h(i, 6) * .05) % 1
      put(puffs, X + (h(i, 7) - .5) * .4 * n + f * f * 1.6 * n + Math.sin(f * 7 + i) * .1, Y + high * .85 + f * 3.1 * n, Z + (h(i, 8) - .5) * .4 * n + f * .4, n * (.24 + f * .66), h(i, 9), f, 1.1, 5, .12, .108, .1, .92 * Math.min(1, f * 4) * (1 - f) ** .7)
    }
    ball(X, Y + high * .6, Z, n * 1.15, [1, .33, .06], -(.12 + .2 * shadeNow) * (.8 + .3 * hash(Math.floor(t * 8), id)))
    // i fronti seguono i lati della casa, a quote diverse; ognuno divampa e cala per conto suo
    for (let i = 0; i < 6; i++) {
      const side = i % 2, big = i < 3, puls = .72 + .5 * Math.max(0, Math.sin(t * (.5 + .5 * h(i, 10)) + h(i, 11) * 6)), a = (h(i, 12) - .5) * n * (big ? .25 : .7), o = (h(i, 13) - .5) * n * .45
      lick(X + (side ? o : a), Y + high * (big ? .52 + .3 * h(i, 14) : .16 + .4 * h(i, 14)), Z + (side ? a : o), n * (big ? .4 + .2 * h(i, 15) : .1 + .13 * h(i, 15)), big ? 1.15 + .7 * h(i, 16) : 2.2, h(i, 17), (big ? 1 : .95) * puls + .15, big ? 2.6 + 1.2 * h(i, 18) : 1.1, side ? [0, 1] : [1, 0])
    }
    sparks(X, Y + high * .7, Z, t, h(1, 19), n * .8, 12)
  }

  /** Pioggia, neve e sabbia: gocce vere in aria, ognuna compare e svanisce per conto suo. */
  function falling(air: Air, desert: boolean, reach: number) {
    const N = lens.spare ? 450 : 950, wide = reach * 1.5, px = 1 / at.px, tall = Math.min(at.dist * .55, 420 * px + 2), light = 1 - .55 * shadeNow
    const wrap = (v: number) => ((v % 1) + 1) % 1
    for (let i = 0; i < N; i++) {
      const force = Math.min(1, Math.max(0, air.rain * 1.3 - i / N) / .3)
      if (force <= 0) break
      // ogni goccia ha la sua soglia: quando gela, una alla volta diventano fiocchi
      const flake = desert ? 0 : Math.min(1, Math.max(0, air.snow * 1.2 - hash(i, 7)) / .2), h = hash(i, 1), k = hash(i, 3)
      const fall = wrap(hash(i, 2) - air.fall * (desert ? .12 : flake > .5 ? .1 + .08 * k : 1.5 + .7 * k)), drift = air.fall * (desert ? .55 + .3 * k : flake > .5 ? -.02 : -.06)
      const x = at.fx + (wrap(h + drift - at.fx / wide) - .5) * wide, z = at.fz + (wrap(hash(i, 4) - at.fz / wide) - .5) * wide, y = y0(x, z) + fall * tall
      const edge = Math.min(1, fall * 8, (1 - fall) * 8) * force * Math.abs(flake * 2 - 1)
      if (flake > .5) { const s = Math.sin(air.fall * (.8 + k) + i) * 9 * px; ball(x + s, y, z + s * .6, (1.5 + 1.5 * k) * px, [.86 * light, .9 * light, .96 * light], .85 * edge) }
      else if (desert) ribbon([x, y, z], [x + 26 * px, y - 2 * px, z], .7 * px, '#d9b47c', .4 * edge)
      else ribbon([x + 2 * px, y + 20 * px, z], [x, y, z], .6 * px, '#b9c6d6', .42 * edge * light)
    }
  }

  /** Dove guardano le baliste delle torri: girano, non saltano. */
  const turret = new Map<number, number>()
  const swivel = (a: number, to: number, by: number) => { const d = Math.atan2(Math.sin(to - a), Math.cos(to - a)); return a + Math.max(-by, Math.min(by, d)) }
  const ENGINES = new Set(['balistatorre', ...Object.keys(UNITS).filter(k => UNITS[k as keyof typeof UNITS].machine)]), MOUNTS = new Set(Object.keys(UNITS).filter(k => UNITS[k as keyof typeof UNITS].mounted))

  /** Su che posa sta ognuno, e da quale arriva: i cambi si sfumano. */
  const poses = new Map<number, { a: number; b: number; f: number; mode: string; was: number; mix: number }>()
  const SECOND = [0, .45, .7, 1]
  const STRIKE = [0, .22, .35, .45, .7, .75, .85, 1]
  /** La balista dopo il colpo: lo scatto in un lampo, poi il servente gira il verricello, tira la corda e posa il dardo. `n` pose da `first`. */
  function reload(gone: number, first: number, n: number): [number, number, number] {
    if (gone < .1) { const v = gone / .1 * 4, i = Math.min(3, Math.floor(v)); return [17 + i, 18 + i, v - i] }
    const v = Math.min(1, (gone - .1) / (UNITS.balista.cooldown - .3)) * (n - 1), i = Math.min(n - 2, Math.floor(v))
    return [first + i, first + i + 1, v - i]
  }
  /** Sotto questo passo anche chi sa correre cammina. */
  const RUN = 1.55
  function posture(g: Game, u: Unit, dt: number): [number, number, number] {
    const p = stage().tracks.get(u.id), d = UNITS[u.kind], walking = !!p && p.walk > 0, swing = d.cooldown - u.cd
    let a = 0, b = 0, f = 0, mode = 'fermo'
    // chi va a piedi ha in coda otto momenti della corsa e due pose d'attesa
    const total = men.get(dress(g, u.kind, u.owner))?.poses ?? 0, fresh = !d.machine && !d.mounted && total >= 46, all = fresh ? total - 10 : total
    const between = (v: number) => { let i = 0; while (i < STRIKE.length - 2 && STRIKE[i + 1] <= v) i++; return [i, i + 1, Math.max(0, Math.min(1, (v - STRIKE[i]) / (STRIKE[i + 1] - STRIKE[i])))] }
    if (d.machine) {
      const slow = d.cooldown * .6
      if (u.kind === 'balista' && u.cd > 0 && !walking) { [a, b, f] = reload(swing, 22, 12); mode = 'colpo' }
      else if (u.cd > 0 && swing < .2 + slow && d.dmg && u.kind !== 'torreassedio' && !walking) {
        const v = Math.min(1, swing < .2 ? swing / .2 : 1 - (swing - .2) / slow) * 4
        a = 17 + Math.floor(Math.min(3.99, v)); b = a + 1; f = v - Math.floor(Math.min(3.99, v)); mode = 'colpo'
      } else if (walking) { const v = p!.walk / 6 % 1 * 16; a = 1 + Math.floor(v); b = 1 + (Math.floor(v) + 1) % 16; f = v % 1; mode = 'passo' }
    } else if (u.cd > 0 && swing < .44) { const [i, j, k] = between(Math.max(0, 1 - Math.max(0, swing - .06) / .38)); a = 17 + i; b = 17 + j; f = k; mode = 'colpo' }
    else if (walking && fresh && d.runs && Math.min(d.speed, u.march ?? 9) > RUN) { const v = p!.walk / 11 % 1 * 8; a = all + Math.floor(v); b = all + (Math.floor(v) + 1) % 8; f = v % 1; mode = 'corsa' }
    else if (walking) { const v = p!.walk * 2.4 % 16; a = 1 + Math.floor(v); b = 1 + (Math.floor(v) + 1) % 16; f = v % 1; mode = 'passo' }
    else if (u.cd > 0 && u.cd < .42 && engaged(g, u)) { const [i, j, k] = between(1 - u.cd / .42); a = 17 + i; b = 17 + j; f = k; mode = 'carica' }
    // le pose in più stanno in coda: parata, barcollamento, poi i quattro momenti del colpo di traverso
    const extra = d.mounted ? 28 : 34
    if (!d.machine && all > extra + 1) {
      if (p?.second && all > extra + 5 && (mode === 'colpo' || mode === 'carica')) {
        const v = STRIKE[a - 17] + (STRIKE[b - 17] - STRIKE[a - 17]) * f, i = v < .45 ? 0 : v < .7 ? 1 : 2
        a = extra + 2 + i; b = a + 1; f = Math.min(1, (v - SECOND[i]) / (SECOND[i + 1] - SECOND[i]))
      }
      // chi sta colpendo o camminando non s'interrompe: lo si vede solo spinto via
      // un cenno a chi comanda: l'arma si alza per un ordine, appena per dire «eccomi»
      if (mode === 'fermo' && orders.hail.ids.has(u.id)) { const k = (wall() - orders.hail.at - u.id % 7 * .03) / NOD; if (k > 0 && k < 1) { mode = 'cenno'; a = 0; b = extra; f = Math.sin(k * Math.PI) * (orders.hail.bold ? .9 : .45) } }
      // da fermi ci si guarda attorno e si cambia gamba, ognuno a tempo suo
      if (mode === 'fermo' && fresh) {
        const cycle = 9 + u.id % 7, turn = (wall() + u.id * 3.7) / cycle, k = turn % 1 * cycle
        if (k < 4) { mode = 'attesa'; a = 0; b = all + 8 + (Math.floor(turn) + u.id) % 2; f = Math.min(1, k / .7, (4 - k) / .9); f = f * f * (3 - 2 * f) }
      }
      if (p?.hurt && p.react && mode !== 'colpo' && mode !== 'passo' && mode !== 'corsa') { mode = p.react; a = b = extra + (mode === 'parata' ? 0 : 1); f = 0 }
    }
    const s = poses.get(u.id) ?? { a, b, f, mode, was: a, mix: 1 }
    if (s.mode !== mode && !(s.mode === 'carica' && mode === 'colpo') && !(s.mode + mode).match(/^(fermoattesa|attesafermo)$/)) { s.was = s.mix < 1 ? s.was : s.f > .5 ? s.b : s.a; s.mix = 0 }
    s.mode = mode; s.a = a; s.b = b; s.f = f; s.mix = Math.min(1, s.mix + dt / (mode === 'parata' || mode === 'urto' ? .07 : .14))
    poses.set(u.id, s)
    return s.mix < 1 ? [s.was, f > .5 ? b : a, s.mix] : [a, b, f]
  }
  function engaged(g: Game, u: Unit) {
    const p = stage().tracks.get(u.id), goal = u.goal !== null ? g.occ.get(u.goal) : undefined
    let best = UNITS[u.kind].range + 2, found = !!goal && g.hostile(u.owner, goal.owner)
    for (const o of g.s.units) {
      const dist = Math.hypot(o.x - u.x, o.y - u.y)
      if (dist < best && g.hostile(u.owner, o.owner)) { best = dist; found = true; if (p) p.want = Math.atan2(o.y - u.y, o.x - u.x) }
    }
    return found
  }

  let darkBefore = false
  let lastLamps = -1, lampBits = new Uint8Array(0)
  const LIT: Record<string, number> = { rocca: 5, casa: 2.4, caserma: 3, taverna: 3.4, cappella: 2.6, forno: 3.2, fabbro: 3.4, mercato: 2.4, braciere: 5, tenda: 2.8, officina: 2.4, torre: 3.4, granaio: 1.8, locanda: 3.6, cacciatore: 2.6, casello: 3.2, canile: 1.8 }
  /** Quanta luce di fuochi e finestre cade su ogni casella. */
  function lanterns(g: Game, dark: number, t: number) {
    if (lampBits.length !== MAP * MAP * 4) { lampBits = new Uint8Array(MAP * MAP * 4); lastLamps = -1; darkBefore = false }
    const tick = Math.floor(t * 8)
    if (tick === lastLamps) return
    lastLamps = tick
    // di giorno, senza incendi, non c'è niente da accendere
    const none = dark <= .1 && !g.s.buildings.some(b => b.fire || b.burn !== undefined)
    if (none && darkBefore) return
    darkBefore = none
    lampBits.fill(0)
    const glow = (x: number, z: number, r: number, k: number) => {
      const X0 = Math.max(0, Math.ceil(x - r)), X1 = Math.min(MAP - 1, x + r), Z1 = Math.min(MAP - 1, z + r)
      for (let j = Math.max(0, Math.ceil(z - r)); j <= Z1; j++) for (let i = X0; i <= X1; i++) {
        const f = 1 - Math.hypot(i - x, j - z) / r
        if (f <= 0) continue
        const v = f * f * k * 235, o = idx(i, j) * 4
        lampBits[o] = Math.min(255, lampBits[o] + v); lampBits[o + 1] = Math.min(255, lampBits[o + 1] + v * .56); lampBits[o + 2] = Math.min(255, lampBits[o + 2] + v * .2)
      }
    }
    for (const b of g.s.buildings) {
      const n = (BUILDINGS[b.kind].size - 1) / 2, x = b.x + n, z = b.y + n, wob = 1 + Math.sin(t * 7 + b.id) * .05
      if (g.foes(viewerOf, b.owner) && unknown(b.x, b.y)) continue
      if (dark > .1 && LIT[b.kind]) glow(x, z, LIT[b.kind] * wob, dark * .8)
      if (dark > .1 && torchOn(b, !!g.s.players[b.owner]?.lights)) glow(x, z, (g.s.players[b.owner]?.lights ? 3.4 : 2.8) * wob, dark * (g.s.players[b.owner]?.lights ? .5 : .8))
      if (b.fire || b.burn !== undefined) glow(x, z, (3 + n * 2) * wob, .9)
    }
    if (dark > .1) for (const d of g.s.dens ?? []) if (!unknown(d.x, d.y)) glow(d.x + .52, d.y + .7, 3.4 + Math.sin(t * 8 + d.id) * .15, dark * .9)
    if (dark > .1) for (const w of g.s.sites ?? []) glow(w.x + .5, w.y + .5, 3, dark * .7)
    gl.bindTexture(gl.TEXTURE_2D, lamps)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MAP, MAP, 0, gl.RGBA, gl.UNSIGNED_BYTE, lampBits)
  }

  let shadeNow = 0
  /** Le tinte dei signori sui panni: smorte, da colori d'erbe. */
  const dyes = Float32Array.from(Array.from({ length: 8 }, (_, i) => rgb(colorOf(i)).map(v => v ** 2.2)).flat())
  let packed = new Float32Array(65536), samples = 4
  let viewerOf = 0, lastT = 0, veilVersion = -1
  const pen = over.getContext('2d')!
  const lens = { lowered: false, /** Chi sta sotto il puntatore: solo lui, chi è scelto e chi è ferito mostrano i segni. */ over: 0, /** Quanti dei punti dello schermo si disegnano davvero, da mezzo a uno. */ detail: 1, /** Fotografia: niente barre né scritte. */ clean: false, /** Scheda grafica in affanno: le piante non fanno ombra, niente ritocchi. */ spare: false }

  /** Da quando si vede ogni edificio: quelli nuovi salgono dentro le impalcature. */
  const born = new Map<number, number>()
  let bornIn: Game | null = null
  const WORKING = 5
  /** Le mura colpite perdono scaglie: resistenza dell'ultimo sguardo e colpi appena visti. */
  const sound = new Map<number, number>()
  /** Fossati in cui sta entrando l'acqua: da quando (−1: ancora in scavo). */
  const filling = new Map<number, number>()
  let blows: { x: number; z: number; high: number; big: number; t: number }[] = []
  /** Pali, traverse e assi attorno a un cantiere; `k` da 0 a 1 è l'avanzamento. */
  function scaffold(x: number, z: number, n: number, high: number, k: number) {
    const a = x - .56, b = x + n - .44, c = z - .56, d = z + n - .44, Y = y0(x + (n - 1) / 2, z + (n - 1) / 2), top = high * Math.min(1, .35 + k) + .2, fade = Math.min(1, (1 - k) * 5), wood = '#4e3a22'
    const posts: [number, number][] = []
    for (let i = 0; i <= n; i++) { const f = i / n; posts.push([a + (b - a) * f, c], [a + (b - a) * f, d]); if (i && i < n) posts.push([a, c + (d - c) * f], [b, c + (d - c) * f]) }
    for (const [px, pz] of posts) ribbon([px, Y - .1, pz], [px, Y + top, pz], .02, wood, fade)
    for (let h = .42; h < top; h += .42) for (const [p, q] of [[[a, c], [b, c]], [[b, c], [b, d]], [[b, d], [a, d]], [[a, d], [a, c]]]) {
      ribbon([p[0], Y + h, p[1]], [q[0], Y + h, q[1]], .028, '#6e5433', fade)
      ribbon([p[0], Y + h - .42, p[1]], [q[0], Y + h, q[1]], .011, wood, fade)
    }
  }
  /** Festoni e bandierine attorno al luogo della festa. */
  function garland(b: Building, t: number) {
    const n = BUILDINGS[b.kind].size, mx = b.x + (n - 1) / 2, mz = b.y + (n - 1) / 2, r = n / 2 + 1, tints = ['#b3452e', '#c9992f', '#2f5a8c', '#5d7a3a']
    const spot = (i: number) => { const w = i / 8 * Math.PI * 2 + .4, x = mx + Math.cos(w) * r, z = mz + Math.sin(w) * r; return [x, y0(x, z) + 1.05, z] }
    for (let i = 0; i < 8; i++) {
      const p = spot(i), q = spot((i + 1) % 8)
      ribbon([p[0], p[1] - 1.05, p[2]], p, .02, '#4c3820')
      let was = p
      for (let j = 1; j <= 6; j++) {
        const f = j / 6, now = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f - Math.sin(f * Math.PI) * .22 + Math.sin(t * 2 + i + j) * .012, p[2] + (q[2] - p[2]) * f]
        ribbon(was, now, .007, '#d9cba4')
        if (j < 6) ribbon(now, [now[0], now[1] - .16, now[2]], .035, tints[(i + j) % 4])
        was = now
      }
    }
  }
  /** L'arredo della festa: palco col boia e i tamburi, tavolata, altarino. Tutto si muove da sé, la partita non ne sa nulla. */
  function stageplay(g: Game, me: number, t: number) {
    const f = g.s.players[me].feast!, [sx, sy] = f.spot!, x = sx + .5, y = sy + .5, left = f.until - g.s.time, small = settings.quality === 'bassa'
    const beat = (rate: number, off = 0) => { const v = ((t * rate + off) % 1) * 4, i = Math.min(3, Math.floor(v)); return [17 + i, 18 + i, v - i] as const }
    if (f.v === 'processione') { add('sacello', x, y); return }
    const c = g.s.players[me].contest
    if (c) {
      const now = g.s.time, k = bout(c, now), rival = c.guest ?? (me === 5 ? 4 : 5)
      if (c.v === 'lotta') {
        add('garaL', sx, sy)
        for (const i of [0, 1]) {
          const s = i ? 1 : -1, live = k.clash > 0, turn = live ? t * 1.6 : Math.sin(t * .5) * .3, d = .42 - .24 * k.clash, X = sx + s * d * Math.cos(turn), Z = sy + s * d * Math.sin(turn), step = t * 11 % 16, face = turn + (i ? Math.PI : 0)
          stand('popolo_uomo', X, Z, .02 * LIFT, face, k.fall[i] ? 0 : live ? 1 + Math.floor(step) : 0, k.fall[i] ? 17 : live ? 1 + (Math.floor(step) + 1) % 16 : 0, k.fall[i] || (live ? step % 1 : 0), MAN * FOLK / 1.2 * 1.06, k.clash * .42, 1, 0, -1, i ? 77 : 23)
          if (live) ball(X, y0(X, Z) + .05, Z, .06 + .05 * Math.sin(t * 9 + i * 2), [.6, .52, .39], .22)
        }
        for (const [i, s] of [-1, 1].entries()) flag(sx + s * 1.25, y0(sx + s * 1.25, sy - .5) + 1.1, sy - .5, colorOf(i ? rival : me), 1.1)
        return
      }
      add('gara', sx, sy)
      const man = g.s.units.find(u => u.id === c.hero), bow = man && ['arciere', 'balestriere'].includes(man.kind) ? man.kind : 'arciere'
      for (const i of [0, 1]) {
        const dz = i ? -.36 : .36, X = sx + 2, Z = sy + dz, v = k.draw[i] > 0 && k.draw[i] < 1 ? k.draw[i] * 4 : 0, n = Math.min(3, Math.floor(v)), H = y0(X, Z)
        stand(dress(g, i && c.kind && ['arciere', 'balestriere'].includes(c.kind) ? c.kind : bow, i ? rival : me), X, Z, 0, Math.PI, v ? 17 + n : 0, v ? 18 + n : 0, v ? v - n : 0, MAN, 0, 1, 0, i ? rival : me, 40 + i)
        // la manica a vento sopra il bersaglio: pende, o tira da una parte
        const bx = sx - 1.95, by = y0(bx, Z) + 1.18, way = [-1, 0, 1][c.hint], flap = Math.sin(t * 7 + i) * .03
        ribbon([bx, by - 1.18, Z + .34 * (i ? -1 : 1)], [bx, by, Z + .34 * (i ? -1 : 1)], .014, '#4c3820')
        ribbon([bx, by, Z + .34 * (i ? -1 : 1)], [bx, by - (way ? .05 + flap : .26), Z + .34 * (i ? -1 : 1) + way * .27 + (way ? 0 : flap)], .04, '#b3452e')
        if (!c.last || !k.flew[i]) continue
        const [oz, oy] = wound(c.last[i], c.run, i), q = k.flew[i], x1 = sx - 1.62, y1 = y0(x1, Z) + .42 + oy, z1 = Z + oz, tipX = X - .3 + (x1 - X + .3) * q, tipY = H + .5 + (y1 - H - .5) * q + Math.sin(q * Math.PI) * .22, tipZ = Z + (z1 - Z) * q
        ribbon([tipX, tipY, tipZ], [tipX + .3, tipY + (q < 1 ? .02 : .05), tipZ], .009, '#8d7448'); ribbon([tipX + .24, tipY + (q < 1 ? .016 : .04), tipZ], [tipX + .31, tipY + (q < 1 ? .02 : .052), tipZ], .024, i ? '#cfcabb' : colorOf(me))
      }
      return
    }
    if (f.v === 'fiera' && g.s.players[me].bazaar?.spot[0] === sx) return   // c'è già il mercante coi suoi banchi
    if (f.joust) {
      // la lizza: la tavola in mezzo, i pennoni in capo, e i due cavalieri con la lancia bassa
      const L = JOUST.half, Y = (dx: number, dz: number) => y0(sx + dx, sy + dz), tints = ['#c9992f', colorOf(me)]
      for (let i = -3; i <= 3; i++) ribbon([sx + i, Y(i, 0), sy], [sx + i, Y(i, 0) + .3, sy], .025, '#4a3820')
      for (const h of [.14, .27]) for (let i = -3; i < 3; i++) ribbon([sx + i, Y(i, 0) + h, sy], [sx + i + 1, Y(i + 1, 0) + h, sy], .035, i % 2 ? '#8c2f22' : '#d8c9a2')
      for (const s of [-1, 1]) for (const d of [-1, 1]) flag(sx + s * (L + .5), Y(s * (L + .5), d) + 1.5, sy + d, tints[(s + 1) / 2], 1.5)
      const now = g.s.time, j = f.joust, k = 1 - (j.until - now) / JOUST.run, clash = j.step === 'corsa' ? k * JOUST.run - JOUST.hit : -1
      riders(j, now).forEach((r, i) => {
        const x = sx + r.x * L, z = sy + (i ? .42 : -.42), face = r.way > 0 ? 0 : Math.PI, v = r.gallop * 5.5 % 16
        const whose = i ? me === 5 ? 4 : 5 : me
        stand('cavaliere', x, z, 0, face, r.gallop ? 1 + Math.floor(v) : 0, r.gallop ? 1 + (Math.floor(v) + 1) % 16 : 0, r.gallop ? v % 1 : 0, MAN, 0, 1, 0, whose, 60 + i)
        if (r.gallop) for (let n = 0; n < 3; n++) { const q = (t * 1.7 + n / 3) % 1; ball(x - r.way * (.25 + q * .9), y0(x, z) + .06 + q * .22, z + (n - 1) * .1, .08 + q * .22, [.6, .52, .39], .32 * (1 - q)) }
        // la lancia è dritta finché non si parte, poi si abbassa sull'avversario; toccando si spezza
        const split = clash > 0 && !!j.last?.[i] || j.step === 'fine', h = y0(x, z) + .62, up = 1 - r.low, len = split ? .45 : 1.25, side = i ? -.12 : .12
        ribbon([x - r.way * .22, h - .04, z + side], [x + r.way * (.1 + len * r.low), h + len * up * .9, z + side * (1 - r.low * 1.6)], .022, i ? '#cfcabb' : '#b98d4c')
        const down = Math.min(2, Math.floor(r.fall * 3))
        if (r.fall) stand('spadaccino', x - r.way * (.7 + r.fall * .3), z + (i ? .35 : -.35), Math.max(0, 1 - r.fall) * 14, face, down ? 24 + down : 0, 25 + down, Math.min(1, r.fall * 3 - down), MAN, 0, 1, 0, whose, 70 + i)
      })
      // schegge
      if (clash > 0 && clash < .7) for (let n = 0; n < 14; n++) if (j.last?.[n % 2]) { const w = hash(n, j.run, 61) * 6.3, d = clash * (1 + hash(n, 3, 62) * 1.8), X = sx + Math.cos(w) * d, Z = sy + Math.sin(w) * d, H = Y(0, 0) + .7 + clash * 1.4 * hash(n, 5, 63) - clash * clash * 3; ribbon([X, H, Z], [X + Math.cos(w + n) * .1, H + .05, Z + Math.sin(w + n) * .1], .012, '#e3d3a6', 1 - clash) }
      return
    }
    if (f.v !== 'piazza') {
      add('tavolata', x, y)
      // il tamburino batte il tempo, due ballano
      stand('geniere', x - .95, y - .42, 0, Math.PI / 2, ...beat(2.4), MAN, 0, 1, 0, me, 3)
      if (!small) for (const s of [-1, 1]) { const a = t * 1.7 + (s > 0 ? Math.PI : 0), step = t * 14 % 16; stand(s > 0 ? 'popolo_uomo' : 'popolo_donna', x + 1.75 + Math.cos(a) * .28, y + .2 + Math.sin(a) * .28, Math.abs(Math.sin(t * 7)) * 2.4, a + Math.PI / 2, 1 + Math.floor(step), 1 + (Math.floor(step) + 1) % 16, step % 1, MAN * FOLK / 1.2, 0, 1, 0, -1, 40 + s) }
      return
    }
    add('palco', x, y)
    const H = .3 * LIFT, blow = left < 5.2 && left > 4.4, done = left <= 4.7, k = Math.max(0, Math.min(1, (5.2 - left) / .5)) * 4, i = Math.min(3, Math.floor(k))
    stand('bruto', x - .28, y - .02, H, 0, blow ? 17 + i : 0, blow ? 18 + i : 0, blow ? k - i : 0, MAN, 0, 1, 0, me, 11)
    const fall = done ? Math.min(1, (4.7 - left) / .7) : 0
    stand('popolo_uomo', x + .2, y - .16, H, Math.PI / 2, 0, 17, fall, MAN * FOLK / 1.2, done ? 0 : .1, done ? Math.max(0, Math.min(1, left - .6)) : 1, 0, -1, 23)
    for (const s of [-1, 1]) stand('geniere', x + s * .86, y + .22, 0, Math.PI / 2, ...(left > 5.2 ? beat(3.2, s * .25) : [0, 0, 0] as const), MAN, 0, 1, 0, me, 30 + s)
  }
  let own = false
  function draw(g: Game, cam: Camera, w: number, h: number, dpr: number, selected: Set<number>, ghosts: Ghost[], t: number, focus: Building | null = null, viewer = 0) {
    gust = windOf(g.s.time)
    setMap(g.s.size); viewerOf = viewer
    // con i ritocchi finali la tela resta intera e si disegna in piccolo; senza, si rimpicciolisce la tela
    own = !!post && !post.broken()
    const W = Math.round(w * dpr * (own ? 1 : lens.detail)), H = Math.round(h * dpr * (own ? 1 : lens.detail)), oW = Math.round(w * dpr), oH = Math.round(h * dpr)
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
    if (over.width !== oW || over.height !== oH) { over.width = oW; over.height = oH }
    samples = dpr > 1.4 ? 2 : 4   // su schermi fitti i bordi si vedono meno
    advance(g, t)
    const dt = Math.max(0, Math.min(.1, t - lastT)); lastT = t
    landscape(g); trodden(g)
    aim(cam, w, h)
    for (const k of [solid, plants, copse, cast]) for (const m of k.values()) m.n = 0
    ghostly.n = 0
    for (const m of troops.values()) m.n = 0
    drawn.masked = 0
    marks.n = puffs.n = waters.n = chunks.n = dunes.n = 0
    const state = stage(), frost = frostNow = frostOf(g, t), real = !!g.s.rules?.tactics, air = airOf(g, t, effects.weather)
    const dusk = air.dusk < .004 ? 0 : air.dusk, rain = air.rain

    shadeNow = Math.max(dusk, rain * .4)
    // quanto terreno si vede: più in là la foschia chiude
    const reach = Math.min(110, Math.max(w, h) / at.px * .62 / Math.max(.32, Math.sin(eye.pitch)) + 5)
    const shown = (x: number, z: number, r = 1.5) => {
      const Y = r > 5 ? at.fy : rise(x, z) / LIFT, cw = vp[3] * x + vp[7] * Y + vp[11] * z + vp[15]
      if (Math.hypot(x - at.fx, z - at.fz) > reach * 1.6) return false
      if (cw < .1) return cw > -r   // il centro è dietro all'occhio, ma un riquadro grande può sporgere davanti
      const cx = vp[0] * x + vp[4] * Y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * Y + vp[9] * z + vp[13], m = r * at.px * 2 / h * at.dist
      return Math.abs(cx) < cw + m * h / w && Math.abs(cy) < cw + m * 1.6
    }

    // la zona in ombra si sposta a scatti, solo quando lo sguardo ne esce
    const R = Math.min(52, 1.15 ** Math.ceil(Math.log(reach * 1.08) / Math.log(1.15))), slack = Math.max(.5, R - Math.min(48, reach))
    if (R !== shade.R || Math.hypot(at.fx - shade.x, at.fz - shade.z) > slack) { shade.R = R; shade.x = at.fx; shade.z = at.fz; shade.y = at.fy; shade.key = '' }
    // quando un dettaglio di quattro centimetri di casella sta in un punto e mezzo, bastano le maglie ridotte
    far = at.px * W / w < (far ? 42 : 38)
    let ready = 0
    for (const m of models.values()) if (m) ready++
    const keyNow = () => [groundKey, ready, castKey, lens.lowered, lens.spare, far, effects.ambience].join('|'), stillKey = keyNow(), redo = stillKey !== shade.key
    shade.key = stillKey; shade.fresh = redo
    const shaded = (x: number, z: number, r = 0) => Math.hypot(x - shade.x, z - shade.z) < shade.R * 1.42 + r + 3

    const wide = Math.ceil(MAP / CHUNK), near: [number, number][] = [], ridge = tops(g, wide), alps = summit() > PEAK
    for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) {
      const x = (i + .5) * CHUNK, z = (j + .5) * CHUNK
      if (redo && ridge[j * wide + i] > .5 && shaded(x, z, CHUNK * .7)) put(dunes, i * CHUNK, j * CHUNK, CHUNK, 0)
      if (redo && !lens.spare && shaded(x, z, CHUNK * .7)) for (const [name, data, loose] of planted(g, j * wide + i)) if (!loose && model(name)) append(into(cast, name), data)
      if (!shown(x, z, CHUNK * .75 + summit() / LIFT * .5)) continue
      // dietro a un monte non si vede: né il terreno né gli alberi
      if (alps && masked(i * CHUNK, j * CHUNK, CHUNK, ridge[j * wide + i])) { drawn.masked++; continue }
      put(chunks, i * CHUNK, j * CHUNK, CHUNK, 0)
      near.push([Math.hypot(x - at.x, z - at.z), j * wide + i])
    }
    // prima i riquadri vicini: coprono gli altri, che così costano meno
    near.sort((a, b) => a[0] - b[0])
    // alberi interi solo i più vicini, quanti ne regge la scheda (in facce)
    let whole = far ? 0 : lens.spare ? 5e4 : fine ? 26e4 : 1e5
    for (const [, i] of near) {
      const list = planted(g, i), thin = whole <= 0
      for (const [name, data, loose] of list) if (!(loose && cam.zoom < .55) && model(name)) {
        const tree = TREE.test(name)
        append(into(tree && thin ? copse : plants, name), data)
        if (tree) whole -= data.length / 8 * models.get(name)!.tris
      }
    }

    // --- edifici ---
    const wallish = (x: number, y: number) => { const k = g.occ.get(idx(x, y))?.kind; return inside(x, y) && (k === 'muro' || k === 'porta' || k === 'torre' || k === 'palizzata') }
    const duo = g.s.mode !== 'solo'
    let sum = 0
    // caricando una partita gli edifici ci sono già tutti
    if (bornIn !== g) { bornIn = g; born.clear(); sound.clear(); blows = []; for (const b of g.s.buildings) born.set(b.id, -99) }
    if (born.size > g.s.buildings.length + 40) { const here = new Set(g.s.buildings.map(b => b.id)); for (const id of born.keys()) if (!here.has(id)) { born.delete(id); sound.delete(id) } }
    for (const b of g.s.buildings) {
      if (!born.has(b.id)) born.set(b.id, t)
      if (g.foes(viewer, b.owner) && unknown(b.x, b.y)) continue
      const seen = shown(b.x, b.y, 3), low = b.kind === 'fossato' || b.kind === 'pece' || b.kind === 'trappola' || b.kind === 'campo'
      if (!seen && (low || !shaded(b.x, b.y))) continue
      const n = BUILDINGS[b.kind].size, mx = b.x + (n - 1) / 2, mz = b.y + (n - 1) / 2, team = duo ? OWNER_COLOR[b.owner] : null, seed = seedOf(b)
      switch (b.kind) {
        case 'fossato': case 'ponte': case 'chiusa': {
          if (b.burn !== undefined) { fire(b.x - .2, y0(b.x, b.y), b.y, t, seed); fire(b.x + .2, y0(b.x, b.y), b.y + .1, t, seed + .4) }
          const ice = (b.thaw ?? 0) > g.s.time ? 0 : frost, links = canal(g, b), top0 = fullHp(b)
          if (b.dig !== undefined) {
            filling.set(b.id, -1)
            if (b.full) { add('colmata', b.x, b.y, { turn: Math.floor(hash(b.x, b.y, 6) * 4) * Math.PI / 2 }); break }
            // la terra tolta si ammucchia dove c'è posto
            const from = Math.floor(hash(b.x, b.y, 3) * 4), side = [0, 1, 2, 3].map(k => (k + from) % 4).find(k => !g.occ.has(idx(b.x + WAYS[k][0], b.y + WAYS[k][1])))
            if (side !== undefined && hash(b.x, b.y, 5) > .4) add('sterro', b.x + WAYS[side][0] * .72, b.y + WAYS[side][1] * .72, { scale: .45 + b.dig * .45, turn: hash(b.x, b.y, 7) * 6 })
            break
          }
          // appena finito lo scavo l'acqua entra e sale
          let low = 0
          const dry = g.dry.has(idx(b.x, b.y))
          const since = filling.get(b.id)
          if (since !== undefined) { if (since < 0) filling.set(b.id, t); else if (t - since > 4) filling.delete(b.id); low = .3 * (1 - Math.min(1, Math.max(0, t - Math.max(since < 0 ? t : since, 0)) / 4)) }
          if (!dry) put(waters, b.x, b.y, y0(b.x, b.y) - .2 - low, 1, ice, 0, 0, 0)
          else if (b.kind === 'fossato') add('fondo', b.x, b.y, { turn: Math.floor(hash(b.x, b.y, 6) * 4) * Math.PI / 2 })
          if (b.ramp) add('passerella', b.x, b.y, { turn: links & 5 ? Math.PI / 2 : 0 })
          const cross = b.kind === 'ponte' ? links & 5 ? 10 : 5 : 0, stone = b.up || (b.kind === 'ponte' && WAYS.some(([dx, dy]) => g.occ.get(idx(b.x + dx, b.y + dy))?.up && g.occ.get(idx(b.x + dx, b.y + dy))!.kind === 'fossato'))
          for (let k = 0; k < 4; k++) if (!((links | cross) & (1 << k))) add((stone ? 'argine' : 'sponda') + k, b.x, b.y)
          if (b.kind === 'ponte') {
            const m = links, way = mounted(g, b), deck = way >= 0 && gears.has('pontile' + way) ? 'pontile' + way : `ponte${m & 5 ? 5 : 10}`
            if (!gears.has(deck)) { add(deck + (b.raised ? 'su' : ''), b.x, b.y); continue }
            const turn = working(b, !!b.raised, dt, true)
            add(deck, b.x, b.y, { turn })
            // le catene vanno dai verricelli sopra l'arco alla punta del tavolato, e si accorciano mentre sale
            if (deck[4] === 'i') {
              const [ux, uz] = [[-1, 0], [0, -1], [1, 0], [0, 1]][way], w = turn * 1.5, L = 1.1, a = .645 - L * Math.cos(w) + .09 * Math.sin(w), up = .05 + L * Math.sin(w) + .09 * Math.cos(w), Y = y0(b.x, b.y)
              for (const p of [-1, 1]) {
                const from = [b.x + ux * .655 - uz * p * .23, Y + 1.3, b.y + uz * .655 + ux * p * .23], to = [b.x + ux * a - uz * p * .27, Y + up, b.y + uz * a + ux * p * .27], n = Math.max(2, Math.round((1 - turn) * 20))
                let was = from
                for (let k = 1; k <= n; k++) { const q = k / n, now = [from[0] + (to[0] - from[0]) * q, from[1] + (to[1] - from[1]) * q - Math.sin(q * Math.PI) * .09 * (1 - turn), from[2] + (to[2] - from[2]) * q]; ribbon(was, now, k % 2 ? .011 : .021, k % 2 ? '#4a4844' : '#35332f'); was = now }
              }
            }
          }
          else if (b.kind === 'chiusa') add(b.leak ? 'chiusaA' : 'chiusa', b.x, b.y, { turn: links & 5 ? 0 : Math.PI / 2 })
          else if (b.hp < top0) {
            // le fascine già gettate: affiorano una sull'altra
            const share = 1 - b.hp / top0, many = Math.ceil(share * 9)
            for (let i = 0; i < many; i++) add('fascina', b.x + (hash(b.id, i, 1) - .5) * .4, b.y + (hash(b.id, i, 2) - .5) * .5, { turn: hash(b.id, i, 3) * 6.3, lift: (-.46 + (i / 9) * .42) * LIFT })
          }
          continue
        }
        case 'pece':
          if (b.burn === undefined && g.hostile(viewer, b.owner)) continue
          mark(2, b.x, b.y, .5, .5, b.burn !== undefined ? '#3a1606' : '#0a0806', .95)
          if (b.burn !== undefined) { fire(b.x - .2, y0(b.x, b.y), b.y, t, seed); fire(b.x + .2, y0(b.x, b.y), b.y + .1, t, seed + .4) }
          continue
        case 'trappola': if (g.hostile(viewer, b.owner) && !b.seen?.includes(g.team(viewer))) continue; add('trappola', b.x, b.y); continue
        case 'campo':
          add('campo', b.x, b.y, { lift: 1.6 })
          for (const [x, z] of [[b.x - .5, b.y + n - .5], [b.x + n - .5, b.y - .5]]) flag(x, y0(x, z) + .95, z, team ?? '#8c3b22', .95)
          continue
      }
      const links = [wallish(b.x - 1, b.y), wallish(b.x, b.y - 1), wallish(b.x + 1, b.y), wallish(b.x, b.y + 1)], top = fullHp(b)
      const folk = folkOf(g, b.owner)
      let name = buildingName(b, links, b.kind === 'scala' ? g.stairs.get(idx(b.x, b.y)) : undefined, folk)
      const hurt = b.hp < top * .55
      name = variant(b, name, hurt, n => known.has(n))
      if (hurt && known.has(name + 'Rotto')) name += 'Rotto'
      const through = b.kind === 'porta' && ((b.ajar ?? 0) > g.s.time || g.s.units.some(u => Math.abs(u.x - b.x) < 1.7 && Math.abs(u.y - b.y) < 1.7 && !g.foes(u.owner, b.owner) && !g.wallAt(u.tile, u.owner)))
      if (through && !gears.has(name) && !name.endsWith('Rotto')) name += 'A'
      name = usable(name)
      if (shaded(b.x, b.y)) {
        // cosa getta ombra: se cambia, la lastra si rifà al fotogramma dopo
        for (let i = 0; i < name.length; i++) sum = (sum * 31 + name.charCodeAt(i)) | 0
        sum = (sum * 31 + b.id) | 0
        if (redo && model(name)) put(into(cast, name), b.x, y0(b.x, b.y), b.y, 0, 1, 0, 0, 1)
      }
      if (!seen) continue
      const gear = gears.get(name)
      const held = sound.get(b.id)
      if (held === undefined || held !== b.hp) { if (held !== undefined && !b.fire && held - b.hp > 6 && blows.length < 24 && b.kind !== 'palizzata') blows.push({ x: b.x + (n - 1) / 2, z: b.y + (n - 1) / 2, high: (HEIGHT[b.kind] ?? 40) / LIFT, big: Math.min(1, (held - b.hp) / 90), t }); sound.set(b.id, b.hp) }
      const age = t - born.get(b.id)!, build = Math.min(1, age / (n > 1 ? WORKING : 1.4)), high = HEIGHT[b.kind] / LIFT
      if (build < 1 && age >= 0 && n > 1) scaffold(b.x, b.y, n, high, build)
      add(name, b.x, b.y, { sink: build < 1 && age >= 0 ? -(.06 + build * high * 1.3) : 0, turn: gear ? working(b, gear.door ? through : b.active && !b.fire, dt, gear.door) : 0, sway: b.hp < top * .85 ? -Math.min(1, 1 - b.hp / top) : 0 })
      if (team && !['muro', 'porta', 'torre', 'scala', 'palizzata'].includes(b.kind) && b.owner !== viewer) mark(0, mx, mz, n / 2, n / 2, team, .28)
      const Y = y0(mx, mz)
      if (b.kind === 'rocca' || b.kind === 'caserma') { const [x, z, h] = MAST[b.kind][folk ?? 'noi']; flag(b.x + x, Y + h, b.y + z, team ?? (b.kind === 'rocca' ? '#8c3b22' : '#5d3f66'), b.kind === 'rocca' ? .7 : .55) }
      if (b.kind === 'rocca' && g.s.players[b.owner]?.bell !== undefined) for (let i = 0; i < 3; i++) { const k = (t * .55 + i / 3) % 1; mark(1, mx, mz, 1.6 + k * 4.5, 1.6 + k * 4.5, '#f0cd7a', .5 * (1 - k), .05) }
      const quarter = b.kind === 'casa' ? boroughOf(g, b) : null
      // l'insegna del borgo, su un'asta davanti alla porta
      if (quarter) { const X = b.x + .1, Z = b.y + 1.42, H = y0(X, Z); ribbon([X, H, Z], [X, H + 1.02, Z], .03, '#4a3826'); flag(X, H + 1, Z, BOROUGHS[quarter].color, .42) }
      if (b.kind === 'faro' && b.active && !b.fire) { const call = b.signal && b.signal[0] <= g.s.time; fire(b.x + .56, Y + 2.42, b.y + .44, t, seed, call ? 1.05 : .42); if (call) { fire(b.x + .4, Y + 2.42, b.y + .6, t, seed + .5, .8); smoke(b.x + .56, Y + 3.8, b.y + .44, t, seed + .3, 1.6) } if (effects.ambience) smoke(b.x + .56, Y + 3.2, b.y + .44, t, seed, .5) }
      if (b.kind === 'cantiere') { flag(b.x + .1, Y + 1.72, b.y + 2, colorOf(b.owner), .5); if (b.active && !b.fire && effects.ambience) { smoke(b.x + 2.12, Y + .32, b.y + 2.1, t, seed, .6); fire(b.x + 2.12, Y + .02, b.y + 2.1, t, seed, .28) } }
      else if (b.kind === 'torre') flag(b.x - .2, Y + 2.95, b.y - .2, team ?? '#8c3b22', .8)
      else if (b.kind === 'porta' && team) flag(b.x, Y + (GATE_TOP + 30) / LIFT, b.y, team, .75)
      else if (b.kind === 'stendardo') flag(b.x, Y + 1.7, b.y, colorOf(b.owner))
      else if (b.kind === 'tenda') flag(mx, Y + 1.45, mz, colorOf(b.owner), .4)
      else if (b.kind === 'casa' && effects.ambience) { const [x, z, h] = FLUE[folk ?? 'noi']; smoke(b.x + x, Y + h, b.y + z, t, seed, .7) }
      else if (b.active && !b.fire && effects.ambience && b.kind === 'fabbro') { smoke(b.x - .06, Y + 1.55, b.y + .34, t, seed); fire(b.x - .06, Y + .3, b.y + .6, t, seed, .3) }
      else if (b.active && !b.fire && effects.ambience && b.kind === 'forno') smoke(b.x + .89, Y + 1.4, b.y + .56, t, seed, .8)
      else if (b.active && !b.fire && effects.ambience && b.kind === 'taverna') { smoke(b.x - .06, Y + 2.15, b.y, t, seed, .8); fire(b.x + 1.06, Y + .04, b.y + 1.08, t, seed, .3) }
      else if (b.active && !b.fire && effects.ambience && b.kind === 'locanda') { smoke(b.x - .1, Y + 1.94, b.y - .06, t, seed, .8); smoke(b.x + .6, Y + 1.84, b.y - .1, t, seed + .4, .5) }
      else if (b.kind === 'braciere') fire(b.x, Y + .55, b.y, t, seed, .55)
      if (dusk > .12 && torchOn(b, !!g.s.players[b.owner]?.lights)) { const tall = b.kind === 'torre', H = Y + TOWER_TOP / LIFT; if (tall) { ribbon([b.x + .5, H, b.y + .5], [b.x + .5, H + .3, b.y + .5], .022, '#26221e'); ribbon([b.x + .5, H + .26, b.y + .5], [b.x + .5, H + .36, b.y + .5], .07, '#1d1a17') }; fire(b.x + (tall ? .5 : .3), Y + (tall ? TOWER_TOP / LIFT + .34 : b.kind === 'porta' ? 1.2 : 1.35), b.y + (tall ? .5 : .3), t, seed, .3) }
      if (b.oil) ball(b.x, Y + GATE_TOP / LIFT + .12, b.y, .13, [.15, .12, .1], 1, 1)
      if (b.oil && b.burn !== undefined) { fire(b.x - .3, Y, b.y + .3, t, seed); fire(b.x + .3, Y, b.y + .3, t, seed + .5) }
      if (b.rocks) for (let i = 0; i < Math.min(4, b.rocks.left); i++) ball(mx + (i - 1.5) * .17, Y + (b.kind === 'torre' ? TOWER_TOP : b.kind === 'porta' ? GATE_TOP : WALL_TOP) / LIFT + .08, mz + .1, .1, [.38, .36, .32], 1, 1)
      if (b.ballista) {
        // lo scatto è un lampo; il resto del tempo si ricarica
        const [i, j, k] = b.ballista.cd > 0 ? reload(UNITS.balista.cooldown - b.ballista.cd, 1, 16) : [0, 0, 0]
        turret.set(b.id, swivel(turret.get(b.id) ?? b.ballista.aim * Math.PI / 4, b.ballista.aim * Math.PI / 4, dt * 1.8))
        stand('balistatorre', ...gunSpot(b), b.kind === 'porto' ? MOLE_TOP : TOWER_TOP, turret.get(b.id)!, i, j, k, MAN)
      }
      if (b.ramp) add('rampa', b.x, b.y)
      if (b.fire) blaze(mx, Y, mz, n, HEIGHT[b.kind] / LIFT, t, b.id)
      else if (b.hp < top * .4) fire(mx, Y + HEIGHT[b.kind] / LIFT * .5, mz, t, seed, .8)
    }
    castKey = sum
    if (redo) shade.key = keyNow()   // spostandosi cambia l'elenco: è già quello nuovo
    blows = blows.filter(o => t - o.t < 1.1 && t >= o.t)
    for (const o of blows) for (let i = 0, k = t - o.t, y = y0(o.x, o.z); i < 4 + o.big * 12; i++) {
      const way = hash(i, o.t * 97, 61) * Math.PI * 2, fast = .5 + hash(i, o.t * 97, 62) * 1.1, from = o.high * (.35 + hash(i, o.t * 97, 63) * .55), lift = Math.max(.02, from + k * hash(i, o.t * 97, 64) - 3.5 * k * k)
      ball(o.x + Math.cos(way) * (.35 + fast * k), y + lift, o.z + Math.sin(way) * (.35 + fast * k), .018 + hash(i, o.t * 97, 65) * .035 * (.5 + o.big), [.42, .38, .32], Math.min(1, (1.1 - k) * 3), 1)
      if (i < 5) ball(o.x + Math.cos(way) * .5, y + from + k * .2, o.z + Math.sin(way) * .5, .1 + k * .35, [.6, .55, .47], .3 * (1 - k / 1.1))
    }
    for (const r of state.ruins) {
      const mx = r.x + (r.n - 1) / 2, mz = r.y + (r.n - 1) / 2
      if (!shown(mx, mz)) continue
      if (r.age < 1.2) add(r.name, r.x, r.y, { sink: (r.age / 1.2) ** 2, alpha: 1 - (r.age / 1.2) ** 3 })
      const high = Math.max(.5, (HEIGHT[r.name.replace(/(Ottomani|Nord|Steppa)?\d*$/, '') as BKind] ?? 40) / LIFT), y = y0(mx, mz)
      // massi e travi che volano, rimbalzano e si fermano; poi il polverone, che resta più a lungo
      if (r.age < 2.2) for (let i = 0; i < 7 * r.n; i++) {
        const at = r.age - hash(i, r.x, 11) * .5
        if (at < 0) continue
        const way = hash(i, r.y, 12) * Math.PI * 2, fast = .5 + hash(i, r.x, 13) * 1.3, from = high * hash(i, r.y, 14), up = 1 + hash(i, r.x, 15) * 1.6
        const land = (up + Math.sqrt(up * up + 14 * from)) / 7, slid = Math.min(at, land) + Math.max(0, Math.min(.25, at - land)) * .4
        const lift = at < land ? from + up * at - 3.5 * at * at : Math.max(0, .5 * Math.sin(Math.min(1, (at - land) / .25) * Math.PI) * .12)
        const x = mx + (hash(i, r.x, 16) - .5) * r.n * .8 + Math.cos(way) * fast * slid, z = mz + (hash(i, r.y, 17) - .5) * r.n * .8 + Math.sin(way) * fast * slid
        ball(x, y + lift + .03, z, .035 + hash(i, r.x, 18) * .06, [.33, .3, .26], Math.min(1, (2.2 - r.age) * 2), 1)
      }
      if (r.age < 4.5) for (let i = 0; i < 9 * r.n; i++) {
        const f = r.age / (2.4 + hash(i, r.x, 21) * 2.1)
        if (f >= 1) continue
        const way = i * 2.4, out = (.25 + r.n * .55 * hash(i, r.y, 22)) * (.4 + 1.4 * Math.sqrt(f))
        ball(mx + Math.cos(way) * out, y + .12 + high * .45 * hash(i, r.x, 23) * (1 - f) + f * .5, mz + Math.sin(way) * out, .16 + .5 * Math.sqrt(f) * (.6 + hash(i, r.y, 24) * .6), [.56, .51, .43], .5 * (1 - f) * Math.min(1, r.age * 5))
      }
      if (['muro0', 'porta0', 'torre'].includes(r.name)) continue
      mark(2, mx, mz, r.n * .6, r.n * .6, '#120c06', .65)
      for (let i = 0; i < 5 * r.n; i++) add('roccia' + i % 3, r.x - .4 + hash(i, r.x, 2) * (r.n - .2), r.y - .4 + hash(i, r.y, 3) * (r.n - .2), { scale: .16 + hash(i, r.x, 4) * .14, turn: i })
    }
    for (const r of g.s.rubble ?? []) { const x = r.i % MAP, y = (r.i / MAP) | 0; if (shown(x, y)) add('macerie' + Math.floor(hash(x, y, 31) * 3), x, y, { alpha: Math.max(0, Math.min(1, (r.t - g.s.time) / 6)) }) }
    // i ruderi: muri neri, e per un po' fumo dalla cenere
    for (const r of g.s.ruins ?? []) {
      const mid = (r.n - 1) / 2, k = hash(r.x, r.y, 5), name = ruinOf(r), age = g.s.time - r.t
      if (redo && shaded(r.x, r.y) && model(name)) put(into(cast, name), r.x, y0(r.x, r.y), r.y, 0, 1, 0, 0, 1)
      if (!shown(r.x, r.y, 3) || (g.foes(viewer, r.owner) && unknown(r.x, r.y))) continue
      add(name, r.x, r.y)
      // terra bruciata a chiazze, non un cerchio
      for (let i = 0; i < 4; i++) { const w = hash(i, r.x, r.y) * 6.28, o = r.n * .34 * hash(i, r.y, 8), size = r.n * (.42 + .3 * hash(i, r.x, 4)); put(marks, r.x + mid + Math.cos(w) * o, r.y + mid + Math.sin(w) * o, size, size, .025, .02, .016, .62, 4, hash(i, r.x, 6), 0, 0) }
      if (age < RUIN.smoke && effects.ambience) { const thick = 1 - age / RUIN.smoke; smoke(r.x + mid - .2, y0(r.x, r.y) + .2, r.y + mid, t, k, .8 * thick, .6); if (age < RUIN.smoke * .5) fire(r.x + mid + .3, y0(r.x, r.y) + .08, r.y + mid + .2, t, k, .35 * (1 - 2 * age / RUIN.smoke)) }
    }
    // i covi dei briganti: la grotta, il fuoco, lo straccio nero
    for (const d of g.s.dens ?? []) if (!unknown(d.x, d.y)) {
      if (redo && shaded(d.x, d.y) && model('covo')) put(into(cast, 'covo'), d.x, y0(d.x, d.y), d.y, 0, 1, 0, 0, 1)
      if (!shown(d.x, d.y, 3)) continue
      add('covo', d.x, d.y)
      flag(d.x - .45, y0(d.x - .45, d.y + 1.2) + 1.2, d.y + 1.2, '#2a2422', 1.2)
      if (!unseen(d.x, d.y)) { fire(d.x + .52, y0(d.x, d.y) + .06, d.y + .7, t, d.id, .34); if (effects.ambience) smoke(d.x + .52, y0(d.x, d.y) + .5, d.y + .7, t, d.id, .5) }
    }
    if (redo) for (const s of g.s.sites ?? []) if (shaded(s.x, s.y) && s.kind !== 'passo' && model(s.kind)) put(into(cast, s.kind), s.x, y0(s.x, s.y), s.y, 0, 1, 0, 0, 1)
    for (const s of g.s.sites ?? []) if (shown(s.x, s.y, 3)) {
      const span = s.kind === 'passo' && bridgesOf(g.terrain).find(b => b.x === s.x && b.y === s.y), [fx, fz] = span ? span.way === 'x' ? [4.37, -1.34] : [-1.34, 4.37] : [1.35, -.35]
      if (!span) add(s.kind, s.x, s.y)
      flag(s.x + fx, y0(s.x + fx, s.y + fz) + (span ? 1.7 : 1.3), s.y + fz, s.owner >= 0 && !unseen(s.x, s.y) ? colorOf(s.owner) : '#b9b2a0', 1.3)
    }

    // ponti di pietra, pontili, ruote e barche
    for (const b of bridgesOf(g.terrain)) {
      const turn = b.way === 'x' ? 0 : Math.PI / 2
      if (redo && shaded(b.x, b.y) && model('arcata')) put(into(cast, 'arcata'), b.x, y0(b.x, b.y), b.y, turn, 1, 0, 0, 1)
      if (shown(b.x, b.y, 6)) add('arcata', b.x, b.y, { turn })
    }
    const wave = (n: number) => -.12 * LIFT + Math.sin(t * 1.1 + n) * .5
    for (const b of g.s.buildings) if ((b.kind === 'porto' || b.kind === 'mulino') && shown(b.x, b.y, 9) && !(g.foes(viewer, b.owner) && unknown(b.x, b.y))) {
      const wheel = b.kind === 'mulino' ? wheelOf(g, b) : null
      if (wheel) add('ruota', wheel.x, wheel.y, { turn: working(b, b.active && !b.fire && g.wheel(b), 0, false), heading: wheel.turn })
      if (b.kind !== 'porto') continue
      for (const p of quayOf(g, b)?.pier ?? []) add('molo', p.x, p.y, { turn: p.turn })
      const boat = frostNow > .5 || unseen(b.x, b.y) ? null : fisher(g, b, t)
      if (boat) {
        add('barchino', boat.x, boat.y, { turn: boat.face, lift: wave(b.id) })
        const c = Math.cos(boat.face), s = Math.sin(boat.face)
        stand('popolo_uomo', boat.x - c * .16, boat.y - s * .16, wave(b.id) - 1, boat.face, 0, 0, 0, MAN * FOLK / 1.2, .12 + Math.sin(t * 1.4 + b.id) * .1, 1, 0, -1, b.id)
      }
    }
    for (const b of g.s.boats ?? []) {
      const p = boatOf(g, b)
      if (!shown(p.x, p.y, 3) || (g.foes(viewer, b.owner) && unseen(p.x, p.y))) continue
      const up = wave(b.id), c = Math.cos(p.face), s = Math.sin(p.face), ship = b.kind === 'mercante', war = b.kind === 'guerra', go = b.path.length ? t : 0
      add(hullName(g, b), p.x, p.y, { turn: go, heading: p.face, lift: up })
      const aboard = (kind: string, a: number, o: number, low: number, n: number, whose: number) => stand(kind, p.x + c * a - s * o, p.y + s * a + c * o, up + low * LIFT, p.face, 0, 0, 0, MAN, 0, 1, 0, whose, n)
      if (ship) for (const [i, a] of [-.42, 1.02].entries()) aboard(i ? 'popolo_uomo' : 'popolo_donna', a, 0, -.04, b.id + i, -1)
      else if (war) {
        const left = Math.min(5, Math.ceil(crewOf(b) / BOARD.crew * 5)), mate = b.grip === undefined ? undefined : g.s.boats!.find(o => o.id === b.grip)
        if (mate) {
          // agganciate: ci si batte di bordo in bordo, coi rampini tesi
          const q = boatOf(g, mate), side = Math.sign((q.x - p.x) * -s + (q.y - p.y) * c) || 1, way = p.face + side * Math.PI / 2
          for (const [i, a] of [-1, -.5, 0, .5, 1].slice(0, left).entries()) { const v = (t * 1.5 + i * .37 + b.id * .13) % 1 * 8, n = Math.floor(v); stand(dress(g, i % 2 ? 'lanciere' : 'spadaccino', b.owner), p.x + c * a - s * side * .24, p.y + s * a + c * side * .24, up + .08 * LIFT, way, 17 + n, 17 + (n + 1) % 8, v % 1, MAN, 0, 1, 0, b.owner, b.id + i) }
          if (b.id < mate.id) for (const a of [-.75, .1, .8]) { const Y = y0(p.x, p.y, up) + .34, m = [(p.x + q.x) / 2 + c * a, Y - .12 + Math.sin(t * 2 + a) * .02, (p.y + q.y) / 2 + s * a]; ribbon([p.x + c * a - s * side * .2, Y, p.y + s * a + c * side * .2], m, .012, '#a58d62'); ribbon(m, [q.x + c * a + s * side * .2, Y, q.y + s * a - c * side * .2], .012, '#a58d62') }
        } else for (const [i, a] of [-1.1, -.55, -.1, .45, 1.18].slice(0, left).entries()) if (i !== 3 || !fitted(g, b.owner, 'mangano')) aboard(dress(g, i === 4 ? 'balestriere' : 'lanciere', b.owner), a, i % 2 ? .12 : i === 4 ? -.1 : -.12, i === 4 ? .34 : .06, b.id + i, b.owner)
      }
      else seats(b.men?.length ?? 0).forEach(([a, o], i) => aboard(dress(g, b.men![i].kind, b.owner), a, o, -.03, b.men![i].id, b.owner))
      const aft = war ? 1.72 : ship ? 1.5 : 1.22
      flag(p.x - c * aft, y0(p.x, p.y, up) + (ship || war ? 1.15 : 1), p.y - s * aft, colorOf(b.owner), .8)
      if (war && fitted(g, b.owner, 'mangano')) stand('catapulta', p.x + c * .55, p.y + s * .55, up + .24 * LIFT, p.face, 0, 0, 0, MAN * .78, 0, 1, 0, b.owner, b.id + 9)
      if (b.burn !== undefined) for (let i = 0; i < 3; i++) fire(p.x + c * (i - 1) * .7, y0(p.x, p.y, up) + .3, p.y + s * (i - 1) * .7, t, i, .9)
      // la scia si apre dietro la poppa
      if (b.path.length) for (let i = 0; i < 6; i++) { const k = (t * .5 + i / 6) % 1, side = i % 2 ? 1 : -1, a = -.9 - k * 1.3, o = side * (.2 + k * .5); mark(2, p.x + c * a - s * o, p.y + s * a + c * o, .1 + k * .2, .06 + k * .1, '#cfe0e2', .3 * (1 - k), .05, -.1 * LIFT) }
    }

    for (const p of g.s.pyres ?? []) if (p.until > g.s.time && shown(p.x, p.y, 3)) {
      const big = Math.min(1, (p.until - g.s.time) / 3)
      add('brulotto', p.x, p.y, { turn: 0, heading: p.x, lift: -.3 * LIFT * (1 - big) })
      for (let i = 0; i < 6; i++) fire(p.x + Math.cos(i * 2.1) * .5, y0(p.x, p.y) + .2, p.y + Math.sin(i * 2.1) * .5, t, i, 1.3 * big)
    }
    // la catena galleggia davanti al porto
    for (const b of g.s.buildings) if (b.chain && shown(b.x, b.y, 9)) for (const [x, y, w] of boom(g, b)) if (!(g.foes(viewer, b.owner) && unseen(x, y))) add('catena', x, y, { turn: w, lift: -.1 * LIFT + Math.sin(t * 1.1 + x) * .6 })

    // la fiera di stagione: il carrozzone, i banchi, il mercante e chi contratta
    g.s.players.forEach((me, p) => {
      const z = me.bazaar
      if (!z || !shown(z.spot[0], z.spot[1], 3) || unseen(...z.spot)) return
      const [x, y] = z.spot, cx = x + .5, cy = y + .5
      add('bazar', cx, cy)
      stand('popolo_uomo', cx - .42, cy + .02, 0, Math.PI / 2 + Math.sin(t * .4) * .3, 0, 0, 0, MAN * FOLK / 1.2, 0, 1, 0, -1, 41)
      stand('popolo_donna', cx + .46, cy + .04, 0, Math.PI / 2 + Math.sin(t * .5 + 2) * .3, 0, 0, 0, MAN * FOLK / 1.2, 0, 1, 0, -1, 57)
      if (dusk > .12) { fire(cx - .82, y0(cx, cy) + .5, cy - .3, t, x, .14) }
      flag(cx, y0(cx, cy) + 1.6, cy - .02, colorOf(p), .5)
    })
    for (const me of g.s.players) { const at = me.feast && g.s.buildings.find(b => b.id === me.feast!.at); if (!at || unseen(at.x, at.y)) continue; const spot = me.feast!.spot; if (!shown(at.x, at.y, 4) && !(spot && shown(...spot, 6))) continue; if (spot) stageplay(g, g.s.players.indexOf(me), t); if (me.feast!.v !== 'piazza') { garland(at, t); continue }
      // in piazza niente festoni: otto torce in cerchio
      const n = BUILDINGS[at.kind].size, mx = at.x + (n - 1) / 2, mz = at.y + (n - 1) / 2
      for (let i = 0; i < 8; i++) { const w = i / 8 * Math.PI * 2 + .4, x = mx + Math.cos(w) * (n / 2 + 1), z = mz + Math.sin(w) * (n / 2 + 1), Y = y0(x, z); ribbon([x, Y, z], [x, Y + .8, z], .02, '#3a2a1a'); fire(x, Y + .8, z, t, i, .28) } }
    // --- persone ---
    const ring = g.s.duel
    if (ring && !unseen(ring.x, ring.y)) { mark(2, ring.x, ring.y, 2.1, 2.1, '#8a6b3e', .35); mark(1, ring.x, ring.y, 2.4, 2.4, '#f0cd7a', .8, .05) }
    for (const u of g.s.units) {
      const spot = placeOf(g, u), deep = sunk(g, spot.x, spot.y), p = deep ? { ...spot, lift: spot.lift - deep * LIFT } : spot
      if (u.under || !shown(p.x, p.y) || (g.foes(viewer, u.owner) && (unseen(u.x, u.y) || g.hidden(u, viewer)))) continue
      const tr = state.tracks.get(u.id), d = UNITS[u.kind], pick = selected.has(u.id), r = d.machine ? .38 : d.mounted ? .27 : .17
      const [a, b, f] = posture(g, u, dt)
      // l'urto lo sposta un poco; chi colpisce ci mette il peso
      const swing = d.cooldown - u.cd, reach = !d.machine && u.cd > 0 && swing < .3 && d.range < 2 ? Math.sin(swing / .3 * Math.PI) * .07 : 0, face = tr?.face ?? 0
      stand(dress(g, u.kind, u.owner), p.x + (tr?.push[0] ?? 0) + Math.cos(face) * reach, p.y + (tr?.push[1] ?? 0) + Math.sin(face) * reach, p.lift, face, a, b, f, MAN, tr?.hurt && tr.react === 'urto' ? -Math.sin(Math.min(1, tr.hurt / .38) * Math.PI) * .14 : u.sneak ? .3 : 0, 1, 0, u.owner, u.id)
      // la freccia pronta, con la punta accesa
      if (g.s.rules?.tactics && tarred(g, u) && tr) fire(p.x + Math.cos(face) * (d.mounted ? .4 : .31), y0(p.x, p.y, p.lift) + (d.mounted ? .84 : .44), p.y + Math.sin(face) * (d.mounted ? .4 : .31), t, u.id * .37, .1)
      // la fascina in spalla, di traverso
      if (u.bundle) { const w = face + Math.PI / 2; add('fascina', p.x - Math.cos(face) * .1 + Math.cos(w) * .06, p.y - Math.sin(face) * .1 + Math.sin(w) * .06, { turn: w + .25, scale: .62, lift: p.lift + .5 * LIFT }) }
      // le frecce piantate addosso: due dita di asta e la penna
      for (let i = 0; i < (u.stuck ?? 0); i++) {
        const w = face + (hash(u.id, i, 51) - .5) * 2.2, h = y0(p.x, p.y, p.lift) + (.3 + hash(u.id, i, 52) * .26) * (d.mounted ? 1.5 : 1), up = .04 + hash(u.id, i, 53) * .1, a = [p.x + Math.cos(w) * .09, h, p.y + Math.sin(w) * .09], e = [p.x + Math.cos(w) * .29, h + up, p.y + Math.sin(w) * .29]
        ribbon(a, e, .008, '#8d7448')
        ribbon([a[0] + (e[0] - a[0]) * .78, a[1] + (e[1] - a[1]) * .78, a[2] + (e[2] - a[2]) * .78], e, .02, '#e6dfcc')
      }
      // la carica alza la terra
      if (u.drill?.v === 'carica' && tr?.walk) for (let i = 0; i < 3; i++) { const k = (t * 1.7 + i / 3 + hash(u.id, i)) % 1; ball(p.x - Math.cos(face) * (.2 + k * .8) + (hash(u.id, i, 54) - .5) * .3, y0(p.x, p.y) + .06 + k * .2, p.y - Math.sin(face) * (.2 + k * .8), .07 + k * .2, [.6, .52, .39], .34 * (1 - k)) }
      if (pick || lens.over === u.id) mark(1, p.x, p.y, pick ? r + .07 + Math.sin(t * 6) * .02 : r, pick ? r + .07 + Math.sin(t * 6) * .02 : r, pick ? '#ffe66d' : colorOf(u.owner), pick ? 1 : .75, pick ? .045 : .03, p.lift)
      if (pick && u.goal !== null) mark(1, u.goal % MAP, (u.goal / MAP) | 0, .16, .16, '#ffe66d', .45, .03)
      if (orders.prey?.id === u.id) { const k = wall() - orders.prey.at; if (k < 1.6) mark(1, p.x, p.y, r + .14 + Math.sin(k * 14) * .06, r + .14 + Math.sin(k * 14) * .06, TINT.attacco, 1.6 - k, .06, p.lift); else orders.prey = null }
      if (u.kind === 'signore') flag(p.x - .14, y0(p.x, p.y, p.lift) + 1.15, p.y - .14, colorOf(u.owner), 1.05)
    }
    for (const id of poses.keys()) if (!state.tracks.has(id)) poses.delete(id)
    // dove si va: due cerchi che si chiudono, poi una bandiera finché qualcuno è in cammino
    if (!lens.clean) for (const s of standing(g)) if (shown(s.x, s.y)) {
      const k = wall() - s.at, wallTop = g.wallAt(idx(s.x, s.y), viewer) ? WALL_TOP : 0
      for (const lag of [0, .22]) { const v = (k - lag) / .75; if (v > 0 && v < 1) { const r = .2 + (1 - v) ** 2 * 1.1; mark(1, s.x, s.y, r, r, TINT[s.call], Math.min(1, v * 4) * (1 - v ** 4), .05, wallTop) } }
      if (s.call !== 'no') { const up = Math.min(1, k / .18), Y = y0(s.x, s.y, wallTop); flag(s.x, Y + .95 * up, s.y, TINT[s.call], .95 * up); mark(1, s.x, s.y, .2, .2, TINT[s.call], .8, .04, wallTop) }
    }
    const people = effects.citizens ? carriers(g).map(r => walkerOn(r, t)) : []
    people.push(...folkWalkers(g, t))
    // i monaci con la carretta, e chi c'è sopra
    for (const k of monksOf(g, t)) if (shown(k.x, k.y) && !unseen(k.x, k.y)) {
      const cx = Math.cos(k.face), cz = Math.sin(k.face), v = k.step === undefined ? -1 : k.step % 1 * 16
      stand('medico', k.x, k.y, footing(g, k.x, k.y), k.face, v < 0 ? 0 : 1 + Math.floor(v), v < 0 ? 0 : 1 + (Math.floor(v) + 1) % 16, v < 0 ? 0 : v % 1, MAN, 0, 1, 0, k.owner, k.luck * 97)
      if (!k.cart) continue
      const bx = k.x + cx * .52, bz = k.y + cz * .52
      add('carretta', bx, bz, { turn: k.face + Math.PI, lift: footing(g, k.x, k.y) })
      if (k.man) { const d = 25, m = k.man; stand(dress(g, m.kind, m.owner), bx - cx * .02, bz - cz * .02, .19 * LIFT, k.face, d + 2, d + 2, 0, MAN * .86, 0, 1, 0, m.owner, m.id) }
    }
    // i cani da guardia: di corsa, seduti ad ascoltare, o sull'osso
    const prowling = g.s.units.some(u => u.sneak && selected.has(u.id))
    for (const k of houndsOf(g, t)) if (shown(k.x, k.y) && !unseen(k.x, k.y)) {
      add(k.eats ? 'canem' : k.step === undefined && !k.bark ? 'canes' : 'cane', k.x, k.y, { turn: k.step === undefined ? k.bark ? Math.sin(t * 9) * .02 : t : k.step * (k.run ? 1.7 : 1), heading: k.face, scale: 1.12 + k.luck * .16, lift: footing(g, k.x, k.y) })
      if (prowling && k.hears && g.hostile(viewer, k.owner)) { mark(1, k.x, k.y, DOG.hear, DOG.hear, '#f0b23a', .5, .05); mark(2, k.x, k.y, DOG.hear, DOG.hear, '#f0b23a', .03) }
    }
    // gli animali del bosco: al passo, al pascolo, in fuga, o a terra dopo il colpo
    for (const k of beasts(g, t)) if (shown(k.x, k.y) && !unseen(k.x, k.y)) {
      const d = KINDS[k.kind]
      add(k.down ? k.model + 't' : k.step === undefined ? d.still ?? k.model + 'p' : k.model, k.x, k.y, { turn: k.down ? k.face : k.step ?? t * .4 + k.luck * 9, heading: k.down ? undefined : k.face, scale: .94 + k.luck * .14, lift: footing(g, k.x, k.y) })
    }
    // la preda in spalla ai cacciatori, e l'arco
    for (const p of g.s.folk ?? []) if (p.hunter && p.back === undefined && p.mode !== 'riparo') {
      const s = spotOf(g, p), w = p.dir * Math.PI / 4, cx = Math.cos(w), cz = Math.sin(w)
      if (!shown(s.x, s.y) || unseen(s.x, s.y)) continue
      const Y = y0(s.x, s.y, footing(g, s.x, s.y))
      if (p.game) add(p.game === 'cinghiale' ? 'cinghialet' : p.game + 't', s.x - cx * .06, s.y - cz * .06, { turn: w + Math.PI / 2, scale: .52, lift: footing(g, s.x, s.y) + .44 * LIFT })
      const bow = (k: number) => { const a = (k - .5) * 1.7; return [s.x - cx * (.05 + .1 * Math.cos(a)) + cz * .09, Y + .34 + Math.sin(a) * .22, s.y - cz * (.05 + .1 * Math.cos(a)) - cx * .09] }
      for (let k = 0; k < 6; k++) ribbon(bow(k / 6), bow((k + 1) / 6), .011, '#6b4a2a')
      ribbon(bow(0), bow(1), .004, '#d8cdb0')
    }
    // le aquile volteggiano sulle cime, di giorno e col bel tempo
    if (dusk < .5 && rain < .4 && effects.ambience) massif(g.terrain).peaks.forEach((p, i) => {
      if (!shown(p.x, p.y, 5)) return
      const s = hash(p.x, p.y, 81), a = (t * (.13 + s * .05) + s * 6.28) * (i % 2 ? 1 : -1), r = 5 + s * 4 + Math.sin(t * .11 + s * 9) * 1.4, x = p.x + Math.cos(a) * r, z = p.y + Math.sin(a) * r
      if (!model('aquila')) return
      put(into(solid, 'aquila'), x, p.h / LIFT + 2.6 + s * 2 + Math.sin(t * .23 + s * 5) * .7, z, t + s * 9, 1.5, 0, 0, 2 + (((a + (i % 2 ? 1.57 : -1.57)) % 6.28318) + 6.28318) % 6.28318)
    })
    // a terra, in attesa: un cerchio, e la croce fra le scritte
    for (const w of g.s.wounded ?? []) if (w.bed === undefined && !w.on && !g.foes(viewer, w.owner) && shown(w.x, w.y)) {
      mark(1, w.x, w.y, .42, .42, '#c8372b', .6, .05)
    }
    const parade = new Set(g.s.players.flatMap((o, i) => o.feast?.v === 'processione' ? [i] : []))
    for (const p of people) {
      if (!shown(p.gx, p.gy) || unseen(p.gx, p.gy)) continue
      const v = p.step === undefined ? -1 : p.step % 1 * 16, show = v < 0 && p.owner !== undefined ? g.s.players[p.owner]?.feast : undefined, watch = show?.spot && Math.hypot(show.spot[0] + .5 - p.gx, show.spot[1] + .5 - p.gy) < 4.5 ? show.spot : null, name = p.name.split('_').slice(0, 2).join('_')
      if (parade.has(p.owner ?? -1)) { const cx = p.gx + Math.cos(p.face) * .13, cz = p.gy + Math.sin(p.face) * .13, Y = y0(cx, cz) + .42; ribbon([cx, Y - .12, cz], [cx, Y, cz], .011, '#f0e6cc'); ball(cx, Y + .03, cz, .03 + Math.sin(t * 11 + p.luck * 9) * .004, [1, .7, .28], -.9) }
      // chi è alla festa guarda il palco; se è allegra, saltella
      const face = watch ? Math.atan2(watch[1] + .5 - p.gy, watch[0] + .5 - p.gx) : p.face, hop = watch && show!.v !== 'processione' && (show!.v !== 'piazza' || show!.until - g.s.time < 4.7) ? Math.max(0, Math.sin(t * (5 + p.luck * 3) + p.luck * 20)) * 2.6 : 0
      stand(name, p.gx, p.gy, hop + footing(g, p.gx, p.gy), face, v < 0 ? 0 : 1 + Math.floor(v), v < 0 ? 0 : 1 + (Math.floor(v) + 1) % 16, v < 0 ? 0 : v % 1, MAN * FOLK / 1.2 * (.94 + .1 * p.luck), p.digs ? .3 + Math.sin(t * 3 + p.luck * 20) * .22 : 0, 1, 0, -1, p.luck * 97)
      if (p.pail) {
        // il secchio in mano; quando arriva alle fiamme lo svuota in avanti
        const cx = Math.cos(face), cz = Math.sin(face), Y = y0(p.gx, p.gy), k = p.toss === undefined ? 0 : Math.min(1, p.toss / .8), up = k ? Math.sin(Math.min(1, k * 2.2) * Math.PI) : 0
        const hx = p.gx + cx * (.1 + up * .2) - cz * .13, hz = p.gy + cz * (.1 + up * .2) + cx * .13, hy = Y + .13 + up * .22
        const lip = [hx + cx * up * .07, hy + .085, hz + cz * up * .07]
        ribbon([hx, hy, hz], [(hx + lip[0]) / 2, hy + .045, (hz + lip[2]) / 2], .026, '#3d2a18'); ribbon([(hx + lip[0]) / 2, hy + .043, (hz + lip[2]) / 2], lip, .031, '#46301b'); ribbon([hx, hy + .036, hz], [hx, hy + .046, hz], .031, '#26262a')
        ribbon([lip[0] - cz * .03, lip[1], lip[2] + cx * .03], [lip[0], lip[1] + .09, lip[2]], .004, '#2a2a2c'); ribbon([lip[0] + cz * .03, lip[1], lip[2] - cx * .03], [lip[0], lip[1] + .09, lip[2]], .004, '#2a2a2c')
        if (p.pail === 'pieno') ribbon([lip[0], lip[1] - .004, lip[2]], [lip[0], lip[1] + .006, lip[2]], .028, '#5f7d86')
        if (k) for (let i = 0; i < 22; i++) { const far = k * (.7 + hash(i, 3) * .7), side = (hash(i, 5) - .5) * .5 * k; ball(hx + cx * far - cz * side, hy + .1 + far * (.9 + hash(i, 7) * .5) - far * far * .75, hz + cz * far + cx * side, .008 + hash(i, 9) * .014, [.42, .52, .56], .7 * (1 - k * .8), 0) }
      }
      if (p.digs) {
        // affonda la pala, solleva, e la terra vola di lato
        const w = Math.sin(t * 3 + p.luck * 20), up = Math.max(0, -w), cx = Math.cos(face), cz = Math.sin(face), Y = y0(p.gx, p.gy), tip = [p.gx + cx * .46, Y - .04 + up * .34, p.gy + cz * .46]
        ribbon([p.gx + cx * .12, Y + .44 + up * .1, p.gy + cz * .12], tip, .024, '#7d6038'); ribbon(tip, [tip[0] + cx * .1, tip[1] - .05, tip[2] + cz * .1], .036, '#6a6d6e')
        if (up > .5) { const f = (up - .5) * 2; ball(tip[0] - cz * f * .3, tip[1] + .06 + f * .12, tip[2] + cx * f * .3, .035, [.2, .14, .09], 1) }
      }
    }
    for (const k of state.corpses) if (!unseen(k.x, k.y) && shown(k.x, k.y)) {
      const folk = k.kind.startsWith('popolo'), horse = UNITS[k.kind as keyof typeof UNITS]?.mounted, base = folk ? 17 : 25 + (horse ? 0 : k.way * 3), f = Math.min(1, k.age / .5) ** 1.6 * 3
      const i = Math.min(2, Math.floor(f))
      stand(dress(g, k.kind, k.owner ?? -1), k.x, k.y, 0, k.face, folk ? 0 : i ? base + i - 1 : 0, folk ? base : base + i, folk ? Math.min(1, f / 3) : Math.min(1, f - i), MAN, 0, Math.min(1, (state.rest - k.age) / 3), 0, k.owner ?? -1)
    }

    // --- effetti ---
    // sangue: per terra una macchia irregolare che si scurisce asciugando, in aria gocce filate lungo il volo
    for (const s of state.stains) if (!unseen(s.x, s.y) && shown(s.x, s.y)) {
      const r = stainSize(s), dry = Math.min(1, s.age / 25), light = 1 - .6 * shadeNow
      put(marks, s.x, s.y, r, r, (.17 - .09 * dry) * light, (.016 + .02 * dry) * light, (.012 + .012 * dry) * light, Math.min(1, (s.life - s.age) / 8) * (.94 - .2 * dry), 4, s.seed, 0, 1 - dry)
    }
    for (const p of state.particles) if (p.wet || p.hot) {
      const k = p.hot ? .03 : .035, y = (z: number) => y0(p.x, p.y, Math.max(1, z))
      ribbon([p.x - p.vx * k, y(p.z - p.vz * k), p.y - p.vy * k], [p.x, y(p.z), p.y], p.hot ? .006 : p.size, p.color, p.hot ? -(1 - p.age / p.life) : .9)
    } else if (p.color === DUST) ball(p.x, y0(p.x, p.y, p.z + 4), p.y, (.12 + .3 * p.age / p.life) * p.size / 3, rgb(p.color), .3 * (1 - p.age / p.life), 0)      // polvere: sbuffi che si allargano
    else ball(p.x, y0(p.x, p.y, p.z), p.y, p.size / 45, rgb(p.color), 1 - p.age / p.life, 1)
    for (const u of g.s.units) {
      const o = u.dig && u.goal === null && g.s.buildings.find(b => b.id === u.dig!.to)
      if (!o || (g.foes(viewer, u.owner) && (unseen(u.x, u.y) || !g.s.units.some(k => !g.foes(viewer, k.owner) && Math.hypot(k.x - u.x, k.y - u.y) < 5)) && !(u.dig!.heard && !g.foes(viewer, o.owner)))) continue
      if (u.dig!.fight) for (let i = 0; i < 4; i++) { const k = (t * .9 + i / 4) % 1; ball((u.x + o.x) / 2 + (hash(i, u.id, 91) - .5) * .8, y0(u.x, u.y) + .1 + k * .5, (u.y + o.y) / 2 + (hash(u.id, i, 92) - .5) * .8, .12 + k * .22, [.45, .38, .29], .5 * (1 - k)) }
      for (let i = 0; i < 8 * u.dig!.t / MINE.time; i++) mark(2, u.x + (o.x - u.x) * i / 8, u.y + (o.y - u.y) * i / 8, .3, .3, '#4b3825', .9)
    }
    for (const s of g.shots) {
      if (unseen(s.x1, s.y1) && unseen(s.x2, s.y2)) continue
      const f = Math.min(1, 1 - (s.t - ahead()) / s.max), stone = SHOTS_HIGH.includes(s.kind) || s.kind === 'fromboliere'
      const k0 = g.occ.get(idx(Math.round(s.x1), Math.round(s.y1)))?.kind, up = k0 === 'muro' ? WALL_TOP : k0 === 'torre' ? TOWER_TOP : k0 === 'porto' ? MOLE_TOP : 0
      const arc = s.kind === 'balista' || s.kind === 'balestriere' ? .15 : s.max > SHOT_TIME ? 2.6 : .7, A = y0(s.x1, s.y1, up + 28), B = y0(s.x2, s.y2, 16)
      const point = (k: number) => [s.x1 + (s.x2 - s.x1) * k, A + (B - A) * k + Math.sin(k * Math.PI) * arc, s.y1 + (s.y2 - s.y1) * k]
      const [x, y, z] = point(f)
      if (stone) ball(x, y, z, s.kind === 'fromboliere' ? .045 : s.kind === 'trabucco' ? .15 : .11, [.34, .32, .28], 1, 1)
      else ribbon(point(Math.max(0, f - .05)), [x, y, z], s.kind === 'balista' ? .028 : .016, '#d8cba6')
      if (s.hot) {
        // la stoppa accesa, e il filo di fumo che lascia
        fire(x, y - .05, z, t, s.x1 * 7 + s.y1, .2)
        for (let i = 1; i < 4; i++) { const [a, b, c] = point(Math.max(0, f - i * .07)); ball(a, b + i * .02, c, .02 + i * .012, [.3, .27, .24], .34 - i * .08, 0) }
      }
    }

    // --- campi allagati ---
    for (const f of g.s.floods ?? []) {
      const set = new Set(f.tiles), d = waterAt(f, g.s.time), mud = Math.min(1, Math.max(0, (f.at + DRENCH.time + DRENCH.mud - g.s.time) / DRENCH.mud * 1.6), (g.s.time - f.at) / 3)
      for (const i of f.tiles) {
        const x = i % MAP, y = (i / MAP) | 0
        if (!shown(x, y, 2) || (g.foes(viewer, f.owner) && unknown(x, y))) continue
        const edges = [[-1, 0], [0, -1], [1, 0], [0, 1]].reduce((m, [dx, dy], k) => m | (set.has(idx(x + dx, y + dy)) ? 0 : 1 << k), 0)
        mark(2, x + (hash(x, y, 71) - .5) * .3, y + (hash(x, y, 72) - .5) * .3, .85, .85, '#2c2014', .55 * mud)
        if (d > 0) put(waters, x, y, y0(x, y) + .015 + .085 * d, 1, 2 + d, edges, 0, 0)
      }
    }

    // --- segni ---
    if (focus) { const n = BUILDINGS[focus.kind].size; mark(0, focus.x + (n - 1) / 2, focus.y + (n - 1) / 2, n / 2, n / 2, '#ffe66d', .35) }
    for (const i of g.s.players[viewer]?.plan ?? []) { const n = BUILDINGS[i.kind].size; if (shown(i.x, i.y)) mark(0, i.x + (n - 1) / 2, i.y + (n - 1) / 2, n / 2 - .06, n / 2 - .06, '#cfe4ff', .3) }
    // chi striscia vede fin dove lo sentono
    if (g.s.units.some(u => u.sneak && selected.has(u.id))) for (const u of g.s.units) if (u.owner >= 0 && u.kind !== 'carovana' && g.hostile(viewer, u.owner) && !unseen(u.x, u.y) && !g.hidden(u, viewer) && shown(u.x, u.y, 9)) { const r = ear(g, u); mark(1, u.x, u.y, r, r, '#e8572c', .5, .05); mark(2, u.x, u.y, r, r, '#e8572c', .03) }
    // un filo chiaro attorno alle colline, per chi da lassù tira più lontano
    if (selected.size && real && g.relief && g.s.units.some(u => selected.has(u.id) && !UNITS[u.kind].machine && (UNITS[u.kind].range > 2 || g.s.training)))
      for (const ring of crests()) if (shown(ring[0][0], ring[0][1], 10)) for (let i = 1; i < ring.length; i++) {
        const [ax, az] = ring[i - 1], [bx, bz] = ring[i]
        ribbon([ax, y0(ax, az, 2), az], [bx, y0(bx, bz, 2), bz], .022, '#f3e3b0', .42)
      }
    const spread = ghosts.length === 1 ? ghosts[0] : focus && !g.foes(viewer, focus.owner) ? focus : null
    if (spread && SCOPE[spread.kind]) { const n = BUILDINGS[spread.kind].size, r = SCOPE[spread.kind]!.r; for (let i = 0; i < 96; i += 1) {
      if (i % 4 === 3) continue
      const p = (k: number): [number, number] => [spread.x + (n - 1) / 2 + r * Math.cos(k * Math.PI / 48), spread.y + (n - 1) / 2 + r * Math.sin(k * Math.PI / 48)], [ax, az] = p(i), [bx, bz] = p(i + 1)
      if (shown(ax, az, 3)) ribbon([ax, y0(ax, az) + .12, az], [bx, y0(bx, bz) + .12, bz], .05, '#ffe9b0', .8)
    } }
    if (ghosts.length === 1 && !onGrid(ghosts[0].kind)) { const n = BUILDINGS[ghosts[0].kind].size; mark(3, ghosts[0].x + (n - 1) / 2, ghosts[0].y + (n - 1) / 2, n / 2 + 1.5, n / 2 + 1.5, '#fff0c8', .5) }
    const hazy: [string, number, number, boolean][] = []
    for (const o of ghosts) {
      const n = BUILDINGS[o.kind].size
      mark(0, o.x + (n - 1) / 2, o.y + (n - 1) / 2, n / 2, n / 2, o.ok ? '#8fe36a' : '#e8572c', .5)
      if (o.kind === 'fossato' && o.ok) mark(0, o.x, o.y, .36, .36, '#3b8fc4', .55)
      if (o.end) mark(1, o.x, o.y, .5, .5, '#ffe66d', 1, .06)
      const joined = (dx: number, dy: number, bit: number) => ghosts.some(k => k.x === o.x + dx && k.y === o.y + dy) || wallish(o.x + dx, o.y + dy) ? bit : 0
      if (o.kind !== 'campo') hazy.push([o.kind === 'muro' || o.kind === 'palizzata' ? `${o.kind}${joined(-1, 0, 1) | joined(0, -1, 2) | joined(1, 0, 4) | joined(0, 1, 8)}` : o.kind === 'porta' ? 'porta0' : o.kind === 'scala' ? stairName(g.stairWay(o.x, o.y, viewer)) : o.kind === 'ponte' ? 'ponte5' : o.kind, o.x, o.y, o.ok])
    }

    if (rain > .02) falling(air, !!g.s.desert, reach)
    lanterns(g, dusk, t)
    const v = veilBits()
    if (v.version !== veilVersion) { veilVersion = v.version; gl.bindTexture(gl.TEXTURE_2D, veil); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, v.side, v.side, 0, gl.RGBA, gl.UNSIGNED_BYTE, v.bits) }
    clock.begin()
    paint(g, t, W, H, reach, air, dusk, hazy)
    clock.end()
    notes(g, w, h, dpr, selected, t, viewer, people, focus, shown)
  }

  // --- luce ---
  function paint(g: Game, t: number, W: number, H: number, reach: number, air: Air, dusk: number, hazy: [string, number, number, boolean][]) {
    const c = gl, rain = air.rain, bright = (1 - dusk) * (1 - rain * (.45 - .2 * air.snow))
    const toSun = [-.45, 1, -.62 * -1].map((v, _, a) => v / Math.hypot(a[0], a[1], a[2]))
    const sun = [2.5 * bright + .34 * dusk, 2.2 * bright + .42 * dusk, 1.78 * bright + .72 * dusk], sky = [.42 * bright + .07, .5 * bright + .1, .64 * bright + .2], earth = [.3 * bright + .03, .26 * bright + .035, .2 * bright + .06]
    const haze = g.s.desert ? [.78 * bright + .05, .68 * bright + .06, .52 * bright + .1] : [.6 * bright + .05, .67 * bright + .07, .74 * bright + .13]
    const { R } = shade, r = [toSun[2], 0, -toSun[0]].map((v, _, a) => v / Math.hypot(a[0], a[2])), f = toSun.map(v => -v)
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    const base = [shade.x, shade.y, shade.z].map((v, i) => v - f[i] * 60)
    const light = multiply(new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -2 / 120, 0, 0, 0, -1, 1]) as M4, lookFrom(base, r, u, f))
    const iW = own ? Math.max(1, Math.round(W * lens.detail)) : W, iH = own ? Math.max(1, Math.round(H * lens.detail)) : H

    // tutto ciò che cambia parte in un solo invio
    const ghostAt: [Model, number][] = []
    for (const [name, x, z, ok] of hazy) { const m = model(name); if (m) { ghostAt.push([m, ok ? 1 : 0]); put(ghostly, x, y0(x, z), z, 0, 1, 0, 0, .62) } }
    put(waters, at.fx, at.fz, -.12, reach * 3.4, g.s.sky === 'inverno' ? -1 - frostOf(g, t) : -1, 0, 0, 0)
    let total = 0
    const all: Batch[] = [chunks, dunes, waters, marks, puffs, ghostly]
    for (const map of [solid, plants, copse, cast, troops]) for (const b of map.values()) if (b.n) all.push(b)
    for (const b of all) { b.at = total * 4; total += b.n }
    if (total > packed.length) packed = new Float32Array(Math.ceil(total * 1.4))
    for (const b of all) packed.set(b.data.subarray(0, b.n), b.at / 4)
    c.bindBuffer(c.ARRAY_BUFFER, stream); c.bufferData(c.ARRAY_BUFFER, packed.subarray(0, total), c.STREAM_DRAW)
    const from = (vao: WebGLVertexArrayObject, sets: number, start: number) => {
      c.bindVertexArray(vao); c.bindBuffer(c.ARRAY_BUFFER, stream)
      for (let i = 0; i < sets; i++) c.vertexAttribPointer(5 + i, 4, c.FLOAT, false, sets * 16, start + i * 16)
    }

    c.enable(c.DEPTH_TEST); c.disable(c.BLEND); c.depthMask(true)
    drawn.tris = drawn.calls = drawn.figures = drawn.models = 0
    const unit = (i: number, kind: number, tex: WebGLTexture) => { c.activeTexture(c.TEXTURE0 + i); c.bindTexture(kind, tex) }
    unit(0, c.TEXTURE_2D_ARRAY, sheets); unit(2, c.TEXTURE_2D, veil); unit(3, c.TEXTURE_2D, lamps); unit(4, c.TEXTURE_2D, heights); unit(5, c.TEXTURE_2D, kinds); unit(12, c.TEXTURE_2D, cover); unit(14, c.TEXTURE_2D, worn); unit(13, c.TEXTURE_2D, grain)
    const cut = lens.lowered ? .55 : 99, walls = (name: string) => /^(muro|porta|torre|palizzata)/.test(name)
    const solids = (p: Program, shade: boolean, of = solid, /** Solo gli organi mobili. */ part = false) => {
      const less = far || of === copse
      for (const [name, b] of of) {
        const m = models.get(name)
        if (!m || !b.n) continue
        const gear = gears.get(name)
        if (part && !gear) continue
        c.uniform1f(p.u.scale, m.scale); c.uniform1f(p.u.cut, walls(name) ? cut : 99); c.uniform1i(p.u.moves, gear?.n ?? 0)
        if (gear) { c.uniform4fv(p.u['pivot[0]'], gear.pivot); c.uniform4fv(p.u['hinge[0]'], gear.hinge); c.uniform4fv(p.u['pace[0]'], gear.pace) }
        if (!shade) c.uniform1f(p.u.wear, /^(pino|quercia|palma|cesp|canna|cane|cerv|cinghi|lup|aquila|fiori|tronco|sass|rocc?ia|masso|cava|erba)/.test(name) ? 0 : name.startsWith('casa') ? 1 : .5)
        from(m.vao, 2, b.at)
        const few = less || (shade && TREE.test(name))      // l'ombra di un albero viene bene anche dalle fette
        c.drawElementsInstanced(c.TRIANGLES, few ? m.low : m.count, m.type, few ? m.lowAt : 0, b.n / 8)
        drawn.calls++; if (!shade) { drawn.tris += (few ? m.low / 3 : m.tris) * b.n / 8; drawn.models += b.n / 8 }
      }
    }
    const crowd = (p: Program, shade: boolean) => {
      for (const [name, b] of troops) {
        const m = men.get(name)
        if (!m || !b.n) continue
        unit(6, c.TEXTURE_2D, m.data); if (!shade) { unit(7, c.TEXTURE_2D, m.skin); unit(15, c.TEXTURE_2D, m.ridge) }
        c.uniform1f(p.u.scale, m.scale); c.uniform1i(p.u.points, m.points)
        c.uniform1f(p.u.tall, ENGINES.has(name) ? 0 : MOUNTS.has(name) ? 1.2 : name === 'bruto' || name === 'berserker' ? .77 : .71)
        c.uniform1f(p.u.robe, name.startsWith('popolo_donna') ? 1 : 0)
        from(m.vao, 3, b.at)
        // tre maglie: intera da vicino, mezza alla distanza solita, minima da lontano e per le ombre
        const few = shade || at.px < 34, mid = !few && !m.light && !close(), n = few ? m.low : mid ? m.half : m.count
        c.drawElementsInstanced(c.TRIANGLES, n, m.type, few ? m.lowAt : mid ? m.halfAt : 0, b.n / 12)
        drawn.calls++; if (!shade) { drawn.tris += n / 3 * b.n / 12; drawn.figures += b.n / 12 }
      }
    }
    // ombre: quelle ferme solo quando serve, poi sopra chi si muove
    let p = P.modelShadow
    c.enable(c.POLYGON_OFFSET_FILL); c.polygonOffset(1.6, 3); c.viewport(0, 0, SHADOW, SHADOW)
    if (shade.fresh) {
      c.bindFramebuffer(c.FRAMEBUFFER, still); c.clear(c.DEPTH_BUFFER_BIT)
      c.useProgram(p.p); c.uniformMatrix4fv(p.u.sun, false, light); c.uniform1i(p.u.sheets, 0); c.uniform1f(p.u.time, t); c.uniform3fv(p.u.watch, toSun); c.uniform3fv(p.u.eye, toSun); c.uniform2f(p.u.lite, 2, 1e6)
      c.uniform1i(p.u.only, 1); solids(p, true, cast)
      if (dunes.n) { p = P.groundShadow; c.useProgram(p.p); c.uniformMatrix4fv(p.u.sun, false, light); c.uniform1i(p.u.heights, 4); from(land.vao, 1, dunes.at); c.drawElementsInstanced(c.TRIANGLES, land.count, c.UNSIGNED_SHORT, 0, dunes.n / 4) }
    }
    // sui telefoni, o in affanno, le ombre di chi si muove si rifanno un fotogramma sì e uno no
    if (shade.fresh || (fine && !lens.spare) || ++turn & 1) {
      c.bindFramebuffer(c.READ_FRAMEBUFFER, still); c.bindFramebuffer(c.DRAW_FRAMEBUFFER, dim)
      c.blitFramebuffer(0, 0, SHADOW, SHADOW, 0, 0, SHADOW, SHADOW, c.DEPTH_BUFFER_BIT, c.NEAREST)
      c.bindFramebuffer(c.FRAMEBUFFER, dim)
      p = P.figureShadow
      c.useProgram(p.p); c.uniformMatrix4fv(p.u.sun, false, light); c.uniform1i(p.u.poses, 6)
      crowd(p, true)
      if (gears.size) {
        p = P.modelShadow
        c.useProgram(p.p); c.uniformMatrix4fv(p.u.sun, false, light); c.uniform1i(p.u.sheets, 0); c.uniform1f(p.u.time, t); c.uniform3fv(p.u.watch, toSun); c.uniform3fv(p.u.eye, toSun); c.uniform2f(p.u.lite, 2, 1e6)
        c.uniform1i(p.u.only, 2); solids(p, true, solid, true)
      }
    }
    c.disable(c.POLYGON_OFFSET_FILL)

    const rich = !!post && post.begin(iW, iH, samples), blend = rich
    if (!rich) c.bindFramebuffer(c.FRAMEBUFFER, null)
    c.viewport(0, 0, rich ? iW : W, rich ? iH : H)
    c.clearColor(haze[0], haze[1], haze[2], 1); c.clear(c.COLOR_BUFFER_BIT | c.DEPTH_BUFFER_BIT)
    unit(1, c.TEXTURE_2D, depth)
    const use = (q: Program) => {
      c.useProgram(q.p)
      const { u: n } = q
      c.uniformMatrix4fv(n.vp, false, vp); c.uniformMatrix4fv(n.sun, false, light)
      c.uniform3f(n.eye, at.x, at.y, at.z); c.uniform3fv(n.toSun, toSun); c.uniform3fv(n.sunColour, sun); c.uniform3fv(n.skyColour, sky); c.uniform3fv(n.earthColour, earth); c.uniform3fv(n.haze, haze)
      c.uniform2f(n.far, at.dist + reach * .75, at.dist + reach * 1.5); c.uniform1f(n.side, size); c.uniform1f(n.time, t)
      c.uniform1i(n.sheets, 0); c.uniform1i(n.shadows, 1); c.uniform1i(n.veil, 2); c.uniform1i(n.lamps, 3); c.uniform1i(n.heights, 4); c.uniform1i(n.kinds, 5); c.uniform1i(n.poses, 6); c.uniform1i(n.skin, 7); c.uniform1i(n.cover, 12); c.uniform1i(n.grain, 13); c.uniform1i(n.worn, 14)
      return q
    }
    const snow = air.cover < .004 ? 0 : air.cover, year = foliage(g.s)
    if (eye.pitch < .42) {   // più in alto il cielo non si vede
      const way = axes(), q = use(P.sky)
      c.uniform3fv(q.u.aheadWay, way.ahead); c.uniform3fv(q.u.rightWay, way.right); c.uniform3fv(q.u.upWay, way.up); c.uniform3f(q.u.dusk, dusk, rain, g.s.desert ? 1 : 0)
      c.disable(c.DEPTH_TEST); c.depthMask(false); c.bindVertexArray(bare); c.drawArrays(c.TRIANGLES, 0, 3); c.enable(c.DEPTH_TEST); c.depthMask(true)
    }
    p = use(P.figure); c.uniform3fv(p.u['dyes[0]'], dyes); c.uniform1i(p.u.ridge, 15); crowd(p, false)
    const dress = (q: Program) => {
      use(q); c.uniform1f(q.u.snow, snow * .8); c.uniform3fv(q.u.year, year); c.uniform4f(q.u.paint, 0, 0, 0, 0)
      c.uniform3f(q.u.watch, (at.x - at.fx) / at.dist, (at.y - at.fy) / at.dist, (at.z - at.fz) / at.dist)
      c.uniform2f(q.u.lite, fine ? .5 : eye.pitch > 1 ? .5 : 2, at.px * at.dist / 640); c.uniform1f(q.u.mossy, g.s.desert ? 0 : 1); c.uniform1f(q.u.soft, blend ? .06 : .5)
      return q
    }
    // chiome e muri si coprono a vicenda molte volte: prima solo la profondità, poi la luce su quel che resta in vista
    p = dress(P.leafDepth)
    if (blend) c.enable(c.SAMPLE_ALPHA_TO_COVERAGE)
    c.colorMask(false, false, false, false); solids(p, false); solids(p, false, plants); solids(p, false, copse); c.colorMask(true, true, true, true); c.disable(c.SAMPLE_ALPHA_TO_COVERAGE)
    c.depthFunc(c.EQUAL); c.depthMask(false)
    p = dress(P.leaf); solids(p, false); solids(p, false, plants); solids(p, false, copse)
    c.depthFunc(c.LESS); c.depthMask(true)
    p = use(P.ground); c.uniform1iv(p.u['soil[0]'], soil); c.uniform1f(p.u.desert, g.s.desert ? 1 : 0); c.uniform1f(p.u.snow, snow); c.uniform1f(p.u.wet, air.wet); c.uniform3fv(p.u.year, year)
    from(land.vao, 1, chunks.at); c.drawElementsInstanced(c.TRIANGLES, land.count, c.UNSIGNED_SHORT, 0, chunks.n / 4)
    drawn.tris += land.count / 3 * chunks.n / 4
    // erba vera solo da vicino e a qualità alta: da lontano basta la lastra del prato
    if (fine && !lens.spare && !g.s.desert && at.px > 30) {
      const step = .24, wide = Math.min(108, Math.ceil(reach * 2.2 / step))
      p = use(P.grass); c.uniform1iv(p.u['soil[0]'], soil); c.uniform3fv(p.u.year, year); c.uniform1f(p.u.snow, snow); c.uniform3f(p.u.field, at.fx, at.fz, step); c.uniform1i(p.u.wide, wide); c.uniform1f(p.u.reachOut, wide * step / 2)
      c.bindVertexArray(tuft); c.drawArraysInstanced(c.TRIANGLES, 0, 27, wide * wide); drawn.tris += 9 * wide * wide; drawn.calls++
    }
    c.enable(c.BLEND); c.blendFunc(c.SRC_ALPHA, c.ONE_MINUS_SRC_ALPHA)
    // laghi: un solo velo d'acqua sotto il livello del prato; i fossati hanno ciascuno il suo
    use(P.water); from(sheet.vao, 2, waters.at); c.drawElementsInstanced(c.TRIANGLES, sheet.count, c.UNSIGNED_SHORT, 0, waters.n / 8)
    c.depthMask(false)
    if (marks.n) { use(P.mark); from(patch.vao, 3, marks.at); c.drawElementsInstanced(c.TRIANGLES, patch.count, c.UNSIGNED_SHORT, 0, marks.n / 12) }
    c.depthMask(true)
    // le sagome da posare
    if (ghostAt.length) {
      p = dress(P.model); c.uniform1f(p.u.snow, 0); c.uniform1f(p.u.cut, 99)
      c.uniform1i(p.u.moves, 0)
      ghostAt.forEach(([m, ok], i) => {
        c.uniform4f(p.u.paint, ok ? .5 : .85, ok ? .8 : .22, ok ? .35 : .1, .3); c.uniform1f(p.u.scale, m.scale)
        from(m.vao, 2, ghostly.at + i * 32); c.drawElementsInstanced(c.TRIANGLES, m.count, m.type, 0, 1)
      })
    }
    if (puffs.n) {
      c.depthMask(false); c.blendFunc(c.ONE, c.ONE_MINUS_SRC_ALPHA)
      p = use(P.puff)
      const s = Math.sin(eye.yaw), k = Math.cos(eye.yaw), cp = Math.cos(eye.pitch), sp = Math.sin(eye.pitch)
      c.uniform3f(p.u.rightWay, k, 0, -s); c.uniform3f(p.u.upWay, -s * sp, cp, -k * sp)
      from(puff.vao, 3, puffs.at); c.drawElementsInstanced(c.TRIANGLES, puff.count, c.UNSIGNED_SHORT, 0, puffs.n / 12)
      c.depthMask(true)
    }
    c.bindVertexArray(null)
    if (rich) post!.end(dusk, [at.dist + reach * .75, at.dist + reach * 1.5], fine && !lens.spare, W, H)
  }

  // --- scritte e barre, sopra a tutto ---
  function notes(g: Game, w: number, h: number, dpr: number, selected: Set<number>, t: number, viewer: number, people: ReturnType<typeof folkWalkers>, focus: Building | null, shown: (x: number, z: number, r?: number) => boolean) {
    const c = pen
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h)
    c.textAlign = 'center'
    if (lens.clean) return
    const bar = (x: number, y: number, f: number) => { c.fillStyle = '#000a'; c.fillRect(x - 13, y - 1, 26, 5); c.fillStyle = f > .5 ? '#7bd14f' : '#e8572c'; c.fillRect(x - 12, y, 24 * Math.max(0, Math.min(1, f)), 3) }
    for (const b of g.s.buildings) {
      const top = fullHp(b)
      const near = b.id === lens.over || b === focus
      if ((b.hp >= top && b.active) || (!near && b.hp > top * .6) || isFlat(b.kind) || b.kind === 'fossato' || (g.foes(viewer, b.owner) && unknown(b.x, b.y)) || !shown(b.x, b.y, 2)) continue
      const n = (BUILDINGS[b.kind].size - 1) / 2, [x, y] = project(b.x + n, b.y + n, HEIGHT[b.kind] + 12)
      if (!b.active && near) { c.fillStyle = '#fff'; c.font = 'bold 14px sans-serif'; c.fillText('z', x, y - 8 - t * 8 % 8); c.fillText('z', x + 8, y - 16 - t * 8 % 8) }
      if (b.hp < top) bar(x, y, b.hp / top)
    }
    for (const s of g.s.sites ?? []) if (s.grip > 0 && !unseen(s.x, s.y) && shown(s.x, s.y)) { const [x, y] = project(s.x + .5, s.y + .5, 66); bar(x, y, s.grip / SIEGE.grip) }
    for (const d of g.s.dens ?? []) if (d.grip > 0 && !unseen(d.x, d.y) && shown(d.x, d.y)) { const [x, y] = project(d.x + .5, d.y + .5, 66); bar(x, y, d.grip / DEN.hold) }
    for (const u of g.s.units) {
      const d = UNITS[u.kind], rank = rankOf(u), mine = !g.foes(viewer, u.owner)
      if (u.hp >= d.hp && !rank && u.rout === undefined && !(mine && (u.hungry || (u.tired ?? 0) > 60 || u.dig))) continue
      if (!selected.has(u.id) && lens.over !== u.id && u.rout === undefined && !u.dig && u.hp > d.hp * .6) continue
      const p = placeOf(g, u)
      if (!shown(p.x, p.y) || (!mine && (unseen(u.x, u.y) || g.hidden(u, viewer)))) continue
      const [x, y] = project(p.x, p.y, p.lift + (d.machine ? 50 : d.mounted ? 42 : 33))
      if (u.hp < d.hp) bar(x, y, u.hp / d.hp)
      if (u.rout !== undefined) { c.fillStyle = '#f4efe2'; c.font = 'bold 13px sans-serif'; c.fillText('⚐', x, y - 4); continue }
      if (mine && (u.hungry || (u.tired ?? 0) > 60)) { c.fillStyle = u.hungry ? '#e8572c' : '#e0b23c'; c.beginPath(); c.arc(x + 17, y + 1.5, 3.2, 0, 7); c.fill() }
      if (mine && u.dig && u.goal === null) bar(x, y - 7, u.dig.t / MINE.time)
      if (rank) { c.fillStyle = '#ffd75e'; c.font = 'bold 10px sans-serif'; c.fillText('★'.repeat(rank), x, y - 3) }
    }
    // il capo della banda si fa riconoscere
    for (const u of g.s.units) if (u.boss !== undefined && u.den !== undefined && !unseen(u.x, u.y) && shown(u.x, u.y) && !g.hidden(u, viewer)) { const p = placeOf(g, u), [x, y] = project(p.x, p.y, p.lift + 58); nameplate(c, CHIEFS[u.boss].name, x, y) }
    for (const k of houndsOf(g, t)) if (k.bark && shown(k.x, k.y) && !unseen(k.x, k.y)) { const [x, y] = project(k.x, k.y, 24); bark(c, x, y, t) }
    for (const p of people) if (p.say && shown(p.gx, p.gy) && !unseen(p.gx, p.gy)) {
      const [x, y] = project(p.gx, p.gy, 42)
      c.fillStyle = '#f6efdce6'; c.beginPath(); c.ellipse(x, y, 10, 8, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(x - 3, y + 6); c.lineTo(x + 3, y + 6); c.lineTo(x - 1, y + 12); c.fill()
      c.fillStyle = '#4a3020'; c.font = 'bold 11px sans-serif'; c.fillText(p.say, x, y + 4)
    }
    for (const k of g.s.wounded ?? []) if (k.bed === undefined && !k.on && !g.foes(viewer, k.owner) && shown(k.x, k.y)) {
      const [x, y] = project(k.x, k.y, 24), Y = y + Math.sin(t * 2 + k.id)
      c.globalAlpha = Math.min(1, .35 + (k.until - g.s.time) / 20); c.fillStyle = '#efe7d3'; c.beginPath(); c.arc(x, Y, 6.5, 0, 7); c.fill(); c.fillStyle = '#b8322a'; c.fillRect(x - 1.4, Y - 4.4, 2.8, 8.8); c.fillRect(x - 4.4, Y - 1.4, 8.8, 2.8); c.globalAlpha = 1
    }
    const said = orders.words, age = said ? wall() - said.at : 9
    if (said && age < SPEECH) {
      const u = g.s.units.find(u => u.id === said.id)
      if (u) { const p = placeOf(g, u), [x, y] = project(p.x, p.y, p.lift + (UNITS[u.kind].machine ? 60 : UNITS[u.kind].mounted ? 52 : 42)); bubble(c, said.text, x, y, w, age) }
    }
    void FIELD; void height
  }

  return { draw, lens, form, prepare, heft, gpu: clock.ms, pictures: squeeze.name, waiting: () => pending, lost: () => gl.isContextLost() }
}
export type Scene = NonNullable<Awaited<ReturnType<typeof createScene>>>
