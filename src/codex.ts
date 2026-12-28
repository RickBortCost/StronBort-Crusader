/** L'enciclopedia: ogni guerriero, macchina, edificio e signore, con costi, forza e consigli. I numeri vengono dalle regole. */
import { DEMO, TRIAL } from './edizione'
import { HOUSES } from './houses'
import { BOASTS } from './boasts'
import { figure } from './mark'
import { BKind, BUILDINGS, HIRE, PEOPLES, LORDS, LordId, UKind, UNITS, sight } from './data'
import { icon, price } from './icons'
import { art } from './miniature'

/** Immagine grande, scaricata solo quando la si guarda. */

/** Contro chi rende, da chi guardarsi. */
const TROOPS: Partial<Record<UKind, [string, string]>> = {
  arciere: ['fanteria leggera e chi assale le mura; accanto a un braciere incendia il legno', 'corazze e cavalleria: in mischia cade subito'],
  balestriere: ['spadaccini, cavalieri e bruti: il dardo ignora la corazza', 'ricarica lento, e in mischia vale poco'],
  giannizzero: ['fanteria e chi difende le mura: tira lontano e non si spaventa', 'cavalleria, e catapulte sul mucchio'],
  azap: ['numero: arriva di corsa e costa poco', 'spadaccini e olio bollente'],
  deli: ['tiratori lasciati soli: li raggiunge in un attimo', 'picchieri in linea e balestre'],
  sipahi: ['rompere le file già stanche', 'picchieri e pali'],
  huscarlo: ['ogni mischia: scudo largo e ascia pesante', 'balestrieri: il dardo passa la maglia'],
  berserker: ['porte aperte e file sottili', 'frecce da lontano: non porta scudo'],
  keshik: ['inseguire chi fugge e i tiratori', 'picchieri'],
  nomade: ['sfinire chi è lento, senza farsi toccare', 'arcieri sulle torri: tirano più lontano'],
  lanciere: ['prime difese e assalti numerosi: costa poco', 'tiratori e fanteria corazzata'],
  picchiere: ['cavalleria: la ferisce tre volte tanto', 'balestre e tiro da lontano: è lento'],
  spadaccino: ['ogni mischia, e le macchine da catturare', 'balestrieri, che ne bucano la corazza'],
  cavaliere: ['arcieri, macchine e truppe lasciate sole', 'picchieri e pali appuntiti; inutile contro le mura'],
  esploratore: ['vedere lontano nella nebbia e scoprire le trappole', 'qualunque scontro serio'],
  arcierecavallo: ['tormentare fanteria lenta senza farsi raggiungere', 'arcieri sulle mura e picchieri vicini'],
  geniere: ['mura: le smonta, riempie i fossati e scava mine; sventa quelle altrui', 'soldati: va scortato'],
  scalatore: ['mura senza torri: porta su gli altri', 'arcieri e massi, finché la scala non è a posto'],
  medico: ['guarire chi ha vicino, nelle campagne lunghe', 'non combatte'],
  sabotatore: ['di notte passa le mura e apre una porta', 'alla luce, e vicino ai bracieri, lo si vede'],
  balista: ['soldati corazzati e macchine, da lontano', 'chi la raggiunge in mischia; montata su una torre è al sicuro'],
  catapulta: ['mura e gruppi fitti; lancia anche giare di fuoco e carogne', 'cavalleria: da vicino non può tirare'],
  trabucco: ['torri e porte, fuori dal tiro dei difensori', 'è lentissimo e va protetto'],
  pavese: ['riparare dai tiri chi gli cammina dietro', 'la mischia'],
  salmeria: ['sfamare l’esercito lontano da casa, facendo la spola', 'razziatori a cavallo'],
  signore: ['dà forza e coraggio a chi gli sta vicino', 'se cade, l’animo del regno crolla per due minuti'],
  predone: ['numero e prezzo basso, da mercenario', 'quasi tutto, se preso di fronte'],
  fromboliere: ['bersagli senza corazza', 'cavalleria e scudi'],
  incursore: ['campi, carovane e tiratori scoperti', 'picchieri e pali'],
  bruto: ['sfondare una linea di fanteria', 'balestre: è lento e grosso'],
  ariete: ['porte e muri, sotto le frecce', 'fuoco, olio, massi e uomini in mischia'],
  torreassedio: ['portare soldati sulle mura', 'baliste e catapulte: va fermata prima che arrivi'],
  minatore: ['scavare sotto le mura', 'chiunque lo raggiunga'],
  mangano: ['edifici e gruppi, da lontano', 'cavalleria'],
}
/** Carattere, modo di attaccare e punto debole di ogni avversario. */
export const NATURE: Record<LordId, { is: string; war: string; weak: string; hard: number }> = {
  fango: { is: 'Vanitoso e disorganizzato', war: 'Poche lance e qualche arciere, dopo nove minuti', weak: 'Il fronte è murato, i fianchi no', hard: 1 },
  ferro: { is: 'Metodica, di parola', war: 'Colonna con catapulte e pavesi; prima vi accerchia', weak: 'È lenta: colpite le macchine in marcia', hard: 2 },
  corvo: { is: 'Impaziente e traditore', war: 'Cavalleria in forze, già dal quinto minuto', weak: 'Niente mura; picchieri e pali lo fermano', hard: 2 },
  visir: { is: 'Paziente e ricchissimo', war: 'Trabucchi, genieri e scale, a ondate grosse', weak: 'I primi sei minuti: attaccatelo presto', hard: 3 },
  cenere: { is: 'Severa e paziente, non tradisce', war: 'Esploratori sui campi, poi vi accerchia finché finisce il pane', weak: 'Granai pieni e picchieri nei campi: senza fame non sa vincere', hard: 2 },
  pascia: { is: 'Cortese, metodico, non ha fretta', war: 'Pianta il campo, copre il cielo di frecce e manda avanti gli azap; i sipahi arrivano ultimi', weak: 'Le file degli azap: olio e trappole. E il campo, di notte', hard: 3 },
  jarl: { is: 'Allegro, brutale, di parola', war: 'Pochi uomini grossi, tutti insieme, dritti alla porta', weak: 'Non ha cavalli: balestre e cavalleria leggera lo sfiniscono', hard: 2 },
  khan: { is: 'Curioso, imprevedibile', war: 'Cavalieri sui campi, poi l’orda intera quando siete stanchi', weak: 'Nessun muro: picchieri a casa, e un assalto alla sua rocca', hard: 2 },
  volpe: { is: 'Gentile, bugiardo, sempre pronto a tradire', war: 'Spie, incendi e sabotatori; mercenari a ogni borsa piena', weak: 'Una taverna scopre le spie; poche mura ai fianchi', hard: 3 },
}

