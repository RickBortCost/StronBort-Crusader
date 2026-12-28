/** Sfida della settimana, imprese, foto, passaggio ad altri dispositivi, stanza di rete. */
import { weekNow, weekly, results, daysLeft, encodeResult, decodeResult, keepResult, renameResults, standings, season, toTable, fromTable, type Result } from './weekly'
import { LORDS, MISSIONS } from './data'
import { clockText } from './records'
import { apply as applyBundle, blend, toLink, toCode, gather, fromLink, fromCode, valid } from './transfer'
import { done as deedsDone, DEEDS } from './deeds'
import { art } from './miniature'
import { Paper, develop, PAPERS } from './photo'
import { eye } from './tre/eye'
import { draw } from './render'
import { provinceOf } from './province'
import { play } from './audio'
import { download, upload } from './saves'
import { MAX_REALMS } from './game'
import { paragraph, menuButton, heading, $, field, toast } from './ui'
import { APP, home } from './edizione'
import { app, SAVE, selected, cam, me, coarse } from './app'
import { canvas, pixelRatio, ctx } from './view'
import { setPaused, save, lobby, roomCode, connect, netSave, leave, acceptAnswer, guests, begin, invite } from './session'
import { setTool } from './panel'
import { startWeekly, show } from './launch'
import { choice, aimChoice, lordChoices, terrainName, fogChoice } from './screens'
import { renderMenu } from './menu'
import { clock } from './main'

// --- sfida della settimana ---
const NAME = 'regni-di-brace-nome'
export const myName = () => { try { return String(JSON.parse(localStorage.getItem(NAME) ?? '""')) || 'Anonimo' } catch { return 'Anonimo' } }
let friend = ''
/** Una classifica: posto, nome, valore; i signori del gioco in corsivo. */
function board(title: string, rows: [string, string, string | undefined, boolean][]) {
  heading(title)
  const table = document.createElement('table')
  table.className = 'board'
  table.setAttribute('aria-label', title)
  rows.forEach(([name, value, lord, me], i) => {
    const row = table.insertRow()
    if (me) row.className = 'me'
    row.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: `${i + 1}` }))
    row.insertCell().append(Object.assign(document.createElement(lord ? 'i' : 'span'), { textContent: name }))
    row.insertCell().textContent = value
  })
  $('card').append(table)
}
async function sendTable() {
  if (myName() === 'Anonimo') return toast('Scrivete prima il vostro nome')
  const url = toTable(results(weekNow()), home())
  if (coarse && await share({ title: 'Emberfief: sfida della settimana', url })) return
  try { await navigator.clipboard.writeText(url); toast('Collegamento copiato: mandatelo agli amici') } catch { friend = url; renderMenu() }
}
/** Una classifica arrivata da un amico: di ogni nome resta il tempo migliore. */
function addTable(list: Result[]) {
  const week = weekNow(), fresh = list.filter(r => r.week <= week && r.week > week - 8)
  for (const r of fresh) keepResult(r)
  show('sfida')
  toast(fresh.length ? fresh.length === 1 ? 'Un tempo in classifica' : `${fresh.length} tempi in classifica` : 'Nessun tempo valido, o troppo vecchio')
}
export function renderWeekly() {
  const week = weekNow(), w = weekly(week), list = results(week), mine = list.find(r => r.name === myName())
  paragraph(`Settimana ${week + 1}, ancora ${daysLeft()} giorni. ${LORDS[w.lord].name}, mappa “${w.map.name}”${w.desert ? ', deserto' : ''}. Mappa, castello e caso sono uguali per tutti: vince chi abbatte la rocca prima.`)
  menuButton('Iniziate la sfida', startWeekly, mine ? `il vostro tempo: ${clockText(mine.time)}` : '')
  board('Classifica della settimana', standings(week).map(r => [r.name, clockText(r.time), r.lord, r.name === myName() && !r.lord]))
  const year = season(week)
  if (year.length && new Set(year.map(r => r.played)).size + year[0].played > 2) board('Stagione, ultime otto settimane', year.slice(0, 10).map(r => [r.name, `${r.points} punti`, r.lord, r.name === myName() && !r.lord]))
  const name = document.createElement('input')
  name.maxLength = 16
  name.value = myName() === 'Anonimo' ? '' : myName()
  name.placeholder = 'Il vostro nome'
  name.setAttribute('aria-label', 'Il vostro nome')
  name.className = 'plain'
  name.onchange = () => { const was = myName(); try { localStorage.setItem(NAME, JSON.stringify(name.value.replace(/[^\p{L}\p{N} _.]/gu, '').trim())) } catch { /* archivio non disponibile */ } renameResults(was, myName()); renderMenu() }
  $('card').append(name)
  if (list.length) menuButton('Mandate la classifica', () => void sendTable(), 'un collegamento: chi lo apre unisce i tempi ai suoi')
  if (mine) field('Il vostro codice, da mandare agli amici:', encodeResult(mine), true)
  field('Il codice o il collegamento di un amico:', friend, false, v => friend = v)
  menuButton('Aggiungete il tempo', () => {
    const at = friend.indexOf('#sfida='), table = at < 0 ? null : fromTable(friend.slice(at).trim())
    if (table) { friend = ''; return addTable(table) }
    const r = decodeResult(friend)
    if (!r) return toast('Codice non valido')
    if (r.week !== week) return toast('È di un’altra settimana')
    keepResult(r); friend = ''; renderMenu()
  })
  paragraph('I signori del gioco corrono con tempi fissi. Per gli amici ci si basa sulla fiducia: i codici non impediscono di barare.')
  menuButton('Indietro', () => show('gioca'))
}

