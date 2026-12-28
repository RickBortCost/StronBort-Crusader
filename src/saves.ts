/** Caselle di salvataggio e file da portare altrove. */
import { Game, State } from './game'
import { clean } from './clean'

export const SLOTS = 3
const key = (n: number) => `regni-di-brace-slot-${n}`
export interface Slot { date: string; label: string; state: State; /** Miniatura del castello. */ image?: string }

export function readSlot(n: number): Slot | null {
  try { return JSON.parse(localStorage.getItem(key(n)) ?? 'null') } catch { return null }
}
export function writeSlot(n: number, state: State, label: string, image?: string | null) {
  try {
    localStorage.setItem(key(n), JSON.stringify({ date: new Date().toLocaleString('it-IT'), label, state, image: image ?? undefined } satisfies Slot))
    return true
  } catch { return false }
}

/** Una partita ricostruita da uno stato salvato, o null se non è valido. */
export function restore(state: unknown): Game | null {
  const s = state as State | null
  if (!s || ![2, 3, 4, 5].includes(s.v as number) || !Array.isArray(s.players) || !Array.isArray(s.buildings) || !Array.isArray(s.units)) return null
  try { return new Game(clean(structuredClone(s))) } catch { return null }
}

export function download(name: string, data: unknown) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function upload(most = 2_000_000): Promise<unknown> {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file || file.size > most) return resolve(null)
      try { resolve(JSON.parse(await file.text())) } catch { resolve(null) }
    }
    input.click()
  })
}

const SHOT = 'regni-di-brace-ritratto'
/** Finisce nella pagina: si accetta solo un'immagine. */
export const safe = (v: unknown) => typeof v === 'string' && v.length < 90_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null
export function keepPortrait(image: string | null) {
  try { if (image) localStorage.setItem(SHOT, JSON.stringify(image)) } catch { /* archivio pieno: si resta senza */ }
}
export function lastPortrait() {
  try { return safe(JSON.parse(localStorage.getItem(SHOT) ?? 'null')) } catch { return null }
}