const SECTIONS = ['Guerrieri', 'Popoli lontani', 'Macchine', 'Edifici', 'Mercenari e razziatori', 'Signori'] as const
type Section = typeof SECTIONS[number]
const kinds = Object.keys(UNITS) as UKind[]
const engine = (k: UKind) => UNITS[k].from === 'officina'
const LISTS: Record<Section, string[]> = {
  Guerrieri: [...kinds.filter(k => UNITS[k].from === 'caserma' && !UNITS[k].people), 'signore'],
  'Popoli lontani': kinds.filter(k => UNITS[k].people),
  Macchine: kinds.filter(engine),
  Edifici: Object.keys(BUILDINGS),
  'Mercenari e razziatori': kinds.filter(k => UNITS[k].enemy),
  Signori: Object.keys(LORDS).map(k => 'signore-' + k),
}
/** Tutte le voci, per controllare che nessuna resti senza testo. */
export const entries = () => Object.values(LISTS).flat()
export const noted = (k: string) => k.startsWith('signore-') ? k.slice(8) in NATURE : k in TROOPS || k in HOUSES

const SAME: Record<string, string> = { esploratore: 'incursore', minatore: 'geniere', salmeria: 'carovana' }
const pictureOf = (k: string) => SAME[k] ?? k
let section: Section = 'Guerrieri', chosen = 'arciere'

const bar = (name: string, value: number, most: number, text: string) =>
  `<li><span>${name}</span><b><i style="width:${Math.max(3, Math.min(100, value / most * 100)).toFixed(0)}%"></i></b><em>${text}</em></li>`
const line = (name: string, text: string) => `<p><b>${name}</b> ${text}</p>`