// --- passare a un altro dispositivo ---
let bundle = '', incoming = ''
function takeOver(b: Record<string, string> | null) {
  if (!b) return toast('Codice o file non valido')
  if (!confirm('I progressi di questo dispositivo verranno sostituiti. Continuare?')) return
  // la partita aperta non deve riscrivere quella appena arrivata
  if (SAVE in b) app.hasGame = false
  if (!applyBundle(b)) return toast('Archivio pieno o non disponibile')
  location.reload()
}
/** Progressi arrivati con un codice o un collegamento: si uniscono a quelli di qui. */
function join(b: Record<string, string> | null) {
  if (!b) return toast('Codice o collegamento non valido')
  if (!confirm('Unire i progressi ricevuti a quelli di questo dispositivo?')) return
  if (!applyBundle(blend(b))) return toast('Archivio pieno o non disponibile')
  location.reload()
}
/** Il foglio di condivisione del telefono, se c'è; altrimenti si copia o si scarica. */
export async function share(data: ShareData) {
  try { if (!navigator.canShare?.(data)) return false; await navigator.share(data); return true } catch (e) { return (e as Error).name === 'AbortError' }
}
/** Le imprese: compiute in colore, le altre in ombra. */
export function renderDeeds() {
  const had = deedsDone(), grid = document.createElement('div')
  grid.className = 'deeds'
  for (const d of [...DEEDS].sort((a, b) => +(b.id in had) - +(a.id in had))) {
    const cell = document.createElement('div')
    if (d.id in had) cell.className = 'on'
    cell.innerHTML = `${art(d.art)}<span><b>${d.name}</b><small>${d.about}</small>${d.id in had ? `<i>${new Date(had[d.id]).toLocaleDateString('it-IT')}</i>` : ''}</span>`
    grid.append(cell)
  }
  $('card').classList.add('wide')
  $('card').append(grid)
  menuButton('Indietro', () => show('titolo'))
}

