/** La cronaca finale: una pagina miniata con i nomi e i momenti della partita, da salvare o mandare. */
import { UNITS, UKind } from './data'
import { hash } from './draw'
import { tint } from './photo'

export interface Hero { id: number; kind: UKind; kills: number; alive: boolean }
export interface Deeds {
  title: string; /** Luogo e anno, se la partita ne ha. */ where?: string; you?: string
  won: boolean; time: number; foes: string[]; /** La rocca è caduta davvero, o si è persa solo la gara. */ fell?: boolean
  marks: { t: number; text: string }[]
  heroes: Hero[]; lost: number; recruited: number; razed: number; pop: number
  duel?: 'vinto' | 'perso'
}
const NAMES = ['Guido', 'Anselmo', 'Oberto', 'Lapo', 'Ruggero', 'Tancredi', 'Berto', 'Corrado', 'Ugo', 'Manfredi', 'Lotario', 'Gualtiero', 'Nello', 'Arduino', 'Folco', 'Rinaldo', 'Baldo', 'Iacopo', 'Sigieri', 'Ottone']
const BYNAMES = ['dal Ponte', 'il Rosso', 'Malaspada', 'del Mulino', 'Bracciolungo', 'il Muto', 'Tagliaferro', 'della Fonte', 'Senzaterra', 'il Vecchio', 'Occhio di Falco', 'del Guado', 'Mezzopane', 'il Lombardo', 'Buonavento']
const FAR: Partial<Record<string, string[]>> = {
  ottomani: ['Yusuf', 'Kemal', 'Iskender', 'Murad', 'Hamza', 'Orhan', 'Selim'], nord: ['Ulf', 'Sigurd', 'Halfdan', 'Torstein', 'Egil', 'Gunnar', 'Bjorn'], steppa: ['Temur', 'Bora', 'Chagan', 'Altan', 'Subedei', 'Kökö', 'Jelme'],
}
/** Ogni soldato ha un nome suo, sempre lo stesso. */
export function nameOf(h: Pick<Hero, 'id' | 'kind'>) {
  const far = FAR[UNITS[h.kind].people ?? ''], pick = (list: string[], k: number) => list[Math.floor(hash(h.id, k, 41) * list.length)]
  return far ? pick(far, 1) : `${pick(NAMES, 1)} ${pick(BYNAMES, 2)}`
}
const WORDS = ['nessuno', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici']
const listed = (a: string[]) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a.at(-1)
const withArticle = (n: string) => /^(Barone|Conte|Visir|Pascià|Khan)/.test(n) ? 'il ' + n : /^(Badessa|Dama)/.test(n) ? 'la ' + n : /^Jarl/.test(n) ? 'lo ' + n : n
const count = (n: number) => WORDS[n] ?? String(n)
const when = (t: number, end: number) => { const f = t / Math.max(1, end); return f < .2 ? 'In principio' : f < .45 ? 'Non molto dopo' : f < .7 ? 'A metà della guerra' : f < .9 ? 'Verso la fine' : 'All’ultimo' }

/** I titoli della cronaca, raccontati al passato. */
const PAST: [RegExp, string][] = [
  [/^Siete accerchiati$/, 'il nemico chiuse il cerchio attorno alle mura'], [/^L’assedio è rotto$/, 'il cerchio si spezzò'], [/^Cade il vostro signore$/, 'cadde il nostro signore, e per un poco nessuno parlò'],
  [/^Cade il signore di (.*)$/, 'cadde il signore di $1'], [/^Cade la vostra rocca$/, 'cadde la nostra rocca'], [/^Cade la rocca di (.*)$/, 'cadde la rocca di $1'], [/^Si apre una breccia nelle vostre mura$/, 'le mura si aprirono, e fu combattuto tra le pietre'],
  [/^Vincete il duello$/, 'i signori si sfidarono, e vinse il nostro'], [/^Perdete il duello$/, 'i signori si sfidarono, e il nostro ebbe la peggio'], [/^Ondata (\d+)$/, 'arrivò l’ondata $1'], [/^(.*) preso$/, 'i nostri presero questo luogo: $1'], [/^(.*) perso$/, 'fu perduto questo luogo: $1'],
]

/** Il testo, in capoversi: il primo comincia con la lettera miniata. */
export function tell(d: Deeds): string[] {
  const min = Math.max(1, Math.round(d.time / 60)), foes = d.foes.length ? listed(d.foes.map(withArticle)) : 'uomini venuti da fuori'
  const out = [`Si narra che ${d.where ? '' : 'in quella terra '}${d.you ?? 'un signore di cui questa carta tace il nome'} ${d.you?.match(/^(i|gli|le|l’esercito) /) && !d.you.startsWith('l’esercito') ? 'si trovarono' : 'si trovò'} in guerra contro ${foes}. La contesa durò ${min === 1 ? 'un minuto' : `${count(min)} minuti`} di clessidra, e ${count(d.lost)} ${d.lost === 1 ? 'uomo non tornò' : d.lost ? 'uomini non tornarono' : 'fu pianto, che è cosa rara'}${d.lost ? ' a casa' : ''}.`]
  if (d.recruited > 0) out.push(`${d.recruited === 1 ? 'Un uomo prese' : `${count(d.recruited).replace(/^./, c => c.toUpperCase())} uomini presero`} le armi, e ${d.razed === 0 ? 'nessun tetto andò perduto' : d.razed === 1 ? 'un edificio andò perduto' : `${count(d.razed)} edifici andarono perduti`}. Il pane, a sentire i fornai, non bastava mai.`)
  // i momenti che contano, uno per tempo
  const seen = new Set<string>(), told: string[] = []
  for (const m of d.marks) {
    const w = when(m.t, d.time), said = PAST.find(([from]) => from.test(m.text)), text = said ? m.text.replace(...said) : m.text.charAt(0).toLowerCase() + m.text.slice(1)
    if (seen.has(m.text) || told.length >= 5) continue
    seen.add(m.text)
    told.push(told.some(t => t.startsWith(w)) ? `poi ${text}` : `${w} ${text}`)
  }
  if (told.length) out.push(told.reduce((s, t) => s + (t.startsWith('poi') ? '; ' : s ? '. ' : '') + t, '') + '.')
  const best = d.heroes.filter(h => h.kills > 0).slice(0, 3)
  if (best.length) out.push(best.map((h, i) => `${nameOf(h)}, ${UNITS[h.kind].name.toLowerCase()}, ${i ? 'ne abbatté' : 'abbatté'} ${count(h.kills)}${i ? '' : h.kills === 1 ? ' nemico' : ' nemici'}${h.alive ? '' : ' e là rimase'}`).join('; ') + '. Di loro si ricordi il nome.')
  if (d.duel) out.push(d.duel === 'vinto' ? 'I due signori si batterono davanti agli eserciti, e il nostro lasciò all’altro la vita e la vergogna.' : 'I due signori si batterono davanti agli eserciti. Del nostro si dirà che scese in campo, e basti questo.')
  out.push(d.won ? `Così la rocca restò a chi l’aveva difesa, con ${Math.floor(d.pop)} anime tra le mura. Chi scrive c’era, e aveva freddo.` : `${d.fell === false ? 'Così la guerra fu perduta' : 'Così la rocca cadde'}. Ma la brace, sotto la cenere, si spegne per ultima.`)
  return out
}

type C = CanvasRenderingContext2D
export const PAGE = { w: 1240, h: 1754 }
const INK = '#2f2014', RED = '#8e2a1c', BLUE = '#23406e', GREEN = '#4c6236'
const FACE = '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif'

function gold(c: C, x: number, y: number, w: number, h: number) {
  const g = c.createLinearGradient(x, y, x + w, y + h)
  for (const [k, v] of [[0, '#8f6a1e'], [.3, '#e2bd5c'], [.48, '#fbe9a6'], [.6, '#c9992f'], [1, '#8a641b']] as const) g.addColorStop(k, v)
  return g
}
/** Un tralcio che si avvolge su sé stesso, con foglie e bacche. */
function vine(c: C, x: number, y: number, size: number, turn: number, seed: number) {
  c.save(); c.translate(x, y); c.scale(size, size * turn); c.lineCap = 'round'
  const at = (k: number) => { const a = k * 9.4 + hash(seed, 1) * 6, r = 1 - k * .86; return [Math.cos(a) * r, Math.sin(a) * r] as const }
  for (let i = 0; i < 60; i++) { const [ax, ay] = at(i / 60), [bx, by] = at((i + 1) / 60); c.strokeStyle = GREEN; c.lineWidth = .11 * (1 - i / 60) + .03; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke() }
  for (let i = 2; i < 13; i++) {
    const k = i / 14, [px, py] = at(k), [qx, qy] = at(k + .02), a = Math.atan2(qy - py, qx - px) + (i % 2 ? 1.1 : -1.1), s = .34 * (1 - k * .6) * (.8 + hash(seed, i) * .5)
    c.save(); c.translate(px, py); c.rotate(a)
    c.fillStyle = [RED, BLUE, GREEN, '#b98a2c'][Math.floor(hash(seed, i, 3) * 4)]
    c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(s * .3, -s * .55, s * .8, -s * .4, s, 0); c.bezierCurveTo(s * .8, s * .4, s * .3, s * .55, 0, 0); c.fill()
    c.strokeStyle = '#f3e4bd99'; c.lineWidth = .02; c.beginPath(); c.moveTo(s * .1, 0); c.lineTo(s * .85, 0); c.stroke()
    c.restore()
    if (i % 3 === 0) { c.fillStyle = '#d6a83c'; c.beginPath(); c.arc(px + Math.cos(a) * -.16, py + Math.sin(a) * -.16, .055, 0, 7); c.fill() }
  }
  c.restore()
}
function parchment(c: C) {
  const { w, h } = PAGE
  c.fillStyle = '#ead9b4'; c.fillRect(0, 0, w, h)
  for (let i = 0; i < 90; i++) {
    const x = hash(i, 1, 9) * w, y = hash(i, 2, 9) * h, r = 60 + hash(i, 3, 9) * 260, g = c.createRadialGradient(x, y, 0, x, y, r), dark = hash(i, 4, 9) > .5
    g.addColorStop(0, dark ? '#a97b3a18' : '#fff6da22'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // pori e fibre della pelle
  for (let i = 0; i < 5200; i++) { c.fillStyle = hash(i, 5, 9) > .5 ? '#6b451b16' : '#fffbe81c'; c.fillRect(hash(i, 6, 9) * w, hash(i, 7, 9) * h, 1 + hash(i, 8, 9) * 3, 1) }
  const edge = c.createRadialGradient(w / 2, h / 2, w * .5, w / 2, h / 2, h * .62)
  edge.addColorStop(0, '#0000'); edge.addColorStop(1, '#5a34129e'); c.fillStyle = edge; c.fillRect(0, 0, w, h)
}
/** Le parole vanno a capo da sole; ritorna dove finisce il testo. */
function lines(c: C, text: string, x: number, y: number, wide: number, step: number, indent: (y: number) => number) {
  let line = ''
  const put = (last: boolean) => {
    const off = indent(y), words = line.trim().split(' '), room = wide - off, size = words.reduce((n, w) => n + c.measureText(w).width, 0)
    // giustificato, come lo scriverebbe un copista
    const gap = last || words.length < 2 ? c.measureText(' ').width : (room - size) / (words.length - 1)
    let at = x + off
    for (const w of words) { c.fillText(w, at, y); at += c.measureText(w).width + gap }
    y += step; line = ''
  }
  for (const w of text.split(' ')) { if (line && c.measureText(line + w).width > wide - indent(y)) put(false); line += w + ' ' }
  if (line) put(true)
  return y
}
/** Disegna la pagina; `picture` è il campo alla fine della battaglia. */
export function illuminate(canvas: HTMLCanvasElement, d: Deeds, picture: HTMLCanvasElement | null) {
  const { w, h } = PAGE, c = canvas.getContext('2d')
  canvas.width = w; canvas.height = h
  if (!c) return
  parchment(c)
  const L = 210, R = w - 110, wide = R - L
  // la sbarra d'oro a sinistra, da cui partono i tralci
  for (const [x, width, fill] of [[118, 26, gold(c, 118, 90, 26, h - 180)], [148, 9, RED], [104, 9, BLUE]] as const) { c.fillStyle = fill; c.fillRect(x, 90, width, h - 180) }
  c.strokeStyle = INK; c.lineWidth = 1.5; for (const x of [104, 118, 144, 157]) { c.beginPath(); c.moveTo(x, 90); c.lineTo(x, h - 90); c.stroke() }
  // il fusto che lega un tralcio all'altro
  c.strokeStyle = GREEN; c.lineCap = 'round'; c.lineWidth = 6
  c.beginPath(); for (let i = 0; i <= 140; i++) c.lineTo(84 + Math.sin(i * .19) * 30, 120 + i * (h - 230) / 140); c.stroke()
  c.lineWidth = 5; for (const [y, amp] of [[h - 84, 24], [66, 18]]) { c.beginPath(); for (let i = 0; i <= 120; i++) c.lineTo(190 + i * (R - 190) / 120, y + Math.sin(i * .21) * amp); c.stroke() }
  for (let i = 0; i < 9; i++) vine(c, 78 + (i % 2) * 12, 150 + i * 178, 58 + hash(i, 3) * 16, i % 2 ? 1 : -1, i + 1)
  for (let i = 0; i < 7; i++) vine(c, 230 + i * 148, h - 84, 46 + hash(i, 7) * 12, i % 2 ? 1 : -1, i + 20)
  for (let i = 0; i < 6; i++) vine(c, 260 + i * 160, 66, 38 + hash(i, 8) * 8, i % 2 ? 1 : -1, i + 40)
  c.textAlign = 'center'; c.fillStyle = RED; c.font = `bold 58px ${FACE}`
  let size = 58
  while (c.measureText(d.title).width > wide && size > 30) c.font = `bold ${size -= 2}px ${FACE}`
  c.fillText(d.title, (L + R) / 2, 178)
  c.fillStyle = INK; c.font = `italic 28px ${FACE}`; if (d.where) c.fillText(d.where, (L + R) / 2, 218)
  // la miniatura
  const top = 246, high = 560
  c.fillStyle = gold(c, L, top, wide, high); c.fillRect(L, top, wide, high)
  c.strokeStyle = INK; c.lineWidth = 3; c.strokeRect(L, top, wide, high)
  c.fillStyle = BLUE; c.fillRect(L + 14, top + 14, wide - 28, high - 28)
  if (picture?.width) {
    const small = document.createElement('canvas'), iw = small.width = wide - 44, ih = small.height = high - 44, s = small.getContext('2d')!
    const k = Math.max(iw / picture.width, ih / picture.height), sw = iw / k, sh = ih / k
    s.drawImage(picture, (picture.width - sw) / 2, (picture.height - sh) / 2, sw, sh, 0, 0, iw, ih)
    // colori stesi a mano: pochi toni, un velo caldo
    const im = s.getImageData(0, 0, iw, ih), px = im.data
    const warm = new Uint8ClampedArray(px); tint(warm, 'pergamena')
    for (let i = 0; i < px.length; i++) if (i % 4 !== 3) px[i] = Math.round((px[i] * 1.12 * .62 + warm[i] * .38) / 14) * 14
    s.putImageData(im, 0, 0)
    c.drawImage(small, L + 22, top + 22)
  }
  c.strokeStyle = '#f6e3a4'; c.lineWidth = 2; c.strokeRect(L + 22, top + 22, wide - 44, high - 44)
  // il testo, con la lettera miniata
  const text = tell(d), y0 = top + high + 58, box = 128
  c.fillStyle = gold(c, L, y0 - 30, box, box); c.fillRect(L, y0 - 30, box, box)
  c.fillStyle = BLUE; c.fillRect(L + 8, y0 - 22, box - 16, box - 16)
  c.save(); c.beginPath(); c.rect(L + 8, y0 - 22, box - 16, box - 16); c.clip(); vine(c, L + 36, y0 + 60, 36, 1, 71); vine(c, L + 96, y0 + 8, 36, -1, 72); c.restore()
  c.strokeStyle = INK; c.strokeRect(L, y0 - 30, box, box)
  c.textAlign = 'center'; c.font = `bold 118px ${FACE}`; c.lineWidth = 7; c.strokeStyle = '#3a1a0c'; c.strokeText(text[0][0], L + box / 2, y0 + 74); c.fillStyle = gold(c, L, y0 - 20, box, box); c.fillText(text[0][0], L + box / 2, y0 + 74)
  c.textAlign = 'left'; c.fillStyle = INK
  // il carattere più grande che sta nella pagina
  const room = h - 190 - y0
  let y = y0, step = 0, font = 46
  for (; font > 20; font--) {
    c.font = `${font}px ${FACE}`; step = font * 1.36
    const rows = text.reduce((n, t, i) => n + Math.ceil((c.measureText(t).width + (i ? 34 : (box + 16) * Math.ceil(box / step))) / wide + .3) + .28, 0)
    if (rows * step < room) break
  }
  text.forEach((t, i) => {
    if (i) { c.fillStyle = i % 2 ? RED : BLUE; c.fillText('¶', L, y); c.fillStyle = INK }
    y = lines(c, i ? t : t.slice(1), L, y, wide, step, at => i ? at === y ? 34 : 0 : at < y0 + box - 26 ? box + 16 : 0) + step * .28
  })
  c.textAlign = 'right'; c.font = `italic 22px ${FACE}`; c.fillStyle = '#6a4a26'
  c.fillText('Regni di Brace', R, h - 142)
}
