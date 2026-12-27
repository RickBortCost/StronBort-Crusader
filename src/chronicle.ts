/** La cronaca della partita: serve ai grafici finali e a rivederla dall'alto. Resta nel browser finché la pagina è aperta. */
import { DEEDS, forget, scenes, watch, type Deed, type Scene } from './fatti'
import { BUILDINGS, MAP, SITES } from './data'
import type { Game } from './game'
import { colorOf } from './render'
import { terrainLayer } from './minimap'
import { realmName } from './world'
import { clockText } from './records'
import { lessons, moment, tally, type Moment } from './lessons'
import type { Hero } from './manuscript'

const STEP = 4, MOST = 900
interface Frame { t: number; /** Terne x, y, padrone. */ units: Uint16Array; buildings: Uint16Array; /** Barche in mare. */ boats: Uint16Array; men: number[]; gold: number[]; pop: number[]; /** Per le lezioni finali. */ mine: Moment }
interface Mark { t: number; text: string; /** Dove, se è successo in un posto. */ x?: number; y?: number }
let frames: Frame[] = [], marks: Mark[] = [], owner: Game | null = null, step = STEP
/** I più valorosi, anche quelli che non ci sono più. */
const fame = new Map<number, Hero>()
let duelSeen: number | undefined
let before: { breach: boolean; siege: boolean; fallen: boolean[]; wave: number; sites: number[]; keep: number[]; rings: number[]; at: ({ x: number; y: number } | null)[] } | null = null

const pack = (list: { x: number; y: number; owner: number }[]) => {
  const out = new Uint16Array(list.length * 3)
  list.forEach((o, i) => { out[i * 3] = Math.max(0, Math.round(o.x)); out[i * 3 + 1] = Math.max(0, Math.round(o.y)); out[i * 3 + 2] = o.owner + 1 })
  return out
}
/** Che cosa insegna la partita appena finita. */
export function taught(g: Game, me: number, won: boolean): string[] {
  if (owner !== g || !frames.length || frames[0].t > 120) return []
  return lessons(frames.map(f => f.mine), tally(g, me, won, marks.filter(m => m.text === 'Cade il vostro signore').length))
}
/** Si chiama a ogni fotogramma: annota solo quando è ora. */
export function chronicle(g: Game, me: number) {
  const s = g.s, last = frames[frames.length - 1]
  if (owner !== g || (last && s.time < last.t)) { owner = g; frames = []; marks = []; forget(); before = null; step = STEP; fame.clear(); duelSeen = undefined }
  const mark = (text: string, at?: { x: number; y: number }) => marks.push({ t: s.time, text, x: at?.x, y: at?.y })
  watch(g, me, !before, (text, x, y) => marks.push({ t: s.time, text, x, y }))
  const keep = s.buildings.find(b => b.kind === 'rocca' && b.owner === me)
  const now = { breach: !!keep && !!s.rubble?.some(r => Math.hypot(r.i % MAP - keep.x, Math.floor(r.i / MAP) - keep.y) < 18), siege: s.players[me].siege !== undefined, fallen: s.players.map(p => p.lordBack !== undefined), wave: s.wave, sites: (s.sites ?? []).map(w => w.owner),
    keep: s.players.map(p => p.out ? 0 : 1), rings: s.players.map(p => p.rings ?? 0), at: s.players.map((_, p) => { const b = s.buildings.find(b => b.kind === 'rocca' && b.owner === p); return b ? { x: b.x + 1, y: b.y + 1 } : before?.at[p] ?? null }) }
  if (before) {
    if (now.siege !== before.siege) mark(now.siege ? 'Siete accerchiati' : 'L’assedio è rotto')
    now.fallen.forEach((f, p) => { if (f && !before!.fallen[p]) mark(p === me ? 'Cade il vostro signore' : `Cade il signore di ${realmName(g, p)}`) })
    now.keep.forEach((k, p) => { if (!k && before!.keep[p]) mark(p === me ? 'Cade la vostra rocca' : `Cade la rocca di ${realmName(g, p)}`, now.at[p] ?? undefined); if (!k && before!.keep[p] && now.at[p]) scenes.push({ t: s.time, until: Infinity, kind: 'rocca', ...now.at[p]!, owner: p }) })
    now.rings.forEach((n, p) => { if (n < before!.rings[p] && s.players[p].fell !== undefined && now.at[p]) { scenes.push({ t: s.time, until: s.time + 40, kind: 'cerchia', ...now.at[p]!, owner: p }); if (p === me) mark('Una cerchia è sfondata', now.at[p]!) } })
    if (now.breach && !before.breach) mark('Si apre una breccia nelle vostre mura', scenes.filter(e => e.kind === 'breccia').pop())
    if (s.duel?.won !== undefined && s.duel.until !== duelSeen) { duelSeen = s.duel.until; mark(s.duel.won === me ? 'Vincete il duello' : 'Perdete il duello') }
    if (now.wave > before.wave) mark(`Ondata ${now.wave}`)
    now.sites.forEach((o, i) => {
      const w = s.sites![i]
      if (w.kind === 'passo' && o >= 0 && o !== before!.sites[i]) scenes.push({ t: s.time, until: s.time + 25, kind: 'ponte', x: w.x, y: w.y, owner: o })
      if (o === me && before!.sites[i] !== me) mark(`${SITES[w.kind].name} preso`, w)
      else if (before!.sites[i] === me && o !== me) mark(`${SITES[w.kind].name} perso`, w)
    })
  }
  before = now
  // l'elenco dei valorosi si aggiorna anche a chi cade
  if (!last || s.time - last.t >= step || s.over) {
    const here = new Set<number>()
    for (const u of s.units) if (u.owner === me && u.kills) { here.add(u.id); fame.set(u.id, { id: u.id, kind: u.kind, kills: u.kills, alive: true }) }
    for (const h of fame.values()) h.alive = here.has(h.id)
  }
  if (last && s.time - last.t < step && !(s.over && s.time > last.t)) return
  frames.push({ t: s.time, units: pack(s.units), buildings: pack(s.buildings.flatMap(b => {
    const n = BUILDINGS[b.kind].size
    return n < 2 ? [b] : [b, { x: b.x + n - 1, y: b.y, owner: b.owner }, { x: b.x, y: b.y + n - 1, owner: b.owner }, { x: b.x + n - 1, y: b.y + n - 1, owner: b.owner }]
  })), boats: pack(s.boats ?? []), men: s.players.map((_, p) => g.soldiers(p).length), gold: s.players.map(p => Math.floor(p.res.oro)), pop: s.players.map(p => Math.floor(p.pop)), mine: moment(g, me) })
  // le partite lunghe si annotano più di rado
  if (frames.length > MOST) { frames = frames.filter((_, i) => i % 2 === 0); step *= 2 }
}
/** Quel che serve per scriverne una pagina. */
export const memoir = () => ({ marks: marks.map(m => ({ ...m })), heroes: [...fame.values()].filter(h => h.kind !== 'signore').sort((a, b) => b.kills - a.kills || a.id - b.id), duel: marks.some(m => m.text === 'Vincete il duello') ? 'vinto' as const : marks.some(m => m.text === 'Perdete il duello') ? 'perso' as const : undefined })
export const hasChronicle = () => frames.length > 2

