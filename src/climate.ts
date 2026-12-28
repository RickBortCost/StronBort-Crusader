/** Cielo e terreno: funzioni pure, usate sia dalla simulazione sia dal disegno. */
import { BIG, MAP, SMALL, onMap, SEASON_TIME } from './data'
import type { State, Terrain } from './state'
import { idx, inside, stony } from './path'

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
/** Il vento gira piano: dove soffia, e quanto (da .2 a 1). */
export function windOf(t: number) {
  const a = .3 + 1.2 * Math.sin(t / 97) + .8 * Math.sin(t / 41 + 2), force = .6 + .4 * Math.sin(t / 61)
  return { x: Math.cos(a), y: Math.sin(a), force }
}
const CLEAR: Sky = { dark: 0, rain: 0, ice: false }
/** Il cielo che conta per la battaglia: sereno se le regole non lo prevedono. Nel deserto piove sabbia e non gela. */
export const skyOf = (s: State): Sky => !s.rules?.tactics ? CLEAR
  : { dark: s.sky === 'notte' ? .9 : darkness(s.time), rain: storm(s.time), ice: (s.sky === 'inverno' || winter(s.time)) && !s.desert }

// --- stagioni, per l'occhio: nessun salto, un passo alla volta ---
const ease = (a: number, b: number, v: number) => { const f = Math.max(0, Math.min(1, (v - a) / (b - a))); return f * f * (3 - 2 * f) }
/** A che punto è l'anno, da 0 (inizio della primavera) a 4; il primo anno non comincia tra le nevi. */
const yearOf = (s: State) => s.time / SEASON_TIME % 4
const snows = (s: State) => !!s.rules?.tactics && !s.desert
/** Quanta neve sta a terra: le prime chiazze a fine autunno, il disgelo in primavera. */
export function snowOn(s: State) {
  if (!snows(s)) return 0
  if (s.sky === 'inverno') return 1
  const y = yearOf(s)
  return Math.max(ease(2.9, 3.25, y), s.time > SEASON_TIME ? 1 - ease(0, .32, y) : 0)
}
/** Quanta della pioggia cade come neve. */
export function chill(s: State) {
  if (!snows(s)) return 0
  if (s.sky === 'inverno') return 1
  const y = yearOf(s)
  return Math.max(ease(2.86, 3.06, y), s.time > SEASON_TIME ? 1 - ease(0, .18, y) : 0)
}
/** Di quanto cambiano i verdi, a metà di ogni stagione: rosso, verde, blu in più o in meno. */
const TINTS = [[-.06, .07, -.06], [.07, .01, -.1], [.2, -.03, -.22], [.06, -.03, .06]]
export function foliage(s: State): number[] {
  if (s.desert) return [0, 0, 0]
  if (s.sky === 'inverno') return TINTS[3]
  const y = yearOf(s) + 3.5, i = Math.floor(y), f = ease(0, 1, y - i)
  return TINTS[i % 4].map((v, k) => v + (TINTS[(i + 1) % 4][k] - v) * f)
}

// --- rilievo ---

/** Colline: scostamento dal centro della mappa e raggio. Speculari, perché nessun regno sia favorito. */
const LITTLE = [[12, 14, 7], [38, 25, 6.5], [51, 7, 5.5], [20, 44, 6.5], [52, 46, 5.5]]
const LARGE = [[14, 16, 9], [30, 34, 8], [72, 28, 8], [95, 12, 9], [102, 44, 9], [30, 88, 9], [37, 66, 7], [98, 92, 9], [62, 98, 8], [108, 68, 7]]
/** Per cinque o sei regni: lontane dalle rocche messe in cerchio. */
const VAST = [[166, 60, 7], [134, 100, 7.5], [137, 138, 7.5], [52, 74, 8.5], [90, 166, 8.5], [164, 164, 8], [100, 114, 7.5], [30, 149, 9], [79, 37, 7], [115, 50, 7], [166, 15, 8.5], [72, 137, 8.5], [34, 24, 7],
  [166, 96, 7.5], [18, 86, 7.5], [126, 169, 7.5], [57, 173, 7.5], [171, 130, 8], [18, 52, 7.5], [13, 179, 7.5], [11, 118, 8], [132, 24, 7]]
let HILLS = LITTLE, midX = 63.5, midY = 63
onMap(() => { HILLS = MAP > BIG ? VAST : MAP > SMALL ? LARGE : LITTLE; midX = MAP / 2 - .5; midY = MAP / 2 - 1 })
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
    if (terrain[i] === 'acqua' || stony(terrain[i]) || terrain[i] === 'arcata') continue
    if (terrain[i] === 'guado') { out[i] = MUD; continue }
    if (height(x, y) > CREST) { out[i] = HILL; continue }
    for (let j = -2; j <= 2 && !out[i]; j++) for (let k = -2; k <= 2; k++)
      if (inside(x + k, y + j) && terrain[idx(x + k, y + j)] === 'acqua') { out[i] = MUD; break }
  }
  return out
}
