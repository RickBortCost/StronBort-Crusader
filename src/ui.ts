/** I mattoni dei menù: pulsanti, titoli, avvisi. */
import { art, MENU_ART } from './miniature'

export const $ = (id: string) => document.getElementById(id)!

let toastTimer = 0
export function toast(msg: string, time = 1800) {
  $('toast').textContent = msg
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => $('toast').textContent = '', time)
}


export function button(parent: string, text: string, sub: string, onClick: (b: HTMLButtonElement) => void, picture = '') {
  const b = document.createElement('button')
  const image = art(picture)
  b.innerHTML = image ? `${image}<span class="label">${text}<small>${sub}</small></span>` : `${text}<small>${sub}</small>`
  if (image) b.classList.add('pictured')
  b.onclick = () => onClick(b)
  $(parent).append(b)
  return b
}

export function menuButton(text: string, onClick: () => void, sub = '', picture = MENU_ART[text]) {
  button('card', text, sub, onClick, picture)
}
export function heading(text: string) {
  $('card').append(Object.assign(document.createElement('h2'), { textContent: text }))
}
export function paragraph(text: string) {
  const p = document.createElement('p')
  p.textContent = text
  $('card').append(p)
}

export function field(label: string, value: string, readOnly: boolean, onInput?: (v: string) => void) {
  paragraph(label)
  const t = document.createElement('textarea')
  t.value = value
  t.readOnly = readOnly
  t.rows = 3
  t.spellcheck = false
  t.setAttribute('aria-label', label)
  t.oninput = () => onInput?.(t.value)
  t.onfocus = () => { if (readOnly) t.select() }
  $('card').append(t)
}