const SERIES = [['men', 'Soldati'], ['pop', 'Abitanti'], ['gold', 'Oro']] as const
const W = 380, H = 120, LEFT = 38, RIGHT = 66, TOP = 8, FLOOR = 100

/** Un grafico per misura, con i nomi alla fine delle linee. */
function chart(g: Game, me: number, key: typeof SERIES[number][0], title: string) {
  const end = frames[frames.length - 1].t || 1, start = frames[0].t, top = Math.max(5, ...frames.flatMap(f => f[key]))
  const unit = 10 ** Math.floor(Math.log10(top)), nice = [1, 2, 5, 10].map(n => n * unit).find(n => n >= top)!
  const X = (t: number) => LEFT + (t - start) / Math.max(1, end - start) * (W - LEFT - RIGHT), Y = (v: number) => FLOOR - v / nice * (FLOOR - TOP)
  const every = Math.ceil(frames.length / 160), shown = frames.filter((_, i) => i % every === 0 || i === frames.length - 1)
  const names = g.s.players.map((_, p) => ({ p, y: Y(frames[frames.length - 1][key][p]) })).sort((a, b) => a.y - b.y)
  names.forEach((n, i) => { if (i) n.y = Math.max(n.y, names[i - 1].y + 13) })
  const over = names.length ? names[names.length - 1].y - (FLOOR + 6) : 0
  if (over > 0) names.forEach(n => n.y -= over)
  return `<figure><figcaption>${title}</figcaption><svg viewBox="0 0 ${W} ${H}" data-key="${key}">` +
    [0, .5, 1].map(k => `<line class="grid" x1="${LEFT}" x2="${W - RIGHT}" y1="${Y(nice * k)}" y2="${Y(nice * k)}"/><text x="${LEFT - 6}" y="${Y(nice * k) + 4}" text-anchor="end">${nice * k}</text>`).join('') +
    `<text x="${LEFT}" y="${H - 4}">${clockText(start)}</text><text x="${W - RIGHT}" y="${H - 4}" text-anchor="end">${clockText(end)}</text>` +
    g.s.players.map((_, p) => `<polyline points="${shown.map(f => `${X(f.t).toFixed(1)},${Y(f[key][p]).toFixed(1)}`).join(' ')}" stroke="${colorOf(p)}"/>`).join('') +
    names.map(n => `<circle cx="${W - RIGHT + 8}" cy="${n.y}" r="4" fill="${colorOf(n.p)}"/><text x="${W - RIGHT + 16}" y="${n.y + 4}">${n.p === me ? 'Voi' : realmName(g, n.p).split(' ').pop()}</text>`).join('') +
    `<line class="cursor" y1="${TOP}" y2="${FLOOR}" x1="${LEFT}" x2="${LEFT}"/></svg></figure>`
}

