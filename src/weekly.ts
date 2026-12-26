/** Sfida della settimana: stessa mappa, stesso castello e stesso caso per tutti. I tempi si confrontano con un codice. */
import { LORDS, LordId } from './data'
import type { Options } from './game'
import { PRESETS, encode, presetTerrain } from './maps'

const WEEK = 7 * 864e5, FIRST = Date.UTC(2026, 0, 5)
export const weekNow = (now = Date.now()) => Math.max(0, Math.floor((now - FIRST) / WEEK))
export const daysLeft = (now = Date.now()) => Math.ceil((FIRST + (weekNow(now) + 1) * WEEK - now) / 864e5)

const LORD_IDS = Object.keys(LORDS) as LordId[]
/** Le settimane già giocate tengono i signori di allora, così i codici restano confrontabili. */
const poolOf = (week: number) => week < 52 ? LORD_IDS.slice(0, 6) : LORD_IDS
const mix = (n: number) => { n = Math.imul(n ^ n >>> 15, 0x2C1B3C6D); n = Math.imul(n ^ n >>> 12, 0x297A2D39); return (n ^ n >>> 15) >>> 0 }
/** Il primo giro passa tutti i signori e le mappe, poi ricombina. */
export function weekly(week: number) {
  const r = mix(week + 77)
  const pool = poolOf(week), lord = pool[week % pool.length], map = PRESETS[(week + Math.floor(week / pool.length)) % PRESETS.length], desert = r % 3 === 0
  const opts: Options = { lord, desert, map: encode(presetTerrain(map.id, 'conquista', desert)), rules: { war: true, world: true }, week, seed: r | 0 }
  return { lord, map, desert, opts }
}

// --- codici dei risultati ---
export interface Result { week: number; name: string; time: number }
const HEAD = 'RDBS'
const check = (s: string) => ([...s].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0).toString(36).slice(-4).padStart(4, '0')
const clean = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{N} _.]/gu, '').trim().slice(0, 16) || 'Anonimo'
export function encodeResult(r: Result): string {
  const body = [HEAD, r.week.toString(36), Math.round(r.time * 10).toString(36), clean(r.name)].join('-')
  return `${body}-${check(body)}`
}
/** La somma di controllo scopre gli errori di copia, non gli imbrogli. */
export function decodeResult(code: string): Result | null {
  const m = /^(RDBS-([0-9a-z]{1,4})-([0-9a-z]{1,6})-([^-]{1,16}))-([0-9a-z]{4})$/.exec(code.trim())
  if (!m || check(m[1]) !== m[5]) return null
  return { week: parseInt(m[2], 36), time: parseInt(m[3], 36) / 10, name: clean(m[4]) }
}

const STORE = 'regni-di-brace-sfide'
export function results(week: number): Result[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) ?? '[]') as Result[]
    return (Array.isArray(list) ? list : []).filter(r => r?.week === week && Number.isFinite(r.time) && typeof r.name === 'string')
      .map(r => ({ week, time: r.time, name: clean(r.name) })).sort((a, b) => a.time - b.time)
  } catch { return [] }
}
/** Per ogni nome resta il tempo migliore; le settimane passate si scordano dopo un po'. */
export function keepResult(r: Result) {
  const best = results(r.week).find(o => o.name === clean(r.name))
  if (best && best.time <= r.time) return
  try {
    const all = (JSON.parse(localStorage.getItem(STORE) ?? '[]') as Result[]).filter(o => o.week > r.week - 8 && !(o.week === r.week && o.name === clean(r.name)))
    localStorage.setItem(STORE, JSON.stringify([...all, { ...r, name: clean(r.name) }]))
  } catch { /* archivio non disponibile */ }
}
