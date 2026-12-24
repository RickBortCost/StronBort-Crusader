import type { Cost } from './data'
import { Res } from './data'

export type Icon = Res | 'abitanti' | 'animo'

const PATHS: Record<Icon, string> = {
  // tronchi
  legno: '<g stroke="#2b1a0c"><rect x="1" y="3" width="11" height="5" rx="2" fill="#8a5a2b"/><rect x="3" y="9" width="11" height="5" rx="2" fill="#7a4c22"/><ellipse cx="12" cy="5.5" rx="2" ry="2.5" fill="#d9a866"/><ellipse cx="14" cy="11.5" rx="1.7" ry="2.5" fill="#d9a866"/></g>',
  // blocco squadrato
  pietra: '<g stroke="#26262a" stroke-linejoin="round"><path d="M2 6 8 3l6 3-6 3z" fill="#d2d3d6"/><path d="M2 6v5l6 3V9z" fill="#9a9ca2"/><path d="M14 6v5l-6 3V9z" fill="#73757c"/></g>',
  // pagnotta
  pane: '<path d="M1.5 11c0-4 3-6.5 6.500-6.500s6.500 2.500 6.500 6.500c0 1-1 1.500-2 1.500h-9c-1 0-2-.5-2-1.500z" fill="#d9953f" stroke="#4a2a0c"/><path d="M5 6.500 6.500 9M8 5.500 9.500 8.500M11 6.500 12 8.500" stroke="#f7d999" stroke-width="1.200" fill="none"/>',
  // monete
  oro: '<g fill="#f2c542" stroke="#6b4a08"><ellipse cx="6" cy="12" rx="4.500" ry="2"/><ellipse cx="6" cy="9.500" rx="4.500" ry="2"/><circle cx="10.500" cy="6" r="4.500"/><circle cx="10.500" cy="6" r="2.200" fill="none"/></g>',
  ferro: '<g stroke="#20242c"><path d="M1.500 12 4 7h8l2.500 5z" fill="#8c96a8"/><path d="M4 7 5 4.500h6L12 7z" fill="#c4ccda"/></g>',
  grano: '<g stroke="#8a6a12" fill="#e8c24a"><path d="M8 15V6" stroke-width="1.500"/><ellipse cx="8" cy="3.500" rx="1.800" ry="2.800"/><ellipse cx="5" cy="7" rx="1.500" ry="2.600" transform="rotate(-30 5 7)"/><ellipse cx="11" cy="7" rx="1.500" ry="2.600" transform="rotate(30 11 7)"/></g>',
  farina: '<path d="M4 4h8l-1.500 2c3 2 3.500 4 3.500 6 0 2-2 2.500-6 2.500S2 14 2 12c0-2 .5-4 3.500-6z" fill="#efe9da" stroke="#6b5a3a"/>',
  archi: '<g fill="none"><path d="M4 1.500c8 2 8 11 0 13" stroke="#a8713a" stroke-width="2"/><path d="M4 1.500v13" stroke="#eee" stroke-width=".8"/><path d="M2 8h12m-3-2 3 2-3 2" stroke="#d8d8d8" stroke-width="1.200"/></g>',
  lance: '<g stroke-width="1.600"><path d="M2 14 11 5" stroke="#a8713a"/><path d="M10 3.500 14.500 1.500 12.500 6z" fill="#d5dae2" stroke="#444" stroke-width=".8"/></g>',
  spade: '<g stroke="#333" stroke-width=".8"><path d="M14 1.500 13.500 5 7 11.500 4.500 9 11 2.500z" fill="#d5dae2"/><path d="M3 8 8 13 7 14 2 9z" fill="#c9a23a"/><path d="M4 11 1.500 13.500 2.500 14.500 5 12z" fill="#7a4c22"/></g>',
  abitanti: '<g fill="#e8d3a8" stroke="#2b1a0c"><circle cx="8" cy="4.500" r="3"/><path d="M2.500 14.500c0-4 2.500-6 5.500-6s5.500 2 5.500 6z"/></g>',
  animo: '<path d="M8 14C3 10.500 1.500 8 1.500 5.500a3.300 3.300 0 0 1 6.500-1 3.300 3.300 0 0 1 6.500 1C14.500 8 13 10.500 8 14z" fill="#d8503c" stroke="#3d100a"/>',
}

const NAMES: Record<Icon, string> = { legno: 'Legno', pietra: 'Pietra', pane: 'Pane', oro: 'Oro', ferro: 'Ferro', grano: 'Grano', farina: 'Farina', archi: 'Archi', lance: 'Lance', spade: 'Spade', abitanti: 'Abitanti', animo: 'Animo' }

export const icon = (k: Icon) =>
  `<svg class="ico" viewBox="0 0 16 16" role="img" aria-label="${NAMES[k]}"><title>${NAMES[k]}</title>${PATHS[k]}</svg>`

/** Un costo con le icone delle risorse. */
export const price = (c: Cost) => Object.entries(c).map(([r, n]) => `<span class="qty">${icon(r as Icon)}${n}</span>`).join(' ')
