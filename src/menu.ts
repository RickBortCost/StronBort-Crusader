/** Il menù: una funzione che disegna la schermata aperta. */
import { MENU_ART } from './miniature'
import { MISSIONS, DIFFICULTY, LORDS, Difficulty, WAVES, sideFor } from './data'
import { MAX_REALMS } from './state'
import { bonusCount, carriedFame, records, clockText } from './records'
import { epithet } from './fame'
import { readMarch, PROVINCES, provinceOf } from './province'
import { daysLeft } from './weekly'
import { QUICK_IDS, QUICK } from './quick'
import { renderGovern } from './govern'
import { renderReplay, memoir } from './chronicle'
import { DEEDS, done as deedsDone } from './deeds'
import { renderJourney } from './journey'
import { foes as enemies } from './council'
import { settings, saveSettings } from './settings'
import { sharpen, fetchSheets } from './sprites'
import { CAP_NAMES, CAPS } from './pace'
import { TAXES } from './popup'
import { Game } from './game'
import { stopTutorial } from './tutorial'
import { SLOTS, readSlot, safe, restore, writeSlot, lastPortrait, download, upload } from './saves'
import { OTHERS } from './otherside'
import { HISTORY } from './history'
import { eye } from './tre/eye'
import { draw } from './render'
import { illuminate, tell } from './manuscript'
import { openNotice, OWNER, YEAR } from './avviso'
import { closeTip } from './tips'
import { $, heading, menuButton, paragraph, toast, button } from './ui'
import { DEMO, TONGUES, TRIAL, APP, switchTongue } from './edizione'
import { app, unlocked, me, forget, cam, coarse } from './app'
import type { Screen } from './app'
import { release, canvas, pixelRatio, ctx, light, setLight, log } from './view'
import { leave, save, act, setPaused, centre, welcome } from './session'
import { popupHost, measure } from './panel'
import { home, startFirst, startTraining, startLesson, startThird, startFourth, show, startQuick, begun, lastSetup, playNow, fill, startMission, startOther, start, challenge } from './launch'
import { resumeCard, renderTalks, renderPlans, renderMarch, peopleChoice, lordChoices, mapList, choice, aimChoice, terrainName, fogChoice, supplyChoice, agesChoice } from './screens'
import { renderDeeds, renderWeekly, renderDevices, openPhoto, renderLobby, share } from './social'
import { openEditor } from './editor'
import { tipping } from './hud'
import { veil, clock } from './main'

/** Una voce che nella dimostrativa si vede ma non si apre. */
function full(name: string, open: () => void, sub?: string) {
  if (DEMO) menuButton(name, () => toast('Nella versione completa'), 'nella versione completa')
  else menuButton(name, open, sub)
}