/** Fotografia: il tempo si ferma, i comandi spariscono, la vista si muove ancora. */
export let photo: Paper | null = null, wasPaused = false
export function openPhoto() {
  wasPaused = app.paused
  photo = 'naturale'
  setTool(null); selected.clear()
  show(null)
  if (!app.net) setPaused(true)
  document.body.classList.add('photo')
  $('photopaper').textContent = `Carta: ${photo}`
  if (app.scene) { app.scene.lens.clean = true; app.scene.lens.over = 0 }
}
export function closePhoto() {
  photo = null
  document.body.classList.remove('photo')
  delete document.body.dataset.paper
  if (app.scene) app.scene.lens.clean = false
  if (!app.net) setPaused(wasPaused)
}
export async function takePhoto() {
  if (!photo) return
  // il foglio 3D si può copiare solo subito dopo averlo dipinto
  const sheets = eye.on && app.scene ? [$('tre') as HTMLCanvasElement, $('note') as HTMLCanvasElement] : [canvas]
  if (eye.on && app.scene) app.scene.draw(app.game, cam, innerWidth, innerHeight, pixelRatio(), new Set(), [], clock, null, me())
  else draw(ctx, app.game, cam, innerWidth, innerHeight, canvas.width / innerWidth, new Set(), [], clock, null, me())
  const where = app.game.s.province ? provinceOf(app.game.s.province)?.name : app.game.s.mission !== undefined ? MISSIONS[app.game.s.mission].name : ''
  const blob = await develop(sheets, photo, [where, app.game.season()[0].toLowerCase()].filter(Boolean).join(', '))
  if (!blob) return toast('Fotografia non riuscita')
  play('build')
  const file = new File([blob], 'emberfief.jpg', { type: 'image/jpeg' })
  if (coarse && await share({ files: [file] })) return
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  toast('Fotografia salvata')
}
$('photoshoot').onclick = () => void takePhoto()
$('photoend').onclick = closePhoto
$('photopaper').onclick = () => {
  photo = PAPERS[(PAPERS.indexOf(photo ?? 'naturale') + 1) % PAPERS.length]
  document.body.dataset.paper = photo
  $('photopaper').textContent = `Carta: ${photo}`
}

async function sendLink() {
  let url
  try { url = toLink(await toCode(gather(false)), home()) } catch { return toast('Questo browser non riesce a creare il collegamento: usate il file') }
  if (coarse && await share({ title: 'Emberfief: progressi', url })) return
  try { await navigator.clipboard.writeText(url); toast('Collegamento copiato: apritelo sull’altro dispositivo') } catch { bundle = url; renderMenu() }
}
async function sendAll() {
  save()
  const all = gather(true), name = 'emberfief-tutto.json'
  if (coarse && await share({ files: [new File([JSON.stringify(all)], name, { type: 'application/json' })] })) return
  download(name, all)
}
/** Aperto da un collegamento con dei progressi: si propone di unirli, e l'indirizzo torna pulito. */
export function received() {
  const table = fromTable(location.hash)
  if (table) { history.replaceState(null, '', location.pathname + location.search); return addTable(table) }
  const code = fromLink(location.hash)
  if (code === null) return
  history.replaceState(null, '', location.pathname + location.search)
  void fromCode(code).then(join)
}
addEventListener('hashchange', received)
export function renderDevices() {
  paragraph('Il collegamento porta campagna, primati, province, piante e sfide, e li unisce a quelli dell’altro dispositivo: di ogni cosa resta il meglio.')
  menuButton('Mandate i progressi', () => void sendLink(), 'un collegamento da aprire sull’altro dispositivo')
  menuButton('Mandate tutto', () => void sendAll(), 'anche partite salvate, mappe e opzioni, in un file')
  paragraph('Se il collegamento non si apre, lo stesso contenuto passa con un codice.')
  menuButton('Preparate il codice', () => void toCode(gather(false)).then(c => { bundle = c; renderMenu() }).catch(() => toast('Questo browser non riesce a creare il codice: usate il file')))
  if (bundle) field('Copiatelo sull’altro dispositivo:', bundle, true)
  field('Codice ricevuto:', incoming, false, v => incoming = v)
  menuButton('Usate il codice', () => void fromCode(incoming).then(join))
  menuButton('Caricate un file', () => void upload(8_000_000).then(d => { if (d) takeOver(valid(d)); else toast('Codice o file non valido') }))
  menuButton('Indietro', () => { bundle = incoming = ''; show('opzioni') })
}

