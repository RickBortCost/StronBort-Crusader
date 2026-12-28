/** Trattative, piante, province e le scelte prima di una battaglia. */
import { BOND, bondText, closest, sowError } from './intrigue'
import { lastPortrait } from './saves'
import { provinceOf, readMarch, marchMap, PROVINCES, CARRY, spare, storeMarch, conquered, reachable, RECRUITS, newMarch, HOME, TOWN, abandon, appease, faithOf, faithText, handle, welcome } from './province'
import { FAME, epithet } from './fame'
import { MISSIONS, LORDS, SMALL, sideFor, setMap, LordId, AIMS, Aim, People, PEOPLES, SPY, PACT, LEAGUE, VASSAL, UNITS, UKind } from './data'
import { oathError, TITHES, vassalError, vassals, type VassalAct } from './vassalli'
import { OTHERS } from './otherside'
import { QUICK } from './quick'
import { art } from './miniature'
import { PRESETS, customMaps, sideOf, encode, clearKeeps, decode as decodeMap, wildTerrain } from './maps'
import { layoutFor } from './state'
import { records, clockText } from './records'
import { settings, saveSettings } from './settings'
import { truce, might, realmName, Talk } from './world'
import { colorOf } from './render'
import { spyError } from './tactics'
import { allies, allyError, foesOf, homageError, shieldError } from './leghe'
import { savedPlans, encodePlan, decodePlan, storePlans } from './plan'
import { keepsOf } from './game'
import { levelOf, nextStep, SKILLS, SkillId } from './skills'
import { $, menuButton, paragraph, heading, toast, field } from './ui'
import { app, me } from './app'
import { act } from './session'
import { show, fill, challenge, fight } from './launch'
import { renderMenu } from './menu'
import { editor } from './editor'

/** "Continua", con il castello com'era. */
export function resumeCard() {
  const s = app.game.s, image = lastPortrait(), b = document.createElement('button')
  const where = s.province ? provinceOf(s.province)?.name : s.mission !== undefined ? MISSIONS[s.mission].name : s.other !== undefined ? OTHERS[s.other].name : s.quick ? QUICK[s.quick.id].name : s.training ? s.mode === 'solo' ? 'Prima partita' : 'Addestramento' : ''
  const against = s.bots?.length ? 'contro ' + s.bots.map(o => LORDS[o.lord].name).join(', ') : 'assedio a ondate'
  b.className = 'resume'
  b.innerHTML = `${image ? `<img src="${image}" alt="">` : art('rocca')}<span class="label">Continua<small>${[where, against].filter(Boolean).join(' · ')}</small><small>${Math.floor(s.time / 60)} min · ${app.game.season()[0].toLowerCase()} · ${app.game.owned(0).length} edifici · soldati ${app.game.soldiers(0).filter(u => u.kind !== 'signore').length}</small></span>`
  b.onclick = () => show(null)
  $('card').append(b)
}
export function choice(text: string, sub: string, next: () => void) {
  menuButton(text, () => { next(); renderMenu() }, sub)
}

export const mapList = () => [...PRESETS.map(p => ({ id: p.id, name: p.name })), ...customMaps().map(m => ({ id: 'tua:' + m.name, name: m.name }))]
/** La mappa scelta, in forma compatta, e il suo lato. Ogni partita ha i suoi monti, torrenti e boschi. */
export function ground(realms: number): { map?: string; size?: number } {
  const own = app.mapChoice.startsWith('tua:') ? customMaps().find(m => 'tua:' + m.name === app.mapChoice) : undefined
  const side = own ? sideOf(own.data) : sideFor(app.wide, realms), size = side > SMALL ? side : undefined
  setMap(side)
  const where = layoutFor(app.newMode, realms)
  if (own) return { size, map: encode(clearKeeps(decodeMap(own.data), where)) }
  return { size, map: encode(wildTerrain(app.mapChoice.startsWith('tua:') ? 'pianura' : app.mapChoice, where, app.desert, 1 + Math.floor(Math.random() * 9999))) }
}

