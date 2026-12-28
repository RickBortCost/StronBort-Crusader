/** Quanto renderà un edificio in quel punto: filoni nei monti, selvaggina, e che cosa dire mentre lo si posa. */
import { LODE, MAP, SCOPE, type BKind } from './data'
import { quarry } from './fauna'
import type { Game } from './game'
import { massif } from './land'
import { idx, inside } from './path'
import type { Terrain } from './state'

const veins = new WeakMap<Terrain[], Map<number, number>>()
/** Accanto a un sasso si cava il solito; sotto ai monti veri, dove la roccia è spessa, fino al doppio. */
export function lode(terrain: Terrain[], x: number, y: number) {
  let all = veins.get(terrain)
  if (!all) veins.set(terrain, all = new Map())
  const i = idx(Math.floor(x), Math.floor(y)), known = all.get(i)
  if (known !== undefined) return known
  const { deep } = massif(terrain)
  let most = 0
  for (let j = -LODE.look; j <= LODE.look + 1; j++) for (let k = -LODE.look; k <= LODE.look + 1; k++) if (inside(i % MAP + k, Math.floor(i / MAP) + j)) most = Math.max(most, deep[idx(i % MAP + k, Math.floor(i / MAP) + j)])
  const rich = 1 + LODE.most * Math.max(0, Math.min(1, (most - LODE.from) / (LODE.full - LODE.from)))
  all.set(i, rich)
  return rich
}
export const digs = (k: BKind) => k === 'cava' || k === 'miniera'
export const factor = (n: number) => `×${n.toFixed(1).replace('.', ',')}`
/** Una riga accanto all'anteprima: la resa che cambia col posto, o fin dove arriva. */
export function promise(g: Game, kind: BKind, x: number, y: number): string {
  if (digs(kind)) { const n = lode(g.terrain, x, y); return n > 1.04 ? `Filone ricco: rende ${factor(n)}` : 'Roccia povera: sotto i monti rende di più' }
  if (kind === 'cacciatore') { const n = quarry(g, x, y); return n ? `Selvaggina a portata: ${n}` : 'Nessuna selvaggina a portata' }
  return SCOPE[kind] ? `Raggio: ${SCOPE[kind]!.what}` : ''
}
