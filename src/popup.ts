/** Riquadro dell'edificio scelto: stato, reclute, commercio, difese. */
import { digs, factor, lode } from './rese'
import { esc } from './clean'
import { boroughOf, gatherings, isHub } from './borghi'
import { idx } from './path'
import { DOG, ROADS, WORD, type BoroughKind, BOROUGH, BOROUGHS, FARO, WARD, INN, WARES, type WareId, SQUAD, FLEET, REFITS, YARD, PORT, DRENCH, MINE, TUNNEL, trains, THAW, WORKS, BUILDINGS, DOCTRINE, DOCTRINES, Doctrine, HIRE, JAIL, LOT, OIL, PRICES, MAP, ROCKS, UNITS, BKind, Res, UKind, HUNT } from './data'
import type { Building, Command, Game } from './game'
import { fullHp } from './state'
import { icon, price } from './icons'
import { art } from './miniature'
import { digLeft } from './moat'
import { sluiceError, torchError } from './acque'
import { outworkCost, outworkError } from './barbacane'
import { quarry } from './fauna'
import { heard } from './gallerie'
import { doctrineError, rocksError } from './tactics'
import { SKILLS } from './skills'
import { sheltered } from './campana'
import { crewOf, hullOf } from './flotta'
import { DEED_ART, ruleArt, WARE_ART } from './orderart'
import { cartOf } from './carovane'
import { chainOf } from './faro'
import { fairName, wareError } from './fiere'
import { patients } from './ospedale'
import { entrants, field, GameId, matchError, PLAYS, talent } from './gara'
import { dark, forayError, targets } from './notte'
import { alert, dogs } from './cani'
import { openError, wordError } from './parola'
import { realmName } from './world'
import { takings, trust, watch, watchError } from './strade'
import { inns } from './carovane'
import { ACTS, actError, actWait, capped, DeedId, LIMITS, RuleId, RULES, ruleOf, saving, BASE } from './bylaws'
import { epithet, fameNote, fameOf } from './fame'
import { FEASTS, FeastId, feastError } from './feasts'
import { RIVALS, STAKES, champions, joustError, worth } from './joust'

export const TAXES = ['nessuna', 'basse', 'medie', 'alte']

/** Quel che il riquadro chiede al resto dell'interfaccia. */
export interface Host {
  game(): Game
  me(): number
  act(c: Command): void
  toast(text: string): void
  selected: Set<number>
  /** La campana a martello. */
  bell(on: boolean): void
  focused(): Building | null
  close(): void
  rally(): void
  selectArmy(): void
  plans(): void
  /** Prepara la cerchia di mura attorno alla rocca. */
  walls(): void
  /** Prende in mano un edificio da posare. */
  tool(k: BKind): void
  /** Prepara il fossato attorno a tutte le mura. */
  moat(): void
  /** Prende gli uomini vicini al porto e aspetta che si indichi la riva. */
  embark(port: Building): void
  course(): void
  /** Regole, limiti e feste di tutto il regno. */
  govern(): void
  canRecruit(kind: UKind): boolean
  /** Recluta quanti ne prevede la scelta ×1, ×5, ×10. */
  enlist(kind: UKind): void
  batch(): number
  setBatch(n: number): void
  /** Apre la scheda dell'enciclopedia. */
  about(kind: string): void
}

