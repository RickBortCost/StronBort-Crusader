/** Il pannello di comando: schede, consigli, reclute, coda. */
import { canBoard } from './porti'
import { UKind, UNITS, BKind, BUILDINGS, PORT, GRADES, LOCKS } from './data'
import { isLine, nearest } from './placing'
import { toMap, toWorld } from './render'
import { price } from './icons'
import { HOUSES } from './houses'
import { threat, advise, growth } from './advice'
import type { Advice } from './advice'
import { art } from './miniature'
import { play } from './audio'
import { rootFrame } from './frame'
import { Host } from './popup'
import { $, button, toast } from './ui'
import { army, app, me, coarse, cam, selected } from './app'
import { act } from './session'
import { lookUp, show } from './launch'
import { anchor, answer } from './input'
import { ringBell, toPosts } from './hud'

// --- pannello di comando ---
export const toolButtons = new Map<string, HTMLButtonElement>()
/** Pulsanti da oscurare quando mancano le risorse. */
export const priced: { b: HTMLButtonElement; ok: () => boolean }[] = []
export const canRecruit = (kind: UKind) => {
  const d = UNITS[kind], p = app.game.s.players[me()]
  return app.game.canAfford(d.cost, me()) && p.pop - app.game.workers(me()) - app.game.crewUsed(me()) >= (d.crew ?? 1) &&
    app.game.s.buildings.some(b => b.owner === me() && b.kind === d.from)
}
app.touching = coarse
app.draft = null
function beginDraft() {
  app.draft = null
  if (!app.tool || !app.touching) return
  if (app.tool === 'demolisci') app.draft = { mode: 'demolisci', ids: new Set() }
  else if (!isLine(app.tool)) {
    // l'anteprima compare al centro, sul posto valido più vicino
    const [x, y] = anchor(app.tool, toMap(cam, innerWidth, innerHeight, innerWidth / 2, innerHeight / 2))
    const at = nearest(app.game, me(), app.tool, x, y, 7) ?? [x, y]
    app.draft = { mode: 'uno', kind: app.tool, x: at[0], y: at[1] }
  }
}
export function setTool(t: typeof app.tool) {
  app.tool = app.tool === t ? null : t
  app.hover = null
  if (app.tool) app.focus = null
  for (const [k, b] of toolButtons) b.classList.toggle('on', k === app.tool)
  beginDraft()
}

/** Le schede, per scopo; dentro ognuna gli edifici stanno a gruppi. */
export const CATEGORIES: { id: string; name: string; groups: [string, BKind[]][] }[] = [
  { id: 'consigli', name: 'Consigli', groups: [] },
  { id: 'popolo', name: 'Popolo', groups: [['Case', ['casa']], ['Animo', ['cappella', 'taverna', 'giardino', 'gogna']], ['Cura', ['ospedale']]] },
  { id: 'cibo', name: 'Cibo', groups: [['Subito', ['orto', 'cacciatore']], ['Dal grano al pane', ['fattoria', 'mulino', 'forno']], ['Dall’acqua', ['porto', 'cantiere']], ['Scorte', ['granaio']]] },
  { id: 'risorse', name: 'Risorse', groups: [['Materiali', ['boscaiolo', 'cava', 'miniera']], ['Commercio', ['mercato', 'locanda', 'casello']], ['Armi', ['arcaio', 'lanciaio', 'fabbro']]] },
  { id: 'castello', name: 'Castello', groups: [['Mura', ['muro', 'porta', 'torre', 'scala', 'palizzata']], ['Sulla costa', ['faro']], ['Fossato', ['fossato', 'ponte', 'pozzo', 'chiusa']], ['Trappole e fuoco', ['pali', 'trappola', 'pece', 'braciere', 'catino', 'canile']]] },
  { id: 'esercito', name: 'Esercito', groups: [['Edifici', ['caserma', 'campo', 'tenda', 'stendardo', 'prigione']]] },
  { id: 'macchine', name: 'Macchine', groups: [['Edifici', ['officina']]] },
]