export function renderMenu() {
  $('overlay').hidden = !app.screen
  const card = $('card'), scrolled = card.dataset.screen === app.screen ? card.scrollTop : 0
  card.innerHTML = ''
  card.classList.remove('wide', 'two')
  card.dataset.screen = app.screen ?? ''
  document.body.classList.toggle('home', home())
  if (!app.screen) return
  const title = document.createElement('h1')
  title.textContent = {
    titolo: 'Emberfief', campagna: 'Campagna', salvataggi: 'Salvataggi', difficolta: app.newMode === 'solo' ? 'Scegli il grado' : 'Scegli l’avversario', pausa: 'Pausa',
    enciclopedia: 'Enciclopedia', imprese: 'Imprese', aiuto: 'Come si gioca', opzioni: 'Opzioni', rapporto: 'Rapporto del regno',
    pagina: 'La cronaca', governo: 'Governo del regno', trattative: 'Trattative', piante: 'Piante di castello', province: 'Le dodici province',
    gioca: 'Gioca', crea: 'Crea', rapide: 'Partite rapide', sfida: 'Sfida della settimana', rivedi: 'Com’è andata', dispositivi: 'Altro dispositivo',
    multi: 'Multigiocatore', ospita: 'Nuova stanza', partecipa: 'Partecipa', attesa: 'In attesa', persa: 'Collegamento perso',
  }[app.screen]
  title.classList.toggle('insegna', app.screen === 'titolo')
  card.append(title)
  // cambiando una scelta la pagina resta dov'era
  if (scrolled) queueMicrotask(() => card.scrollTop = scrolled)

  if (app.screen === 'gioca') {
    heading('Imparare')
    menuButton('Prima partita', startFirst, 'cinque minuti, un passo alla volta', MENU_ART['Addestramento'])
    menuButton('Addestramento', startTraining, 'guida completa, senza attacchi nemici')
    menuButton('Seconda lezione', startLesson, 'il signore, i luoghi contesi, le trattative e l’assedio')
    menuButton('Terza lezione', startThird, 'dottrine, boschi e colline, viveri, spie e mine')
    menuButton('Quarta lezione', startFourth, 'governo, feste, prigionieri, fama, manovre e duelli')
    heading('Avventura')
    menuButton('Campagna', () => show('campagna'), `${Math.min(unlocked(), MISSIONS.length)}/${MISSIONS.length} missioni · ${bonusCount()} obiettivi secondari${epithet(carriedFame()) ? ` · vi chiamano ${epithet(carriedFame())}` : ''}`)
    full('Le dodici province', () => show('province'), `conquista a mappa · ${readMarch().own.length}/${PROVINCES.length}`)
    heading('Battaglia')
    menuButton('Nuova conquista', () => { app.newMode = 'conquista'; show('difficolta') }, 'abbatti la rocca del computer')
    full('Partite rapide', () => show('rapide'), 'dieci minuti, quattro obiettivi diversi')
    full('Sfida della settimana', () => show('sfida'), `uguale per tutti · ancora ${daysLeft()} giorni`)
    menuButton('Assedio a ondate', () => { app.newMode = 'solo'; show('difficolta') }, 'solo difesa')
    menuButton('Indietro', () => show('titolo'))
  } else if (app.screen === 'imprese') {
    renderDeeds()
  } else if (app.screen === 'crea') {
    menuButton('Piante di castello', () => show('piante'), 'conserva i tuoi castelli, espugna quelli degli altri')
    menuButton('Editor di mappe', () => openEditor(), 'disegna il terreno')
    menuButton('Indietro', () => show('titolo'))
  } else if (app.screen === 'rapide') {
    for (const id of QUICK_IDS) menuButton(QUICK[id].name, () => startQuick(id), QUICK[id].about + (records()[`q-${id}`] ? ` · record ${clockText(records()[`q-${id}`])}` : ''), MENU_ART[id])
    menuButton('Indietro', () => show('gioca'))
  } else if (app.screen === 'sfida') {
    renderWeekly()
  } else if (app.screen === 'dispositivi') {
    renderDevices()
  } else if (app.screen === 'governo') {
    card.classList.add('wide')
    renderGovern(card, popupHost)
    menuButton('Chiudi', () => show(null))
  } else if (app.screen === 'pagina') {
    card.classList.add('wide')
    openPage(card)
    menuButton('Indietro', () => show(null))
  } else if (app.screen === 'rivedi') {
    card.classList.add('wide')
    renderReplay(card, app.game, me())
    menuButton('Chiudi', () => show(null))
  } else if (app.screen === 'titolo') {
    if (app.hasGame) resumeCard()
    else if (!begun()) menuButton('Prima partita', startFirst, 'cinque minuti: vi si spiega tutto giocando', MENU_ART['Addestramento'])
    const l = lastSetup()
    menuButton('Subito in battaglia', playNow, l.mode === 'solo' ? `assedio a ondate, ${DIFFICULTY[l.difficulty].name.toLowerCase()}` : `contro ${l.lords.map(k => LORDS[k].name).join(', ')}${l.desert ? ', nel deserto' : ''}`)
    menuButton('Gioca', () => show('gioca'), 'addestramento, campagna, province, battaglie')
    // data-solo: pagine che bloccano rete e WebRTC
    if (!('solo' in document.documentElement.dataset)) full('Multigiocatore', () => show('multi'))
    full('Crea', () => show('crea'), 'castelli e mappe')
    menuButton('Salvataggi', () => { savedFrom = 'titolo'; show('salvataggi') })
    menuButton('Enciclopedia', () => show('enciclopedia'))
    menuButton('Imprese', () => show('imprese'), `${DEEDS.filter(d => d.id in deedsDone()).length}/${DEEDS.length} compiute`)
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
    // le voci minori stanno a due a due
    ;[...card.querySelectorAll('button')].slice(-4).forEach(b => b.classList.add('half'))
    card.classList.add('two')
    if (APP) menuButton('Esci dal gioco', () => { save(); close() }, '', 'ponte')
    menuButton(`© ${YEAR} ${OWNER}`, openNotice, 'copyright e licenza')
  } else if (app.screen === 'enciclopedia') {
    card.classList.add('wide')
    fill((m, box) => m.renderCodex(box))
    menuButton('Indietro', () => show(app.back))
  } else if (app.screen === 'salvataggi') {
    renderSaves()
  } else if (app.screen === 'trattative') {
    renderTalks()
  } else if (app.screen === 'piante') {
    renderPlans()
  } else if (app.screen === 'province') {
    renderMarch()
  } else if (app.screen === 'campagna') {
    renderJourney(card, unlocked(), startMission, startOther)
    menuButton('Indietro', () => show('gioca'))
  } else if (app.screen === 'difficolta') {
    if (app.newMode === 'solo') {
      peopleChoice()
      heading('Difficoltà')
      for (const [k, d] of Object.entries(DIFFICULTY)) menuButton(d.name, () => start(k as Difficulty), d.about)
    } else {
      card.classList.add('wide')
      lordChoices(app.foes, DEMO ? TRIAL.lords.length : MAX_REALMS - 1)
      peopleChoice()
      menuButton('Inizia', () => start(app.easy ? 'facilissimo' : LORDS[app.foes[0]].level, [...app.foes]), `contro ${app.foes.map(l => LORDS[l].name).join(', ')}`, 'catapulta')
      card.lastElementChild!.classList.add('begin')
    }
    heading('Regole')
    const from = card.childElementCount, all = mapList(), now = all.find(m => m.id === app.mapChoice) ?? all[0]
    if (app.newMode !== 'solo') {
      choice('Difficoltà', app.easy ? 'molto facile: avversari lenti, scorte abbondanti' : 'quella del signore', () => app.easy = !app.easy)
      aimChoice()
    }
    choice('Terreno', terrainName(), () => app.desert = !app.desert)
    choice('Mappa', now.name, () => app.mapChoice = all[(all.indexOf(now) + 1) % all.length].id)
    if (!app.mapChoice.startsWith('tua:')) choice('Dimensioni', (n => app.wide ? `grande: ${n} × ${n} caselle, regni lontani e più luoghi da contendere` : `piccola: ${n} × ${n}, partite più brevi`)(sideFor(app.wide, app.newMode === 'solo' ? 1 : 1 + app.foes.length)), () => app.wide = !app.wide)
    fogChoice()
    supplyChoice()
    agesChoice()
    // le regole a due a due, sotto alle scelte che contano
    card.classList.add('two')
    ;[...card.children].slice(from).forEach(b => b.classList.add('half'))
    menuButton('Indietro', () => show('gioca'))
  } else if (app.screen === 'pausa') {
    menuButton('Riprendi', () => show(null))
    if (enemies(app.game, me()).length) menuButton('Trattative', () => show('trattative'), 'tregue, tributi e aiuti')
    if (!app.net) menuButton('Salvataggi', () => { savedFrom = 'pausa'; show('salvataggi') })
    menuButton('Fotografia', openPhoto, 'il campo senza comandi, da salvare o mandare')
    menuButton('Enciclopedia', () => show('enciclopedia'))
    menuButton('Come si gioca', () => show('aiuto'))
    menuButton('Opzioni', () => show('opzioni'))
    menuButton(app.net ? 'Abbandona la partita' : 'Menu principale', () => { if (app.net) leave(); else save(); show('titolo') })
  } else if (app.screen === 'aiuto') {
    paragraph(`Conquista, cooperativa e sfida: abbatti la rocca avversaria senza perdere la tua. Assedio: resisti a ${WAVES} ondate.`)
    paragraph('Boscaioli e cave vanno vicino a bosco e roccia. Gli orti danno pane: senza, la gente se ne va. Le case aumentano gli abitanti.')
    paragraph('Picchieri contro la cavalleria, balestrieri contro le corazze. Le macchine escono dall\'Officina e richiedono più abitanti. Ferma le torri d\'assedio prima che raggiungano le mura.')
    paragraph('Clicca un edificio per le sue azioni: caserma e officina reclutano. Le reclute si schierano al campo di Marte.')
    paragraph('Pane: orti, oppure fattoria → mulino → forno, che rende molto di più. Le truppe chiedono armi: arcaio, lanciaio, miniera e fabbro. Il mercato compra e vende.')
    paragraph('Le mura abbattute lasciano una breccia: ci si passa piano finché restano le macerie. Una macchina nemica sotto il 40%, colpita in mischia, passa a voi se avete uomini liberi. Con una prigione la mischia può fare prigionieri: lavorano, oppure si riscattano o si accolgono.')
    paragraph('Il vostro signore dà forza e coraggio a chi gli sta vicino: se cade, l’animo crolla per due minuti. Chi è circondato e in minoranza fugge verso la rocca; i veterani e chi sta sulle mura resistono.')
    paragraph('Assedio: una dozzina di uomini disposti in cerchio attorno a un castello taglia raccolti e carovane. Chi è dentro resiste col granaio, tenta una sortita o tratta. I signori affamati si arrendono.')
    paragraph('Villaggi, dogane e scavi rendono a chi li tiene: portateci qualche soldato e restate soli per dieci secondi. Le trattative sono nel menu di pausa, i mercenari e le piante nel riquadro della rocca. L’esploratore vede lontano nella nebbia.')
    paragraph('Reclute: “×1” passa a 5 o 10 per tocco. Escono una alla volta, si pagano quando escono e la coda si annulla toccandola. In solitaria “1×” raddoppia la velocità; in pausa si possono dare ordini.')
    paragraph('Gli avvisi rossi portano dove si combatte. Sul telefono, tenendo premuto su un soldato, un edificio o il terreno i comandi si aprono attorno al dito.')
    paragraph('Sulle mura si sale solo dalle scale: vanno accanto a un muro, con una casella libera ai piedi. In quota si passa anche sopra le porte. Dal riquadro del muro, “Scala” la mette nel punto migliore.')
    paragraph('Muri, porte e torri si migliorano dal loro riquadro, un pezzo alla volta o tutto il giro: i merli danno il 35% di resistenza in più, i beccatelli l’80%. Le porte si aprono da sole ai vostri; nessuno si ferma sotto l’arco o sul ponte. D’inverno i fossati gelano: dal loro riquadro si rompe il ghiaccio, per un minuto.')
    paragraph('Porte e torri si possono mettere anche sopra un muro già in piedi. Ogni costruzione si annulla per dodici secondi, con rimborso pieno: pulsante Annulla, o Ctrl+Z.')
    paragraph('“Accerchia” dispone gli uomini in cerchio attorno alla rocca nemica: ne servono tredici. A fine partita “Rivedi la partita” mostra mappa e grafici.')
    paragraph('Acqua: nelle mappe “Il fiume” e “Le coste” si passa dai guadi, piano, o dai ponti di pietra; chi tiene un ponte incassa e rallenta i nemici. Il porto pesca, manda navi mercantili e sbarca dieci uomini per barca: scegliete “Sbarco” e toccate la riva d’arrivo.')
    paragraph('Incendi: le scintille saltano da un tetto all’altro, più lontano sottovento. Con un pozzo o una riva vicini i popolani fanno la spola coi secchi. Di ciò che brucia fino in fondo resta un rudere nero: rifare lì lo stesso edificio costa la metà.')
    paragraph('Abbordaggi: dal porto, “All’abbordaggio” manda le galee a lanciare i rampini invece che a tirare. Dieci uomini per galea, tre su una nave mercantile, più quelli che una barca sta sbarcando: chi resta in piedi si prende la barca e il carico. In porto uomini e scafo si rifanno.')
    paragraph('Frecce incendiarie: con arcieri o balestrieri scelti, il pulsante le accende. Fermi, tirano da soli su tetti, palizzate e navi a portata; ogni freccia consuma un poco di legno, e con la pioggia restano spente. I tetti di tegole, dal riquadro di una casa, ne salvano tre su quattro.')
    paragraph('Campana (dalla rocca, o tasto K): la gente lascia il lavoro, si chiude nella rocca e tira sassi a chi si avvicina. Finché suona non si produce niente. Passato il pericolo tace da sola; volendo, suona da sola quando arriva il nemico.')
    paragraph('Cantiere navale: in riva alla stessa acqua del porto. Le galee si rifanno quattro volte più in fretta, rientrano da sole se sono malconce, e ne potete armare cinque. Lì si preparano scafo ferrato, remi nuovi, balista doppia e pelli bagnate, per tutta la flotta.')
    paragraph('Squadra antincendio: dal riquadro del pozzo. Tre uomini accorrono per primi, da più lontano, spengono il doppio dei popolani e non smettono quando suona la campana.')
    paragraph('Borghi: tre case entro otto caselle da una taverna fanno arrivare la gente più in fretta; da una cappella alzano l’animo; da un mercato portano oro. Contano al massimo due borghi per tipo, e un’insegna colorata li distingue.')
    paragraph('Costa: il faro vede lontano, tira pece accesa sulle navi e guida i mercanti; le torri con la balista vicino al faro colpiscono le barche da più lontano. Dal cantiere, la catapulta di prora batte le mura in riva dalle galee ferme, e chi sbarca sotto un muro ci appoggia le scale d’assedio.')
    paragraph('Ospedale da campo: chi cade entro trentadue caselle, più o meno una volta su due è solo ferito. Resta a terra due minuti; quando il nemico si allontana i monaci lo caricano sulla carretta, e dopo trentacinque secondi di letto torna coi suoi gradi. Sei letti per ospedale. Macchine, mercenari e chi cade in acqua non si salvano.')
    paragraph('Carovane: dal mercato si manda un carro da un alleato, in un luogo del contado o alle terre di confine; torna con l’oro, tanto di più quanto più è lunga la strada. Può partire con una scorta, o gliela si dà dopo: scegliete dei soldati e toccate il carro. Chi ferma una carovana nemica si prende il carico.')
    paragraph('Porto fortificato: dal suo riquadro, prima il molo di pietra, che i brulotti non incendiano, poi una balista che tira su navi e uomini. I fari vostri e degli alleati che si vedono fra loro si passano i segnali di fuoco: tutti sanno delle navi in arrivo, e le galee libere vanno loro incontro.')
    paragraph('Fiere di stagione: a ogni cambio di stagione un mercante si ferma in un vostro borgo per poco più di un minuto. Toccate il ritrovo del borgo per comprare: sementi e destrieri in primavera, spezie e falconi d’estate, acciaio di Damasco e teriaca d’autunno, pellicce e reliquie d’inverno.')
    paragraph('Feriti lontano da casa: anche l’accampamento cura. Due monaci, tre letti, chi cade entro diciotto caselle: più piano dell’ospedale, ma sta dove si combatte.')
    paragraph('Briganti: tra i regni nascono covi che assaltano le carovane di tutti, e ingrassano. Battuta la banda, chi resta otto secondi davanti alla grotta si prende il bottino, e le strade tornano sicure per un po’.')
    paragraph('Locande di posta: una a mezza strada, vostra o di un alleato, dà cavalli freschi, rimette in sesto il carro e lascia un po’ d’oro in più. Entro quindici caselle i briganti non attaccano.')
    paragraph('Gare: a ogni fiera di stagione, dal ritrovo del borgo, si manda un campione al tiro con l’arco o alla lotta. Si paga l’iscrizione; a ogni prova si guarda che cosa accade e si sceglie la mossa. Chi vince prende la coppa e sale di grado.')
    paragraph('Assedio notturno: col buio, “Passo silenzioso” fa muovere i soldati a piedi piano e senza lumi. Li sente solo chi è vicino: nei cerchi rossi si è scoperti. Sotto un muro lanciano i rampini, che reggono tre quarti di minuto; sui tetti appiccano il fuoco; il primo colpo vale quasi doppio.')
    paragraph('Torce e sortite: dalla rocca o da una porta si accendono le torce sulle mura, che consumano legno ma ridanno la vista alle sentinelle. Dallo stesso riquadro, di notte, otto uomini escono in silenzio a guastare le macchine del nemico.')
    paragraph('Capibanda: ogni covo ha un capo con un nome; toccate il covo per sapere chi è e quanto vale. Preso il covo, è vostro prigioniero: taglia, soldo o giuramento. Oppure lo si paga: per quattro minuti lascia passare i vostri carri e vi dà metà di quel che ruba agli altri.')
    paragraph('Caselli: sulla strada, ad almeno tredici caselle dalle rocche. I viandanti pagano secondo la tariffa e secondo quanto la strada è sicura; le carovane straniere pagano a ogni passaggio. La strada si tiene sicura con una pattuglia, e lì attorno i briganti non toccano i vostri carri.')
    paragraph('Campioni ospiti: alla fiera arrivano anche i campioni dei signori vicini. Batterli costa di più, rende di più e guasta l’umore ai loro. Ogni tanto invitano il vostro.')
    paragraph('Parola d’ordine: da “Trattative” una spia può rubarla. Per quasi tre minuti le sentinelle sospettano meno di chi striscia, e di notte, a sette caselle da una porta, basta dirla per farsi aprire. Vale una volta sola. Contro chi ve l’ha rubata, cambiatela dalla rocca.')
    paragraph('Canile: due cani fanno la ronda attorno alle mura e sentono sabotatori e soldati in silenzio fino a otto caselle, torce o non torce. Chi striscia può gettare un pezzo di carne: per venticinque secondi non sentono altro.')
    paragraph('Leghe: da “Trattative” ci si allea a tempo, si riscuote o si paga un tributo a rate, e con un alleato si decide la rocca da assediare insieme. Due cerchie di mura una dentro l’altra danno un cortile in cui ripiegare quando cade quella di fuori.')
    paragraph('Ogni popolo ha una manovra, nel riquadro dei soldati scelti (tasto M): carica dei cavalieri, muro di scudi del Nord, finta fuga della steppa, mezzaluna ottomana. Le picche e gli scudi serrati fermano la carica.')
    paragraph('Duello: scegliete il vostro signore, portatelo davanti alle mura avversarie e sfidate il loro. Nessuno s’intromette; chi perde torna a casa ferito, i suoi si perdono d’animo e paga un riscatto. Chi rifiuta ci rimette la faccia.')
    paragraph('Gli edifici prendono ordini dal loro riquadro. Granaio: razioni e scorta intoccabile. Forno: tipo di pane. Ogni produzione ha un limite, oltre il quale gli operai fanno altro o il mercato vende il di più. Taverna: mescita, giri di bevute, dicerie. Cappella: decima e veglia d’armi. Prigione: lavori, confidenze ed esecuzioni in piazza, che danno ai vostri odio per il nemico e a lui un motivo in più. Caserma: addestramento svelto o severo. Poi doppi turni, lame affilate, leva contadina, erbe e gogna.')
    paragraph('Taverna, cappella e campo di Marte offrono banchetti, processioni e tornei. Col mercato aperto, ogni quattro minuti è giorno di fiera.')
    paragraph('Taverne (consumano pane) e cappelle alzano l’animo. I giardini pure, ma si lavora meno; le gogne al contrario.')
    paragraph('Fossa di pece: invisibile al nemico, prende fuoco quando ci passa sopra e hai un arciere o balestriere a tiro.')
    paragraph('I soldati salgono su mura e torri: ordina loro di andarci. Lassù tirano più lontano e sono riparati.')
    paragraph('Notte, pioggia e inverno contano: al buio si vede e si tira meno, la pioggia spegne il fuoco e rallenta macchine e cavalli, il gelo rende i fossati attraversabili. Dalle colline si tira più lontano; nel bosco non si è visti e il primo colpo vale di più; il fango rallenta. Con tiratori selezionati le colline hanno il bordo chiaro; accanto a ciascuno un segno dice se è in altura, nascosto o nel fango.')
    paragraph('Con i nemici a pochi passi non si alzano né si riparano mura e torri. Chi cade in battaglia manca al borgo, e dopo un quarto d’ora la guerra logora: la gente torna più piano e le pietre cedono prima. Il computer si accampa fuori tiro, apre una breccia e assalta tutto insieme.')
    paragraph('Lontano da casa l’esercito mangia da un accampamento o da una salmeria, che fa la spola da sola. Chi non mangia si indebolisce; chi combatte a lungo si stanca e va fatto riposare.')
    paragraph('Assedio: il pavese ripara dai tiri, il geniere scava una mina sotto le mura (30 secondi, ma un geniere avversario la scopre), catapulte e trabucchi cambiano munizioni. Il sabotatore passa le mura di notte e apre una porta. Il difensore ha massi, olio, pali, trappole, bracieri e soccorsi.')
    paragraph('Dal quarto minuto la rocca offre una dottrina, una sola per partita. Se il signore cade gli succede un erede con una dote diversa. Le spie si mandano da Trattative e partono da una taverna.')
    paragraph('PC: clic sinistro o riquadro per selezionare, clic destro per muovere e attaccare; trascina col destro (o WASD) per la vista, rotella per lo zoom, Q ed E per girare la vista, R ed F per inclinarla (o trascina con la rotella premuta), H per abbassare le mura, spazio sulla rocca, P pausa.')
    paragraph('Telefono: tocca un soldato, poi la destinazione; trascina e pizzica per la vista, gira due dita per ruotarla. Per costruire scegli l’edificio, spostalo col dito e conferma. Mura, fossati e pece si tracciano trascinando: i due capi si correggono, e con due dita si sposta la vista.')
    menuButton('Indietro', () => show(app.back))
  } else if (app.screen === 'opzioni') {
    const half = (from: number) => [...card.children].slice(from).forEach(b => b.classList.add('half'))
    card.classList.add('two')
    heading('Suono')
    let from = card.childElementCount
    const toggle = (name: string, key: 'music' | 'sfx' | 'voices') =>
      choice(name, settings[key] ? 'sì' : 'no', () => { settings[key] = !settings[key]; saveSettings() })
    toggle('Musica', 'music')
    toggle('Effetti sonori', 'sfx')
    toggle('Voci dei signori', 'voices')
    half(from)
    heading('Grafica')
    from = card.childElementCount
    choice('Vista', settings.view === '3d' ? '3D: si gira e s’inclina' : 'fissa', () => { settings.view = settings.view === '3d' ? '2d' : '3d'; saveSettings(); if (settings.view === '2d') { release(sharpen()); void fetchSheets() } })
    if (settings.quality === 'alta') choice('Memoria grafica', ['piena: tutti i dettagli', 'media: consigliata sui tablet', 'leggera: per i tablet meno recenti'][light], () => { setLight((light + 1) % 3 as 0 | 1 | 2); save(); location.reload() })
    choice('Fotogrammi', CAP_NAMES[settings.fps] ?? CAP_NAMES.auto, () => { settings.fps = CAPS[(CAPS.indexOf(settings.fps) + 1) % CAPS.length]; saveSettings() })
    choice('Contatore di fotogrammi', settings.meter ? 'visibile' : 'nascosto', () => { settings.meter = !settings.meter; saveSettings() })
    menuButton('Qualità grafica', () => {
      settings.quality = settings.quality === 'alta' ? 'bassa' : 'alta'
      saveSettings(); save()
      location.reload()
    }, settings.quality === 'alta' ? 'alta (tocca per la bassa)' : 'bassa (tocca per l’alta)')
    half(from)
    heading('Lettura')
    from = card.childElementCount
    if (TONGUES && !app.net) menuButton('Lingua', () => { save(); switchTongue() }, 'italiano · tap for English')
    choice('Testi', settings.large ? 'grandi' : 'normali', () => { settings.large = !settings.large; saveSettings(); document.body.classList.toggle('large', settings.large); measure() })
    // in rete non si ricarica: la stanza andrebbe persa
    if (!app.net) menuButton('Colori dei regni', () => { settings.distinct = !settings.distinct; saveSettings(); save(); location.reload() }, settings.distinct ? 'distinti anche per i daltonici' : 'consueti (tocca per tinte più distinte)')
    half(from)
    heading('Partita')
    from = card.childElementCount
    choice('Aiuto dopo due sconfitte', settings.help ? 'sì: nella campagna, stessa missione più mite' : 'no', () => { settings.help = !settings.help; saveSettings() })
    if (!app.net) menuButton('Velocità', () => { setSpeed(app.speed === 1 ? 2 : app.speed === 2 ? .5 : 1); renderMenu() }, `×${app.speed}`)
    menuButton('Minimappa', () => { app.showMap = !app.showMap; $('minimap').hidden = !app.showMap; renderMenu() }, app.showMap ? 'visibile' : 'nascosta')
    half(from)
    const fault = log.last()
    if (fault) menuButton('Ultimo guasto', () => {
      const text = [fault.when, fault.what, fault.load, fault.device].join('\n')
      void navigator.clipboard?.writeText(text).then(() => toast('Copiato: incollatelo a chi vi aiuta'), () => alert(text))
    }, `${new Date(fault.when).toLocaleString('it-IT')} · tocca per copiare i dettagli`)
    if (app.back === 'titolo') menuButton('Altro dispositivo', () => show('dispositivi'), 'porta i progressi dal computer al telefono, o viceversa')
    menuButton('Indietro', () => show(app.back))
  } else if (app.screen !== 'rapporto') {
    renderLobby()
  } else {
    const s = app.game.s.players[me()], target = app.game.moraleTarget(me())
    paragraph(`Animo ${Math.floor(s.morale)}, tende a ${target}.`)
    paragraph(app.game.mood(me()).map(([name, v]) => `${name} ${v > 0 ? '+' : ''}${v}`).join(' · '))
    paragraph(`Produzione ×${app.game.zeal(me()).toFixed(2)} (gogne e giardini).`)
    paragraph(target >= 50 ? (s.pop < app.game.housing(me()) ? 'Arrivano nuovi abitanti.' : 'Case piene.') : 'La popolazione non cresce.')
    paragraph(`Abitanti ${Math.floor(s.pop)}/${app.game.housing(me())} · al lavoro ${app.game.workers(me())} · soldati ${app.game.soldiers(me()).length}`)
    menuButton('Governo', () => show('governo'), 'razioni, limiti, dazi, feste')
    menuButton('Tasse', () => { const v = (s.tax + 1) % 4; act({ k: 'tax', v }); s.tax = v; renderMenu() }, TAXES[s.tax])
    menuButton('Chiudi', () => show(null))
  }
}

