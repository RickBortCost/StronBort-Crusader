/** Riquadro a destra: chi è selezionato, ordini e gruppi. */
import { UNITS, UKind } from './data'
import { rankOf, Game, Formation, Stance } from './game'

export const GROUPS = 5
export interface Army {
  selected: Set<number>
  groups: Set<number>[]
  /** Il prossimo ordine avanza attaccando, o diventa una pattuglia. */
  stance: Stance | null
  formation: Formation
}

const FORMS: [Formation, string][] = [['blocco', 'Blocco'], ['linea', 'Linea'], ['largo', 'Larga']]
let shown = ''

export function armyPanel(el: HTMLElement, a: Army, g: Game, me: number) {
  const mine = g.soldiers(me)
  const alive = new Set(mine.map(u => u.id))
  for (const set of [a.selected, ...a.groups]) for (const id of set) if (!alive.has(id)) set.delete(id)
  const picked = mine.filter(u => a.selected.has(u.id))
  el.hidden = !picked.length && !a.groups.some(s => s.size)
  if (el.hidden) { shown = ''; return }

  const kinds = new Map<UKind, { n: number; hp: number; vets: number }>()
  for (const u of picked) {
    const k = kinds.get(u.kind) ?? { n: 0, hp: 0, vets: 0 }
    if (rankOf(u)) k.vets++
    k.n++; k.hp += u.hp / UNITS[u.kind].hp
    kinds.set(u.kind, k)
  }
  const list = (machine: boolean, title: string) => {
    const rows = [...kinds].filter(([k]) => !!UNITS[k].machine === machine)
    if (!rows.length) return ''
    return `<h3>${title} · ${rows.reduce((n, [, v]) => n + v.n, 0)}</h3>` + rows.map(([k, v]) =>
      `<button data-kind="${k}" title="Tieni selezionati solo questi"><span>${UNITS[k].name}${v.vets ? ` ★${v.vets}` : ''}</span><b>×${v.n}</b>` +
      `<i style="width:${Math.max(4, Math.round(v.hp / v.n * 100))}%"></i></button>`).join('')
  }
  const on = (yes: boolean) => yes ? ' class="on"' : ''
  const groups = a.groups.map((s, i) => `<button data-group="${i}"${s.size ? '' : ' class="poor"'}>${i + 1}<small>${s.size || '–'}</small></button>`).join('')
  const html = (picked.length
    ? `<header>Selezionati <b>${picked.length}</b><button data-do="none" aria-label="Deseleziona">✕</button></header>` +
      list(false, 'Guerrieri') + list(true, 'Macchine') +
      `<div class="pair"><button data-do="attacca"${on(a.stance === 'attacca')}>Attacca</button>` +
      `<button data-do="pattuglia"${on(a.stance === 'pattuglia')}>Pattuglia</button>` +
      `<button data-do="stop">Ferma</button></div>` +
      `<div class="pair">${FORMS.map(([f, n]) => `<button data-form="${f}"${on(a.formation === f)}>${n}</button>`).join('')}</div>` +
      `<button data-do="save">Crea gruppo</button>`
    : '') + `<div class="groups">${groups}</div>`
  if (html !== shown) el.innerHTML = shown = html
}

/** Ctrl + numero salva il gruppo, il numero da solo lo richiama. */
export function saveGroup(a: Army, i: number) { a.groups[i] = new Set(a.selected) }
export function recallGroup(a: Army, i: number) {
  if (!a.groups[i]?.size) return false
  a.selected.clear()
  for (const id of a.groups[i]) a.selected.add(id)
  return true
}
