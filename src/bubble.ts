/** Il fumetto di chi parla: un cartiglio di pergamena, dentro lo schermo, che entra e svanisce piano. */
import { SPEECH } from './orders'

/** Il cartiglio dell'ultima battuta, già disegnato: la tela del gioco (anche quella accelerata) ne posa solo l'immagine. */
let last: { text: string; tip: number; w: number; image: HTMLCanvasElement } | null = null
const H = 24, EDGE = 8

function scroll(text: string, tip: number, w: number) {
  const image = document.createElement('canvas'), c = image.getContext('2d')!
  image.width = (w + EDGE * 2) * 2; image.height = (H + 10 + EDGE * 2) * 2
  c.scale(2, 2); c.translate(EDGE, EDGE)
  c.shadowColor = '#0009'; c.shadowBlur = 6; c.shadowOffsetY = 2
  c.fillStyle = '#efe2c4'; c.beginPath(); c.roundRect(0, 0, w, H, 7)
  c.moveTo(tip - 6, H - 1); c.lineTo(tip, H + 8); c.lineTo(tip + 6, H - 1); c.fill()
  c.shadowColor = 'transparent'; c.fillStyle = '#33210f'; c.font = FONT; c.textAlign = 'center'; c.fillText(text, w / 2, 17)
  return image
}
const FONT = '600 14px Georgia, serif'
let ruler: CanvasRenderingContext2D | null = null

export function bubble(c: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, age: number) {
  const same = last?.text === text
  if (!ruler) { ruler = document.createElement('canvas').getContext('2d')!; ruler.font = FONT }
  const w = same ? last!.w : Math.ceil(ruler.measureText(text).width) + 20
  const mid = Math.max(w / 2 + 6, Math.min(width - w / 2 - 6, x)), top = Math.max(70, y - H - 8 - Math.min(1, age / .15) * 4)
  const tip = Math.round(Math.max(12, Math.min(w - 12, x - mid + w / 2)))
  if (!same || last!.tip !== tip) {
    if (last) (c as unknown as { release?(img: HTMLCanvasElement): void }).release?.(last.image)
    last = { text, tip, w, image: scroll(text, tip, w) }
  }
  c.globalAlpha = Math.max(0, Math.min(1, age / .12, (SPEECH - age) / .4))
  c.drawImage(last!.image, mid - w / 2 - EDGE, top - EDGE, w + EDGE * 2, H + 10 + EDGE * 2)
  c.globalAlpha = 1
}