// --- salvataggi ---
export let savedFrom: Screen = 'titolo'
function loadGame(next: Game | null) {
  if (!next) return toast('Salvataggio non valido')
  if (app.net) leave()
  stopTutorial()
  app.game = next
  app.hasGame = !next.s.over
  veil()
  setPaused(false)
  forget()
  centre()
  save()
  show(null)
}
function renderSaves() {
  const label = () => `${app.game.s.province ? provinceOf(app.game.s.province)?.name : app.game.s.mission !== undefined ? MISSIONS[app.game.s.mission].name : app.game.s.mode === 'solo' ? 'Assedio' : 'Conquista'} · minuto ${Math.floor(app.game.s.time / 60)}`
  for (let n = 1; n <= SLOTS; n++) {
    const slot = readSlot(n)
    paragraph(`Casella ${n}: ${slot ? `${slot.label}, ${slot.date}` : 'vuota'}`)
    const image = safe(slot?.image)
    if (image) $('card').append(Object.assign(document.createElement('img'), { src: image, alt: '', className: 'shot' }))
    if (slot) menuButton(`Carica la casella ${n}`, () => loadGame(restore(slot.state)))
    if (app.hasGame) menuButton(`Salva nella casella ${n}`, () => {
      toast(writeSlot(n, app.game.s, label(), lastPortrait()) ? 'Partita salvata' : 'Archivio pieno o non disponibile')
      renderMenu()
    })
  }
  if (app.hasGame) menuButton('Esporta su file', () => download('emberfief.json', app.game.s))
  menuButton('Importa da file', () => void upload().then(data => { if (data) loadGame(restore(data)) }))
  menuButton('Indietro', () => show(savedFrom))
}

