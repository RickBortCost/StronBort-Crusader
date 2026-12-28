/** Colline in rilievo: quote del terreno e spianate sotto gli edifici. La simulazione usa solo `reliefOf`. */
import { BUILDINGS, MAP } from './data'
import { height } from './climate'
import { PEAK, setLand } from './draw'
import { fbm, noise } from './noise'
import type { Terrain } from './state'
import { away } from './wild'
import type { Game } from './game'
import { afloat } from './fiumi'
import { idx, inside, stony } from './path'

/** Quanto si alzano i monti nella vista fissa, dove coprirebbero chi sta dietro. */
export const FLATTER = .34
interface Massif { high: Float32Array; /** Quanto si è dentro la roccia. */ deep: Float32Array; top: number; /** Le cime, dalla più alta: lì volano le aquile. */ peaks: { x: number; y: number; h: number }[] }
const massifs = new WeakMap<Terrain[], Massif>()
/** I monti si leggono dalla mappa: più ci si addentra nella roccia più si sale; le rupi salgono di colpo e in cima sono piane. Solo per gli occhi. */
export function massif(terrain: Terrain[]): Massif {
  let out = massifs.get(terrain)
  if (out) return out
  const deep = away(i => !stony(terrain[i])), high = new Float32Array(MAP * MAP), peaks: Massif['peaks'] = []
  let top = 0
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
    const i = idx(x, y), d = Math.min(deep[i], 60)
    if (!d) continue
    if (terrain[i] === 'rupe') {
      // due gradoni: la parete, una cengia stretta, e l'altopiano
      const jag = d + (noise(x / 2.7, y / 2.7, 5) - .5) * .9, step = (v: number) => { const f = Math.max(0, Math.min(1, v)); return f * f * (3 - 2 * f) }
      high[i] = (128 + 82 * noise(x / 15, y / 15, 3)) * (.62 * step(jag / 1.15) + .38 * step((jag - 1.9) / 1.3)) * (.96 + .08 * noise(x / 3.1, y / 3.1, 6))
    } else {
      // creste: il rumore piegato a metà fa gli spigoli
      const fold = (s: number, k: number) => Math.max(0, 1 - Math.abs(fbm(x / s, y / s, k) * 2 - 1) * 3.2), h = 25 * d ** 1.12 * (.42 + .62 * fold(13, 7) + .34 * fold(5.5, 17))
      high[i] = 360 * (1 - Math.exp(-h / 360))
    }
    top = Math.max(top, high[i])
  }
  for (let y = 4; y < MAP - 4; y += 2) for (let x = 4; x < MAP - 4; x += 2) {
    const h = high[idx(x, y)]
    if (h < 95) continue
    let best = true
    for (let j = -4; j <= 4 && best; j += 2) for (let k = -4; k <= 4; k += 2) if (high[idx(x + k, y + j)] > h) { best = false; break }
    if (best) peaks.push({ x, y, h })
  }
  peaks.sort((a, b) => b.h - a.h)
  massifs.set(terrain, out = { high, deep, top, peaks: peaks.filter((p, i) => peaks.findIndex(q => Math.hypot(p.x - q.x, p.y - q.y) < 26) === i).slice(0, 8) })
  return out
}

const natural = new WeakMap<object, Map<string, Float32Array>>()
/** Senza edifici: i monti, e le colline che scendono a zero verso l'acqua. */
function raw(g: Game, scale: number) {
  let all = natural.get(g.terrain)
  if (!all) natural.set(g.terrain, all = new Map())
  const hills = !!g.s.rules?.tactics, key = `${hills}${scale}`
  let out = all.get(key)
  if (out) return out
  all.set(key, out = massif(g.terrain).high.map(v => v * scale))
  if (!hills) return out
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
    const h = height(x, y)
    if (!h) continue
    let shore = 4
    for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++)
      if (inside(x + k, y + j) && afloat(g.terrain[idx(x + k, y + j)])) shore = Math.min(shore, Math.hypot(j, k))
    out[idx(x, y)] = Math.max(out[idx(x, y)], h * PEAK * (shore / 4))
  }
  return out
}

let mark = '', shaped: Float32Array | null = null, of: Game | null = null, version = 0
/** Numero della forma attuale del terreno. */
export const form = () => version
/** Prepara le quote di questa partita; ritorna un numero che cambia quando il terreno cambia forma. */
export function shape(g: Game, on: boolean, scale = 1) {
  const tall = on ? massif(g.terrain).top * scale : 0
  if (!on || (!g.s.rules?.tactics && !tall)) { setLand(null); if (shaped) { shaped = null; mark = ''; of = null; version++ } return version }
  const base = raw(g, scale)
  let key = scale + ':'
  for (const b of g.s.buildings) if (BUILDINGS[b.kind].size > 1 && base[idx(Math.round(b.x), Math.round(b.y))] > 0) key += b.id + ','
  if (!shaped || of !== g || key !== mark) {
    shaped = base.slice(); of = g; mark = key; version++
    for (const b of g.s.buildings) {
      const n = BUILDINGS[b.kind].size
      if (n < 2 || !(base[idx(Math.round(b.x), Math.round(b.y))] > 0)) continue
      // un piano sotto l'edificio, raccordato tutto intorno
      const x0 = Math.floor(b.x), y0 = Math.floor(b.y), x1 = Math.ceil(b.x) + n - 1, y1 = Math.ceil(b.y) + n - 1
      const level = base[idx(Math.round(b.x + (n - 1) / 2), Math.round(b.y + (n - 1) / 2))]
      for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
        if (!inside(x, y)) continue
        const i = idx(x, y)
        shaped[i] = x >= x0 && x <= x1 && y >= y0 && y <= y1 ? level : (shaped[i] + level) / 2
      }
    }
  }
  setLand(shaped, Math.max(PEAK, tall))
  return version
}
