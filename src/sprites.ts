/** Sprite pre-renderizzati (vedi tools/render_sprites.py). */
import atlas from './atlas.json'
import { C } from './draw'

// l'impronta dell'atlante nell'indirizzo: la cache non serve mai fogli superati
declare const __ASSETS__: string
const frames = atlas as unknown as Record<string, number[]>
const sheets = Array.from({ length: 1 + Math.max(...Object.values(frames).map(f => f[6] ?? 0)) }, (_, i) => {
  const img = new Image()
  img.src = `./sprites${i}.webp?v=${__ASSETS__}`
  return img
})

/** Disegna lo sprite con l'origine in (x, y). Gli sprite sono a 2×, i soldati a 3× (ultimo valore dell'atlante). */
export function sprite(c: C, name: string, x: number, y: number, scale = 1) {
  const f = frames[name]
  if (!f) return
  const [sx, sy, w, h, ox, oy, page = 0, res = 1] = f, k = scale / 2 / res
  const sheet = sheets[page]
  if (sheet.complete && sheet.naturalWidth) c.drawImage(sheet, sx, sy, w, h, x - ox * k, y - oy * k, w * k, h * k)
}
