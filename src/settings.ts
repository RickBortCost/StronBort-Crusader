/** Preferenze del giocatore, conservate nel browser. */
import type { Cap } from './pace'

const KEY = 'regni-di-brace-opzioni'
export interface Settings { /** Dopo due sconfitte la stessa missione si fa più mite. */ help: boolean; quality: 'alta' | 'bassa'; music: boolean; sfx: boolean; voices: boolean; fog: boolean; /** I gradi del castello sbloccano gli edifici. */ ages: boolean; /** Viveri e stanchezza dalle difficoltà medie in su. */ supply: boolean; /** Vista 3D da girare, o quella fissa. */ view: '3d' | '2d'; /** Quanti fotogrammi al secondo al massimo. */ fps: Cap; /** Contatore in partita. */ meter: boolean; /** Colori dei regni leggibili da chi confonde rosso e verde. */ distinct: boolean; /** Testi più grandi. */ large: boolean }

function read(): Partial<Settings> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { return {} }
}
export const settings: Settings = { help: true, quality: 'alta', music: true, sfx: true, voices: true, fog: false, ages: false, supply: true, view: '3d', fps: 'auto', meter: false, distinct: false, large: false, ...read() }
export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* archivio non disponibile */ }
}
