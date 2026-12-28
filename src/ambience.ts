/** Che cosa si sente guardando un punto della mappa: ogni edificio e ogni folla mette il suo, più forte se è al centro e da vicino. */
import { BUILDINGS, MAP, type BKind } from './data'
import { chill } from './climate'
import type { Game } from './game'
import { unseen } from './fog'
import { idx, inside } from './path'

export interface Ambience { wind: number; wood: number; water: number; crowd: number; forge: number; saw: number; stone: number; fire: number; rain: number; mill: number; animals: number; night: number }
const SOURCES: Partial<Record<BKind, [keyof Ambience, number][]>> = {
  mercato: [['crowd', 1]], taverna: [['crowd', .8]], cappella: [['crowd', .25]], caserma: [['crowd', .4], ['forge', .3]], fabbro: [['forge', 1], ['fire', .4]], lanciaio: [['saw', .6], ['forge', .4]], arcaio: [['saw', .8]],
  boscaiolo: [['saw', 1]], officina: [['saw', .7], ['forge', .3]], cava: [['stone', 1]], miniera: [['stone', .8]], mulino: [['mill', 1]], forno: [['fire', .6], ['crowd', .2]], fattoria: [['animals', 1]], cacciatore: [['fire', .3], ['wood', .4]], braciere: [['fire', .8]], casa: [['crowd', .16]],
}
/** Quanto si sente ogni cosa, da 0 a 1. `span`: quante caselle entrano nell'inquadratura. */
export function ambienceAt(g: Game, x: number, y: number, span: number, dark = 0): Ambience {
  const out: Ambience = { wind: 0, wood: 0, water: 0, crowd: 0, forge: 0, saw: 0, stone: 0, fire: 0, rain: (g.sky.rain ?? 0) * (1 - .85 * chill(g.s)), mill: 0, animals: 0, night: dark }
  const reach = Math.max(6, Math.min(16, span * .6)), near = Math.max(.25, Math.min(1, 22 / span))
  const heard = (px: number, py: number) => Math.max(0, 1 - Math.hypot(px - x, py - y) / reach) ** 1.3 * near
  for (const b of g.s.buildings) {
    const n = BUILDINGS[b.kind].size / 2, k = heard(b.x + n, b.y + n)
    if (!k || unseen(b.x, b.y)) continue
    if (b.fire || b.burn !== undefined) out.fire += k * 1.4
    if (!b.active) continue
    // di notte le botteghe tacciono, resta la taverna
    for (const [what, much] of SOURCES[b.kind] ?? []) out[what] += k * much * (what === 'fire' || b.kind === 'taverna' ? 1 : 1 - dark * .7)
  }
  for (const u of g.s.units) if (!unseen(u.x, u.y)) out.crowd += heard(u.x, u.y) * .05
  for (const p of g.s.folk ?? []) if (p.back === undefined) out.crowd += heard(p.x, p.y) * .06
  let seen = 0, wood = 0, water = 0
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const cx = Math.round(x + i * reach / 3), cy = Math.round(y + j * reach / 3)
    if (!inside(cx, cy)) continue
    const k = g.terrain[idx(cx, cy)]; seen++
    if (k === 'bosco' || k === 'oasi') wood++; else if (k === 'acqua') water++
  }
  if (seen) { out.wood = wood / seen * near; out.water = water / seen * near }
  // da lontano resta il vento, che di notte e sui margini soffia di più
  out.wind = Math.min(1, .25 + .5 * (1 - near) + .2 * dark + .2 * +(Math.min(x, y, MAP - x, MAP - y) < 12))
  for (const k of Object.keys(out) as (keyof Ambience)[]) out[k] = Math.min(1, out[k])
  return out
}