/** Le ultime scelte per la giostra. */
const pick = { hero: 0, to: 0, bet: 1 }, match = { v: 'arco' as GameId, hero: 0, to: 0 }
let popupKey = '', popupTab = 'Regole'
let popupLive: (() => void)[] = []
function fillPopup(popup: HTMLElement, b: Building, h: Host) {
  const { act, me, toast, selected } = h, close = () => { h.close(); popup.hidden = true }   // subito: un tocco prima del fotogramma dopo finirebbe ancora qui
  const G = () => h.game()
  const d = BUILDINGS[b.kind], mine = b.owner === me()
  popup.innerHTML = `<header>${art(b.kind)}<h2></h2></header>`
  popup.querySelector('h2')!.textContent = mine ? d.name : `${d.name} (nemico)`
  const add = (parent: Element, html: string, onClick: () => void, ok?: () => boolean) => {
    const btn = document.createElement('button')
    btn.innerHTML = html
    btn.onclick = onClick
    parent.append(btn)
    if (ok) popupLive.push(() => btn.classList.toggle('poor', !ok()))
    return btn
  }
  add(popup.querySelector('header')!, '?', () => h.about(b.kind)).setAttribute('aria-label', 'Scheda')
  add(popup.querySelector('header')!, '✕', () => close()).setAttribute('aria-label', 'Chiudi')
  const cur = () => h.focused() ?? b
  const bx = Math.floor(b.x), by = Math.floor(b.y)
  const text = (value: () => string) => {
    const p = document.createElement('p')
    popup.append(p)
    let was = ''
    // i testi possono contenere icone: quel che viene dalla partita passa da `esc`
    popupLive.push(() => { const now = value(); if (now !== was) p.innerHTML = was = now })
  }
  text(() => `Resistenza ${Math.ceil(cur().hp)}/${fullHp(cur())}${cur().up ? ` · ${WORKS[b.kind]![cur().up! - 1].name.toLowerCase()}` : ''}`)
  if (!mine) {
    // la porta di chi ha perso la parola d'ordine
    if (b.kind === 'porta' && G().s.players[me()].word?.to === b.owner) {
      const near = document.createElement('div'); near.className = 'grid'; popup.append(near)
      const btn = add(near, '', () => { act({ k: 'speak', ids: [...selected] }); close() }, () => !openError(G(), me(), [...selected]))
      popupLive.push(() => { const now = `${art('porta')}Dite la parola<small>${openError(G(), me(), [...selected])?.toLowerCase() ?? `aperta per ${WORD.open} secondi`}</small>`; if (btn.dataset.now !== now) btn.innerHTML = btn.dataset.now = now })
    }
    return
  }
  const grid = document.createElement('div')
  grid.className = 'grid'
  const troops = (from: BKind) => {
    const many = document.createElement('div')
    many.className = 'many'
    for (const n of [1, 5, 10]) {
      const btn = add(many, `×${n}`, () => h.setBatch(n))
      popupLive.push(() => btn.classList.toggle('on', h.batch() === n))
    }
    popup.append(many)
    for (const [k, u] of Object.entries(UNITS))
      if (u.from === from && trains(k as UKind, G().s.players[me()].people))
        add(grid, `${art(k)}${u.name}<small>${price(u.cost)}${u.crew ? ` · ${icon('abitanti')}${u.crew}` : ''}</small>`,
          () => h.enlist(k as UKind), () => h.canRecruit(k as UKind))
  }
  /** Una festa, col motivo per cui adesso non si può. */
  const feast = (v: FeastId) => {
    const f = FEASTS[v]
    add(grid, `${art(DEED_ART[v])}${f.name}<small>${price(f.cost)} · ${f.about}</small>`, () => act({ k: 'feast', v }), () => !feastError(G(), me(), v))
    text(() => { const now = G().s.players[me()].feast; return now ? 'Festa in corso' : feastError(G(), me(), v)?.match(/Ancora/) ? feastError(G(), me(), v)! : '' })
  }
  const rules = document.createElement('div')
  rules.className = 'rules'
  /** Una regola: le scelte in fila, quella in vigore accesa. */
  const row = (title: string, names: string[], now: () => number, pick: (i: number) => void, about: () => string, pics: string[] = []) => {
    const p = document.createElement('p')
    rules.append(p)
    let was = ''
    popupLive.push(() => { const now = `<b>${title}</b> · ${about()}`; if (now !== was) p.innerHTML = was = now })
    const many = document.createElement('div')
    many.className = 'many'
    names.forEach((n, i) => { const btn = add(many, (pics[i] ?? '') + n, () => pick(i)); btn.setAttribute('aria-label', `${title}: ${n}`); popupLive.push(() => { btn.classList.toggle('on', now() === i); btn.setAttribute('aria-pressed', String(now() === i)) }) })
    rules.append(many)
  }
  const orders = () => {
    const mine = () => G().s.players[me()]
    for (const [id, r] of Object.entries(RULES) as [RuleId, (typeof RULES)[RuleId]][]) if (r.at === b.kind)
      row(r.name, r.options.map(o => o.name), () => ruleOf(mine(), id), v => act({ k: 'rule', id, v }), () => r.options[ruleOf(mine(), id)].about, r.options.map((_, i) => ruleArt(id, i)))
    const made = d.produces
    if (made) {
      const set = (v: number, sell: boolean) => act({ k: 'cap', res: made, v, sell })
      row(`Limite di ${made}`, LIMITS.map(n => n ? String(n) : 'Nessuno'), () => LIMITS.indexOf(mine().caps?.[made] ?? 0), i => set(LIMITS[i], !!mine().sells?.[made]), () => capped(mine(), cur()) ? 'raggiunto: gli operai fanno altro' : mine().caps?.[made] ? `ci si ferma a ${mine().caps![made]}` : 'si produce sempre')
      if (made in PRICES) add(grid, 'Vendi il di più', () => set(mine().caps?.[made] || 100, !mine().sells?.[made]))
        .append(Object.assign(document.createElement('small'), { textContent: 'serve un mercato' }))
      const sale = made in PRICES ? grid.lastElementChild! : null
      if (sale) popupLive.push(() => sale.classList.toggle('on', !!mine().sells?.[made]))
    }
    for (const [v, a] of Object.entries(ACTS) as [DeedId, (typeof ACTS)[DeedId]][]) if (a.at.includes(b.kind)) {
      const btn = add(grid, '', () => act({ k: 'deed', v, x: bx, y: by }), () => !actError(G(), me(), v, cur()))
      // prima delle compere
      if (v === 'carovana') grid.prepend(btn); else if (v === 'scorta') grid.firstElementChild!.after(btn)
      popupLive.push(() => { const wait = actWait(G(), me(), v, cur()), now = `${art(v === 'turno' ? b.kind : DEED_ART[v])}${a.name}<small>${wait ? `ancora ${wait} s` : `${price(a.cost)}${Object.keys(a.cost).length ? ' · ' : ''}${a.about}`}</small>`; if (btn.dataset.now !== now) btn.innerHTML = btn.dataset.now = now })
    }
  }
  /** Chi cura i feriti: ospedale e accampamento. */
  const beds = () => {
    const w = WARD[b.kind]!
    text(() => cur().active || !d.workers ? `${w.men} monaci raccolgono chi cade entro ${w.reach} caselle, quando il nemico si è allontanato. Letti occupati: ${patients(G(), b.id).length} su ${w.beds}.` : 'Chiuso: servono due abitanti liberi.')
    text(() => { const all = (G().s.wounded ?? []).filter(w => w.owner === me()), down = all.filter(w => w.bed === undefined).length; return down ? `Feriti a terra: ${down}. Reggono due minuti.` : '' })
    text(() => { const now = G().s.time; return patients(G(), b.id).map(w => `${UNITS[w.kind].name}: ${w.up! > now ? `in piedi tra ${Math.ceil(w.up! - now)} s` : 'si alza'}`).join('<br>') })
  }
  const free = () => Math.max(0, Math.floor(G().s.players[me()].pop - G().workers(me()) - G().crewUsed(me())))
  // il mercante di stagione, dal ritrovo del borgo in cui si è fermato
  {
    const here = () => { const z = G().s.players[me()].bazaar; return z && z.at === b.id ? z : undefined }
    text(() => { const z = here(); return z ? `<b>${fairName(z.season)}</b> · il mercante riparte tra ${Math.max(0, Math.ceil(z.until - G().s.time))} s` : '' })
    for (const v of Object.keys(WARES) as WareId[]) {
      const w = WARES[v], btn = add(grid, `${art(WARE_ART[v])}${w.name}<small>${price({ oro: w.oro })} · ${w.about}</small>`, () => act({ k: 'ware', v }), () => !wareError(G(), me(), v))
      popupLive.push(() => { btn.hidden = here()?.season !== w.season })
    }
  }
  // la gara della fiera
  if (G().s.players[me()].bazaar?.at === b.id && !G().s.players[me()].bazaar!.played) {
    const men = () => entrants(G(), me(), match.v), games = Object.keys(PLAYS) as GameId[], here = men()
    row('La gara', games.map(v => PLAYS[v].name), () => games.indexOf(match.v), i => match.v = games[i], () => PLAYS[match.v].about, [art('arciere'), art('bruto')])
    if (here.length) row('Il campione', here.map((_, i) => `${i + 1}°`), () => match.hero = Math.max(0, Math.min(match.hero, men().length - 1)), i => match.hero = i, () => { const u = men()[match.hero]; if (!u) return 'nessuno'; const w = talent(G(), u, match.v); return `${UNITS[u.kind].name}${'★'.repeat(G().rank(u))}, ${w > .58 ? 'tra i migliori' : w > .44 ? 'se la cava' : 'ci prova'}` })
    const foes = field(G(), me(), match.v)
    row('Contro', ['Facile', 'Bravo', 'Maestro', ...foes.slice(3).map(r => `Campione di ${realmName(G(), r.guest!)}`)], () => match.to = Math.min(match.to, foes.length - 1), i => match.to = i, () => { const r = field(G(), me(), match.v)[match.to] ?? foes[0]; return `${r.name}, ${r.about}. Iscrizione ${r.fee} oro, premio ${r.prize}` })
    const go = add(grid, `${art('gara')}Alla gara<small>una sola per fiera · le mosse le decidete voi</small>`, () => { const u = men()[match.hero]; if (u) act({ k: 'match', v: match.v, hero: u.id, to: match.to }); close() }, () => !matchError(G(), me(), match.v, match.to))
    popupLive.push(() => { go.hidden = !G().s.players[me()].bazaar })
  }
  /** Di notte: torce e sortita. */
  const password = () => {
    if (G().s.rules?.tactics && G().s.mode !== 'solo') {
      const word = add(grid, '', () => act({ k: 'word' }), () => !wordError(G(), me()))
      popupLive.push(() => { const now = `${art('spadaccino')}Cambiate la parola d’ordine<small>${wordError(G(), me())?.toLowerCase() ?? `${price({ oro: WORD.cost })} · se una spia l’ha rubata, non vale più`}</small>`; if (word.dataset.now !== now) word.innerHTML = word.dataset.now = now })
    }
  }
  const night = () => {
    if (!G().s.rules?.tactics) return
    const lamp = add(grid, `${art('braciere')}Torce sulle mura<small>di notte le sentinelle vedono e tirano più lontano · consumano ${icon('legno')}</small>`, () => act({ k: 'lights', on: !G().s.players[me()].lights }))
    popupLive.push(() => { const on = !!G().s.players[me()].lights; lamp.classList.toggle('on', on); lamp.setAttribute('aria-pressed', String(on)) })
    if (G().s.mode === 'solo') return
    const out = add(grid, '', () => act({ k: 'foray' }), () => !forayError(G(), me()))
    popupLive.push(() => {
      out.hidden = !dark(G()) && !targets(G(), me()).length
      const now = `${art('incursore')}Sortita notturna<small>${G().s.players[me()].foray ? 'sono fuori' : forayError(G(), me())?.toLowerCase() ?? 'fino a otto uomini escono in silenzio e guastano le macchine'}</small>`
      if (out.dataset.now !== now) out.innerHTML = out.dataset.now = now
    })
  }
  switch (b.kind) {
    case 'caserma':
    case 'officina':
      text(() => `Abitanti liberi: ${free()}`)
      troops(b.kind)
      break
    case 'campo':
      feast('torneo')
      if (G().s.rules?.world) {
        const men = champions(G(), me()), ready = () => men[pick.hero] && !joustError(G(), me(), STAKES[pick.bet])
        if (men.length) {
          row('Il campione', men.map(u => `${UNITS[u.kind].name}${'★'.repeat(G().rank(u))}`), () => pick.hero = Math.min(pick.hero, men.length - 1), i => pick.hero = i, () => { const w = worth(G(), men[pick.hero]); return w > .5 ? 'temibile in lizza' : w > .4 ? 'se la cava' : 'non ha mai giostrato' }, men.map(u => art(u.kind)))
          row('Contro', RIVALS.map(r => r.name), () => pick.to, i => pick.to = i, () => `${RIVALS[pick.to].about}; vincendo ${pick.to === 0 ? 'metà posta' : pick.to === 1 ? 'altrettanto' : 'il doppio'} in più`)
          row('Posta', STAKES.map(n => n ? String(n) : 'Niente'), () => pick.bet, i => pick.bet = i, () => STAKES[pick.bet] ? `${STAKES[pick.bet]} oro, persi se il campione è battuto` : 'si corre per l’onore')
          add(grid, `${art('cavaliere')}In lizza<small>tre corse, la lancia la guidate voi</small>`, () => { act({ k: 'joust', hero: men[pick.hero].id, to: pick.to, bet: STAKES[pick.bet] }); close() }, () => !!ready())
        }
      }
      text(() => `Soldati: ${G().soldiers(me()).length}. Le reclute si schierano qui.`)
      add(grid, art('stendardo') + 'Adunata<small>tutto l’esercito qui</small>', () =>
        act({ k: 'order', ids: G().soldiers(me()).map(u => u.id), x: bx + 2, y: by + 2 }))
      add(grid, art('spadaccino') + 'Seleziona<small>tutto l’esercito</small>', () => { h.selectArmy(); close() })
      break
    case 'rocca':
      text(() => { const v = Math.round(fameOf(G(), me())); return `Fama ${v > 0 ? '+' : ''}${v}${epithet(v) ? ` · vi chiamano ${epithet(v)}` : ''}: ${fameNote(v)}` })
      add(grid, art('signore') + 'Governo<small>tutte le regole del regno</small>', () => { close(); h.govern() })
      text(() => `Abitanti ${Math.floor(G().s.players[me()].pop)}/${G().housing(me())} · animo ${Math.floor(G().s.players[me()].morale)}`)
      add(grid, `Tasse<small>${TAXES[G().s.players[me()].tax]}</small>`, () => {
        const v = (G().s.players[me()].tax + 1) % 4
        act({ k: 'tax', v })
        G().s.players[me()].tax = v
        popupKey = ''
      })
      night()
      password()
      if (G().s.rules?.war) {
        text(() => { const n = G().s.players[me()].rings ?? 0; return n ? `Cerchie di mura chiuse: ${n}${n > 1 ? '. Se cade quella di fuori si combatte dal cortile' : '. Con una seconda, più interna, c’è dove ripiegare'}.` : 'Nessuna cerchia di mura chiusa attorno alla rocca.' })
        add(grid, `${art('muro')}Ripiegate<small>tutti dentro la cerchia che tiene; di nuovo: in quella più interna</small>`, () => act({ k: 'fallback' }), () => !!G().s.players[me()].rings)
        const self = add(grid, `${art('porta')}Ripiego da soli<small>appena cade una cerchia</small>`, () => act({ k: 'fallback', auto: !G().s.players[me()].fall }))
        popupLive.push(() => { self.classList.toggle('on', !!G().s.players[me()].fall); self.hidden = (G().s.players[me()].rings ?? 0) < 2 && !G().s.players[me()].fall })
      }
      const bell = add(grid, '', () => h.bell(G().s.players[me()].bell === undefined))
      popupLive.push(() => { const on = G().s.players[me()].bell !== undefined, now = `${art('cappella')}${on ? 'Cessato allarme' : 'Campana'}<small>${on ? `${sheltered(G(), me())} popolani al sicuro, nessuno lavora` : 'la gente si chiude nella rocca e tira sassi, ma il lavoro si ferma'}</small>`; bell.classList.toggle('on', on); if (bell.dataset.now !== now) bell.innerHTML = bell.dataset.now = now })
      const self = add(grid, `${art('cappella')}Campana da sola<small>suona quando il nemico si avvicina</small>`, () => act({ k: 'bell', on: !G().s.players[me()].toll, auto: true }))
      popupLive.push(() => self.classList.toggle('on', !!G().s.players[me()].toll))
      if (G().s.players[me()].heir) text(() => { const e = G().s.players[me()].heir!; return `Comanda ${esc(e.name)} · ${SKILLS[e.skill].name}: ${SKILLS[e.skill].about}` })
      if (G().s.players[me()].doctrine) text(() => { const v = DOCTRINES[G().s.players[me()].doctrine!]; return `Dottrina ${v.name}: ${v.about}` })
      else if (G().s.rules?.tactics) {
        text(() => { const err = doctrineError(G(), me()); return `Dottrina: se ne sceglie una sola, per tutta la partita (${price(DOCTRINE.cost)})${err ? ` · ${err.toLowerCase()}` : ''}` })
        for (const [k, v] of Object.entries(DOCTRINES) as [Doctrine, { name: string; about: string }][])
          add(grid, `${v.name}<small>${v.about}</small>`, () => { act({ k: 'doctrine', v: k }) }, () => !doctrineError(G(), me()))
      }
      add(grid, 'Piante<small>salva o ricostruisci il castello</small>', () => { close(); h.plans() })
      text(() => `Mercenari ${G().s.units.filter(u => u.owner === me() && u.hired).length}/${HIRE.most}: subito, senza abitanti, ma vogliono ${icon('oro')}${HIRE.wage} al secondo. Senza paga se ne vanno.`)
      for (const [k, gold] of Object.entries(HIRE.cost) as [UKind, number][])
        add(grid, `${art(k)}${UNITS[k].name}<small>${icon('oro')}${gold}</small>`, () => act({ k: 'hire', kind: k }), () => G().s.players[me()].res.oro >= gold)
      break
    case 'taverna':
      feast('banchetto')
      text(() => `${cur().active ? 'Aperta' : G().s.players[me()].rules && saving(G().s.players[me()]) ? 'Chiusa: la scorta di pane non si tocca' : 'Chiusa: serve un abitante libero e del pane'} · consuma pane`)
      if (G().s.mode !== 'solo') text(() => 'Da qui partono le spie (menu Trattative), e qui si scoprono quelle altrui.')
      break
    case 'cappella':
      feast('processione')
      text(() => '+8 animo (al massimo due contano)')
      break
    case 'giardino':
      text(() => '+5 animo, −5% produzione')
      break
    case 'gogna':
      text(() => '−5 animo, +8% produzione')
      break
    case 'pece':
      text(() => cur().burn === undefined ? 'In agguato: serve un arciere o balestriere a tiro.' : 'In fiamme!')
      break
    case 'palizzata':
      text(() => 'Ferma il nemico con poco, ma brucia e non ci si sale.')
      break
    case 'scala':
      text(() => G().stairs.has(by * MAP + bx) ? 'Porta i soldati sulle mura, e solo i vostri.' : 'Non porta da nessuna parte: serve un muro accanto e una casella libera ai piedi.')
      break
    case 'pali':
      text(() => 'Fermano la cavalleria, che si ferisce. A piedi si passa.')
      break
    case 'trappola':
      text(() => 'Il nemico non la vede, se non la scopre un esploratore.')
      break
    case 'braciere':
      text(() => 'Gli arcieri a quattro passi tirano frecce di fuoco: incendiano il legno e raddoppiano il danno alle macchine. Non sotto la pioggia.')
      break
    case 'stendardo':
      text(() => 'Dà coraggio a chi è vicino. Se resta sguarnito, il nemico lo prende.')
      break
    case 'tenda':
      text(() => 'Chi è vicino mangia dalle vostre scorte, riposa e guarisce.')
      beds()
      break
    case 'locanda':
      text(() => cur().active ? `Le carovane vostre e degli alleati che ci passano cambiano i cavalli: ${INN.lasts} s al passo più svelto, ${INN.gold} oro in più a tratta. Entro ${INN.safe} caselle i briganti non osano.` : 'Chiusa: serve un abitante libero.')
      text(() => { const n = inns(G(), me()).length; return n > 1 ? `Locande su cui contare: ${n}.` : '' })
      break
    case 'casello': {
      text(() => cur().active ? `Strada sicura al ${Math.round(trust(cur()) * 100)}%: rende ${takings(G(), cur()).toFixed(2).replace('.', ',')} oro al secondo, finora ${Math.floor(cur().took ?? 0)}.` : 'Chiuso: serve un abitante libero.')
      text(() => { const n = watch(G(), cur()).length; return n ? `Di ronda: ${n}. ${trust(cur()) >= ROADS.calm ? 'Qui attorno i briganti non toccano i vostri carri.' : 'La strada si fa più sicura.'}` : 'Senza soldati nei dintorni la gente smette di passare.' })
      const go = add(grid, '', () => act({ k: 'watch', x: bx, y: by }), () => !watchError(G(), me(), cur()))
      popupLive.push(() => { const on = watch(G(), cur()).length > 0, now = `${art('lanciere')}${on ? 'Richiamate la pattuglia' : 'Mandate una pattuglia'}<small>${on ? 'tornano a casa' : watchError(G(), me(), cur())?.toLowerCase() ?? `i ${ROADS.men} soldati liberi più vicini, avanti e indietro`}</small>`; go.classList.toggle('on', on); if (go.dataset.now !== now) go.innerHTML = go.dataset.now = now })
      break
    }
    case 'cacciatore':
      text(() => { const n = quarry(G(), bx, by), out = (G().s.folk ?? []).filter(p => p.home === b.id && p.back === undefined && p.mode === 'posta').length; return !cur().active ? 'Chiusa: servono due abitanti liberi.' : `${n ? `${n} cap${n === 1 ? 'o' : 'i'} di selvaggina entro ${HUNT.reach} caselle.` : 'Per ora nessuna traccia: il bosco si ripopola da sé.'}${out ? ` ${out === 1 ? 'Un cacciatore è' : 'I cacciatori sono'} fuori.` : ''}` })
      text(() => `Finora ${Math.floor(cur().took ?? 0)} di pane in carne, e ${HUNT.hide} oro di pelli per ogni capo.`)
      break
    case 'canile':
      text(() => { const all = dogs(G()).filter(p => p.home === b.id), fed = all.filter(p => !alert(G(), p)).length; return !cur().active ? 'Chiuso: serve un abitante libero.' : `${all.length === 1 ? 'Un cane fa' : `${all.length} cani fanno`} la ronda entro ${DOG.round} caselle.${fed ? ` ${fed === 1 ? 'Uno ha' : `${fed} hanno`} trovato della carne: per ora non ${fed === 1 ? 'sente' : 'sentono'} niente.` : ''}` })
      text(() => `Sentono chi striscia e i sabotatori fino a ${DOG.hear} caselle, anche al buio, e abbaiano. Un pezzo di carne li distrae.`)
      break
    case 'chiusa':
      text(() => { const c = cur(), t = G().s.time; return c.leak ? c.leak > t + 1e6 ? 'L’argine è rotto: passato il pericolo si richiude da sé.' : `Il fossato si riempie fra ${Math.ceil(c.leak - t)} s.` : sluiceError(G(), bx, by, me()) ?? 'Pronta: un quarto di campo davanti alle mura finisce sott’acqua.' })
      add(grid, `${art('chiusa')}Allaga il campo<small>${DRENCH.time} s d’acqua, poi fango · il fossato qui resta basso</small>`, () => act({ k: 'sluice', x: bx, y: by }), () => !sluiceError(G(), bx, by, me()))
      break
    case 'porto': {
      text(() => `Pesca al ${Math.round(G().catch(cur()) * 100)}%: conta quanto è grande l’acqua${G().s.sky === 'inverno' || G().sky.ice ? ', e il ghiaccio la frena' : ''}.`)
      text(() => { const sea = G().s.boats?.filter(o => o.owner === me()) ?? [], ship = sea.find(o => o.kind === 'mercante' && o.home === b.id), men = sea.filter(o => o.kind === 'sbarco'), war = sea.filter(o => o.kind === 'guerra'); return [ship && (ship.back ? `La nave torna con ${ship.gold} oro` : 'La nave è in viaggio'), men.length && `${men.length === 1 ? 'una barca' : `${men.length} barche`} in mare con ${men.reduce((n, o) => n + (o.men?.length ?? 0), 0)} uomini`, war.length && (war.length === 1 ? 'una galea in mare' : `${war.length} galee in mare`)].filter(Boolean).join(' · ') })
      add(grid, `${art('spadaccino')}Sbarco<small>poi toccate la riva d’arrivo · ${price(PORT.boat)} ogni ${PORT.room} uomini</small>`, () => { h.embark(b); close() })
      if (G().s.rules?.tactics) {
        const go = add(grid, `${art('galea')}Rotta delle galee<small>poi toccate l’acqua da sorvegliare</small>`, () => { h.course(); close() })
        const hook = add(grid, `${art('spadaccino')}All’abbordaggio<small>le galee agganciano invece di tirare: chi vince si prende la barca</small>`, () => act({ k: 'board', on: !G().s.players[me()].board }))
        popupLive.push(() => { hook.hidden = !G().s.boats?.some(o => o.owner === me() && o.kind === 'guerra'); hook.classList.toggle('on', !!G().s.players[me()].board) })
        popupLive.push(() => { go.hidden = !G().s.boats?.some(o => o.owner === me() && o.kind === 'guerra') })
        text(() => cur().chain ? `Catena tesa: regge al ${Math.ceil(cur().chain! / FLEET.chain * 100)}%. Le vostre barche passano.` : '')
      }
      text(() => cur().ballista ? 'Balista sul molo: tira da sola su navi e uomini a tiro.' : cur().up ? 'Molo di pietra: i brulotti non lo incendiano.' : '')
      break
    }
    case 'cantiere': {
      text(() => { const me0 = G().s.players[me()]; return !cur().active ? 'Fermo: servono quattro abitanti liberi.' : me0.refit ? `${REFITS[me0.refit.v].name}: ancora ${Math.ceil(me0.refit.left)} s di lavoro.` : `Le galee qui vicino si rifanno ${YARD.mend} volte più in fretta, e se ne armano fino a ${FLEET.most + YARD.more}.` })
      text(() => { const done = G().s.players[me()].refits ?? []; return done.length ? `Fatto: ${done.map(v => REFITS[v].name.toLowerCase()).join(', ')}.` : '' })
      text(() => { const sea = G().s.boats?.filter(o => o.owner === me() && o.kind === 'guerra') ?? []; return sea.map(o => `Galea: scafo ${Math.ceil(o.hp / hullOf(G(), o) * 100)}%, ${Math.floor(crewOf(o))} uomini${o.dock ? ', in cantiere' : ''}`).join('<br>') })
      break
    }
    case 'ospedale':
      beds()
      break
    case 'faro':
      text(() => cur().active ? `Acceso: vede fino a ${FARO.sight} caselle, tira pece accesa sulle navi nemiche entro ${FARO.range}.` : 'Spento: serve un abitante libero.')
      text(() => `Le vostre navi mercantili rendono il ${Math.round((FARO.guide - 1) * 100)}% in più. Le torri con la balista entro ${FARO.near} caselle colpiscono le navi da più lontano.`)
      text(() => { const n = chainOf(G(), cur()).length - 1; return n > 0 ? `Si vede con ${n === 1 ? 'un altro faro' : `altri ${n} fari`}: i segnali di fuoco avvertono tutti, e le galee libere accorrono.` : `Con un altro faro, vostro o di un alleato, entro ${FARO.relay} caselle si passano i segnali di fuoco.` })
      break
    case 'mulino':
      text(() => G().wheel(cur()) ? 'La ruota gira con l’acqua: macina il doppio.' : 'Gira col vento. In riva a un fiume o a un lago grande macinerebbe il doppio.')
      break
    case 'catino':
      text(() => { const n = heard(G(), me()).filter(h => Math.hypot(h.man.x - bx, h.man.y - by) < 20).length; return n ? `L’acqua trema: ${n === 1 ? 'una galleria' : `${n} gallerie`} qui vicino.` : 'Tutto tace: nessuno scava qui attorno.' })
      break
    case 'porta':
      night()
      password()
      text(() => cur().oil ? `Olio pronto: ${cur().oil!.left} colate.` : 'Con l’olio bollente colpisce chi arriva sotto.')
      add(grid, `Olio bollente<small>${price(OIL.cost)}</small>`, () => act({ k: 'oil', x: bx, y: by }), () => !G().oilError(bx, by, me()))
      if (mine && G().s.rules?.tactics) {
        const pitch = add(grid, `${art('pece')}Pece accesa<small>una colata · brucia le fascine nel fossato</small>`, () => act({ k: 'torch', x: bx, y: by }), () => !torchError(G(), bx, by, me()))
        popupLive.push(() => { pitch.hidden = !cur().oil })
        const front = add(grid, '', () => act({ k: 'barbacane', x: bx, y: by, g: performance.now() }), () => !outworkError(G(), bx, by, me()))
        popupLive.push(() => { const cost = outworkCost(G(), bx, by, me()); front.hidden = !cost; const now = cost ? `${art('porta')}Barbacane<small>${price(cost)} · una seconda porta oltre il fossato</small>` : ''; if (front.dataset.now !== now) front.innerHTML = front.dataset.now = now })
        if (cur().out !== undefined) {
          text(() => cur().trap ? 'Socchiusa: si chiude alle spalle di chi entra, e chi resta fra le due porte prende più colpi.' : 'La porta del barbacane.')
          const bait = add(grid, `${art('porta')}Porta esca<small>lasciata aperta, scatta da sola</small>`, () => act({ k: 'snare', x: bx, y: by }))
          popupLive.push(() => bait.classList.toggle('on', !!cur().trap))
        }
      }
      break
    case 'prigione':
      text(() => `Prigionieri ${G().s.players[me()].prisoners ?? 0}/${G().jailRoom(me())}: si prendono in mischia, e mangiano.`)
      add(grid, `${art('mercato')}Riscatto<small>+${icon('oro')}${JAIL.ransom} ciascuno</small>`, () => act({ k: 'prisoners', v: 'riscatto' }), () => !!G().s.players[me()].prisoners)
      add(grid, `${art('casa')}Accogli<small>diventano abitanti · ${icon('pane')}${JAIL.bread}</small>`, () => act({ k: 'prisoners', v: 'accogli' }), () => !!G().s.players[me()].prisoners)
      break
    case 'granaio':
      text(() => 'Sotto assedio il pane dura di più e l’animo regge meglio (al massimo due contano).')
      break
    case 'casa':
      text(() => cur().up ? 'Tetto di tegole: le scintille quasi sempre si spengono.' : 'Tetto di paglia o di scandole: una scintilla basta.')
      text(() => { const k = boroughOf(G(), cur()); return k ? `${BOROUGHS[k].name}: ${BOROUGHS[k].about}.` : `Vicino a una taverna, una cappella o un mercato, ${BOROUGH.homes} case fanno un borgo.` })
      text(() => `+6 abitanti · ${(G().s.folk ?? []).filter(p => p.home === cur().id && p.back === undefined).length} popolani`)
      break
    case 'mercato':
      text(() => { const c = cartOf(G(), me())?.trip; return c ? c.laden ? `La carovana torna con ${c.gold} oro.` : `La carovana va verso ${c.name}.` : '' })
      if (G().s.rules?.world) text(() => { const me0 = G().s.players[me()]; return `Giorno di mercato ${me0.feast?.v === 'fiera' ? 'oggi' : `tra ${Math.max(0, Math.ceil((me0.fair ?? 0) - G().s.time))} s`}: +${BASE.fair[ruleOf(me0, 'dazio')]} oro` })
      text(() => cur().active ? `Lotti da ${LOT}. In alto compri, in basso vendi.` : 'Chiuso: serve un abitante libero.')
      for (const sell of [false, true])
        for (const [r, [buy, gain]] of Object.entries(PRICES) as [Res, [number, number]][])
          add(grid, `${sell ? 'Vendi' : 'Compra'} ${icon(r)}<small>${sell ? '+' : '−'}${icon('oro')}${sell ? gain : buy}</small>`,
            () => act({ k: 'trade', res: r, sell }),
            () => cur().active && (sell ? G().s.players[me()].res[r] >= LOT : G().s.players[me()].res.oro >= buy))
      break
    default:
      if (d.produces) text(() => {
        const stuck = d.needs && G().s.players[me()].res[d.needs.res] < 0.05
        return `${capped(G().s.players[me()], cur()) ? 'Fermo: magazzino pieno' : !cur().active ? 'Fermo: mancano abitanti liberi' : stuck ? `Fermo: manca ${d.needs!.res}` : 'Al lavoro'} · ${d.workers} operai · +${digs(b.kind) ? Math.round(d.rate! * lode(G().terrain, b.x, b.y) * 100) / 100 : d.rate} ${d.produces}/s` +
          (d.needs ? ` (consuma ${d.needs.res})` : '') + (digs(b.kind) && lode(G().terrain, b.x, b.y) > 1.04 ? ` · filone ricco ${factor(lode(G().terrain, b.x, b.y))}` : '')
      })
      break
    case 'pozzo':
      text(() => (cur().foul ?? 0) > G().s.time ? `Avvelenato: niente acqua per il fossato ancora per ${Math.ceil(cur().foul! - G().s.time)} s.` : '')
      text(() => cur().up ? `Squadra antincendio: ${SQUAD.men} uomini accorrono per primi, entro ${SQUAD.near} caselle, anche mentre suona la campana.` : `La squadra antincendio occupa ${SQUAD.crew} abitanti: accorre prima dei popolani e spegne il doppio.`)
      text(() => 'Riempie il fossato entro due caselle, fino a sessanta caselle. Qui attorno gli incendi durano la metà.')
      break
    case 'fossato':
      text(() => cur().dig === undefined ? '' : `In scavo: ${Math.floor(cur().dig! * 100)}%. ${digLeft(G(), me()) ? `Tutto pronto fra ${digLeft(G(), me())} s` : 'Fermo: nemici troppo vicini'}. Finché manca l’acqua ci si passa.`)
      text(() => cur().full ? 'Il nemico l’ha colmato: passato il pericolo, si riscava da sé.' : cur().ramp ? 'Il nemico ci ha steso una passerella.' : '')
      text(() => cur().burn !== undefined ? 'Le fascine bruciano: a fuoco spento torna l’acqua.' : cur().leak ? 'L’argine è rotto: passato il pericolo si richiude da sé.' : cur().dig !== undefined ? '' : G().dry.has(idx(bx, by)) ? 'Asciutto: chi è a piedi si cala tra i pali, piano e ferendosi. Per riempirlo serve un pozzo accanto, o il collegamento a un fiume o a un lago.' : !G().sky.ice ? 'Pieno d’acqua: il nemico deve colmarlo di fascine per passare. I genieri ci stendono una passerella.'
        : (cur().thaw ?? 0) > G().s.time ? `Ghiaccio rotto: ferma il nemico ancora per ${Math.ceil(cur().thaw! - G().s.time)} s.` : 'Gelato: ci passa chiunque, finché non sgela o non lo rompete.')
      popupLive.push(() => { ice.hidden = !G().sky.ice || G().dry.has(idx(bx, by)) })
      const well = add(grid, `${art('pozzo')}Pozzo<small>${price(BUILDINGS.pozzo.cost)} · poi sceglietene il posto</small>`, () => h.tool('pozzo'))
      popupLive.push(() => { well.hidden = !G().dry.has(idx(bx, by)) })
      const lock = add(grid, `${art('chiusa')}Chiusa<small>${price(BUILDINGS.chiusa.cost)} · per allagare il campo</small>`, () => { act({ k: 'build', kind: 'chiusa', x: bx, y: by }); close() }, () => !G().buildError('chiusa', bx, by, me()))
      popupLive.push(() => { lock.hidden = !mine || cur().dig !== undefined || G().dry.has(idx(bx, by)) })
      const ice = add(grid, 'Rompi il ghiaccio', () => act({ k: 'thaw', x: bx, y: by }), () => !G().thawError(bx, by, me()))
      popupLive.push(() => { const now = `Rompi il ghiaccio<small>tutto il canale, per ${THAW.time} s · ${G().thawing(cur()).legno ? price(G().thawing(cur())) : 'già rotto'}</small>`; if (ice.dataset.now !== now) ice.innerHTML = ice.dataset.now = now })
      break
    case 'muro':
    case 'torre':
      if (b.kind === 'torre') {
        const u = UNITS.balista
        text(() => cur().ballista ? 'Balista montata: tira da sola sui nemici a tiro.' : G().armError(bx, by, me()) ?? 'Puoi montare una balista.')
        add(grid, `${art('balista')}Monta balista<small>${price(u.cost)} · ${icon('abitanti')}${u.crew}</small>`,
          () => act({ k: 'arm', x: bx, y: by }), () => !G().armError(bx, by, me()))
      }
      text(() => G().climbable(G().heights(by * MAP + bx, me()), me()) ? 'Seleziona i soldati e clicca destro (o tocca) qui per farli salire dalle scale. Lassù: più gittata e riparo.' : 'Senza una scala accanto a queste mura nessuno può salire.')
      add(grid, `${art('scala')}Scala<small>${price(BUILDINGS.scala.cost)} · nel punto migliore</small>`, () => act({ k: 'stair', x: bx, y: by }), () => G().canAfford(BUILDINGS.scala.cost, me()))
      add(grid, 'Guarnigione<small>manda i selezionati</small>', () => {
        if (!selected.size) return toast('Seleziona prima dei soldati')
        act({ k: 'order', ids: [...selected], x: bx, y: by })
      }, () => selected.size > 0)
      break
  }
  if (isHub(b.kind)) text(() => { const o = gatherings(G(), b.owner).find(o => o.hub.id === b.id), k = b.kind as BoroughKind; return !o ? '' : o.homes.length >= BOROUGH.homes ? `${BOROUGHS[k].name}, ${o.homes.length} case: ${BOROUGHS[k].about}.` : `Borgo: ${o.homes.length} case su ${BOROUGH.homes} entro ${BOROUGH.near} caselle. Poi ${BOROUGHS[k].about}.` })
  if (mine) {
    orders()
    // gallerie sentite sotto questo muro, o attorno al catino
    if (['catino', 'muro', 'porta', 'torre'].includes(b.kind)) {
      const near = () => heard(G(), me()).filter(o => o.wall.id === b.id || (b.kind === 'catino' ? 20 : 4) > Math.hypot(o.wall.x - bx, o.wall.y - by)).sort((p, q) => Math.hypot(p.wall.x - bx, p.wall.y - by) - Math.hypot(q.wall.x - bx, q.wall.y - by))[0]
      const down = add(grid, `${art('spadaccino')}Scendete in galleria<small>${TUNNEL.men} uomini: i selezionati, o i più vicini</small>`, () => { const o = near(); if (o) act({ k: 'counter', ids: [...selected], to: o.man.id }) }, () => !!near())
      popupLive.push(() => { down.hidden = b.kind !== 'catino' && !near() })
      text(() => { const o = near(); return o ? `Scavano da ${Math.floor(o.man.dig!.t)} s: il muro cede a ${MINE.time}.${o.man.dig!.fight ? ' Si combatte là sotto.' : ''}` : '' })
    }
    // migliorie della pietra: un pezzo solo, o tutto il giro di mura
    if (WORKS[b.kind]) for (const all of [false, true]) {
      const btn = add(grid, '', () => act({ k: 'improve', x: bx, y: by, all }), () => !G().improveError(bx, by, me(), all))
      popupLive.push(() => {
        const w = G().worksFor(cur(), all), hp = w && WORKS[b.kind]!.find(o => o.name === w.name)!.hp
        btn.hidden = !w || (all && w.list.length < 2)
        const now = w ? `${art(b.kind === 'casa' ? 'tegole' : b.kind === 'pozzo' ? 'pozzoP' : b.kind === 'porto' ? cur().up ? 'balista' : 'portoP' : b.kind === 'fossato' ? 'fossato' : w.name === 'Merli' ? 'merli' : 'beccatelli')}${all ? `${w.name} a tutte` : w.name}<small>${price(w.cost)} · ${all ? `${w.list.length} ${b.kind === 'casa' ? 'case' : b.kind === 'pozzo' ? 'pozzi' : b.kind === 'porto' ? 'porti' : 'pezzi'}` : b.kind === 'pozzo' ? `${SQUAD.men} uomini coi secchi, e ${SQUAD.crew} abitanti occupati` : `resistenza ×${String(hp).replace('.', ',')}${b.kind === 'casa' ? ', brucia di rado' : ''}`}</small>` : ''
        if (btn.dataset.now !== now) btn.innerHTML = btn.dataset.now = now
      })
    }
    if (b.kind === 'porta' || b.kind === 'muro' || b.kind === 'torre' || b.kind === 'fossato')
      add(grid, `${art('fossato')}Fossato<small>attorno a tutte le mura</small>`, () => h.moat())
    if (b.kind === 'porta' || b.kind === 'muro' || b.kind === 'torre') {
      text(() => cur().rocks ? `Massi pronti: ${cur().rocks!.left}.` : '')
      add(grid, `Massi<small>${price(ROCKS.cost)} · cadono su chi è sotto</small>`, () => act({ k: 'rocks', x: bx, y: by }), () => !rocksError(G(), bx, by, me()))
    }
    if (b.kind === 'ponte') {
      text(() => `${cur().raised ? 'Alzato: di qui non passa nessuno.' : 'Abbassato: passa chiunque.'}${cur().auto ? ' Si regola da solo: su quando arriva il nemico, giù per i vostri.' : ''}`)
      const lift = add(grid, '', () => act({ k: 'lift', x: bx, y: by }))
      popupLive.push(() => { const now = `${art('ponte')}${cur().raised ? 'Abbassa' : 'Alza'}<small>o doppio tocco sul ponte</small>`; if (lift.dataset.now !== now) lift.innerHTML = lift.dataset.now = now })
      if (G().s.rules?.tactics) {
        const own = add(grid, `Da solo<small>su col nemico, giù per i vostri</small>`, () => act({ k: 'lift', x: bx, y: by, auto: !cur().auto }))
        popupLive.push(() => own.classList.toggle('on', !!cur().auto))
      }
      const all = add(grid, '', () => act({ k: 'lift', x: bx, y: by, all: true }))
      popupLive.push(() => { all.hidden = G().owned(me()).filter(o => o.kind === 'ponte').length < 2; const now = `${cur().raised ? 'Abbassa' : 'Alza'} tutti<small>ogni vostro ponte</small>`; if (all.dataset.now !== now) all.innerHTML = all.dataset.now = now })
    }
    if (b.kind === 'caserma' || b.kind === 'officina' || b.kind === 'campo')
      add(grid, 'Punto di raduno<small>poi clicca sulla mappa</small>', () => { h.rally(); close(); toast('Scegli dove si raduneranno le reclute') })
    add(grid, art('officina') + 'Ripara', () => act({ k: 'repair', x: bx, y: by }), () => !G().repairError(bx, by, me()))
    text(() => cur().fire ? (n => n ? `In fiamme! ${n === 1 ? 'Un popolano corre' : `${n} popolani corrono`} coi secchi; Ripara spegne subito.` : 'In fiamme! Ripara spegne subito; con un pozzo o una riva vicini la gente corre coi secchi.')((G().s.folk ?? []).filter(p => p.mode === 'secchi' && p.job === cur().id).length) : cur().hp < fullHp(cur()) ? `Riparazione: ${price(G().repairCost(cur())) || 'gratis'}` : '')
  }
  if (mine && b.kind === 'rocca') add(grid, `${art('muro')}Mura<small>tutta la cerchia, con porte e torri</small>`, () => h.walls())
  if (b.kind !== 'rocca') add(grid, art('demolisci') + 'Demolisci', () => { act({ k: 'demolish', x: bx, y: by }); close() })
  // sul telefono regole e azioni stanno in due schede
  delete popup.dataset.tab
  if (rules.childElementCount) {
    const tabs = document.createElement('div')
    tabs.className = 'many duo'
    for (const name of ['Regole', 'Azioni']) {
      const btn = add(tabs, name, () => { popupTab = name; popup.dataset.tab = name })
      popupLive.push(() => btn.classList.toggle('on', popupTab === name))
    }
    popup.dataset.tab = popupTab
    popup.append(tabs, rules)
  }
  popup.append(grid)
}

export function updatePopup(popup: HTMLElement, h: Host, covered: boolean) {
  const f = h.focused()
  // le fosse di pece nemiche restano nascoste
  const b = covered || ((f?.kind === 'pece' || f?.kind === 'trappola') && f.owner !== h.me()) ? null : f
  popup.hidden = !b
  if (!b) { popupKey = ''; return }
  const key = `${b.id}:${b.owner === h.me()}` + (h.game().s.players[h.me()].doctrine ?? '') + (h.game().s.players[h.me()].heir?.name ?? '') + (h.game().s.players[h.me()].bazaar?.at === b.id ? h.game().s.players[h.me()].bazaar!.played ? 'g' : 'f' : '')
  if (key !== popupKey) { popupKey = key; popupLive = []; fillPopup(popup, b, h) }
  popupLive.forEach(f => f())
}
