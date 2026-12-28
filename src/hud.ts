/** Ciò che si legge attorno al campo. */
import { QUICK, quickAim } from './quick'
import { OTHERS } from './otherside'
import { clockText, easeOf, keepRecord, keepBonus, keepFame, keepLoss } from './records'
import { settings } from './settings'
import { fameOf } from './fame'
import { provinceOf, storeMarch, settle, readMarch } from './province'
import { colorOf, toWorld } from './render'
import { LORDS, MISSIONS, AIMS, RESOURCES } from './data'
import { recent, attacked } from './alarm'
import { play, speak } from './audio'
import { icon, Icon } from './icons'
import { siegePhase, aimProgress, PHASES } from './tactics'
import { hasChronicle, taught } from './chronicle'
import { weekNow, keepResult, standings } from './weekly'
import { HISTORY } from './history'
import { reckon } from './deeds'
import { tale } from './story'
import { EPISODES } from './episodes'
import { tutorial } from './tutorial'
import { tip } from './tips'
import { $, toast } from './ui'
import { app, me, cam, selected, unlocked, CAMPAIGN } from './app'
import { DEMO, TRIAL } from './edizione'
import { act } from './session'
import { tabButtons, CATEGORIES, toolButtons } from './panel'
import { tellStory } from './launch'
import { myName } from './social'
import { editor } from './editor'
import { fan } from './input'

/** Cosa resta da abbattere, coi colori quando i regni sono più di due. */
function rivals() {
  const s = app.game.s, foes = s.players.map((_, p) => p).filter(p => app.game.foes(me(), p))
  if (s.players[me()].out) return 'la vostra rocca è caduta'
  if (s.quick) return QUICK[s.quick.id].name + ': ' + quickAim(app.game, me())
  if (s.stand !== undefined) return `${OTHERS[s.other!].name}: reggete ancora ${clockText(Math.max(0, s.stand - s.time))}, o abbattete le loro rocche`
  if (s.other !== undefined && foes.length < 2) return `${OTHERS[s.other].name}: abbatti la rocca avversaria`
  if (s.province) return `${provinceOf(s.province)?.name}: abbatti ${foes.length > 1 ? 'le rocche avversarie' : 'la rocca avversaria'}`
  if (foes.length < 2) return 'abbatti la rocca avversaria'
  return 'rocche da abbattere: ' + foes.map(p => `<b style="color:${colorOf(p)}${s.players[p].out ? ';opacity:.35;text-decoration:line-through' : ''}">${
    s.bots?.find(b => b.p === p) ? LORDS[s.bots.find(b => b.p === p)!.lord].name : `giocatore ${p + 1}`}</b>`).join(', ')
}

let shownStats = ''
export function goToAlarm() {
  const at = recent()[0] ?? attacked()
  if (at) [cam.x, cam.y] = toWorld(at.x, at.y)
}
/** La guarnigione ai suoi posti, con un solo comando. */
export function drillNow() { play('horn'); act({ k: 'drill', ids: [...selected] }) }
/** Campana a martello, o cessato allarme. */
export function ringBell(on: boolean) { play(on ? 'bell' : 'click'); act({ k: 'bell', on }) }
export function toPosts() { play('horn'); act({ k: 'posts' }); app.postsAt = performance.now() }
$('alarm').onclick = e => {
  if ((e.target as HTMLElement).dataset.posts !== undefined) return toPosts()
  const pull = (e.target as HTMLElement).dataset.bell
  if (pull !== undefined) return ringBell(pull === '1')
  const id = (e.target as HTMLElement).dataset.alert, at = recent().find(a => a.id === id)
  if (at) [cam.x, cam.y] = toWorld(at.x, at.y)
}