export const terrainName = () => app.desert ? 'deserto: orti solo nelle oasi' : 'prateria'

/** Quali signori affrontare. */
export function lordChoices(list: LordId[], max: number) {
  paragraph(max > 1 ? `Avversari: toccate le carte, fino a ${max}.` : 'Toccate la carta dell’avversario.')
  fill((m, box) => m.lordCards(box, list, max, renderMenu, l => { const t = records()[l]; return t && !app.net ? `<small>Record ${clockText(t)}</small>` : '' }))
}

export function aimChoice() {
  const all = Object.keys(AIMS) as Aim[]
  choice('Vittoria', `${AIMS[app.aim].name.toLowerCase()}: ${AIMS[app.aim].about}`, () => app.aim = all[(all.indexOf(app.aim) + 1) % all.length])
}
/** Chi guidare: un guerriero e un vantaggio per ogni popolo. */
export function peopleChoice() {
  heading('Il vostro popolo')
  const row = (p: People | undefined, name: string, gift: string, picture: string) => {
    menuButton(name, () => { app.people = p; renderMenu() }, gift, picture)
    const b = $('card').lastElementChild!
    b.classList.add('half', 'folk')
    b.classList.toggle('on', app.people === p)
    b.setAttribute('aria-pressed', String(app.people === p))
  }
  row(undefined, 'Il borgo', 'tutte le truppe comuni', 'spadaccino')
  for (const p of Object.keys(PEOPLES) as People[]) row(p, PEOPLES[p].name, PEOPLES[p].gift, Object.values(PEOPLES[p].instead)[0]!)
}
export function supplyChoice() {
  choice('Viveri e stanchezza', settings.supply ? 'sì, dalle difficoltà medie in su' : 'no', () => { settings.supply = !settings.supply; saveSettings() })
}

export function agesChoice() {
  choice('Gradi del castello', settings.ages ? 'sì: ogni grado sblocca nuovi edifici' : 'no: si costruisce tutto da subito', () => { settings.ages = !settings.ages; saveSettings() })
}

export function fogChoice() {
  choice('Nebbia di guerra', settings.fog ? 'sì: si vede solo attorno ai propri uomini' : 'no', () => { settings.fog = !settings.fog; saveSettings() })
}

