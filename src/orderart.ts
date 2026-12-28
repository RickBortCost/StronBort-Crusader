/** I disegni sui pulsanti degli ordini: che cosa cambia si vede prima di leggere. */
import type { DeedId, RuleId } from './bylaws'
import type { FeastId } from './feasts'
import type { WareId } from './data'
import { icon, Icon } from './icons'

const svg = (body: string) => `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true">${body}</svg>`
const few = (k: Icon, n: number) => icon(k).repeat(n).replace(/ role="img" aria-label="[^"]*"/g, ' aria-hidden="true"').replace(/<title>[^<]*<\/title>/g, '')
const tint = (html: string, filter: string) => `<i style="filter:${filter}">${html}</i>`
const BOWL = svg('<path d="M1.5 7h13c0 4-2.5 6.5-6.5 6.500S1.5 11 1.5 7z" fill="#7a4c22" stroke="#2b1a0c"/><ellipse cx="8" cy="7" rx="6.5" ry="1.8" fill="#3a2412" stroke="#2b1a0c"/>')
const HALF = `<i style="clip-path:inset(0 50% 0 0)">${few('pane', 1)}</i>`
const mug = (beer: string, foam: number) => svg(`<path d="M11 6h2.500v5H11" fill="none" stroke="#8a5a2b" stroke-width="1.5"/><path d="M2.5 4h8.500v9.500c0 .6-.5 1-1 1h-6.500c-.5 0-1-.4-1-1z" fill="${beer}" stroke="#2b1a0c"/><path d="M2.5 8h8.500M2.5 11.500h8.5" stroke="#2b1a0c" stroke-width=".7"/>${foam ? `<path d="M2 4.500c0-${foam} 2-${foam} 3-${foam * .7} 1-1 3-1 3.5 0 1.5-.5 3 .2 3 ${foam * .7}z" fill="#f6efdc" stroke="#8b7a58" stroke-width=".6"/>` : ''}`)
const BARS = svg('<path d="M2 15V6c0-3 2.5-5 6-5s6 2 6 5v9z" fill="#17120d" stroke="#8b8f96"/><path d="M5 2v13M8 1v14M11 2v13M2 8.500h12" stroke="#aab0ba" stroke-width="1.2"/>')
const HAMMER = svg('<path d="M7 6 8.8 7 5 15 3 14z" fill="#8a5a2b" stroke="#2b1a0c" stroke-width=".7"/><path d="M4.5 3 12 6.5 10.5 9.5 3 6z" fill="#aab0ba" stroke="#20242c"/>')
const PICK = svg('<path d="M7.3 4.500h1.700L8.7 15H7z" fill="#8a5a2b" stroke="#2b1a0c" stroke-width=".7"/><path d="M1 7C3 3.5 5.5 2.5 8 2.500S13 3.5 15 7c-2.5-2-4.5-2.5-7-2.500S3.5 5 1 7z" fill="#aab0ba" stroke="#20242c" stroke-width=".8"/>')
const BOOT = svg('<path d="M5 1.500h5v7.500l4 2c.7.4 1 1 1 2.500H5z" fill="#8a5a2b" stroke="#2b1a0c"/><path d="M5 3.500h5M4.5 13.500H15" stroke="#2b1a0c"/><path d="M.5 5H3M.5 8H3M.5 11H3" stroke="#e6d9bc" stroke-width="1.2"/>')
const STAR = svg('<path d="m8 1 2.1 4.6 4.9.500-3.7 3.3 1.1 4.900L8 11.800l-4.4 2.5 1.1-4.900L1 6.100l4.9-.500z" fill="#f2c542" stroke="#6b4a08"/>')

const RULE: Record<RuleId, string[]> = {
  razioni: [BOWL, HALF, few('pane', 1), few('pane', 2)],
  scorta: ['', few('pane', 1), few('pane', 2), few('pane', 3)],
  farina: [tint(few('pane', 1), 'brightness(.5)'), few('pane', 1), tint(few('pane', 1), 'saturate(.35) brightness(1.5)')],
  mescita: [mug('#d9c89a', 0), mug('#c98a2e', 2), mug('#a8641c', 3) + mug('#a8641c', 3)],
  dazio: [few('animo', 1), few('oro', 1), few('oro', 3)],
  lavori: [BARS, HAMMER, PICK],
  pedaggio: [few('animo', 1), few('oro', 1), few('oro', 3)],
  scuola: [BOOT, few('spade', 1), few('spade', 1) + STAR],
}
/** Le merci del mercante di stagione. */
export const WARE_ART: Record<WareId, string> = { sementi: 'fattoria', destriero: 'cavaliere', spezie: 'bazar', falcone: 'esploratore', damasco: 'fabbro', teriaca: 'ospedale', pellicce: 'bazar', reliquia: 'cappella' }
/** Il disegno di una scelta, sopra al suo nome. */
export const ruleArt = (id: RuleId, i: number) => RULE[id][i] ? `<span class="hint">${RULE[id][i]}</span>` : ''
/** La miniatura di un'azione o di una festa; il doppio turno prende quella del suo edificio. */
export const DEED_ART: Record<Exclude<DeedId, 'turno'> | FeastId, string> = {
  battuta: 'cacciatore', carovana: 'carovana', scorta: 'cavaliere', nave: 'nave', galea: 'galea', scafo: 'galeaF', remi: 'nave', balistone: 'balista', pelli: 'pozzo', mangano: 'catapulta', scale: 'scala', rientro: 'cantiere', brulotto: 'brulotto', catena: 'catena', granai: 'granaio', dicerie: 'taverna', reclutatore: 'casa', decima: 'mercato', veglia: 'sacello', piazza: 'palco', interroga: 'prigione', esempio: 'gogna', erbe: 'giardino', leva: 'lanciere', filo: 'fabbro',
  banchetto: 'tavolata', processione: 'sacello', torneo: 'cavaliere',
}