for (const el of document.querySelectorAll<HTMLElement>('[data-ico]'))
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.ico as Icon) + ' ')
export function hud() {
  const s = app.game.s, mine = s.players[me()], f = Math.floor
  const raiders = s.units.filter(u => u.owner < 0).length
  const waves = app.game.waveCount
  const tidy = s.quick && s.mode === 'solo' ? [quickAim(app.game, me())].filter(Boolean) : []
  const aims = app.game.progress(me()).map(([name, have, need]) => `${name} ${f(Math.min(have, need))}/${need}`)
  if (s.mode === 'solo' && waves && !s.quick) aims.push(s.wave >= waves ? `ultima ondata: ${raiders} nemici` : `ondate ${s.wave}/${waves}`)
  aims.unshift(...tidy)
  const phase = s.rules?.tactics && s.mode !== 'solo' ? siegePhase(app.game, me()) : null, goal = aimProgress(app.game, me())
  const foe = goal ? s.players.findIndex((o, p) => !o.out && app.game.foes(me(), p)) : -1, rival = foe < 0 ? null : aimProgress(app.game, foe)
  const next = (s.mission === undefined ? '' : `${MISSIONS[s.mission].name}: `) +
    (s.mode !== 'solo' ? rivals() : aims.join(' · ')) +
    (s.mission === undefined ? '' : ` · ${app.game.bonusMet() ? '★' : '☆'} ${MISSIONS[s.mission].bonus.text}`) +
    ` · ${app.game.season()[0]}${(s.famine ?? 0) > s.time ? ' (carestia)' : ''}${app.game.sky.dark > .4 ? ' · notte' : ''}${app.game.sky.rain > .4 ? s.desert ? ' · tempesta' : app.game.sky.ice ? ' · neve' : ' · pioggia' : ''}` +
    (phase ? ` · Assedio: ${PHASES[phase.step].toLowerCase()} (${phase.step + 1}/4)` : '') +
    (goal ? ` · ${AIMS[s.aim!].name} ${f(Math.min(...goal))}/${goal[1]}${rival && rival[0] > goal[0] ? `, avversario ${f(rival[0])}` : ''}` : '')
  const stats = RESOURCES.map((r, i) => `<span class="qty${i > 3 ? ' small' : ''}">${icon(r)}${f(mine.res[r])}</span>`).join('') + `<span>${next}</span>`
  if (stats !== shownStats) $('stats').innerHTML = shownStats = stats
  $('morale').textContent = String(f(mine.morale))
  $('morale').className = mine.morale >= 50 ? 'good' : 'bad'
  $('pop').textContent = `${f(mine.pop)}/${app.game.housing(me())}`
  $('gold').textContent = String(f(mine.res.oro))
  $('end').hidden = !s.over || !!app.screen
  $('again').hidden = app.net?.role === 'client'
  $('endtext').textContent = s.mode !== 'solo'
    ? (s.winner === app.game.team(me()) ? 'Vittoria: la rocca avversaria è caduta.' : 'Sconfitta: la rocca è caduta.')
    : s.over === 'vittoria' ? 'Vittoria: il regno resiste.' : 'La rocca è caduta.'
  if (s.won && s.over) $('endtext').textContent = `${s.winner === app.game.team(me()) ? 'Vittoria' : 'Sconfitta'}: ${{ oro: 'il tesoro è pieno', prestigio: 'il mondo intero ne parla', luoghi: 'i luoghi contesi hanno un padrone', rocche: '' }[s.won]}.`
  if (s.quick && s.over) $('endtext').textContent = `${QUICK[s.quick.id].name}: ${(s.mode === 'solo' ? s.over === 'vittoria' : s.winner === app.game.team(me())) ? 'riuscito' : 'fallito'}.`
  $('review').hidden = !hasChronicle()
  if (s.stand !== undefined && s.over) $('endtext').textContent = s.winner === app.game.team(me()) ? 'Vittoria: avete retto. La storia, qui, prende un’altra strada.' : 'Sconfitta: la rocca è caduta, come accadde davvero.'
  const won = s.mission !== undefined && s.over === 'vittoria' && (s.winner === undefined || s.winner === app.game.team(me()))
  const beaten = s.over && s.mode !== 'solo' ? s.winner === app.game.team(me()) : s.over === 'vittoria'
  if (s.over && !ended && !app.net && (s.mission ?? s.other) !== undefined) keepLoss(s.mission !== undefined ? `m${s.mission}` : `o${s.other}`, !beaten)
  if (beaten && !ended) {
    if (s.mission !== undefined) { keepRecord(`m${s.mission}`, s.time); if (app.game.bonusMet()) keepBonus(s.mission); keepFame(fameOf(app.game, me())) }
    else if (s.other !== undefined) keepRecord(`o${s.other}`, s.time)
    else if (s.quick) keepRecord(`q-${s.quick.id}`, s.time)
    else if (s.week !== undefined) { if (s.week === weekNow()) { keepResult({ week: s.week, name: myName(), time: s.time }); toast(`Sfida della settimana: siete al posto ${standings(s.week).findIndex(r => !r.lord && r.name === myName()) + 1}`, 6000) } }
    else if (s.lord && !s.province && !s.fort && s.bots?.length === 1 && !s.training && s.difficulty !== 'facilissimo' && !app.net) keepRecord(s.lord, s.time)
  }
  // l'esito passa alla mappa una volta sola
  if (s.over && !ended && s.province && !app.net) storeMarch(settle(readMarch(), app.game, !!beaten))
  if (won && unlocked() <= s.mission!) {
    try { localStorage.setItem(CAMPAIGN, String(s.mission! + 1)) } catch { /* archivio non disponibile */ }
  }
  $('next').hidden = !won || s.mission! + 1 >= (DEMO ? TRIAL.missions : MISSIONS.length)
  if (s.over) $('endstats').textContent = summary()
  const fact = !s.over ? undefined : s.mission !== undefined ? HISTORY[s.mission] : s.other !== undefined ? { ...HISTORY[s.other], truth: OTHERS[s.other].truth } : undefined
  $('truth').hidden = !fact
  if (fact) $('truth').innerHTML = `<b>${fact.place}, ${fact.year}.</b> ${fact.truth}`
  if (s.wave > waveSeen && waveSeen >= 0) play('horn')
  waveSeen = s.wave
  if (s.over && !ended) play(s.over === 'vittoria' && (s.winner === undefined || s.winner === app.game.team(me())) ? 'win' : 'lose')
  if (!s.over && $('lessons').childElementCount) $('lessons').replaceChildren()
  if (s.over && !ended) {
    const advice = taught(app.game, me(), !!beaten), key = app.net ? '' : s.mission !== undefined ? `m${s.mission}` : s.other !== undefined ? `o${s.other}` : ''
    if (!beaten && key && settings.help && easeOf(key)) advice.push('Riprovando, i nemici saranno meno e più lenti e le scorte più ricche. Si toglie dalle Opzioni.')
    $('lessons').replaceChildren(...advice.map(text => Object.assign(document.createElement('li'), { textContent: text })))
    const fresh = reckon({ game: app.game, me: me(), won: !!beaten })
    if (fresh.length) setTimeout(() => toast(`Impresa compiuta: ${fresh.map(d => d.name).join(', ')}`, 7000), 900)
  }
  if (won && !ended) tellStory(tale(s.mission, 'after'), () => {})
  ended = !!s.over
  const deed = s.episode, story = deed && s.mission !== undefined ? EPISODES[s.mission] : undefined
  if (story && deed!.at !== episodeSeen) {
    // caricando una partita l'episodio già passato non si ripete
    if (s.time - deed!.at < 3) showEpisode(story.title, story.text, deed!.x, deed!.y)
    episodeSeen = deed!.at
  } else if (!deed) { episodeSeen = -1; $('episode').hidden = true }
  const word = mine.note
  if (word && word.n !== noted) { if (noted >= 0) toast(word.text, 3500); noted = word.n } else if (!word) noted = 0
  const guide = app.screen || editor || app.net ? null : tutorial(app.game, selected.size, s.units.some(u => u.kind === 'signore' && u.owner === me() && selected.has(u.id)),
    { fan: !fan || fan.isOpen(), counsel: !$('cat-consigli').hidden })
  $('fan').classList.toggle('hint', !!guide?.step.fan)
  // si evidenzia il pulsante che serve adesso: prima la scheda, poi l'edificio
  const tab = guide?.step.tab, open = !!tab && !$('cat-' + tab).hidden
  tabButtons.forEach((b, i) => b.classList.toggle('hint', !!tab && CATEGORIES[i].id === tab && !open))
  for (const [k, b] of toolButtons) b.classList.toggle('hint', open && guide?.step.tool === k && app.tool !== k)
  const advice = guide || app.screen || editor ? null : tip(app.game, me())
  const words = guide?.text ?? advice
  tipping = !guide && !!advice
  $('tutorial').hidden = !words
  $('tutorial').classList.toggle('tip', tipping)
  if (words && $('tutorialtext').textContent !== words) { $('tutorialtext').textContent = words; $('skip').textContent = tipping ? 'Capito' : 'Salta la guida' }
  if (s.say && s.say.n !== heard) {
    heard = s.say.n
    $('lord').textContent = s.say.text
    if (s.say.lord) speak(s.say.text.replace(/^[^«]*«|»$/g, ''), s.say.lord)
    if (s.say.horn) play('horn')
    $('lord').hidden = false
    clearTimeout(lordTimer)
    lordTimer = window.setTimeout(() => $('lord').hidden = true, 6000)
  } else if (!s.say) { heard = 0; $('lord').hidden = true }
}