/** Tregue, tributi, aiuti e tradimenti. */
export function renderTalks() {
  const s = app.game.s, mine = s.players[me()]
  const rows = s.players.map((_, p) => p).filter(p => p !== me() && !s.players[p].out)
  if (!rows.length || !s.players.some((_, p) => app.game.foes(me(), p))) paragraph('Non c’è nessuno con cui trattare.')
  // con un alleato si va in due, o in tre, alla stessa rocca
  if (allies(app.game, me()).length) {
    const j = s.joint && s.joint.team === app.game.team(me()) && s.joint.until > s.time ? s.joint : null
    const h = document.createElement('h3'); h.textContent = 'Assedio congiunto'; $('card').append(h)
    paragraph(j ? `Contro ${realmName(app.game, j.on)}: ${j.at > s.time ? `si parte tra ${Math.ceil(j.at - s.time)} s` : 'gli alleati sono in marcia'}.` : `Scegliete una rocca: gli alleati si preparano e tra ${LEAGUE.joint} s marciano tutti, ognuno dal suo lato.`)
    for (const p of foesOf(app.game, me())) if (j?.on !== p) menuButton(realmName(app.game, p), () => { act({ k: 'joint', on: p }); show(null) }, 'tutti contro questa rocca')
  }
  for (const p of rows) {
    const pact = truce(app.game, me(), p), bot = app.game.isBot(p), side = s.sides?.[p]
    const strength = might(app.game, p) / Math.max(.1, might(app.game, me()))
    const until = (t: number) => `ancora ${Math.max(0, Math.ceil(t - s.time))} s`
    const h = document.createElement('h3')
    h.textContent = realmName(app.game, p)
    h.style.color = colorOf(p)
    $('card').append(h)
    if (!app.game.foes(me(), p)) {
      const oath = vassals(app.game, me()).find(v => v.p === p)
      if (oath) {
        const go = (v: VassalAct, n?: number) => () => { act({ k: 'vassal', to: p, v, n }); show(null) }
        const err = (v: VassalAct) => { const e = vassalError(app.game, me(), p, v); return e ? ` · ${e.toLowerCase()}` : '' }
        paragraph(`Vostro vassallo. Fedeltà ${Math.round(oath.faith)}%${oath.faith <= VASSAL.low ? ': sta per ribellarsi' : ''}. Decima ${TITHES[oath.tithe].toLowerCase()}, ${VASSAL.tithe[oath.tithe]} oro ogni ${VASSAL.every} s.`)
        TITHES.forEach((name, n) => { if (n !== oath.tithe) menuButton(`Decima ${name.toLowerCase()}`, go('decima', n), `${VASSAL.tithe[n]} oro ogni ${VASSAL.every} s · fedeltà ${VASSAL.mood[n] > 0 ? '+' : ''}${VASSAL.mood[n]}`) })
        menuButton('Chiamate la leva', go('leva'), `fino a ${VASSAL.men} dei suoi uomini passano a voi · fedeltà −${VASSAL.levy}${err('leva')}`)
        menuButton('Mandate un dono', go('dono'), `${VASSAL.gift} oro · fedeltà +${VASSAL.glad}${err('dono')}`)
        menuButton('Liberatelo dal giuramento', go('libera'), 'torna signore di sé, in tregua con voi')
        continue
      }
      paragraph(side ? `Combatte con voi, ${until(side.until)}.` : 'Alleato.')
      if (side && bot) menuButton('Rinnovate il patto', () => { act({ k: 'talk', to: p, v: 'lega' }); show(null) }, `${LEAGUE.renew} oro: altri ${LEAGUE.time / 120} minuti`)
      continue
    }
    paragraph((pact ? `In tregua, ${until(pact.until)}.` : 'In guerra.') + ` Esercito ${strength > 1.3 ? 'più forte del vostro' : strength < .7 ? 'più debole del vostro' : 'pari al vostro'}.` +
      (s.players[p].grudge?.includes(me()) ? ' Non si fida più di voi.' : ''))
    for (const b of s.bonds ?? []) if (b.a === p || b.b === p) { const o = b.a === p ? b.b : b.a; if (!s.players[o].out) paragraph(`Con ${realmName(app.game, o)}: ${bondText(b)}${b.state ? `, ${until(b.until!)}` : ''}.`) }
    if (bot && closest(app.game, p)) {
      const other = closest(app.game, p)!, err = sowError(app.game, me(), p)
      menuButton('Seminate zizzania', () => { act({ k: 'talk', to: p, v: 'zizzania' }); show(null) }, `${BOND.forge} oro: lettere false perché rompa con ${realmName(app.game, other.a === p ? other.b : other.a)}${err ? ` · ${err.toLowerCase()}` : ''}`)
    }
    const news = mine.news?.to === p
    if (news) paragraph(`La spia riferisce: ${(['oro', 'pane', 'legno', 'pietra'] as const).map(r => `${Math.floor(s.players[p].res[r])} ${r}`).join(', ')}; ${app.game.soldiers(p).length} soldati. ${until(mine.news!.until)}.`)
    if (mine.word?.to === p) paragraph(`Sapete la sua parola d’ordine, ${until(mine.word.until)}. Col buio portate qualcuno a piedi, in silenzio, vicino a una porta.`)
    if (mine.spy) paragraph(`Una spia è in viaggio, ${until(mine.spy.until)}.`)
    else for (const v of ['spia', 'sabota', ...app.game.s.rules?.tactics ? ['parola'] as const : []] as const) {
      const err = spyError(app.game, me(), p, v)
      menuButton(v === 'spia' ? 'Mandate una spia' : v === 'parola' ? 'Rubate la parola d’ordine' : 'Fate sabotare', () => { act({ k: 'spy', to: p, v }); show(null) }, `${SPY[v]} oro: ${v === 'spia' ? 'vedete il suo regno per un minuto' : v === 'parola' ? 'di notte vi aprono una porta' : 'incendia o guasta il pane'}${err ? ` · ${err.toLowerCase()}` : ''}`)
    }
    const ask = (v: Talk, text: string, sub: string) => menuButton(text, () => { act({ k: 'talk', to: p, v }); show(null) }, sub)
    for (const d of s.dues ?? []) if ((d.from === p && d.to === me()) || (d.from === me() && d.to === p)) paragraph(`${d.from === p ? 'Vi paga' : 'Gli pagate'} ${d.oro} oro ogni ${LEAGUE.every} s, ${until(d.until)}. ${d.from === p ? '' : 'Se la rata manca, la tregua è rotta.'}`)
    if (bot && !oathError(app.game, me(), p)) menuButton('Pretendete il giuramento', () => { act({ k: 'talk', to: p, v: 'giura' }); show(null) }, 'è alle strette: diventa vostro vassallo, tiene la rocca, paga e combatte')
    if (bot && s.bots!.length > 1 && !s.quick && !s.training) {
      const err = allyError(app.game, me(), p)
      menuButton('Alleatevi', () => { act({ k: 'talk', to: p, v: 'lega' }); show(null) }, `${LEAGUE.gift} oro: combatte con voi per ${LEAGUE.time / 60} minuti${err ? ` · ${err.toLowerCase()}` : ''}`)
    }
    if (pact) {
      if (bot && s.bots!.length > 1) ask('aiuto', 'Chiedete aiuto', `${PACT.help} oro: combatte con voi per 5 minuti`)
      ask('rompi', 'Rompete la tregua', 'l’animo cala e non si fiderà più')
    } else if ((mine.talk ?? 0) > s.time) paragraph(`I messi sono in viaggio, ${until(mine.talk!)}.`)
    else {
      ask('tregua', 'Proponete una tregua', bot ? 'accetta se vi teme' : 'l’altro giocatore può rifiutare')
      ask('tributo', 'Offrite un tributo', `${PACT.gift} oro per una tregua`)
      if (bot && !homageError(app.game, me(), p)) ask('omaggio', 'Pretendete un tributo a rate', `${LEAGUE.due} oro ogni ${LEAGUE.every} s per ${LEAGUE.years / 60} minuti: serve un esercito molto più forte`)
      if (bot && !shieldError(app.game, me(), p)) ask('protezione', 'Pagate la protezione', `${LEAGUE.due} oro ogni ${LEAGUE.every} s: tregua finché pagate`)
      if (bot) ask('pretendi', 'Pretendete un tributo', 'serve un esercito molto più forte')
    }
  }
  menuButton('Chiudi', () => show(null))
}

