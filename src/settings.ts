/** Preferenze del giocatore, conservate nel browser. */
const KEY = 'regni-di-brace-opzioni'
export interface Settings { quality: 'alta' | 'bassa'; music: boolean; sfx: boolean; voices: boolean; fog: boolean }

function read(): Partial<Settings> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { return {} }
}
export const settings: Settings = { quality: 'alta', music: true, sfx: true, voices: true, fog: false, ...read() }
export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* archivio non disponibile */ }
}
