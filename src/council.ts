/** Il consiglio: eventi con una scelta, offerte dei vicini e stato dell'assedio. */
import { CHOICES, RELIEF, SIEGE } from './data'
import { BOUNTY, DEN } from './data'
import { gang } from './briganti'
import { Move, opponent, PLAYS } from './gara'
import { bounty, bribe, bribeError, chiefOf, CHIEFS, verdictError } from './taglie'
import { AIMS3, Aim3, GUARDS, RIVALS } from './joust'
import { reliefError } from './tactics'
import { realmName } from './world'
import type { Command, Game } from './game'
import { price } from './icons'

let shown = ''
/** Il covo toccato sulla mappa, e fino a quando se ne parla. */
export const looking = { den: 0, until: 0 }
/** Ogni pulsante porta con sé il comando da eseguire. */
export function council(el: HTMLElement, g: Game, me: number, hidden: boolean) {
  const s = g.s, mine = s.players[me], out: string[] = []
  const left = (t: number) => Math.max(0, Math.ceil(t - s.time))
  // i secondi si aggiornano a parte: rifare i pulsanti ogni volta farebbe perdere i clic
  const clock = (t: number) => `<i data-until="${t}"></i>`
  const button = (c: Command, label: string, about = '', ok = true) =>
    `<button data-cmd='${JSON.stringify(c)}'${ok ? '' : ' class="poor"'}>${label}<small>${about}</small></button>`
  if (mine.siege !== undefined) {
    const wait = left((mine.sortie ?? -1e9) + SIEGE.again)
    out.push(`<section><h2>Accerchiati</h2><p>Niente carovane né nuovi abitanti; i raccolti quasi si fermano. Il granaio fa durare il pane.</p>` +
      button({ k: 'sortie' }, 'Sortita', wait ? `tra ${clock(mine.sortie! + SIEGE.again)}` : 'colpiscono più forte per 25 s', !wait) +
      (mine.relief !== undefined ? `<p>Soccorsi in marcia: ${clock(mine.relief)}</p>` : button({ k: 'relief' }, 'Chiedete soccorsi', `${RELIEF.cost} oro: ${RELIEF.men} uomini tra ${RELIEF.time} s`, !reliefError(g, me))) +
      (s.mode === 'solo' ? '' : foes(g, me).slice(0, 1).map(p => button({ k: 'talk', to: p, v: 'resa' }, 'Trattate', 'metà del vostro oro per una tregua')).join('')) + '</section>')
  }
  if (mine.fell !== undefined && (mine.rings ?? 0) > 0)
    out.push(`<section><h2>La cinta è sfondata</h2><p>Il cortile interno tiene ancora. ${clock(mine.fell)}</p>` + button({ k: 'fallback' }, 'Ripiegate', 'tutti nel cortile e sulle sue mura') + '</section>')
  const j2 = s.joint
  if (j2 && j2.team === g.team(me) && j2.who.includes(me) && j2.at > s.time) out.push(`<section><h2>Assedio congiunto</h2><p>${realmName(g, j2.on)}: si muove insieme tra ${clock(j2.at)}</p></section>`)
  if (mine.event) {
    const e = CHOICES[mine.event.id]
    out.push(`<section><h2>${e.title}</h2><p>${e.text} ${clock(mine.event.until)}</p>` + e.options.map((o, v) =>
      button({ k: 'choice', v }, o.label, (o.cost ? price(o.cost) + ' · ' : '') + o.about, !o.cost || g.canAfford(o.cost, me))).join('') + '</section>')
  }
  for (const o of s.offers ?? []) if (o.to === me && o.kind === 'duello')
    out.push(`<section><h2>${realmName(g, o.from)}</h2><p>Sfida a duello il vostro signore: chi perde vede crollare l’animo dei suoi e paga un riscatto. ${clock(o.until)}</p>` +
      button({ k: 'reply', id: o.id, yes: true }, 'Accettate', 'nessuno s’intromette') + button({ k: 'reply', id: o.id, yes: false }, 'Rifiutate', 'animo −6') + '</section>')
  for (const o of s.offers ?? []) if (o.to === me && o.kind !== 'duello')
    out.push(`<section><h2>${realmName(g, o.from)}</h2><p>${o.kind === 'vassallo' ? 'È alle strette: offre di giurarvi fedeltà. Tiene la rocca, paga la decima e manda uomini.' : o.kind === 'lega' ? 'Perde contro un altro signore: vuole un’alleanza,' : o.kind === 'resa' ? 'Offre la resa: lascia la rocca, le scorte e' : 'Chiede una tregua' + (o.oro ? ' e offre' : '')}${o.oro ? ` ${o.oro} monete` : ''}. ${clock(o.until)}</p>` +
      button({ k: 'reply', id: o.id, yes: true }, 'Accettate') + button({ k: 'reply', id: o.id, yes: false }, 'Rifiutate') + '</section>')
  const j = mine.feast?.joust
  if (j) {
    const r = RIVALS[j.to], score = `<b>${j.mine > 8 ? '★' : j.mine} – ${j.theirs > 8 ? '★' : j.theirs}</b>`
    const tale = (n: number) => n > 8 ? 'getta l’altro a terra' : n ? n === 2 ? 'elmo' : 'scudo' : 'a vuoto'
    const gone = j.last && j.step !== 'corsa' ? `<p>Voi: ${tale(j.last[0])}. Lui: ${tale(j.last[1])}.</p>` : ''
    out.push(`<section><h2>Giostra${j.step === 'fine' ? '' : `, corsa ${j.run}`} · ${score}</h2>` + (j.step === 'mira'
      ? `${gone}<p>${r.name}: «${GUARDS[j.hint]}», dicono gli scudieri. ${clock(j.until)}</p>` +
        `<div class="trio">${(Object.keys(AIMS3) as Aim3[]).map(v => button({ k: 'lance', v }, AIMS3[v].name, AIMS3[v].about)).join('')}</div>`
      : j.step === 'corsa' ? '<p>Al galoppo!</p>' : `${gone}<p>${j.won ? `${r.name} è battuto.` : j.won === null ? 'Pari: la scommessa è resa.' : `${r.name} vince.`}</p>`) + '</section>')
  }
  const held = mine.captive
  if (held) {
    const who = CHIEFS[held.chief]
    out.push(`<section><h2>${who.name}</h2><p>Il capobanda è in catene: ${who.about}. ${clock(held.until)}</p>` + button({ k: 'judge', v: 'taglia' }, 'Riscuotete la taglia', `+${held.price} oro`) +
      button({ k: 'judge', v: 'assolda' }, 'Prendetelo con voi', `${BOUNTY.hire} oro: lui, veterano, e ${BOUNTY.men} predoni a paga; fama −6`, !verdictError(g, me, 'assolda')) +
      button({ k: 'judge', v: 'giura' }, 'Fatelo giurare', `libero, ma per ${BOUNTY.oath / 60} minuti i briganti non toccano i vostri carri; fama +4`) + '</section>')
  }
  const d = looking.until > performance.now() ? s.dens?.find(d => d.id === looking.den) : undefined
  if (d) {
    const paid = d.pay && d.pay.until > s.time ? d.pay : undefined, err = bribeError(g, me, d.id)
    out.push(`<section><h2>${chiefOf(d)}</h2><p>Covo di briganti: ${d.chief === undefined ? '' : `${CHIEFS[d.chief].about}. `}In ${gang(g, d).length} assaltano le carovane di tutti. Battuti loro, chi resta lì ${DEN.hold} secondi prende il bottino, almeno ${Math.floor(DEN.gold)} oro, e il capo: taglia ${bounty(d)} oro.</p>` +
      (paid?.p === me ? `<p>Al vostro soldo: ${clock(paid.until)}</p>` : button({ k: 'bribe', den: d.id }, 'Pagateli', `${bribe(g, d)} oro per ${BOUNTY.paid / 60} minuti: lasciano passare i vostri, e metà del bottino è vostra${err && err !== 'Oro insufficiente' ? ` · ${err.toLowerCase()}` : ''}`, !err)) + '</section>')
  }
  const c = mine.contest
  if (c) {
    const r = opponent(c), play = PLAYS[c.v], bow = c.v === 'arco', shot = (n: number) => ['fuori', '1 punto', '2 punti', 'nell’oro, 3'][n]
    const gone = c.last && c.step !== 'prova' ? `<p>${bow ? `Voi: ${shot(c.last[0])}. ${r.name}: ${shot(c.last[1])}.` : c.last[0] ? 'L’avete messo a terra.' : `${r.name} ha messo a terra il vostro.`}</p>` : ''
    out.push(`<section><h2>${play.name}${c.step === 'fine' ? '' : bow ? `, freccia ${c.run}` : `, ripresa ${c.run}`} · <b>${c.mine} – ${c.theirs}</b></h2>` + (c.step === 'mossa'
      ? `${gone}<p>${bow ? '' : `${r.name}: `}${play.signs[c.hint].text}${bow ? '.' : ', pare.'} ${clock(c.until)}</p><div class="trio">${Object.entries(play.moves).map(([v, m]) => button({ k: 'move', v: v as Move }, m.name, m.about)).join('')}</div>`
      : c.step === 'prova' ? `<p>${bow ? 'Tirano!' : 'Si afferrano!'}</p>` : `${gone}<p>${c.won ? `${r.name} è battuto: ${r.prize} oro.` : c.won === null ? 'Pari: l’iscrizione è resa.' : `${r.name} vince.`}</p>`) + '</section>')
  }
  el.hidden = hidden || !out.length
  const html = out.join('')
  if (html !== shown) el.innerHTML = shown = html
  for (const i of el.querySelectorAll<HTMLElement>('[data-until]')) {
    const text = `${left(Number(i.dataset.until))} s`
    if (i.textContent !== text) i.textContent = text
  }
}

/** Chi ci è ostile, il più vicino per primo. */
export function foes(g: Game, me: number) {
  const keep = (p: number) => g.s.buildings.find(b => b.kind === 'rocca' && b.owner === p)
  const home = keep(me)
  const away = (p: number) => { const k = keep(p); return home && k ? Math.hypot(k.x - home.x, k.y - home.y) : Infinity }
  return g.s.players.map((_, p) => p).filter(p => !g.s.players[p].out && g.foes(me, p)).sort((a, b) => away(a) - away(b))
}
