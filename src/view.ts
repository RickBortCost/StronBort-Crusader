/** Le tele, la vista 3D e la risoluzione. */
import { settings } from './settings'
import { createGL } from './glcanvas'
import { sharpen, fetchSheets } from './sprites'
import { density } from './pace'
import { $, toast } from './ui'
import { app, coarse } from './app'
import { diary, Thrift } from './guasti'

export const canvas = document.querySelector<HTMLCanvasElement>('#world')!
// con la qualità alta si disegna in WebGL; altrimenti, o se manca, con il canvas normale
export const ctx = (settings.quality === 'alta' && createGL(canvas)) || canvas.getContext('2d', { alpha: false })!
export const log = diary(localStorage, navigator.userAgent)
/** L'ultima volta si è chiuso da solo: la partita è salva, e la grafica si alleggerisce. */
export const fell = log.wake()
/** Le tavolette hanno tanti punti e poca memoria: di suo si parte dalla media, e si cambia in Opzioni. */
export let light = log.light(coarse && Math.min(screen.width, screen.height) >= 700 ? 1 : 0)
export function setLight(to: Thrift) { light = to; log.lighten(to); resize() }
let losses = 0
/** Chiamato quando il sistema toglie la scheda grafica al gioco. */
export const onLoss = { run: () => {} }
/** Una tela che ha perso la grafica non sempre la riottiene: se ne mette una nuova e si ricarica la scena, più leggera. */
function lost(e: Event) {
  e.preventDefault()
  losses++
  onLoss.run()
  for (const id of ['tre', 'note']) { const old = $(id); old.replaceWith(old.cloneNode(false)) }
  app.scene = null
  setLight(2)
  if (losses > 3) { toast('La vista 3D si interrompe troppo spesso: si passa a quella fissa', 5000); app.opening = false; return fallFlat() }
  toast('La grafica si è interrotta: la ricarico, più leggera', 4000)
  app.asked3d = false
}
/** Nella vista 3D la tela di quella fissa è ferma: non deve occupare decine di megabyte. */
export function spareFlat(on: boolean) {
  if (on ? canvas.width > 1 : canvas.width === 1) { if (on) canvas.width = canvas.height = 1; else resize() }
}
export async function open3d() {
  if (app.asked3d) return
  app.asked3d = app.opening = true
  const canvas = $('tre') as HTMLCanvasElement
  try {
    const { createScene } = await import('./tre/scene')
    canvas.addEventListener('webglcontextlost', lost, { once: true })
    const scene = await createScene(canvas, $('note') as HTMLCanvasElement, settings.quality === 'alta' && !coarse && !light, settings.quality === 'alta' && light < 2, light)
    if (canvas === $('tre')) app.scene = scene
  } catch (e) { console.warn(e) }
  if (canvas !== $('tre')) return      // persa mentre si caricava: ci pensa il giro dopo
  app.opening = false
  if (!app.scene) { toast('La vista 3D non è disponibile su questo dispositivo: resta quella fissa'); fallFlat() }
}
/** Senza la vista 3D servono i disegni di quella fissa. */
export function fallFlat() { app.scene = null; release(sharpen()); void fetchSheets() }

/** Due punti per punto schermo bastano anche dove ce ne sono tre. */
export function pixelRatio() {
  if (settings.quality === 'bassa') return 1
  return Math.min(light ? 1.5 : 2, density(innerWidth, innerHeight, devicePixelRatio))
}
export function resize() {
  const dpr = pixelRatio()
  canvas.width = innerWidth * dpr
  canvas.height = innerHeight * dpr
}
/** Quanti pixel disegna la vista 3D: se la scheda grafica fatica si cala, se avanza si risale. */
export const release = (list: HTMLImageElement[]) => { for (const img of list) (ctx as { release?: (i: HTMLImageElement) => void }).release?.(img) }
