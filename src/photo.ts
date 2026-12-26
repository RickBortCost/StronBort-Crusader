/** Fotografie del regno: il campo senza comandi, su carta naturale o su pergamena. */
export type Paper = 'naturale' | 'pergamena' | 'incisione'
export const PAPERS: Paper[] = ['naturale', 'pergamena', 'incisione']

/** I colori della carta scelta, punto per punto: così vale anche dove i filtri della tela mancano. */
export function tint(px: Uint8ClampedArray, paper: Paper) {
  if (paper === 'naturale') return
  for (let i = 0; i < px.length; i += 4) {
    let l = (px[i] * .3 + px[i + 1] * .59 + px[i + 2] * .11) / 255
    if (paper === 'incisione') l = Math.max(0, Math.min(1, (l - .5) * 1.7 + .55))
    const [r, g, b] = paper === 'pergamena' ? [.16 + l * .84, .1 + l * .74, .05 + l * .53] : [.09 + l * .84, .07 + l * .8, .06 + l * .68], k = paper === 'pergamena' ? .82 : 1
    px[i] = px[i] * (1 - k) + r * 255 * k; px[i + 1] = px[i + 1] * (1 - k) + g * 255 * k; px[i + 2] = px[i + 2] * (1 - k) + b * 255 * k
  }
}
/** Sovrappone le tele, tinge, scurisce i bordi e firma. */
export function develop(sheets: HTMLCanvasElement[], paper: Paper, caption: string): Promise<Blob | null> {
  const out = document.createElement('canvas'), w = out.width = sheets[0].width, h = out.height = sheets[0].height, c = out.getContext('2d')
  if (!c) return Promise.resolve(null)
  for (const s of sheets) c.drawImage(s, 0, 0, w, h)
  if (paper !== 'naturale') { const im = c.getImageData(0, 0, w, h); tint(im.data, paper); c.putImageData(im, 0, 0) }
  const edge = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .45, w / 2, h / 2, Math.hypot(w, h) * .56)
  edge.addColorStop(0, '#0000'); edge.addColorStop(1, paper === 'naturale' ? '#0007' : '#2a1606a0')
  c.fillStyle = edge; c.fillRect(0, 0, w, h)
  const size = Math.round(Math.max(13, Math.min(w, h) / 34))
  c.textAlign = 'right'; c.shadowColor = '#000c'; c.shadowBlur = size / 3
  c.font = `${size}px Georgia, serif`; c.fillStyle = '#f0cd7a'; c.fillText('Regni di Brace', w - size, h - size * (caption ? 2 : 1))
  if (caption) { c.font = `italic ${Math.round(size * .72)}px Georgia, serif`; c.fillStyle = '#f4e7c3'; c.fillText(caption, w - size, h - size * .9) }
  return new Promise(done => out.toBlob(done, 'image/jpeg', .93))
}
