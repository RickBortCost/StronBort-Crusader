/** Preferenze del giocatore, conservate nel browser. */
const KEY = 'regni-di-brace-opzioni'
export interface Settings { quality: 'alta' | 'bassa'; music: boolean; sfx: boolean; voices: boolean; fog: boolean; /** Viveri e stanchezza dalle difficoltà medie in su. */ supply: boolean; /** Vista 3D da girare, o quella fissa. */ view: '3d' | '2d' }

function read(): Partial<Settings> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { return {} }
}
export const settings: Settings = { quality: 'alta', music: true, sfx: true, voices: true, fog: false, supply: true, view: '3d', ...read() }
export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* archivio non disponibile */ }
}
