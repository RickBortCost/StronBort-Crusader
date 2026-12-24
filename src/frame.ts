import spots from './menu/radici.json'
import sheet from './menu/radici.webp'
import { dice, pick } from './roots'

/** Cornici di radici: ogni riquadro ne riceve una sua, composta accostando a caso tratti tutti
 *  diversi (tools/render_menu.py). I giunti combaciano sempre; il disegno non si ripete. */
type Spot = number[]                    // x, y, larghezza, altezza nel foglio
const { unit, sides, corners } = spots as { unit: number; sides: Spot[][]; corners: Spot[][] }
const OUT = .1, DEEP = 1.5              // margine esterno e altezza di un tratto, in unità
const image = new Image()
const ready = new Promise<void>(done => { image.onload = () => done() })
image.src = sheet

function draw(el: HTMLElement, seed: number): void {
  const css = getComputedStyle(el), w = parseFloat(css.getPropertyValue('--w')) || 22
  const over = w * .36, W = el.offsetWidth + over * 2, H = el.offsetHeight + over * 2
  if (W < w * 3 || H < w * 2) return                   // nascosto
  const scale = Math.min(2, devicePixelRatio || 1), pad = w * OUT
  const wide = Math.round((W + pad * 2) * scale), high = Math.round((H + pad * 2) * scale)
  const c = Object.assign(document.createElement('canvas'), { width: wide, height: high }), g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.scale(scale, scale)
  g.translate(pad, pad)
  const deep = w * DEEP
  for (let q = 0; q < 4; q++) {
    const random = dice(seed * 4 + q), long = (q % 2 ? H : W) - w * 2
    const list = sides[q], sizes = list.map(s => s[q % 2 ? 3 : 2] / unit), chosen = pick(sizes, long / w, random)
    const stretch = long / chosen.reduce((n, i) => n + sizes[i], 0)
    let at = w
    for (const i of chosen) {
      const s = list[i], l = sizes[i] * stretch
      // mezzo pixel di sormonto: tra un tratto e l'altro non resta una fessura
      const a = at - .25, b = l + .5
      if (q === 0) g.drawImage(image, s[0], s[1], s[2], s[3], a, -pad, b, deep)
      if (q === 1) g.drawImage(image, s[0], s[1], s[2], s[3], W + pad - deep, a, deep, b)
      if (q === 2) g.drawImage(image, s[0], s[1], s[2], s[3], W - a - b, H + pad - deep, b, deep)
      if (q === 3) g.drawImage(image, s[0], s[1], s[2], s[3], -pad, H - a - b, deep, b)
      at += l
    }
  }
  for (let q = 0; q < 4; q++) {
    const s = corners[q][Math.floor(dice(seed * 4 + q + 99)() * corners[q].length)]
    g.drawImage(image, s[0], s[1], s[2], s[3], q < 2 ? W - w : 0, q === 1 || q === 2 ? H - w : 0, w, w)
  }
  const deepest = Math.min(deep, (W + pad * 2) / 2, (H + pad * 2) / 2)
  // toBlob aspetta che la pagina sia ferma, anche più di un secondo: il riquadro resterebbe spoglio
  el.style.borderImage = `url(${c.toDataURL()}) ${Math.floor(deepest * scale)} / ${deepest}px / ${over + pad}px stretch`
}

/** Mette la cornice a un riquadro e la rifà quando cambia misura. */
export function rootFrame(el: HTMLElement, seed: number): void {
  let timer = 0, w = 0, h = 0
  const redo = () => {
    // per pochi pixel basta che i lati si tendano
    if (Math.abs(el.offsetWidth - w) < 12 && Math.abs(el.offsetHeight - h) < 12) return
    w = el.offsetWidth
    h = el.offsetHeight
    void ready.then(() => draw(el, seed))
  }
  new ResizeObserver(() => {
    clearTimeout(timer)
    if (w && el.offsetWidth) timer = window.setTimeout(redo, 120)
    else redo()
  }).observe(el)
}
