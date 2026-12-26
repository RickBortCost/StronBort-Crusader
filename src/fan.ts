/** Un solo pulsante per i comandi, al tocco: dal braciere spuntano rami, e in cima a ogni ramo c'è un comando. */
interface Petal { button: HTMLButtonElement; label: string; /** Sull'arco vicino (la vista) o su quello lontano. */ near: boolean; /** Dopo il tocco il ventaglio si chiude. */ once?: boolean; glyph?: string }

const NEAR = 100, FAR = 182
const NS = 'http://www.w3.org/2000/svg'
export const GLYPH = {
  menu: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  rapporto: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h3"/></svg>',
  pausa: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  riquadro: '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z" stroke-dasharray="4 3"/></svg>',
}

export function createFan(root: HTMLElement, petals: Petal[]) {
  root.innerHTML = `<svg class="limbs"></svg><button id="fanup" aria-expanded="false" aria-label="Comandi"><svg viewBox="0 0 24 24"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z"/></svg><b hidden></b></button>`
  const limbs = root.querySelector('svg')!, hub = root.querySelector<HTMLButtonElement>('#fanup')!, badge = hub.querySelector('b')!
  const cells = petals.map(p => {
    const cell = document.createElement('div')
    cell.className = 'petal'
    if (p.glyph) p.button.innerHTML = p.glyph
    p.button.setAttribute('aria-label', p.label)
    cell.append(p.button, Object.assign(document.createElement('small'), { textContent: p.label }))
    root.insertBefore(cell, hub)
    if (p.once) p.button.addEventListener('click', () => toggle(false))
    return cell
  })
  let open = false, laid = ''
  function toggle(on = !open) {
    if (on === open) return
    open = on
    hub.setAttribute('aria-expanded', String(on))
    root.classList.toggle('open', on)
    for (const c of cells) c.inert = !on
    if (on) sparks()
  }
  for (const c of cells) c.inert = true
  hub.onclick = () => toggle()

  function sparks() {
    root.querySelectorAll('.spark').forEach(s => s.remove())
    for (let i = 0; i < 16; i++) {
      const s = document.createElement('i'), a = Math.PI * (.45 + Math.random() * 1.1), d = 90 + Math.random() * 150
      s.className = 'spark'
      s.style.cssText = `--dx:${Math.cos(a) * d}px;--dy:${-Math.sin(a) * d - 40}px;animation-delay:${Math.random() * .16}s;animation-duration:${.6 + Math.random() * .5}s`
      s.onanimationend = () => s.remove()
      root.append(s)
    }
  }

  /** Dispone i comandi nello spazio tra `top` e `bottom`: due archi se c'è altezza, altrimenti due file. */
  function lay(top: number, bottom: number) {
    const shown = petals.map((p, i) => ({ p, cell: cells[i] })).filter(({ p, cell }) => !(cell.hidden = p.button.hidden))
    const key = `${top}|${bottom}|${innerWidth}|${shown.map(s => s.p.label)}`
    if (key === laid) return
    laid = key
    const free = bottom - top, arcs = free >= 350, k = Math.min(1, free / 440)
    root.style.top = `${Math.round(arcs ? bottom - 222 * k : bottom - 88)}px`
    const near = shown.filter(s => s.p.near), far = shown.filter(s => !s.p.near)
    limbs.innerHTML = ''
    for (const list of [near, far]) list.forEach(({ cell }, i) => {
      let x, y
      if (arcs) {
        const a = Math.PI * (.5 + (list.length > 1 ? i / (list.length - 1) : .5)), r = (list === near && far.length ? NEAR : list === near ? NEAR + 20 : near.length ? FAR : NEAR + 20) * k
        x = Math.cos(a) * r; y = -Math.sin(a) * r
      } else { x = -72 * (list === near ? list.length - i : i + 1); y = !near.length || !far.length ? 0 : list === near ? -40 : 40 }
      cell.style.cssText = `--x:${x}px;--y:${y}px;--i:${i + (list === far ? 2 : 0)}`
      // il ramo parte dal braciere e curva verso il comando
      const branch = document.createElementNS(NS, 'path'), bend = (i % 2 ? 1 : -1) * (arcs ? 16 : 10)
      branch.setAttribute('d', `M0 0Q${x / 2 - y / 9 * Math.sign(bend)} ${y / 2 + bend} ${x} ${y}`)
      branch.setAttribute('pathLength', '1')
      branch.style.setProperty('--i', String(i))
      limbs.append(branch, branch.cloneNode())
      limbs.lastElementChild!.classList.add('ember')
    })
  }
  return {
    lay, toggle, isOpen: () => open,
    /** Quel che è acceso, in vista anche da chiuso. */
    mark(text: string) { if (badge.textContent !== text) { badge.textContent = text; badge.hidden = !text } },
  }
}