function page(k: string): string {
  const head = (name: string, sub: string) => `<div class="plate"><img src="${figure(pictureOf(k))}" alt=""></div><div class="facts"><h2>${name}</h2><p class="sub">${sub}</p>`
  if (k.startsWith('signore-')) {
    const id = k.slice(8) as LordId, l = LORDS[id], n = NATURE[id]
    return head(l.name, n.is) + `<p>«${BOASTS[id].start[0]}»</p>${line('Come attacca:', n.war)}${line('Punto debole:', n.weak)}</div>`
  }
  if (k in UNITS) {
    const u = UNITS[k as UKind], [good, weak] = TROOPS[k as UKind] ?? ['', ''], paid = HIRE.cost[k as UKind]
    const cost = u.people ? `${u.from ? price(u.cost) + ' · ' : ''}${PEOPLES[u.people].name}` : u.from ? price(u.cost) + ` · ${icon('abitanti')}${u.crew ?? 1}` : paid ? `${icon('oro')}${paid} da mercenario` : k === 'signore' ? 'uno per regno' : 'solo tra i razziatori'
    return head(u.name, `${u.from ? BUILDINGS[u.from].name + ' · ' : ''}${cost}`) + `<ul>${bar('Salute', u.hp, 260, String(u.hp))}${bar('Colpo', u.dmg, 70, `${u.dmg}`)}${
      bar('Ritmo', u.dmg ? 1 / u.cooldown : 0, 1, u.dmg ? `ogni ${String(u.cooldown).replace('.', ',')} s` : '—')}${bar('Gittata', u.range > 2 ? u.range : u.range ? .6 : 0, 12, u.range > 2 ? `${String(u.range).replace('.', ',')} caselle` : u.range ? 'mischia' : '—')}${
      bar('Passo', u.speed, 3.4, `${String(u.speed).replace('.', ',')}`)}${bar('Vista', sight(u), 17, `${Math.round(sight(u))}`)}</ul>` +
      (u.armor ? `<p>Corazza: assorbe il ${Math.round(u.armor * 100)}% dei colpi.</p>` : '') + line('Buono per:', good) + line('Attenti a:', weak) + '</div>'
  }
  const b = BUILDINGS[k as BKind]
  return head(b.name, price(b.cost) || 'c’è dall’inizio') + `<ul>${bar('Resistenza', b.hp, 1500, String(b.hp))}</ul>` +
    (b.workers ? `<p>${b.workers} ${b.workers > 1 ? 'operai' : 'operaio'}${b.produces ? ` · +${String(b.rate).replace('.', ',')} ${b.produces} al secondo${b.needs ? `, da ${b.needs.res}` : ''}` : ''}</p>` : '') +
    `<p>${HOUSES[k as BKind] ?? ''}</p></div>`
}

export function renderCodex(card: HTMLElement) {
  const el = document.createElement('div')
  el.className = 'codex'
  const paint = () => {
    el.innerHTML = `<nav>${SECTIONS.map(s => `<button data-section="${s}"${s === section ? ' class="on"' : ''}>${s}</button>`).join('')}</nav><section>${page(chosen)}</section><div class="shelf">${
      LISTS[section].map(k => {
        const name = k.startsWith('signore-') ? LORDS[k.slice(8) as LordId].name : k in UNITS ? UNITS[k as UKind].name : BUILDINGS[k as BKind].name
        return `<button data-entry="${k}" aria-label="${name}"${k === chosen ? ' class="on"' : ''}>${k.startsWith('signore-') ? `<img class="art" src="${figure(k)}" alt="">` : art(k)}<small>${name}</small></button>`
      }).join('')}</div>`
  }
  el.onclick = e => {
    const b = (e.target as HTMLElement).closest('button')
    if (!b) return
    const shelf = el.querySelector('.shelf')!.scrollTop
    if (b.dataset.section) { section = b.dataset.section as Section; chosen = LISTS[section][0] } else chosen = b.dataset.entry!
    paint()
    if (b.dataset.entry) { el.querySelector('.shelf')!.scrollTop = shelf; card.closest('#card')?.scrollTo({ top: 0 }) }
  }
  paint()
  card.append(el)
}
/** Apre l'enciclopedia su una voce precisa. */
export function lookUp(k: string) {
  const at = SECTIONS.find(s => LISTS[s].includes(k))
  if (at) { section = at; chosen = k }
}

/** Gli avversari come carte: se ne scelgono fino a `max`, l'ultimo tolto è chi c'era da più tempo. */
export function lordCards(card: HTMLElement, list: LordId[], max: number, again: () => void, best: (l: LordId) => string) {
  const el = document.createElement('div')
  el.className = 'rivals'
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', 'Avversari')
  for (const id of DEMO ? TRIAL.lords : Object.keys(LORDS) as LordId[]) {
    const n = NATURE[id], at = list.indexOf(id), b = document.createElement('button')
    b.className = at < 0 ? '' : 'on'
    b.setAttribute('aria-pressed', String(at >= 0))
    b.innerHTML = `<img src="${figure('signore-' + id)}" alt=""><span><b>${LORDS[id].name}</b><i aria-label="difficoltà ${n.hard} su 3">${'●'.repeat(n.hard)}${'○'.repeat(3 - n.hard)}</i><em>${n.is}</em><small><u>Attacca</u> ${n.war}.</small><small><u>Debole</u> ${n.weak}.</small>${best(id)}</span>`
    b.onclick = () => {
      if (at >= 0) { if (list.length > 1) list.splice(at, 1) }
      else { list.push(id); if (list.length > max) list.shift() }
      again()
    }
    el.append(b)
  }
  card.append(el)
}