let noted = -1
let episodeSeen = -1, episodeTimer = 0
/** Il cartiglio dell'episodio storico; toccandolo la vista va dove accade. */
function showEpisode(title: string, text: string, x: number, y: number) {
  const box = $('episode'), fact = HISTORY[app.game.s.mission!]
  box.querySelector('small')!.textContent = `${fact.place} · ${fact.year}`
  box.querySelector('b')!.textContent = title
  box.querySelector('span')!.textContent = text
  box.onclick = () => { ;[cam.x, cam.y] = [(x - y) * 32, (x + y) * 16]; box.hidden = true }
  box.hidden = false
  play('horn')
  clearTimeout(episodeTimer)
  episodeTimer = window.setTimeout(() => box.hidden = true, 11000)
}
/** Il riquadro della guida mostra un suggerimento. */
export let tipping = false
let heard = 0, lordTimer = 0, waveSeen = -1, ended = true
function summary() {
  const s = app.game.s, mine = s.stats[me()]
  const foes = [...s.players.keys(), -1].filter(p => app.game.hostile(me(), p)).reduce((n, p) => n + (s.stats[p]?.lost ?? 0), 0)
  const extra = [mine.healed && `tornati dall’ospedale ${mine.healed}`, mine.dens && `covi distrutti ${mine.dens}`, mine.contests && `gare vinte ${mine.contests}`, mine.seized && `macchine catturate ${mine.seized}`, mine.jailed && `prigionieri ${mine.jailed}`,
    s.mission !== undefined && s.over === 'vittoria' && `obiettivo secondario ${app.game.bonusMet() ? 'raggiunto ★' : 'mancato'}`].filter(Boolean).map(t => ' · ' + t).join('')
  return `Durata ${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')} · reclutati ${mine.recruited} · caduti ${mine.lost} · nemici abbattuti ${foes} · edifici persi ${mine.razed}${extra}`
}
