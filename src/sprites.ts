/** Sprite pre-renderizzati (vedi tools/render_sprites.py). */
import atlas from './atlas.json'
import { C } from './draw'
import { settings } from './settings'

// l'impronta dell'atlante nell'indirizzo: la cache non serve mai fogli superati
declare const __ASSETS__: string
const frames = atlas as unknown as Record<string, number[]>
// in qualità bassa si caricano i fogli a metà risoluzione: un quarto della memoria
// e anche per lo sfondo del menu, quando poi si gioca in 3D
let half = settings.quality === 'bassa' || settings.view === '3d'
const url = (i: number) => `./sprites${i}${half ? '-lo' : ''}.webp?v=${__ASSETS__}`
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
for (const name of ['rocca', 'muro0', 'pino0']) if (frames[name]) sheetOf(frames[name][6] ?? 0)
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

/** Disegna lo spicchio verticale `i` di `n` dello sprite, con l'origine in (x, y). */
export function spriteSlice(c: C, name: string, x: number, y: number, i: number, n: number, scale = 1) {
  const f = frames[name]
  if (!f) return
  // gli sprite sono a 2×, i soldati a 3× (ultimo valore dell'atlante)
  const [sx, sy, w, h, ox, oy, page = 0, res = 1] = f, k = scale / 2 / res, m = half ? .5 : 1
  const sheet = sheetOf(page)
  if (sheet.complete && sheet.naturalWidth)
    c.drawImage(sheet, (sx + w * i / n) * m, sy * m, w / n * m, h * m, x - ox * k + w * k * i / n, y - oy * k, w * k / n, h * k)
}

export const sprite = (c: C, name: string, x: number, y: number, scale = 1) => spriteSlice(c, name, x, y, 0, 1, scale)