const TAB_ART: Record<string, string> = { consigli: 'signore', risorse: 'boscaiolo', cibo: 'fattoria', popolo: 'casa', castello: 'torre', esercito: 'spadaccino', macchine: 'catapulta' }
export const tabButtons: HTMLButtonElement[] = []
export function openTab(n: number) {
  tabButtons.forEach((b, i) => b.classList.toggle('on', i === n))
  CATEGORIES.forEach((cat, i) => $('cat-' + cat.id).hidden = i !== n)
  setTool(null)
}
/** Un gruppo di pulsanti col suo titoletto; restituisce il nome di dove metterli. */
function group(row: string, title: string) {
  const box = document.createElement('div'), id = `${row}-${$(row).childElementCount}`
  box.className = 'group'
  box.innerHTML = `<h3>${title}</h3><div id="${id}"></div>`
  $(row).append(box)
  return id
}
/** Quanti ce ne sono già, sull'angolo del pulsante. */
const tallies: { u: HTMLElement; kind: string; shown: number }[] = []
function tally(b: HTMLElement, kind: string) {
  const u = document.createElement('u')
  b.append(u)
  tallies.push({ u, kind, shown: 0 })
}

CATEGORIES.forEach((cat, i) => {
  tabButtons.push(button('tabs', cat.name, '', () => openTab(i), TAB_ART[cat.id]))
  const row = document.createElement('div')
  row.id = 'cat-' + cat.id
  row.className = 'row'
  // con la rotella le schede scorrono di lato
  row.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) row.scrollLeft += e.deltaY }, { passive: true })
  $('rows').append(row)
  for (const [title, kinds] of cat.groups) {
    const box = group(row.id, title)
    for (const k of kinds) {
      const b = button(box, BUILDINGS[k].name, price(BUILDINGS[k].cost), () => setTool(k), k)
      b.title = HOUSES[k] ?? ''
      toolButtons.set(k, b)
      tally(b, k)
      priced.push({ b, ok: () => { const shut = app.game.locked(k, me()); if (b.classList.contains('shut') !== shut) { b.classList.toggle('shut', shut); b.title = shut ? `Serve il grado di ${GRADES[LOCKS[k]!]}` : HOUSES[k] ?? '' } return !shut && app.game.canAfford(BUILDINGS[k].cost, me()) } })
    }
  }
})
export const recruits: [UKind, HTMLButtonElement][] = []
const ranks = { esercito: group('cat-esercito', 'Reclute'), macchine: group('cat-macchine', 'Macchine e genieri') }
for (const [k, d] of Object.entries(UNITS)) {
  if (!d.from) continue
  if (d.enemy) continue
  const b = button(d.from === 'officina' ? ranks.macchine : ranks.esercito, '+ ' + d.name, price(d.cost), () => enlist(k as UKind), k)
  tally(b, k)
  recruits.push([k as UKind, b])
  priced.push({ b, ok: () => canRecruit(k as UKind) })
}
const adviceMark = document.createElement('u')
tabButtons[0].append(adviceMark)
let counsel: Advice[] = [], counselShown = '', counselAt = 0
app.postsAt = -1e9
export let menaced = false
/** Due volte al secondo: conteggi sui pulsanti, e consigli. */
export function paintCounsel(now: number) {
  if (now - counselAt < 500) return
  counselAt = now
  const have = new Map<string, number>()
  for (const b of app.game.owned(me())) have.set(b.kind, (have.get(b.kind) ?? 0) + 1)
  for (const u of app.game.soldiers(me())) have.set(u.kind, (have.get(u.kind) ?? 0) + 1)
  for (const t of tallies) {
    const n = have.get(t.kind) ?? 0
    if (n !== t.shown) { t.shown = n; t.u.textContent = n ? String(n) : '' }
  }
  // con la caserma in piedi si viene qui per reclutare: le truppe passano davanti
  $(ranks.esercito).parentElement!.classList.toggle('first', have.has('caserma'))
  $(ranks.macchine).parentElement!.classList.toggle('first', have.has('officina'))
  menaced = !app.game.s.over && threat(app.game, me()).length > 0 && app.game.soldiers(me()).some(u => u.kind !== 'signore' && !UNITS[u.kind].machine)
  const list = advise(app.game, me()), hot = list.filter(a => a.urgent).length, mark = hot ? String(hot) : ''
  if (adviceMark.textContent !== mark) adviceMark.textContent = mark
  if ($('cat-consigli').hidden) return
  const at = growth(app.game, me())
  const html = `<div class="stage"><b>${at.name}</b><i style="--done:${at.done / at.of * 100}%"></i><small>${at.next ? `${at.next}: ${at.done} su ${at.of}` : 'Il castello è compiuto'}</small><button data-steward aria-pressed="${app.game.s.players[me()].steward !== undefined}"><span>Siniscalco</span></button></div>` +
    (list.map((a, i) => {
      const unit = a.kind in UNITS, name = a.instead === 'esercito' ? 'In marcia' : a.instead === 'mura' ? 'Tiratori' : a.instead === 'ripara' ? `Riparate: ${BUILDINGS[a.kind as BKind].name.toLowerCase()}` : unit ? UNITS[a.kind as UKind].name : BUILDINGS[a.kind as BKind].name
      const cost = a.instead ? '' : price(unit ? UNITS[a.kind as UKind].cost : BUILDINGS[a.kind as BKind].cost)
      return `<button data-i="${i}" class="pictured${a.urgent ? ' urgent' : ''}">${art(a.kind)}<span class="label">${name}<em>${a.why}</em><small>${a.lacks.length ? `<span class="lack">mancano ${price(Object.fromEntries(a.lacks))}</span>` : cost}</small></span></button>`
    }).join('') || '<p>Non manca niente: al castello basta il tempo.</p>')
  if (html === counselShown) return
  // sotto al dito niente deve cambiare
  if (!$('cat-consigli').matches(':active')) { counsel = list; $('cat-consigli').innerHTML = counselShown = html }
}
/** Il posto migliore per un edificio, a partire dalla rocca. */
function goodSpot(kind: BKind) {
  const keep = app.game.owned(me()).find(b => b.kind === 'rocca')
  if (!keep) return null
  for (const reach of [12, 26, 48]) { const at = nearest(app.game, me(), kind, keep.x, keep.y, reach); if (at) return at }
  return null
}
$('cat-consigli').onclick = e => {
  if ((e.target as HTMLElement).closest('[data-steward]')) {
    const on = app.game.s.players[me()].steward === undefined
    act({ k: 'steward', on })
    return toast(on ? 'Il siniscalco pensa a case, cibo e botteghe. Mura, soldati e tasse restano a voi.' : 'Il siniscalco si ritira: costruite voi.', 4500)
  }
  const a = counsel[Number((e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i ?? -1)]
  if (!a) return
  if (a.instead === 'esercito') return selectArmy()
  if (a.instead === 'mura') return toPosts()
  if (a.instead === 'ripara') {
    const [x, y] = a.at!
    ;[cam.x, cam.y] = toWorld(x, y)
    const err = app.game.repairError(x, y, me())
    if (err) return toast(err)
    return act({ k: 'repair', x, y })
  }
  if (a.instead === 'riquadro') {
    const b = app.game.owned(me()).filter(b => b.kind === a.kind).sort((x, y) => (x.up ?? 0) - (y.up ?? 0))[0]
    if (b) { setTool(null); selected.clear(); app.focus = b.id }
    return
  }
  if (a.kind in UNITS) return enlist(a.kind as UKind)
  const kind = a.kind as BKind
  if (app.tool === kind) return setTool(null)
  // la vista va dove si può costruire: cava e boscaiolo vogliono roccia e bosco vicini
  if (!isLine(kind)) { const at = goodSpot(kind); if (at) [cam.x, cam.y] = toWorld(at[0], at[1]) }
  setTool(kind)
}
/** Uno solo esce subito; di più si mettono in coda. */
export function enlist(kind: UKind) {
  if (app.batch === 1) return act({ k: 'recruit', kind })
  play('recruit')
  act({ k: 'queue', kind, n: app.batch })
}
const batches: HTMLButtonElement[] = []
function setBatch(n: number) {
  app.batch = n
  for (const b of batches) { b.querySelector('b')!.textContent = `×${n}`; b.classList.toggle('on', n > 1) }
}
for (const box of Object.values(ranks)) {
  const b = button(box, '<b>×1</b>', 'per tocco', () => setBatch(app.batch === 1 ? 5 : app.batch === 5 ? 10 : 1))
  b.setAttribute('aria-label', 'Quante reclute per tocco')
  b.classList.add('batch')
  const all = button(box, 'Tutti', 'seleziona', selectArmy, 'signore')
  $(box).prepend(b, all)
  batches.push(b)
}
let queueShown = ''
/** La coda di reclutamento, sopra al pannello: un tocco la annulla. */
export function paintQueue(covered: boolean) {
  const queue = covered ? [] : app.game.s.players[me()].queue ?? []
  $('queue').hidden = !queue.length
  const key = queue.map(o => `${o.kind}${o.done}/${o.n}${o.wait ?? ''}`).join()
  if (key === queueShown) return
  queueShown = key
  $('queue').innerHTML = queue.map(o => `<button data-kind="${o.kind}" aria-label="Annulla la coda: ${UNITS[o.kind].name}">${art(o.kind)}<span>${UNITS[o.kind].name} ${o.done}/${o.n} ✕${o.wait ? `<small>${o.wait}</small>` : ''}</span><i style="width:${o.done / o.n * 100}%"></i></button>`).join('')
}
$('queue').onclick = e => {
  const kind = (e.target as HTMLElement).closest('button')?.dataset.kind as UKind | undefined
  if (kind) act({ k: 'queue', kind, n: 0 })
}
export function selectArmy() {
  setTool(null)
  // il signore resta dov'è: si muove solo se lo si sceglie
  app.game.soldiers(me()).forEach(u => { if (u.kind !== 'signore') selected.add(u.id) })
  answer('scelto')
}
toolButtons.set('demolisci', button('tabs', 'Demolisci', '', () => setTool('demolisci'), 'demolisci'))
toolButtons.get('demolisci')!.classList.add('tear')
openTab(0)
// il resto dell'interfaccia sta sopra il pannello, quanto è alto
document.querySelectorAll<HTMLElement>('.panel, #stats').forEach((el, i) => rootFrame(el, i + 1))
// lo spazio libero tra i pannelli: le aree sicure del telefono sono già comprese
export const spaces: Record<string, number> = {}
function space(name: string, px: number) { if (spaces[name] !== px) { spaces[name] = px; document.documentElement.style.setProperty(name, `${px}px`) } }
export function measure() {
  if ($('top').offsetHeight) space('--stats', Math.round($('top').getBoundingClientRect().bottom))
  if ($('hud').offsetHeight) space('--hud', Math.round(innerHeight - $('hud').getBoundingClientRect().top))
  if ($('army').offsetHeight) space('--army', $('army').offsetHeight)
  space('--guide', $('tutorial').offsetHeight && $('tutorial').offsetHeight + 12)
  space('--say', $('lord').offsetHeight && $('lord').offsetHeight + 4)
}
const watcher = new ResizeObserver(measure)
for (const id of ['hud', 'top', 'tutorial', 'lord', 'army']) watcher.observe($(id))

// --- riquadro dell'edificio ---
export const focused = () => app.game.s.buildings.find(b => b.id === app.focus) ?? null
export const popupHost: Host = {
  game: () => app.game, me, act, toast, selected, focused, selectArmy, canRecruit,
  close: () => { app.focus = null },
  enlist, batch: () => app.batch, setBatch,
  about: k => { app.focus = null; lookUp(k) },
  rally: () => { app.rallying = true },
  plans: () => show('piante'),
  moat: () => { app.focus = null; if (app.tool !== 'fossato') setTool('fossato'); app.draft = { mode: 'giro', kind: 'fossato' } },
  tool: k => { app.focus = null; setTool(k) },
  walls: () => { app.focus = null; if (app.tool !== 'muro') setTool('muro'); app.draft = { mode: 'cinta', kind: 'muro' } },
  govern: () => show('governo'),
  course: () => { app.focus = null; army.landing = false; army.course = true; toast('Toccate l’acqua dove mandare le galee') },
  bell: on => ringBell(on),
  embark: port => {
    // chi è già scelto e vicino; altrimenti tutti gli uomini a piedi attorno al porto
    const near = app.game.soldiers(me()).filter(u => canBoard(u) && Math.hypot(u.x - port.x, u.y - port.y) < PORT.near), picked = near.filter(u => selected.has(u.id)), men = (picked.length ? picked : near).slice(0, PORT.room * PORT.fleet)
    if (!men.length) return toast('Nessun soldato a piedi vicino al porto')
    selected.clear(); for (const u of men) selected.add(u.id)
    app.focus = null; army.landing = true
    toast(`${men.length} uomini pronti: toccate la riva dove sbarcare`)
  },
}
