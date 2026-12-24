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
  abitanti: '<g fill="#e8d3a8" stroke="#2b1a0c"><circle cx="8" cy="4.500" r="3"/><path d="M2.500 14.500c0-4 2.500-6 5.500-6s5.500 2 5.500 6z"/></g>',
  animo: '<path d="M8 14C3 10.500 1.500 8 1.500 5.500a3.300 3.300 0 0 1 6.500-1 3.300 3.300 0 0 1 6.500 1C14.500 8 13 10.500 8 14z" fill="#d8503c" stroke="#3d100a"/>',
}

const NAMES: Record<Icon, string> = { legno: 'Legno', pietra: 'Pietra', pane: 'Pane', oro: 'Oro', abitanti: 'Abitanti', animo: 'Animo' }

export const icon = (k: Icon) =>
  `<svg class="ico" viewBox="0 0 16 16" role="img" aria-label="${NAMES[k]}"><title>${NAMES[k]}</title>${PATHS[k]}</svg>`