export const menuButtons = { rapporto: button('menu', 'Rapporto', '', () => show('rapporto')), menu: null as unknown as HTMLButtonElement }
button('menu', 'Pausa', '', () => {
  setPaused(!app.paused)
  if (app.net?.role === 'client') app.net.link.send({ t: 'pause', v: app.paused })
}).id = 'pause'
export function setSpeed(v: number) {
  app.speed = v
  $('speed').innerHTML = `${String(v).replace('0.5', '½')}×<small></small>`
  $('speed').classList.toggle('on', v !== 1)
}
const pace = button('menu', '1×', '', () => setSpeed(app.speed === 2 ? 1 : 2))
pace.id = 'speed'
pace.setAttribute('aria-label', 'Velocità')
menuButtons.menu = button('menu', 'Menu', '', () => show('pausa'))
$('again').onclick = () => {
  if (app.net?.role === 'host') {
    app.game = new Game(undefined, app.game.s.difficulty, app.game.s.mode, { lords: app.game.s.bots?.map(b => b.lord), humans: app.game.s.humans, desert: app.game.s.desert, size: app.game.s.size, rules: app.game.s.rules, aim: app.game.s.aim })
    app.net.id = Math.random()
    forget(); centre()
    for (const seat of app.net.seats.keys()) welcome(seat)
  } else if (!app.net && app.game.s.mission !== undefined) { startMission(app.game.s.mission)
  } else if (!app.net && app.game.s.other !== undefined) { startOther(app.game.s.other)
  } else if (!app.net && app.game.s.training) { if (app.game.s.lesson === 4) startFourth(); else if (app.game.s.rules?.tactics) startThird(); else if (app.game.s.rules?.war) startLesson(); else if (app.game.s.mode === 'solo') startFirst(); else startTraining()
  } else if (!app.net && app.game.s.quick) { startQuick(app.game.s.quick.id)
  } else if (!app.net && app.game.s.week !== undefined) { app.hasGame = false; app.game = new Game(); show('sfida')
  } else if (!app.net && app.game.s.province) { app.hasGame = false; app.game = new Game(); show('province')
  } else if (!app.net && app.game.s.fort) { challenge(app.game.s.fort)
  } else if (!app.net) { app.newMode = app.game.s.mode; app.hasGame = false; app.game = new Game(); show('difficolta') }
}

