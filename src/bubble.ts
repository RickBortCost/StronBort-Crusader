/** Il fumetto di chi parla: un cartiglio di pergamena, dentro lo schermo, che entra e svanisce piano. */
import { SPEECH } from './orders'

export function bubble(c: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, age: number) {
  c.save()
  c.font = '600 14px Georgia, serif'; c.textAlign = 'center'
  const w = c.measureText(text).width + 20, h = 24, mid = Math.max(w / 2 + 6, Math.min(width - w / 2 - 6, x)), top = Math.max(70, y - h - 8 - Math.min(1, age / .15) * 4)
  c.globalAlpha = Math.min(1, age / .12, (SPEECH - age) / .4)
  c.shadowColor = '#0009'; c.shadowBlur = 6; c.shadowOffsetY = 2
  c.fillStyle = '#efe2c4'; c.beginPath(); c.roundRect(mid - w / 2, top, w, h, 7)
  const tip = Math.max(mid - w / 2 + 12, Math.min(mid + w / 2 - 12, x)); c.moveTo(tip - 6, top + h - 1); c.lineTo(tip, top + h + 8); c.lineTo(tip + 6, top + h - 1); c.fill()
  c.shadowColor = 'transparent'; c.fillStyle = '#33210f'; c.fillText(text, mid, top + 17)
  c.restore()
}