/** Piante: conservare, ricostruire, condividere, espugnare. */
let planCode = ''
export function renderPlans() {
  const inGame = app.hasGame && !editor && app.back !== 'crea'
  const list = savedPlans()
  if (inGame) {
    const plan = app.game.s.players[me()].plan
    if (plan) { paragraph(`Pianta in costruzione: mancano ${plan.length} pezzi. Si costruisce da sola, quando ci sono le risorse.`); menuButton('Interrompete', () => { act({ k: 'plan', code: '' }); show(null) }) }
    menuButton('Salvate il castello attuale', () => {
      const [x, y] = keepsOf(app.game.s)[me()], code = encodePlan(app.game.owned(me()), { x, y })
      if (!decodePlan(code, { x, y })) return toast('Non c’è ancora nulla da salvare')
      const n = 1 + Math.max(0, ...list.map(p => Number(/^Castello (\d+)$/.exec(p.name)?.[1]) || 0))
      planCode = code
      toast(storePlans([...list, { name: `Castello ${n}`, code }]) ? `Salvato come “Castello ${n}”` : 'Archivio non disponibile')
      renderMenu()
    })
  } else paragraph('Una pianta è il castello di qualcuno, ridotto a un codice. Potete espugnarla, o ricostruirla in partita dal riquadro della rocca.')
  for (const p of list) {
    menuButton(p.name, () => { planCode = p.code; renderMenu() }, planCode === p.code ? 'scelta' : 'tocca per scegliere')
    if (planCode === p.code) menuButton(`Cancellate ${p.name}`, () => { storePlans(list.filter(o => o !== p)); planCode = ''; renderMenu() })
  }
  field('Codice, da copiare o incollare:', planCode, false, v => planCode = v.trim())
  if (inGame) menuButton('Ricostruite questa pianta', () => { act({ k: 'plan', code: planCode }); show(null) }, 'un pezzo alla volta, pagando le risorse')
  if (!app.net) menuButton('Espugnate questo castello', () => challenge(planCode), 'nuova partita contro chi lo difende')
  if (planCode && !list.some(p => p.code === planCode) && decodePlan(planCode, { x: 0, y: 0 }))
    menuButton('Conservate il codice', () => { storePlans([...list, { name: `Ricevuta ${list.length + 1}`, code: planCode }]); renderMenu() })
  menuButton('Indietro', () => show(inGame ? null : 'crea'))
}

