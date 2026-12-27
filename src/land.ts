/** Colline in rilievo: quote del terreno e spianate sotto gli edifici. La simulazione usa solo `reliefOf`. */
import { BUILDINGS, MAP } from './data'
import { height } from './climate'
import { PEAK, setLand } from './draw'
import type { Game } from './game'
import { afloat } from './fiumi'
import { idx, inside } from './path'

const natural = new WeakMap<object, Float32Array>()
/** Senza edifici: le colline, che scendono a zero verso l'acqua. */
function raw(g: Game) {
  let out = natural.get(g.terrain)
  if (out) return out
  natural.set(g.terrain, out = new Float32Array(MAP * MAP))
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
    const h = height(x, y)
    if (!h) continue
    let shore = 4
    for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++)
      if (inside(x + k, y + j) && afloat(g.terrain[idx(x + k, y + j)])) shore = Math.min(shore, Math.hypot(j, k))
    out[idx(x, y)] = h * PEAK * (shore / 4)
  }
  return out
}

let mark = '', shaped: Float32Array | null = null, of: Game | null = null, version = 0
/** Numero della forma attuale del terreno. */
export const form = () => version
/** Prepara le quote di questa partita; ritorna un numero che cambia quando il terreno cambia forma. */
export function shape(g: Game, on: boolean) {
  if (!on || !g.s.rules?.tactics) { setLand(null); if (shaped) { shaped = null; mark = ''; of = null; version++ } return version }
  const base = raw(g)
  let key = ''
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
  setLand(shaped)
  return version
}