$('review').onclick = () => show('rivedi')
$('page').onclick = () => show('pagina')
/** La pagina miniata di questa partita. */
function openPage(card: HTMLElement) {
  const s = app.game.s, own = s.stats[me()], side = s.other !== undefined ? OTHERS[s.other] : undefined, fact = s.mission !== undefined ? HISTORY[s.mission] : s.other !== undefined ? HISTORY[s.other] : undefined
  // il campo di adesso fa da miniatura: il foglio 3D si copia solo appena dipinto
  const shot = document.createElement('canvas'), sheet = eye.on && app.scene ? $('tre') as HTMLCanvasElement : canvas
  if (eye.on && app.scene) { app.scene.lens.clean = true; app.scene.draw(app.game, cam, innerWidth, innerHeight, pixelRatio(), new Set(), [], clock, null, me()); app.scene.lens.clean = false }
  else draw(ctx, app.game, cam, innerWidth, innerHeight, canvas.width / innerWidth, new Set(), [], clock, null, me())
  shot.width = sheet.width; shot.height = sheet.height
  shot.getContext('2d')?.drawImage(sheet, 0, 0)
  const page = document.createElement('canvas'), won = s.mode !== 'solo' ? s.winner === app.game.team(me()) : s.over === 'vittoria', past = memoir()
  page.className = 'page'
  page.setAttribute('role', 'img')
  const deeds = { title: side?.name ?? (s.mission !== undefined ? MISSIONS[s.mission].name : s.province ? provinceOf(s.province)!.name : s.quick ? QUICK[s.quick.id].name : 'Cronaca di una guerra'), where: fact && `${fact.place}, ${fact.year}`, you: side?.you ?? fact?.you,
    won, time: s.time, foes: s.bots?.map(b => LORDS[b.lord].name) ?? [], ...past, fell: !app.game.s.buildings.some(b => b.kind === 'rocca' && b.owner === me()), lost: own.lost, recruited: own.recruited, razed: own.razed, pop: s.players[me()].pop }
  illuminate(page, deeds, shot)
  page.setAttribute('aria-label', tell(deeds).join(' '))
  card.append(page)
  menuButton('Salva la pagina', async () => {
    const blob = await new Promise<Blob | null>(done => page.toBlob(done, 'image/jpeg', .92))
    if (!blob) return toast('Pagina non riuscita')
    const file = new File([blob], 'cronaca.jpg', { type: 'image/jpeg' })
    if (coarse && await share({ files: [file] })) return
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name })
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    toast('Pagina salvata')
  })
}
$('undo').onclick = () => act({ k: 'undo' })
$('skip').onclick = () => {
  if (tipping) return closeTip(app.game)
  stopTutorial(); $('tutorial').hidden = true }
$('next').onclick = () => startMission(app.game.s.mission! + 1)
