/** Mappe: quelle predefinite, quelle disegnate nell'editor e la loro forma compatta. */
import { BIG, HUGE, MAP, SMALL } from './data'
import { KEEPS, makeTerrain, Mode, Spot, Terrain } from './game'
import { idx, inside } from './path'
import { rivers, sea } from './fiumi'
import { grow, type Wild } from './wild'

const CODE: Record<Terrain, string> = { erba: '.', oasi: 'o', acqua: '~', bosco: 'b', roccia: 'r', rupe: 'c', guado: 'g', arcata: 'p' }
const KIND = Object.fromEntries(Object.entries(CODE).map(([k, v]) => [v, k as Terrain]))

/** Le mappe grandi si scrivono contando le caselle uguali di fila: "12.3b". */
export const encode = (t: Terrain[]) => {
  const s = t.map(k => CODE[k]).join('')
  return t.length === SMALL * SMALL ? s : s.replace(/(.)\1*/g, (run, c) => (run.length > 1 ? run.length : '') + c)
}
const unroll = (s: string) => /\d/.test(s) ? s.replace(/(\d+)(.)/g, (_, n, c) => c.repeat(Math.min(+n, HUGE * HUGE))) : s
export const decode = (s: string): Terrain[] => Array.from(unroll(s), c => KIND[c] ?? 'erba')
/** Il lato di una mappa scritta, o zero se non è valida. */
export function sideOf(s: unknown): number {
  if (typeof s !== 'string' || s.length > BIG * BIG || !/^(\d{0,6}[.o~brcgp])+$/.test(s)) return 0
  let n = 0
  for (const [, run] of s.matchAll(/(\d*)[.o~brcgp]/g)) n += run ? +run : 1
  return [SMALL, BIG, HUGE].find(k => k * k === n) ?? 0
}
export const isMap = (s: unknown): s is string => sideOf(s) > 0

type Where = Mode | Spot[]
const spots = (w: Where) => typeof w === 'string' ? KEEPS[w] : w

/** Attorno a ogni rocca il terreno resta libero da acqua e ostacoli. */
export function clearKeeps(t: Terrain[], mode: Where) {
  for (const [kx, ky] of spots(mode))
    for (let y = ky - 12; y <= ky + 14; y++)
      for (let x = kx - 12; x <= kx + 14; x++)
        if (inside(x, y)) t[idx(x, y)] = 'erba'
  return t
}


/** Aggiunge del terreno lontano dalle rocche. */
function scatter(t: Terrain[], mode: Where, kind: Terrain, where: (x: number, y: number) => boolean) {
  const nearKeep = (x: number, y: number) => spots(mode).some(([kx, ky]) => Math.hypot(x - kx - 1, y - ky - 1) < 24)
  for (let y = 0; y < MAP; y++)
    for (let x = 0; x < MAP; x++)
      // le forme sono disegnate per 128 caselle: su quella grande si allargano
      if (where(x * SMALL / MAP, y * SMALL / MAP) && !nearKeep(x, y)) t[idx(x, y)] = kind
}
const wobble = (v: number) => Math.sin(v / 7) * 3 + Math.sin(v / 3) * 1.2