/** Disegna un fatto: fresco è vivo e grande, poi resta un segno sbiadito. */
function stage(c: CanvasRenderingContext2D, e: Scene, t: number, k: number, zoom: number) {
  const age = t - e.t, live = t <= e.until && age < 60, u = 1 / zoom, x = (e.x + .5) * k, y = (e.y + .5) * k, color = DEEDS[e.kind].color
  c.save()
  c.globalAlpha = live ? 1 : .55
  c.strokeStyle = c.fillStyle = color
  c.lineWidth = 2 * u
  if (e.kind === 'acqua') { c.globalAlpha = live ? .75 : .22; for (const i of e.tiles!) c.fillRect(i % MAP * k, Math.floor(i / MAP) * k, k + .4, k + .4) }
  else if (e.kind === 'galleria') {
    c.setLineDash([5 * u, 4 * u]); c.beginPath(); c.moveTo(x, y); c.lineTo((e.to![0] + .5) * k, (e.to![1] + .5) * k); c.stroke()
    c.setLineDash([]); c.beginPath(); c.arc(x, y, 3 * u, 0, 7); c.fill()
  } else {
    if (age < 16) { c.globalAlpha = 1 - age / 16; c.beginPath(); c.arc(x, y, (6 + age * 1.5) * u, 0, 7); c.stroke(); c.globalAlpha = 1 }
    const r = (live ? 7 : 5) * u, n = e.kind === 'breccia' ? 8 : e.kind === 'rocca' ? 5 : 4
    // una stella per breccia e rocca, un rombo per il resto
    c.beginPath()
    for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, q = i % 2 ? r * (n === 4 ? .7 : .42) : r; c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q) }
    c.closePath(); c.fill(); c.strokeStyle = '#17130f'; c.lineWidth = u; c.stroke()
  }
  c.restore()
}

