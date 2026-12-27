/** Le tele, la vista 3D e la risoluzione. */
import { settings } from './settings'
import { createGL } from './glcanvas'
import { sharpen, fetchSheets } from './sprites'
import { density } from './pace'
import { $, toast } from './ui'
import { app, coarse } from './app'

export const canvas = document.querySelector<HTMLCanvasElement>('#world')!
// con la qualità alta si disegna in WebGL; altrimenti, o se manca, con il canvas normale
export const ctx = (settings.quality === 'alta' && createGL(canvas)) || canvas.getContext('2d', { alpha: false })!
export async function open3d() {
  if (app.asked3d) return
  app.asked3d = app.opening = true
  try {
    const { createScene } = await import('./tre/scene')
    app.scene = await createScene($('tre') as HTMLCanvasElement, $('note') as HTMLCanvasElement, settings.quality === 'alta' && !coarse, settings.quality === 'alta')
  } catch (e) { console.warn(e) }
  app.opening = false
  if (!app.scene) { toast('La vista 3D non è disponibile su questo dispositivo: resta quella fissa'); release(sharpen()); void fetchSheets() }
}

/** Due punti per punto schermo bastano anche dove ce ne sono tre. */
export function pixelRatio() {
  if (settings.quality === 'bassa') return 1
  return density(innerWidth, innerHeight, devicePixelRatio)
}
export function resize() {
  const dpr = pixelRatio()
  canvas.width = innerWidth * dpr
  canvas.height = innerHeight * dpr
}
/** Quanti pixel disegna la vista 3D: se la scheda grafica fatica si cala, se avanza si risale. */
export const release = (list: HTMLImageElement[]) => { for (const img of list) (ctx as { release?: (i: HTMLImageElement) => void }).release?.(img) }
