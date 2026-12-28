/** Dove gira e quanto contiene questa copia: sito, applicazione per computer, versione dimostrativa. */
import type { LordId } from './data'

declare const __DEMO__: boolean, __LINGUE__: boolean
/** Versione dimostrativa: `DEMO=1 npm run build`. */
export const DEMO = typeof __DEMO__ !== 'undefined' && __DEMO__
/** Accanto a questa pagina c'è quella nell'altra lingua (solo dopo la build). */
export const TONGUES = typeof __LINGUE__ !== 'undefined' && __LINGUE__
/** Dentro l'applicazione (desktop/main.cjs). */
export const APP = typeof location !== 'undefined' && location.protocol === 'app:'
/** Che cosa si gioca nella dimostrativa. */
export const TRIAL = { missions: 5, lords: ['fango', 'ferro'] as LordId[] }

/** L'indirizzo da mandare agli altri: quello dell'applicazione fuori di qui non si apre. */
export const home = () => APP ? 'https://rickbortcost.github.io/StronBort-Crusader/' : location.href
export function switchTongue() {
  const next = document.documentElement.lang === 'en' ? 'it' : 'en'
  try { localStorage.setItem('emberfief-lingua', next) } catch { /* vale fino alla prossima apertura */ }
  location.href = (next === 'en' ? 'en.html' : 'index.html') + location.search
}