let timer = 0
export function stopReplay() { clearInterval(timer); timer = 0 }
/** Mappa animata, cursore del tempo, momenti chiave e grafici. */
export function renderReplay(card: HTMLElement, g: Game, me: number) {
  stopReplay()
  const box = document.createElement('div')
  box.className = 'replay'
  box.innerHTML = `<canvas width="480" height="480" aria-label="La partita vista dall’alto"></canvas>
    <div class="play"><button data-do="play">▶ Rivedi</button><input type="range" min="0" max="${frames.length - 1}" value="${frames.length - 1}" aria-label="Momento della partita"><output></output></div>
    <div class="deeds">${(Object.keys(DEEDS) as Deed[]).filter(k => scenes.some(e => e.kind === k)).map(k => `<button data-deed="${k}" class="on" aria-pressed="true"><i style="background:${DEEDS[k].color}"></i>${DEEDS[k].many} ${scenes.filter(e => e.kind === k).length}</button>`).join('')}<button data-do="all" hidden>Tutta la mappa</button></div>
    <div class="now"></div><div class="marks">${marks.slice(-24).map((m, i) => `<button data-t="${m.t}" data-m="${Math.max(0, marks.length - 24) + i}">${clockText(m.t)} ${m.text}</button>`).join('')}</div>` +
    SERIES.map(([k, t]) => chart(g, me, k, t)).join('')
  card.append(box)
  const c = box.querySelector('canvas')!.getContext('2d')!, slider = box.querySelector('input')!, out = box.querySelector('output')!, now = box.querySelector<HTMLElement>('.now')!, play = box.querySelector<HTMLButtonElement>('[data-do=play]')!
  const start = frames[0].t, end = frames[frames.length - 1].t
  // si può guardare un posto da vicino, e scegliere che cosa vedere
  let zone: { x: number; y: number } | null = null, at = frames.length - 1
  const hush = new Set<Deed>(), wide = box.querySelector<HTMLButtonElement>('[data-do=all]')!, CLOSE = 56
  const show = (i: number) => {
    at = i
    const f = frames[i], k = 480 / MAP, zoom = zone ? MAP / CLOSE : 1
    c.setTransform(1, 0, 0, 1, 0, 0)
    if (zone) { const p = (v: number) => -Math.max(0, Math.min(MAP - CLOSE, v - CLOSE / 2)) * k * zoom; c.setTransform(zoom, 0, 0, zoom, p(zone.x), p(zone.y)) }
    slider.value = String(i)
    out.textContent = clockText(f.t)
    c.imageSmoothingEnabled = false
    c.drawImage(terrainLayer(g.terrain, g.s.desert, g.s.sky === 'inverno'), 0, 0, 480, 480)
    c.fillStyle = '#0005'; c.fillRect(0, 0, 480, 480)
    const dots = (list: Uint16Array, size: number, edge: boolean) => {
      for (let n = 0; n < list.length; n += 3) {
        const x = list[n] * k, y = list[n + 1] * k
        if (edge) { c.fillStyle = '#17130f'; c.beginPath(); c.arc(x + 2, y + 2, size + 1.5 / zoom, 0, 7); c.fill() }
        c.fillStyle = colorOf(list[n + 2] - 1)
        if (edge) { c.beginPath(); c.arc(x + 2, y + 2, size, 0, 7); c.fill() } else c.fillRect(x, y, size, size)
      }
    }
    c.globalAlpha = .7; dots(f.buildings, k + .5, false)
    c.globalAlpha = 1; dots(f.boats, 5 / zoom, true); dots(f.units, zone ? 1.1 : 3, true)
    for (const e of scenes) if (e.t <= f.t && !hush.has(e.kind)) stage(c, e, f.t, k, zoom)
    now.innerHTML = `<table><tr><th></th>${SERIES.map(([, t]) => `<th>${t}</th>`).join('')}</tr>` + g.s.players.map((_, p) =>
      `<tr><td><i style="background:${colorOf(p)}"></i>${p === me ? 'Voi' : realmName(g, p)}</td>${SERIES.map(([key]) => `<td>${f[key][p]}</td>`).join('')}</tr>`).join('') + '</table>'
    const x = LEFT + (f.t - start) / Math.max(1, end - start) * (W - LEFT - RIGHT)
    for (const l of box.querySelectorAll('.cursor')) { l.setAttribute('x1', String(x)); l.setAttribute('x2', String(x)) }
  }
  const near = (t: number) => frames.reduce((best, f, i) => Math.abs(f.t - t) < Math.abs(frames[best].t - t) ? i : best, 0)
  const pause = () => { stopReplay(); play.textContent = '▶ Rivedi' }
  slider.oninput = () => { pause(); show(Number(slider.value)) }
  play.onclick = () => {
    if (timer) return pause()
    let i = Number(slider.value) >= frames.length - 1 ? 0 : Number(slider.value)
    play.textContent = '❚❚ Pausa'
    // tutta la partita in mezzo minuto al massimo
    timer = window.setInterval(() => { if (!box.isConnected || i >= frames.length - 1) return pause(); show(++i) }, Math.max(33, Math.min(120, 30000 / frames.length)))
  }
  const look = (p: { x: number; y: number } | null) => { zone = p; wide.hidden = !p }
  for (const b of box.querySelectorAll<HTMLElement>('[data-t]')) b.onclick = () => { const m = marks[Number(b.dataset.m)]; pause(); look(m.x === undefined ? null : { x: m.x, y: m.y! }); show(near(m.t)) }
  for (const b of box.querySelectorAll<HTMLElement>('[data-deed]')) b.onclick = () => {
    const k = b.dataset.deed as Deed
    if (!hush.delete(k)) hush.add(k)
    b.classList.toggle('on', !hush.has(k)); b.setAttribute('aria-pressed', String(!hush.has(k)))
    show(at)
  }
  wide.onclick = () => { look(null); show(at) }
  // un tocco sulla mappa avvicina a quel punto
  c.canvas.onclick = e => { const r = c.canvas.getBoundingClientRect(); look(zone ? null : { x: (e.clientX - r.left) / r.width * MAP, y: (e.clientY - r.top) / r.height * MAP }); show(at) }
  for (const svg of box.querySelectorAll('svg')) svg.onpointermove = svg.onpointerdown = e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W
    pause()
    show(near(start + (x - LEFT) / (W - LEFT - RIGHT) * (end - start)))
  }
  show(frames.length - 1)
}
