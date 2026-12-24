/** Medaglia e tempo migliore di ogni missione e di ogni signore. */
const RECORDS = 'regni-di-brace-primati'
/** Secondi entro cui vale l'oro; fino al doppio l'argento. */
const PAR = [240, 360, 420, 600, 600, 540, 900, 900, 1200, 540, 1200, 660, 1500, 900, 1500, 1200, 1500, 2700]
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
export const medal = (i: number, t: number) => t <= PAR[i] ? 'oro' : t <= PAR[i] * 2 ? 'argento' : 'bronzo'

/** Obiettivi secondari raggiunti, uno per missione. */
export const hasBonus = (i: number) => records()[`b${i}`] !== undefined
export const keepBonus = (i: number) => keepRecord(`b${i}`, 1)
export const bonusCount = () => Object.keys(records()).filter(k => /^b\d+$/.test(k)).length
