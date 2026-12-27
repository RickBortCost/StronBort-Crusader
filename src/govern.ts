/** Il governo del regno: regole, limiti di magazzino, feste e azioni in una schermata sola. */
import { BKind, BUILDINGS, PRICES, Res } from './data'
import type { Building } from './game'
import { icon, price } from './icons'
import { art } from './miniature'
import { DEED_ART, ruleArt } from './orderart'
import { ACTS, actError, actWait, DeedId, LIMITS, RuleId, RULES, ruleOf } from './bylaws'
import { epithet, fameNote, fameOf } from './fame'
import { FEASTS, FeastId, feastError } from './feasts'
import { TAXES } from './popup'
import type { Host } from './popup'

export function renderGovern(card: HTMLElement, h: Pick<Host, 'game' | 'me' | 'act'>) {
  const G = () => h.game(), mine = () => G().s.players[h.me()], own = (k: BKind) => G().s.buildings.find(b => b.owner === h.me() && b.kind === k)
  const live: (() => void)[] = [], el = document.createElement('div')
  el.className = 'govern'
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, parent: Element, cls = '') => { const e = document.createElement(tag); if (cls) e.className = cls; parent.append(e); return e }
  const write = (e: HTMLElement, value: () => string) => { let was: string | undefined; live.push(() => { const now = value(); if (now !== was) e.innerHTML = was = now }) }
  const refresh = () => live.forEach(f => f())
  // con un ordine appena dato lo stato arriva poco dopo
  const send = (run: () => void) => () => { run(); refresh(); setTimeout(refresh, 120) }
  const section = (kind: BKind, title: string) => { const s = make('section', el); s.innerHTML = `<h3>${art(kind)}${title}</h3>`; return s }
  const row = (parent: Element, title: string, names: string[], now: () => number, pick: (i: number) => void, about: () => string, pics: string[] = []) => {
    write(make('p', parent), () => `<b>${title}</b> · ${about()}`)
    const many = make('div', parent, 'many')
    names.forEach((n, i) => { const b = make('button', many); b.innerHTML = (pics[i] ?? '') + n; b.setAttribute('aria-label', `${title.replace(/<svg.*<\/svg> /, '')}: ${n}`); b.onclick = send(() => pick(i)); live.push(() => { b.classList.toggle('on', now() === i); b.setAttribute('aria-pressed', String(now() === i)) }) })
  }
  const deed = (parent: Element, html: () => string, run: () => void, ok: () => boolean) => { const b = make('button', parent); write(b, html); b.onclick = send(run); live.push(() => b.classList.toggle('poor', !ok())) }

  const crown = section('rocca', 'Corona')
  write(make('p', crown), () => { const v = Math.round(fameOf(G(), h.me())); return `<b>Fama ${v > 0 ? '+' : ''}${v}</b>${epithet(v) ? ` · vi chiamano ${epithet(v)}` : ''}: ${fameNote(v)}` })
  const bar = make('i', crown, 'fame')
  live.push(() => bar.style.setProperty('--at', `${50 + fameOf(G(), h.me()) / 2}%`))
  row(crown, 'Tasse', TAXES.map(t => t[0].toUpperCase() + t.slice(1)), () => mine().tax, v => h.act({ k: 'tax', v }), () => `animo ${mine().tax ? '−' : ''}${mine().tax * 20}`)

  const missing: string[] = []
  for (const kind of [...new Set(Object.values(RULES).map(r => r.at))]) {
    if (!own(kind)) { missing.push(BUILDINGS[kind].name); continue }
    const s = section(kind, BUILDINGS[kind].name)
    for (const [id, r] of Object.entries(RULES) as [RuleId, (typeof RULES)[RuleId]][]) if (r.at === kind)
      row(s, r.name, r.options.map(o => o.name), () => ruleOf(mine(), id), v => h.act({ k: 'rule', id, v }), () => r.options[ruleOf(mine(), id)].about, r.options.map((_, i) => ruleArt(id, i)))
  }
  const goods = [...new Set(G().owned(h.me()).flatMap(b => BUILDINGS[b.kind].produces ?? []))]
  if (goods.length) {
    const s = section('mercato', 'Magazzino')
    for (const r of goods as Res[]) {
      const set = (v: number, sell: boolean) => h.act({ k: 'cap', res: r, v, sell })
      row(s, `${icon(r)} ${r}`, LIMITS.map(n => n ? String(n) : 'Nessuno'), () => LIMITS.indexOf(mine().caps?.[r] ?? 0), i => set(LIMITS[i], !!mine().sells?.[r]), () => `${Math.floor(mine().res[r])} in magazzino`)
      if (r in PRICES) { const b = make('button', s.lastElementChild!); b.textContent = 'Vendi il di più'; b.onclick = send(() => set(mine().caps?.[r] || 100, !mine().sells?.[r])); live.push(() => b.classList.toggle('on', !!mine().sells?.[r])) }
    }
  }
  const s = section('taverna', 'Feste e azioni'), grid = make('div', s, 'deedgrid')
  const seat = (v: FeastId) => !!own(FEASTS[v].at)
  for (const [v, f] of Object.entries(FEASTS) as [FeastId, (typeof FEASTS)[FeastId]][]) if (seat(v))
    deed(grid, () => { const err = feastError(G(), h.me(), v); return `${art(DEED_ART[v])}${f.name}<small>${price(f.cost)} · ${err?.startsWith('Ancora') ? err.toLowerCase() : f.about}</small>` }, () => h.act({ k: 'feast', v }), () => !feastError(G(), h.me(), v))
  for (const [v, a] of Object.entries(ACTS) as [DeedId, (typeof ACTS)[DeedId]][]) {
    // il doppio turno si dà da ogni edificio, per la sua risorsa
    const seats = v === 'turno' ? goods.flatMap(r => G().owned(h.me()).find(b => BUILDINGS[b.kind].produces === r) ?? []) : a.at.flatMap(k => own(k) ?? []).slice(0, 1)
    for (const b of seats) {
      const at = (): Building | undefined => G().s.buildings.find(o => o.id === b.id), name = v === 'turno' ? `${a.name}: ${BUILDINGS[b.kind].produces}` : a.name
      deed(grid, () => { const wait = actWait(G(), h.me(), v, b); return `${art(v === 'turno' ? b.kind : DEED_ART[v])}${name}<small>${wait ? `ancora ${wait} s` : `${price(a.cost)}${Object.keys(a.cost).length ? ' · ' : ''}${a.about}`}</small>` }, () => h.act({ k: 'deed', v, x: Math.floor(b.x), y: Math.floor(b.y) }), () => !actError(G(), h.me(), v, at()))
    }
  }
  if (!grid.childElementCount) s.remove()
  if (missing.length) make('p', el, 'missing').textContent = `Altre regole con: ${missing.join(', ')}.`
  card.append(el)
  refresh()
  const clock = setInterval(() => el.isConnected ? refresh() : clearInterval(clock), 500)
}
