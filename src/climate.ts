/** Cielo e terreno: funzioni pure, usate sia dalla simulazione sia dal disegno. */
import { MAP, SMALL, onMap, SEASON_TIME } from './data'
import type { State, Terrain } from './state'
import { idx, inside } from './path'

const DAY = 300

/** 0 in pieno giorno, 1 a notte fonda. Si comincia di mattina. */
export function darkness(t: number) {
  const phase = (t % DAY) / DAY
  const night = Math.max(0, Math.cos((phase - .75) * Math.PI * 2))
  return Math.max(0, (night - .35) / .65)
}
/** Un rovescio di tanto in tanto. */
export function storm(t: number) {
  const slot = Math.floor(t / 70), f = (t % 70) / 70
  return slot % 4 === 2 ? Math.sin(f * Math.PI) : 0
}
export const winter = (t: number) => Math.floor(t / SEASON_TIME) % 4 === 3

export interface Sky { dark: number; rain: number; ice: boolean }
const CLEAR: Sky = { dark: 0, rain: 0, ice: false }
/** Il cielo che conta per la battaglia: sereno se le regole non lo prevedono. Nel deserto piove sabbia e non gela. */
export const skyOf = (s: State): Sky => !s.rules?.tactics ? CLEAR
  : { dark: s.sky === 'notte' ? .9 : darkness(s.time), rain: storm(s.time), ice: (s.sky === 'inverno' || winter(s.time)) && !s.desert }

// --- rilievo ---

/** Colline: scostamento dal centro della mappa e raggio. Speculari, perché nessun regno sia favorito. */
const LITTLE = [[12, 14, 7], [38, 25, 6.5], [51, 7, 5.5], [20, 44, 6.5], [52, 46, 5.5]]
const LARGE = [[14, 16, 9], [30, 34, 8], [72, 28, 8], [95, 12, 9], [102, 44, 9], [30, 88, 9], [37, 66, 7], [98, 92, 9], [62, 98, 8], [108, 68, 7]]
let HILLS = LITTLE, midX = 63.5, midY = 63
onMap(() => { HILLS = MAP > SMALL ? LARGE : LITTLE; midX = MAP / 2 - .5; midY = MAP / 2 - 1 })
/** Altezza del terreno, da 0 a 1. */
export function height(x: number, y: number) {
  const dx = Math.abs(x - midX), dy = Math.abs(y - midY)
  let h = 0
  for (const [cx, cy, r] of HILLS) {
    const d = Math.hypot(dx - cx, dy - cy) / r
    if (d < 1) h = Math.max(h, (1 - d * d) ** 2)
  }
  return h
}
export const HILL = 1, MUD = 2
/** Da che altezza vale il vantaggio. */
const CREST = .3
let rings: [number, number][][] = [], ringsOf = 0
/** Il giro di ogni collina, dove comincia il vantaggio: punti in fila, chiusi. */
export function crests() {
  if (ringsOf === MAP) return rings
  ringsOf = MAP
  const at = Math.sqrt(1 - Math.sqrt(CREST))
  return rings = HILLS.flatMap(([cx, cy, r]) => [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([i, j]) =>
    Array.from({ length: 49 }, (_, k): [number, number] => { const a = k / 48 * Math.PI * 2; return [midX + cx * i + Math.cos(a) * r * at, midY + cy * j + Math.sin(a) * r * at] })))
}
const cache = new WeakMap<Terrain[], Uint8Array>()
/** Colline e fango, casella per casella. */
export function reliefOf(terrain: Terrain[]) {
  let out = cache.get(terrain)
  if (out) return out
  cache.set(terrain, out = new Uint8Array(MAP * MAP))
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
    const i = idx(x, y)
    if (terrain[i] === 'acqua' || terrain[i] === 'roccia') continue
    if (height(x, y) > CREST) { out[i] = HILL; continue }
    for (let j = -2; j <= 2 && !out[i]; j++) for (let k = -2; k <= 2; k++)
      if (inside(x + k, y + j) && terrain[idx(x + k, y + j)] === 'acqua') { out[i] = MUD; break }
  }
  return out
}