export const PRESETS: { id: string; name: string; about: string; shape?: (t: Terrain[], mode: Where) => void; /** Come si riempie nelle partite libere: monti, torrenti, boschi. */ wild: Wild }[] = [
  { id: 'pianura', name: 'Pianura', about: 'monti ai confini, torrenti, boschi e laghi', wild: { peaks: .16, woods: .2, rim: true, brooks: 2 } },
  { id: 'fiume', name: 'Il fiume', about: 'l’acqua divide i regni: guadi, ponti di pietra, barche', shape: (t, mode) => rivers(t, spots(mode)), wild: { peaks: .1, woods: .22, rim: true } },
  { id: 'coste', name: 'Le coste', about: 'mare tutto attorno: porti, commerci e sbarchi', shape: (t, mode) => sea(t, spots(mode)), wild: { peaks: .07, woods: .2 } },
  { id: 'lago', name: 'Lago centrale', about: 'si passa da nord o da sud', shape: (t, mode) =>
    scatter(t, mode, 'acqua', (x, y) => Math.hypot((x - 63) * 1.3, y - 63) < 19 + wobble(x + y)), wild: { peaks: .13, woods: .2, rim: true, brooks: 1 } },
  { id: 'gole', name: 'Le gole', about: 'due creste di roccia con pochi passi', shape: (t, mode) =>
    scatter(t, mode, 'roccia', (x, y) => [52, 75].some(cx => Math.abs(x - cx - wobble(y)) < 2) && y % 26 > 6), wild: { peaks: .13, woods: .14, rim: true, mesa: true, wide: 6 } },
  { id: 'selva', name: 'La selva', about: 'foreste fitte tra i due regni', shape: (t, mode) =>
    scatter(t, mode, 'bosco', (x, y) => x > 44 && x < 82 && Math.sin(x / 4) + Math.cos(y / 5) > .5), wild: { peaks: .08, woods: .4, rim: true, brooks: 2 } },
  { id: 'monti', name: 'Le montagne', about: 'catene alte e valli strette: pochi passi, tutti da tenere', wild: { peaks: .32, woods: .2, rim: true, brooks: 2 } },
  { id: 'canyon', name: 'Il canyon', about: 'il fiume corre fra pareti a picco: si scende solo ai ponti e ai guadi', shape: (t, mode) => rivers(t, spots(mode)), wild: { peaks: .06, woods: .13, rim: true, gorge: 15, mesa: true } },
]
/** Le sei di sempre: la sfida della settimana gira solo fra queste, così le classifiche restano confrontabili. */
export const CLASSIC = PRESETS.slice(0, 6)

/** Il vecchio fiume con due varchi asciutti: serve alla partita rapida del guado. */
export function strait(mode: Where) {
  const t = makeTerrain(mode, false)
  scatter(t, mode, 'acqua', (x, y) => Math.abs(x - 63 - wobble(y)) < 2.5 && Math.abs(y - 46) > 4 && Math.abs(y - 80) > 4)
  return t
}

export function presetTerrain(id: string, mode: Where, desert: boolean) {
  const t = makeTerrain(mode, desert)
  PRESETS.find(p => p.id === id)?.shape?.(t, mode)
  return t
}

/** La stessa mappa, piena: monti veri, canyon, torrenti e foreste. Lezioni e sfide restano sul tracciato su cui sono tarate. */
export function wildTerrain(id: string, mode: Where, desert: boolean, seed = 0) {
  return grow(presetTerrain(id, mode, desert), spots(mode), (PRESETS.find(p => p.id === id) ?? PRESETS[0]).wild, desert, seed)
}

/** Semi scelti a mano, dove quello solito dava un campo troppo stretto. */
export const FIELDS: Record<number, number> = { 11: 700, 12: 700, 17: 700 }
/** Il campo di una missione: monti e boschi come nelle partite libere, sempre gli stessi. La prima, che insegna, resta sgombra. */
export function missionTerrain(m: { map?: string; desert?: boolean }, n: number, where: Where) {
  return n ? wildTerrain(m.map ?? 'pianura', where, !!m.desert, (FIELDS[n] ?? 900) + n) : m.map ? presetTerrain(m.map, where, !!m.desert) : null
}

// --- mappe dell'editor ---
const STORE = 'regni-di-brace-mappe'
export interface CustomMap { name: string; data: string }
export function customMaps(): CustomMap[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) ?? '[]')
    return Array.isArray(list) ? list.filter(m => typeof m?.name === 'string' && isMap(m.data)) : []
  } catch { return [] }
}
export function storeMaps(list: CustomMap[]) {
  try { localStorage.setItem(STORE, JSON.stringify(list)); return true } catch { return false }
}
