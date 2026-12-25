/** Menù rapido: i comandi si aprono attorno al dito. Si tocca una voce, oppure ci si scivola sopra e si lascia. */
import { art } from './miniature'

export interface Choice { name: string; picture?: string; sign?: string; ok?: boolean; run: () => void }
let open: { el: HTMLElement; items: { b: HTMLButtonElement; x: number; y: number }[]; slid: boolean } | null = null
export const ringOpen = () => !!open

export function closeRing() { open?.el.remove(); open = null }

export function openRing(x: number, y: number, title: string, list: Choice[]) {
  closeRing()
  if (!list.length) return
  const el = document.createElement('div'), SIDE = 74, n = list.length
  const R = Math.max(88, SIDE * n / (Math.PI * 2) * 1.12)
  // il cerchio resta tutto sullo schermo
  const keep = (v: number, max: number) => max < (R + SIDE / 2 + 4) * 2 ? max / 2 : Math.max(R + SIDE / 2 + 4, Math.min(max - R - SIDE / 2 - 4, v))
  const cx = keep(x, innerWidth), cy = keep(y, innerHeight)
  el.id = 'ring'
  el.setAttribute('role', 'menu')
  const label = document.createElement('span')
  label.textContent = title
  Object.assign(label.style, { left: `${cx}px`, top: `${cy}px` })
  el.append(label)
  const items = list.map((c, i) => {
    const a = -Math.PI / 2 + i / n * Math.PI * 2, bx = cx + Math.cos(a) * R, by = cy + Math.sin(a) * R
    const b = document.createElement('button')
    b.innerHTML = `${c.picture ? art(c.picture) : `<i>${c.sign ?? ''}</i>`}<small></small>`
    b.querySelector('small')!.textContent = c.name
    b.setAttribute('role', 'menuitem')
    b.classList.toggle('poor', c.ok === false)
    Object.assign(b.style, { left: `${bx}px`, top: `${by}px`, animationDelay: `${i * 14}ms` })
    b.onclick = e => { e.stopPropagation(); closeRing(); c.run() }
    el.append(b)
    return { b, x: bx, y: by }
  })
  el.onpointerdown = e => { if (e.target === el) closeRing() }
  document.body.append(el)
  open = { el, items, slid: false }
}

const under = (x: number, y: number) => open?.items.find(i => Math.hypot(i.x - x, i.y - y) < 38)
/** Il dito che ha aperto il cerchio si muove ancora. */
export function ringSlide(x: number, y: number) {
  const at = under(x, y)
  if (at && open) open.slid = true
  open?.items.forEach(i => i.b.classList.toggle('on', i === at))
}
/** Lasciando il dito su una voce la si sceglie; altrove il cerchio resta aperto. */
export function ringDrop(x: number, y: number) {
  const at = under(x, y)
  if (at) at.b.click()
  else if (open?.slid) closeRing()
}
