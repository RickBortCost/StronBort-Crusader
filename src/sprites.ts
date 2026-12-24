/** Sprite pre-renderizzati (vedi tools/render_sprites.py). */
import atlas from './atlas.json'
import { C } from './draw'
import { settings } from './settings'

// l'impronta dell'atlante nell'indirizzo: la cache non serve mai fogli superati
declare const __ASSETS__: string
const frames = atlas as unknown as Record<string, number[]>
// in qualità bassa si caricano i fogli a metà risoluzione: un quarto della memoria
const half = settings.quality === 'bassa'
const sheets = Array.from({ length: 1 + Math.max(...Object.values(frames).map(f => f[6] ?? 0)) }, (_, i) => {
  const img = new Image()
  img.src = `./sprites${i}${half ? '-lo' : ''}.webp?v=${__ASSETS__}`
  return img
})

/** Disegna lo spicchio verticale `i` di `n` dello sprite, con l'origine in (x, y). */
export function spriteSlice(c: C, name: string, x: number, y: number, i: number, n: number, scale = 1) {
  const f = frames[name]
  if (!f) return
  // gli sprite sono a 2×, i soldati a 3× (ultimo valore dell'atlante)
  const [sx, sy, w, h, ox, oy, page = 0, res = 1] = f, k = scale / 2 / res, m = half ? .5 : 1
  const sheet = sheets[page]
  if (sheet.complete && sheet.naturalWidth)
    c.drawImage(sheet, (sx + w * i / n) * m, sy * m, w / n * m, h * m, x - ox * k + w * k * i / n, y - oy * k, w * k / n, h * k)
}

export const sprite = (c: C, name: string, x: number, y: number, scale = 1) => spriteSlice(c, name, x, y, 0, 1, scale)
