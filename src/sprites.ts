/** Sprite pre-renderizzati (vedi tools/render_sprites.py). */
import atlas from './atlas.json'
import { C } from './draw'

const sheet = new Image()
sheet.src = './sprites.webp'

const frames = atlas as unknown as Record<string, [number, number, number, number, number, number]>

/** Disegna lo sprite con l'origine in (x, y). Gli sprite sono renderizzati a 2×. */
export function sprite(c: C, name: string, x: number, y: number, scale = 1) {
  const f = frames[name]
  if (!f || !sheet.complete || !sheet.naturalWidth) return
  const [sx, sy, w, h, ox, oy] = f, k = scale / 2
  c.drawImage(sheet, sx, sy, w, h, x - ox * k, y - oy * k, w * k, h * k)
}