/** La mappa delle province. */
let picked = ''
export function renderMarch() {
  const m = readMarch()
  $('card').classList.add('wide')
  $('card').insertAdjacentHTML('beforeend', marchMap(m))
  for (const g of $('card').querySelectorAll<SVGGElement>('[data-province]')) {
    const pick = () => { picked = g.dataset.province!; renderMenu() }
    g.onclick = pick
    g.onkeydown = e => { if (e.key === 'Enter') pick() }
  }
  const count = new Map<string, number>()
  for (const a of m.army) count.set(UNITS[a.kind].name, (count.get(UNITS[a.kind].name) ?? 0) + 1)
  paragraph(`Province ${m.own.length}/${PROVINCES.length} · tesoro ${m.gold} · esercito ${m.army.length}/${CARRY.men}${count.size ? ': ' + [...count].map(([k, n]) => `${n} ${k.toLowerCase()}`).join(', ') : ''}`)
  if (Math.round(m.fame)) paragraph(`Fama ${m.fame > 0 ? '+' : ''}${m.fame}${epithet(m.fame) ? `: vi chiamano ${epithet(m.fame)}` : ''}. ${m.fame >= FAME.kind ? 'Le città vicine possono aprirvi le porte.' : m.fame <= FAME.cruel ? 'Qualcuno si arrende per terrore, ma le vostre città covano rivolta.' : m.fame <= FAME.crude ? 'Le vostre città si fidano sempre meno.' : ''}`)
  const level = levelOf(m.xp), next = nextStep(m.xp)
  paragraph(`Il vostro signore: livello ${level + 1}${next ? `, esperienza ${m.xp}/${next}` : ''}${m.skills.length ? ' · ' + m.skills.map(k => SKILLS[k].name).join(', ') : ''}.`)
  if (spare(m)) {
    heading('Una nuova dote')
    for (const k of (Object.keys(SKILLS) as SkillId[]).filter(k => !m.skills.includes(k)))
      menuButton(SKILLS[k].name, () => { storeMarch({ ...m, skills: [...m.skills, k] }); renderMenu() }, SKILLS[k].about)
    return void menuButton('Indietro', () => show('gioca'))
  }
  if (conquered(m)) paragraph('Tutte le province sono vostre. La corona di Brace ha un solo capo.')
  const now = m.threat ?? picked, p = provinceOf(now)
  if (m.threat) {
    paragraph(`${p!.name} è sotto attacco: difendetela o la perderete.`)
    menuButton(`Difendete ${p!.name}`, () => fight(now), 'quattro ondate')
    menuButton('Abbandonatela', () => { storeMarch(abandon(m, now)); renderMenu() })
  } else if (m.unrest) {
    const town = provinceOf(m.unrest)!, pay = appease(m)
    paragraph(`${town.name} si ribella: ${m.fame <= FAME.crude ? 'la vostra durezza ha passato il segno' : 'dice che di voi vede solo gli esattori'}. Finché non è in pace non si marcia altrove.`)
    menuButton(`Domate ${town.name}`, () => fight(town.id), 'tre ondate · la fama ne risente')
    menuButton('Trattate con i capi', () => { if (typeof pay === 'string') return toast(pay); storeMarch(pay); renderMenu() }, `${TOWN.pay} oro del tesoro: la città resta vostra`)
    menuButton('Lasciatela andare', () => { storeMarch(abandon(m, town.id)); renderMenu() })
  } else if (m.gate && (!picked || picked === m.gate)) {
    const town = provinceOf(m.gate)!
    paragraph(m.fame > 0 ? `${town.name} vi manda le chiavi: ha sentito dire che mantenete la parola.` : `${town.name} apre le porte prima che arriviate: ha sentito che cosa fate a chi resiste.`)
    menuButton(`Entrate a ${town.name}`, () => { storeMarch(welcome(m)); picked = town.id; renderMenu() }, `senza combattere${town.gold ? ` · ${Math.floor(town.gold / 2)} oro` : ''}${m.fame > 0 ? '' : ' · vi sarà poco fedele'}`)
  } else if (p && m.own.includes(now) && now !== HOME) {
    paragraph(`${p.name} ${faithText(faithOf(m, now))}: fedeltà ${faithOf(m, now)} su 100.`)
    const touch = (v: 'gift' | 'squeeze') => { const next = handle(m, now, v); if (typeof next === 'string') return toast(next); storeMarch(next); renderMenu() }
    menuButton('Fate riparare le case', () => touch('gift'), `${TOWN.gift.cost} oro: fedeltà +${TOWN.gift.faith}`)
    menuButton('Raddoppiate le tasse', () => touch('squeeze'), `+${TOWN.squeeze.gold} oro: fedeltà ${TOWN.squeeze.faith}, e se ne parlerà`)
  } else if (p && reachable(m, now)) {
    menuButton(`Attaccate ${p.name}`, () => fight(now), `${p.lords.map(l => LORDS[l].name).join(' e ')}${p.desert ? ' · deserto' : ''}${p.gold ? ` · bottino ${p.gold} oro` : ''}`)
  } else if (!conquered(m)) paragraph(p && !m.own.includes(now) ? `${p.name} è troppo lontana.` : 'Scegliete una provincia rossa confinante.')
  if (!m.threat && m.army.length < CARRY.men) menuButton('Assoldate due spadaccini', () => {
    if (m.gold < RECRUITS.cost) return toast('Oro insufficiente')
    storeMarch({ ...m, gold: m.gold - RECRUITS.cost, army: [...m.army, ...Array.from({ length: RECRUITS.men }, () => ({ kind: 'spadaccino' as UKind, kills: 0 }))].slice(0, CARRY.men) })
    renderMenu()
  }, `${RECRUITS.cost} oro del tesoro`)
  paragraph('I superstiti e l’oro avanzato passano alla battaglia successiva. Chi perde resta senza esercito.')
  if (m.battles) menuButton('Ricominciate da capo', () => { if (confirm('Cancellare la conquista in corso?')) { storeMarch(newMarch()); picked = ''; renderMenu() } })
  menuButton('Indietro', () => show('gioca'))
}
