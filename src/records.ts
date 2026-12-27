/** Medaglia e tempo migliore di ogni missione e di ogni signore. */
import { FAME } from './fame'
const RECORDS = 'regni-di-brace-primati'
/** Secondi entro cui vale l'oro; fino al doppio l'argento. */
const PAR = [240, 360, 420, 720, 660, 600, 900, 540, 900, 1200, 1200, 1500, 540, 1200, 1200, 1200, 2700, 1200, 1500, 1200, 900, 900, 1500, 1800, 1200, 1800]
export function records(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(RECORDS) ?? '{}') } catch { return {} }
}
export function keepRecord(key: string, time: number) {
  const all = records()
  if (all[key] <= time) return
  all[key] = time
  try { localStorage.setItem(RECORDS, JSON.stringify(all)) } catch { /* archivio non disponibile */ }
}
export const clockText = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
export const medal = (i: number, t: number) => t <= parOf(i) ? 'oro' : t <= parOf(i) * 2 ? 'argento' : 'bronzo'

export const parOf = (i: number) => PAR[i] ?? 1200

/** Obiettivi secondari raggiunti, uno per missione. */
export const hasBonus = (i: number) => records()[`b${i}`] !== undefined
export const keepBonus = (i: number) => keepRecord(`b${i}`, 1)
export const bonusCount = () => Object.keys(records()).filter(k => /^b\d+$/.test(k)).length

/** La fama con cui si è chiusa l'ultima missione vinta. */
const RENOWN = 'regni-di-brace-fama'
export function carriedFame() {
  try { const v = Number(localStorage.getItem(RENOWN)); return Number.isFinite(v) ? Math.round(Math.max(-100, Math.min(100, v)) * FAME.carry) : 0 } catch { return 0 }
}
export function keepFame(v: number) { try { localStorage.setItem(RENOWN, String(Math.round(v))) } catch { /* archivio non disponibile */ } }