/** Insieme contro il computer serve almeno un posto per lui. */
const most = () => lobby.mode === 'coop' ? MAX_REALMS - 1 : MAX_REALMS
export function renderLobby() {
  // l'applicazione non ha un server LAN: ci si collega coi codici
  if (APP) lobby.via = 'rtc'
  const via = () => APP || choice('Collegamento', lobby.via === 'lan' ? 'LAN / Wi-Fi (server)' : 'WebRTC (codici)',
    () => lobby.via = lobby.via === 'lan' ? 'rtc' : 'lan')
  const stun = () => {
    if (lobby.via === 'rtc') choice('Anche via Internet', lobby.stun ? 'sì (usa un server STUN di Google)' : 'no, solo rete locale',
      () => lobby.stun = !lobby.stun)
  }
  if (app.screen === 'multi') {
    paragraph('Da due a sei giocatori. L’host crea la partita, gli altri si collegano.')
    menuButton('Ospita', () => show('ospita'))
    menuButton('Partecipa', () => { lobby.status = lobby.offer = lobby.answer = ''; show('partecipa') })
    menuButton('Indietro', () => show('titolo'))
  } else if (app.screen === 'ospita') {
    choice('Modalità', lobby.mode === 'coop' ? 'cooperativa: insieme contro il computer' : 'sfida: tutti contro tutti',
      () => { lobby.mode = lobby.mode === 'coop' ? 'sfida' : 'coop'; lobby.humans = Math.min(lobby.humans, most()) })
    choice('Giocatori', String(lobby.humans), () => {
      lobby.humans = lobby.humans >= most() ? 2 : lobby.humans + 1
      lobby.lords.length = Math.min(lobby.lords.length, MAX_REALMS - lobby.humans)
    })
    aimChoice()
    if (lobby.mode === 'coop') lordChoices(lobby.lords, MAX_REALMS - lobby.humans)
    choice('Terreno', terrainName(), () => app.desert = !app.desert)
    fogChoice()
    via(); stun()
    menuButton('Crea partita', () => { app.resume = null; lobby.room = roomCode(); void connect('host') })
    const old = netSave()
    if (old) menuButton(`Riprendi l’ultima (${old.s.mode === 'coop' ? 'cooperativa' : 'sfida'}, ${Math.floor(old.s.time / 60)} min)`, () => {
      app.resume = old
      lobby.mode = old.s.mode
      lobby.humans = old.s.humans ?? 2
      lobby.room = roomCode()
      void connect('host')
    })
    menuButton('Indietro', () => show('multi'))
  } else if (app.screen === 'partecipa') {
    via(); stun()
    if (lobby.via === 'lan') {
      paragraph('Codice della stanza:')
      const input = document.createElement('input')
      input.value = lobby.room
      input.maxLength = 4
      input.autocapitalize = 'characters'
      input.setAttribute('aria-label', 'Codice della stanza')
      input.oninput = () => lobby.room = input.value.trim().toUpperCase()
      $('card').append(input)
      menuButton('Entra', () => void connect('client'))
    } else {
      field('Codice dell’host:', lobby.offer, false, v => lobby.offer = v)
      menuButton('Crea risposta', () => void connect('client'))
      if (lobby.answer) field('La tua risposta (inviala all’host):', lobby.answer, true)
    }
    paragraph(lobby.status)
    menuButton('Indietro', () => { leave(); show('multi') })
  } else if (app.screen === 'attesa') {
    if (lobby.via === 'lan') {
      paragraph('Gli altri aprono questo stesso indirizzo, scelgono Multigiocatore › Partecipa e scrivono il codice:')
      const code = document.createElement('h1')
      code.textContent = lobby.room
      $('card').append(code)
    } else if (lobby.offer) {
      field('1. Invia questo codice:', lobby.offer, true)
      let answer = ''
      field('2. Incolla la risposta:', '', false, v => answer = v)
      menuButton('Collega', () => {
        void acceptAnswer?.(answer).catch(() => { lobby.status = 'Risposta non valida.'; renderMenu() })
      })
    }
    if (app.net) paragraph(`Collegati: ${app.net.peers.size + 1}/${guests() + 1}`)
    paragraph(lobby.status)
    if (app.net?.started) menuButton('Continua senza aspettare', () => { app.net!.go = true; show(null) })
    else if (app.net?.peers.size && app.net.peers.size < guests()) menuButton(`Inizia in ${app.net.peers.size + 1}`, begin)
    menuButton('Annulla', () => { leave(); show('multi') })
  } else {
    paragraph(lobby.status || 'L’altro giocatore si è scollegato. La partita è ferma.')
    if (app.net?.role === 'host') {
      if (invite && lobby.via === 'rtc') menuButton('Nuovo codice', () => { show('attesa'); void invite!() })
      else menuButton('Riapri la stanza', () => void connect('host'))
      if (app.net.peers.size || lobby.via === 'lan') menuButton('Continua senza aspettare', () => { app.net!.go = true; show(null) })
    }
    else if (lobby.via === 'lan') menuButton('Riprova', () => void connect('client'))
    else menuButton('Nuovi codici', () => { lobby.offer = lobby.answer = lobby.status = ''; show('partecipa') })
    menuButton('Esci', () => { leave(); show('titolo') })
  }
}
