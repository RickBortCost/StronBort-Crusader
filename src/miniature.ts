/** Anteprime di edifici e truppe per pulsanti e riquadri (vedi tools/render_menu.py). */
import names from './menu/miniature.json'
import sheet from './menu/miniature.webp'

const WIDE = 8, ROWS = Math.ceil(names.length / WIDE)
const SAME: Record<string, string> = { esploratore: 'incursore', minatore: 'geniere', salmeria: 'carovana' }
document.documentElement.style.setProperty('--miniature', `url(${sheet})`)
document.documentElement.style.setProperty('--miniature-size', `${WIDE * 100}% ${ROWS * 100}%`)

/** L'anteprima come HTML; vuoto se il nome non c'è. */
export function art(name: string) {
  const i = names.indexOf(SAME[name] ?? name)
  if (i < 0) return ''
  return `<span class="art" aria-hidden="true" style="background-position:${(i % WIDE) / (WIDE - 1) * 100}% ${Math.floor(i / WIDE) / (ROWS - 1) * 100}%"></span>`
}

/** L'anteprima che accompagna ogni voce dei menu. */
export const MENU_ART: Record<string, string> = {
  Continua: 'rocca', 'Subito in battaglia': 'incursore', Enciclopedia: 'arciere', Riprendi: 'rocca', Gioca: 'signore', Multigiocatore: 'cavaliere', Crea: 'torre', Salvataggi: 'granaio', 'Come si gioca': 'cappella', Opzioni: 'officina',
  Addestramento: 'picchiere', 'Seconda lezione': 'balestriere', Campagna: 'spadaccino', 'Le dodici province': 'rocca', 'Nuova conquista': 'catapulta',
  'Partite rapide': 'incursore', 'Sfida della settimana': 'bruto', 'Assedio a ondate': 'torre',
  'Piante di castello': 'muro', 'Editor di mappe': 'giardino', Ospita: 'taverna', Partecipa: 'porta', Trattative: 'mercato', 'Altro dispositivo': 'casa',
  Imprese: 'stendardo', Fotografia: 'giardino',
  'Menu principale': 'ponte', 'Abbandona la partita': 'ponte',
  guado: 'lanciere', scorta: 'ariete', colpo: 'signore', bastione: 'torre',
}
