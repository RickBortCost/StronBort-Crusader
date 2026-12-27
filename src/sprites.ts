/** Sprite pre-renderizzati (vedi tools/render_sprites.py). */
import atlas from './atlas.json'
import { C } from './draw'
import { KEY, marked } from './mark'
import { settings } from './settings'

const frames = atlas as unknown as Record<string, number[]>
// in qualità bassa si caricano i fogli a metà risoluzione: un quarto della memoria
// e anche per lo sfondo del menu, quando poi si gioca in 3D
let half = settings.quality === 'bassa' || settings.view === '3d'
const url = (i: number) => marked(`sprites${i}${half ? '-lo' : ''}.webp`)
const COUNT = 1 + Math.max(...Object.values(frames).map(f => f[6] ?? 0))
/** Ogni foglio si carica la prima volta che serve: in memoria restano solo gli edifici e le truppe in campo. */
const sheets = new Map<number, HTMLImageElement>()
const used = new Map<number, number>()
function sheetOf(i: number) {
  let img = sheets.get(i)
  if (!img) {
    img = new Image()
    img.src = url(i)
    sheets.set(i, img)
  }
  used.set(i, performance.now())
  return img
}
if (settings.view === '2d') for (const name of ['rocca', 'muro0', 'pino0']) if (frames[name]) sheetOf(frames[name][6] ?? 0)
/** Lascia andare i fogli che nessuno disegna da un po'; ritorna quelli tolti. */
export function forgetSheets(idle = 60_000): HTMLImageElement[] {
  const gone: HTMLImageElement[] = [], now = performance.now()
  for (const [i, img] of sheets) if (now - used.get(i)! > idle) { sheets.delete(i); gone.push(img) }
  return gone
}
/** Si passa alla vista fissa: da qui in poi servono i fogli interi. Ritorna quelli da lasciare. */
export function sharpen(): HTMLImageElement[] {
  if (!half || settings.quality === 'bassa') return []
  half = false
  const gone = [...sheets.values()]; sheets.clear(); used.clear()
  return gone
}
export const sheetsInMemory = () => sheets.size
/** Fogli chiesti dal disegno e non ancora arrivati. */
export const waiting = () => { let n = 0; for (const img of sheets.values()) if (!img.complete) n++; return n }
let ready = 0
/** Immagini pronte sul totale; vuoto prima di cominciare o quando si risparmiano dati. */
export const loaded = () => ({ done: ready, total: COUNT })
let started = false
/** Mentre si guarda il menu il resto arriva in sottofondo, tre fogli per volta. */
export async function fetchSheets() {
  const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  if (started || saving) return
  started = true
  let next = 0
  const work = async () => {
    while (next < COUNT) {
      const i = next++, img = sheets.get(i)
      try { if (!(img?.complete && img.naturalWidth)) await (await fetch(url(i))).arrayBuffer() } catch { /* senza rete: ci riprova il disegno */ }
      ready++
    }
  }
  await Promise.all([work(), work(), work()])
}

/** Se lo sprite esiste nell'atlante. */
export const has = (name: string) => name in frames

const tinted = new Map<string, HTMLCanvasElement>()
/** Senza WebGL la figura si tinge una volta e si tiene da parte. */
function dyed(sheet: HTMLImageElement, key: string, sx: number, sy: number, w: number, h: number, dye: string) {
  let g = tinted.get(key)
  if (g) { tinted.delete(key); tinted.set(key, g); return g }
  g = document.createElement('canvas'); g.width = Math.max(1, Math.round(w)); g.height = Math.max(1, Math.round(h))
  const c = g.getContext('2d')!, [r, q, b] = [1, 3, 5].map(i => parseInt(dye.slice(i, i + 2), 16) / 255)
  c.drawImage(sheet, sx, sy, w, h, 0, 0, g.width, g.height)
  const im = c.getImageData(0, 0, g.width, g.height), d = im.data
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue
    let k = ((d[i + 2] - Math.max(d[i], d[i + 1])) / Math.max(1, d[i + 2]) - KEY.from) / (KEY.to - KEY.from)
    if (k <= 0) continue
    k = Math.min(1, k); k *= k * (3 - 2 * k)
    const l = (d[i] * .3 + d[i + 1] * .5 + d[i + 2] * .2) * KEY.lift
    d[i] += (r * l - d[i]) * k; d[i + 1] += (q * l - d[i + 1]) * k; d[i + 2] += (b * l - d[i + 2]) * k
  }
  c.putImageData(im, 0, 0)
  tinted.set(key, g)
  if (tinted.size > 700) tinted.delete(tinted.keys().next().value!)
  return g
}

/** Disegna lo spicchio verticale `i` di `n` dello sprite, con l'origine in (x, y). */
export function spriteSlice(c: C, name: string, x: number, y: number, i: number, n: number, scale = 1, dye?: string) {
  const f = frames[name]
  if (!f) return
  // gli sprite sono a 2×, i soldati a 3× (ultimo valore dell'atlante)
  const [sx, sy, w, h, ox, oy, page = 0, res = 1] = f, k = scale / 2 / res, m = half ? .5 : 1
  const sheet = sheetOf(page)
  if (!sheet.complete || !sheet.naturalWidth) return
  const gl = c as C & { dye?: string | null }
  if (dye && gl.dye === undefined) c.drawImage(dyed(sheet, name + dye + half, sx * m, sy * m, w * m, h * m, dye), x - ox * k, y - oy * k, w * k, h * k)
  else {
    if (dye) gl.dye = dye
    c.drawImage(sheet, (sx + w * i / n) * m, sy * m, w / n * m, h * m, x - ox * k + w * k * i / n, y - oy * k, w * k / n, h * k)
    if (dye) gl.dye = null
  }
}

export const sprite = (c: C, name: string, x: number, y: number, scale = 1, dye?: string) => spriteSlice(c, name, x, y, 0, 1, scale, dye)
