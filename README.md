# Emberfief

Gioco originale di castelli e assedi per browser (PC e mobile). Nome del repository provvisorio.

**[▶ Gioca ora](https://rickbortcost.github.io/StronBort-Crusader/)**

```bash
npm install
npm run dev     # sviluppo
npm test
npm run build   # dist/
npm run test:ui # prove dell'interfaccia (dopo la build; serve `npx playwright install chromium`)
```

**Obiettivo:** abbattere la rocca avversaria (*Conquista*, contro uno fino a cinque signori, o in rete fino a sei). *Assedio a ondate*: resistere a 8 ondate.

| Azione | PC | Mobile |
|---|---|---|
| Spostare la vista | trascinare col destro, WASD, frecce | trascinare (con Muro o Demolisci: due dita) |
| Zoom | rotella | pizzico |
| Costruire | scegliere e cliccare | scegliere e toccare |
| Azioni di un edificio | clic sinistro | tocco |
| Selezionare soldati | clic o riquadro col sinistro (Maiusc aggiunge) | tocco |
| Muovere / attaccare | clic destro | tocco sulla destinazione |
| Menù rapido | — | tenere premuto su soldato, edificio o terreno |
| Velocità 1×/2× (in solitaria) | pulsante in alto, `+` e `-` | pulsante in alto |
| Menu / pausa (si danno ordini) | Esc, P | pulsanti in alto |
| Categorie / rocca | 1-5 / spazio | schede / minimappa |

**Menu:** dietro c'è il castello dell'ultima partita, fermo in qualità bassa o se il sistema chiede meno animazioni; «Continua» ne mostra il ritratto e «Subito in battaglia» riparte con le ultime scelte. La campagna si percorre su una pergamena, gli avversari si scelgono a carte e l'**enciclopedia** ha una scheda per ogni guerriero, macchina, edificio e signore. Le immagini del gioco arrivano in sottofondo mentre si guarda il menu.

Le reclute si ordinano a una, cinque o dieci per tocco: in **coda** escono una ogni secondo e mezzo, si pagano quando escono e aspettano se mancano i mezzi. Gli **avvisi** d'attacco portano sul posto con un tocco. Le reclute si schierano al **campo di Marte**. I soldati a piedi salgono su **mura e torri** dalle **scale**, da posare accanto a un muro (o dal riquadro del muro, nel punto migliore); in quota passano anche sopra le porte. Lassù tirano più lontano e sono riparati. Le **torri** (2×2) possono montare una **balista** che tira da sola (serve l'officina). Ogni casa ha due popolani: girano per il borgo, scappano in casa davanti al nemico e possono morire. Il **fossato** si scava una casella per volta: più abitanti liberi (e genieri) ci sono, più si va svelti; finché manca l'acqua ci si passa. *Tutto il giro* lo traccia attorno alle mura, singolo o doppio, coi ponti davanti alle porte; le **sponde di pietra** ne raddoppiano la resistenza. Va riempito per passare, le **porte** possono rovesciare olio bollente, i **genieri** passano il fossato e abbattono le mura, gli **scalatori** aprono un varco con la scala. Il **ponte levatoio** si alza e si abbassa dal suo riquadro. Accanto a una porta vi si monta: cardine sulla soglia, catene ai verricelli sopra l'arco, acqua sotto; alzato, chiude il passaggio. Mura, porte e torri si migliorano dal loro riquadro, un pezzo o tutto il giro: **merli** (resistenza ×1,35) e poi **beccatelli** con merli a coda di rondine (×1,8). Le porte si aprono da sole agli amici e nessuno si ferma nel passaggio. D'inverno i fossati **gelano** e ci si cammina sopra: si può rompere il ghiaccio, per un minuto. Le macchine possono incendiare gli edifici e il fuoco si propaga: **Ripara** lo spegne.

**Comandi militari:** riquadro a destra con i selezionati; doppio clic per tutti quelli di un tipo; `Ctrl+1…5` salva un gruppo, `1…5` lo richiama; `T` avanza attaccando (con le macchine nel gruppo si marcia **in colonna**, al loro passo, finché non si vede il nemico), `G` pattuglia, `X` ferma; formazioni a blocco, linea o larga; `V` porta dove siete attaccati; **Ai posti!** (`B`, o il pulsante che compare col nemico vicino) manda i tiratori sulle mura dal lato minacciato e la fanteria dietro alla porta. Il riquadro confronta le **forze** con quelle della rocca nemica più debole: per un assalto ne servono circa due volte e mezzo. Da caserma, officina e campo si fissa il **punto di raduno**. Chi abbatte 3 e poi 7 nemici diventa veterano (★) e colpisce più forte. In LAN, se cade il collegamento si ritenta da soli e l'host può riprendere l'ultima partita. Senza pane o con tasse alte la gente se ne va.

**Avversari:** Barone Fango (facile), Dama di Ferro (mura e catapulte), Conte Corvo (cavalleria, assalti continui), Visir delle Sabbie (difficile, ricco, trabucchi e pece), Badessa Cenere (razzia i campi e affama), Mastro Volpe (spie, sabotatori e mercenari), Pascià Orhan (ottomani), Jarl Ketil (uomini del Nord), Khan Arslan (steppa). Attaccati, mandano i tiratori sulle mura. I due difficili si radunano prima di ogni assalto, abbattono per prime le torri con balista e dopo un assedio fallito tornano più numerosi. Non si ripara con i nemici a ridosso o sotto il tiro delle loro macchine.

**Popoli:** in «Nuova conquista» e nell'assedio a ondate si sceglie chi guidare. Ottomani (reclute quasi due volte più rapide), uomini del Nord (più legno, orti anche d'inverno) e popolo della steppa (un terzo di pane in meno) hanno unità, case, mura e musica proprie.

**Campagna:** 29 missioni su fatti storici dal 773 al 1450; vinte, otto si rigiocano dalla parte opposta (`src/otherside.ts`); in quasi tutte accade a metà partita un **episodio** vero (Firuz che apre la torre di Antiochia, i massi di Morgarten). Forza e attesa degli avversari sono in `src/data.ts`, tarate con `tools/prova.ts`, un giocatore automatico. I temi musicali si rifanno con `tools/temi.py`.

**Assedi:** le mura abbattute feriscono chi è sotto e lasciano una **breccia** che si attraversa piano finché restano le macerie; ricostruirci sopra la chiude. Una **macchina nemica** sotto il 40% di resistenza, colpita in mischia, passa a voi se avete abitanti liberi. Con una **prigione** la mischia può fare **prigionieri**: aumentano la produzione, oppure si riscattano o si accolgono tra gli abitanti.

**Guerra:** ogni regno ha un **signore** in campo che dà forza e coraggio a chi gli sta vicino; se cade, l'animo crolla per due minuti. I soldati circondati e in minoranza **fuggono**; veterani e uomini sulle mura resistono. Una dozzina di uomini in cerchio **accerchia** un castello: niente carovane, raccolti quasi fermi. Chi è dentro resiste col **granaio**, tenta una **sortita** o tratta; i signori affamati offrono la resa.

**Arte della guerra:** di **notte** si vede e si tira meno lontano, la **pioggia** spegne gli incendi, l'**inverno** gela i fossati; le **colline**, in rilievo vero, allungano il tiro, il **bosco** nasconde. Chi assedia ha pavesi, mine, tre munizioni per i trabucchi, medici, accampamenti e sabotatori; chi difende ha palizzate, pali, trappole, massi, bracieri per le frecce di fuoco, contromine e soccorsi. Lontano da casa servono **viveri** (accampamento o salmeria, che viaggia da sola) e riposo: si disattiva nelle opzioni ed è spento nei gradi facili. Dal quarto minuto si sceglie una **dottrina**; dalla taverna partono le **spie**; al signore caduto succede un **erede**. Oltre alla rocca si può vincere per oro, prestigio o luoghi contesi. Con i nemici a ridosso non si alzano mura; chi cade manca al borgo e, dopo un quarto d'ora, la **guerra logora** entrambi. Il computer pianta il campo fuori tiro, concentra le macchine su un tratto, mina, e assalta dalla breccia. Tutto si impara nella **terza lezione**.

**Governo e fama:** *Rapporto → Governo* riunisce razioni, scorte, limiti, dazi, feste e azioni di tutti gli edifici (`src/govern.ts`). Ogni scelta muove la **fama** (`src/fame.ts`): il giusto ha più abitanti e tregue più facili, il crudele tributi e nemici impauriti. Banchetti, processioni ed esecuzioni hanno palco, tamburi, folla e musica propri. Assediato, il nemico si arrende prima a chi ha fama di giusto; la fama passa, sbiadita, da una missione della campagna all’altra. Si impara nella **quarta lezione**. Dal campo di Marte si scende **in lizza** (`src/joust.ts`): si scelgono campione, avversario e posta, poi tre corse in cui si decide dove puntare la lancia ascoltando gli scudieri.

**Codice dell'interfaccia:** lo stato sta in `src/app.ts`; `launch`, `menu`, `panel`, `input`, `hud`, `session` e gli altri moduli lo leggono, `src/main.ts` tiene solo il giro dei fotogrammi. Le battute stanno in `src/boasts.ts`, `src/banter.ts` e `src/story.ts`: tono serio, niente facezie né anacronismi, e i fatti citati devono essere documentati. Si incidono con `tools/voci.py`; quelle senza incisione si leggono soltanto.

**Mondo:** villaggi, dogane e scavi rendono a chi li tiene. Ogni pochi minuti un **evento** chiede una scelta. Dal menu di pausa si **tratta**: tregue, tributi, aiuto di un signore contro un altro, tradimenti. Dalla rocca si assoldano **mercenari**, pagati in oro e subito pronti. Dove i signori sono almeno due hanno **legami tra loro** (`src/intrigue.ts`): si alleano, si guastano, si fanno guerra; sulla mappa una linea d'oro o rossa, e con lettere false si può seminare zizzania. La **nebbia di guerra** è facoltativa; l'esploratore vede lontano.

**Fiumi, porti e barche:** nelle mappe *Il fiume* e *Le coste* l'acqua divide i regni (`src/fiumi.ts`). Si passa dai **guadi**, a piedi e piano, o dai **ponti di pietra**: chi ne tiene uno incassa il pedaggio e rallenta i nemici. Un **mulino** in riva gira con la ruota e macina il doppio. Il **porto** (`src/porti.ts`) pesca anche sotto assedio, manda **navi mercantili** e **sbarca** fino a trenta uomini sull'altra riva; i tiratori possono affondare le barche.

**Leghe:** da *Trattative* ci si **allea** a tempo con un signore, si pretende un **tributo a rate** o si paga la **protezione**, e con gli alleati si decide un **assedio congiunto** alla stessa rocca, ognuno dal suo lato (`src/leghe.ts`). Chi sta perdendo offre lui l'alleanza.

**Mastio a più cerchie:** due o più cinte di mura chiuse una dentro l'altra (*Tutto il giro* ha anche le misure *Mastio* ed *Esterna*). Se quella di fuori cade, **Ripiegate** porta tutti nel cortile che tiene ancora, a comando o da soli (`src/mastio.ts`).

**Guerra sull'acqua:** dal porto escono galee (caccia alle barche e tiro su chi sta a riva, con una rotta da sorvegliare), brulotti che vanno da soli contro la nave o il porto più vicino, e la catena che chiude l'imbocco finché non la si spezza (`src/flotta.ts`). Con *All'abbordaggio* le galee lanciano i rampini invece di tirare: chi resta in piedi sul ponte si prende la barca, e la nave mercantile col suo oro; in porto uomini e scafo si rifanno. Il **cantiere navale** (`src/cantiere.ts`) rifà in fretta le galee, ne fa armare due in più e le migliora tutte: scafo ferrato, remi nuovi, balista doppia, pelli bagnate. La campagna ha tre battaglie d'acqua: Costantinopoli 1203, Damietta 1249, Stirling 1297.

**Vassalli:** il signore con la rocca in pezzi, o accerchiato e senza uomini, può giurare fedeltà invece di cadere. Tiene il castello, paga la decima che scegliete e manda la leva; se lo spremete o lo lasciate solo sotto assedio, si ribella (`src/vassalli.ts`).

**Cronaca dell'assedio:** a fine partita la mappa animata ridisegna brecce, allagamenti, gallerie, sbarchi, ponti e cerchie cadute; si filtrano, si toccano per vederli da vicino (`src/fatti.ts`, `src/chronicle.ts`). *Fatene un filmato* la registra in una ventina di secondi, sul dispositivo, da scaricare o condividere.

**Mura e fossati:** *Tutto il giro* traccia in un gesto la cerchia di mura attorno alla rocca (stretta, media o larga) o il fossato attorno alle mura. Il fossato si riempie solo se tocca un fiume, un lago o un altro fossato pieno, o se ha un **pozzo** accanto: altrimenti resta asciutto, coi pali sul fondo. Chi assedia lo **colma di fascine** o ci getta una passerella, allo scoperto sotto il tiro delle mura. I **ponti levatoi** si alzano da soli quando arriva il nemico, o con un doppio tocco. La cerchia può essere **quadrata** o seguire il **terreno**: cerca creste e rive, mette le torri dove si è più esposti e taglia gli angoli. Anche i signori avversari scavano attorno al proprio castello.

**Incendi:** le scintille saltano da un tetto all'altro, più lontano sottovento (`windOf` in `src/climate.ts`: il fumo mostra dove soffia). Con un pozzo o una riva vicini i popolani fanno la spola coi secchi (`src/folk.ts`); di ciò che brucia fino in fondo resta un rudere annerito, e rifare lì lo stesso edificio costa la metà. I **tetti di tegole**, a una casa o a tutte, salvano da tre scintille su quattro.

**Frecce incendiarie:** a comando, per arcieri e balestrieri: bruciano tetti, palizzate, navi e macchine, consumano legno e sotto la pioggia restano spente (`tarred` e `light` in `src/tactics.ts`).

**Squadra antincendio:** miglioria del pozzo; tre uomini accorrono per primi e spengono il doppio (`squad` in `src/folk.ts`).

**Borghi:** tre case attorno a taverna, cappella o mercato danno più gente, animo o oro (`src/borghi.ts`).

**Costa:** il **faro** (`src/faro.ts`) avvista le navi, le brucia, guida i mercanti e allunga il tiro delle torri vicine. Le galee con la catapulta di prora battono le mura in riva; chi sbarca può appoggiare le scale ai muri.

**Ospedale, carovane, fiere:** chi cade vicino a un **ospedale da campo** (`src/ospedale.ts`) può essere solo ferito: i monaci lo raccolgono e torna in servizio. Dal mercato partono **carovane** (`src/carovane.ts`) da scortare o da assalire. A ogni stagione un mercante si ferma in un borgo con **merci rare** (`src/fiere.ts`). Il porto si **fortifica** con molo di pietra e balista, e i fari si passano i **segnali di fuoco**.

**Strade e notti:** anche gli **accampamenti** curano i feriti. Tra i regni nascono **covi di briganti** (`src/briganti.ts`) che assaltano le carovane di tutti; le **locande di posta** danno cavalli freschi e tengono lontani i ladri. A ogni fiera c’è una **gara** d’arco o di lotta (`src/gara.ts`). Di notte (`src/notte.ts`) si striscia sotto le mura coi rampini, si accendono le torce e si esce in silenzio a guastare le macchine.

**Strade e segreti:** ogni covo ha un **capobanda** con una taglia, da consegnare, assoldare o far giurare, oppure da pagare perché derubi gli altri (`src/taglie.ts`). I **caselli** rendono secondo quanto le pattuglie tengono sicura la strada (`src/strade.ts`). Alla fiera arrivano i **campioni dei signori vicini**. Una spia può rubare la **parola d’ordine** e farsi aprire una porta di notte (`src/parola.ts`); i **cani da guardia** del canile sentono chi striscia, ma si distraggono con la carne (`src/cani.ts`).

**Campana a martello:** dalla rocca, dal pulsante che compare col nemico vicino o con `K`. I popolani si chiudono nella rocca e tirano sassi; il lavoro si ferma finché il pericolo non passa (`src/campana.ts`). Può suonare da sola.

**Acque, fuoco e gallerie:** una **chiusa** su un tratto pieno allaga il campo davanti alle mura per quaranta secondi, poi lascia fango: chi c'è in mezzo arranca e le gallerie crollano, ma il fossato lì accanto resta basso finché non si riempie. Il nemico può **rompere l'argine** (genieri in metà tempo) o **avvelenare il pozzo** con un sabotatore. Le **fascine** gettate nel fossato bruciano: le accendono gli arcieri vicini a un braciere, la pece versata dalla porta o l'olio, e a fuoco spento torna l'acqua; non sotto la pioggia. Dal riquadro di una porta si alza il **barbacane**, una seconda porta oltre il ponte con due torri: lasciata come **porta esca** si chiude da sola alle spalle di chi entra. Il **catino d'ascolto** sente chi scava entro undici passi, e quattro uomini possono scendere a combattere sotto terra. Codice in `src/acque.ts`, `src/barbacane.ts`, `src/gallerie.ts`, `src/cinta.ts`.

**Al tocco:** scelto un edificio compare un'anteprima da spostare col dito e confermare. Mura, fossati e pece si tracciano trascinando: la linea si aggancia alle difese vicine, i capi si correggono, *Gira l'angolo* cambia il lato della curva. Con due dita si sposta la vista. Anche demolire chiede conferma.

**Partite rapide:** tenere il guado, scortare una carovana, abbattere il signore nemico in dieci minuti, reggere in un castello già in piedi. **Sfida della settimana:** mappa, castello e caso uguali per tutti; in classifica anche i signori del gioco, e la classifica intera si manda con un collegamento; le ultime otto settimane fanno la stagione, senza server.

**Vista 3D:** Q ed E girano di un ottavo (i quattro lati e i quattro angoli), R ed F inclinano, trascinando con la rotella premuta si gira liberamente, N raddrizza, H abbassa le mura; sul telefono si girano due dita. L'inclinazione più bassa mostra cielo, nuvole e monti. Mai sotto il terreno. *Opzioni → Vista* torna a quella fissa, usata anche dove manca WebGL2.

**Mappa:** le partite libere e in rete usano 256 × 256 caselle; *Gioca → Dimensioni* offre anche quella da 128.

**Conquista a mappa:** il proprio signore guadagna esperienza e sceglie una dote per livello.

**Imprese e fotografie:** ventiquattro traguardi si segnano a fine partita e restano nel menu; *Pausa → Fotografia* nasconde i comandi e salva il campo su carta naturale, pergamena o incisione.

**Comodità:** porte e torri si mettono sopra i muri; ogni costruzione si annulla per dodici secondi (Ctrl+Z); *Accerchia* dispone gli uomini in cerchio; a fine partita mappa animata, grafici e fino a tre **lezioni** ricavate da com'è andata (pane finito, oro fermo, pochi muri…); *Opzioni → Altro dispositivo* manda i progressi con un collegamento (si uniscono a quelli già presenti) o tutto quanto in un file.

**Lettura** (Opzioni): testi più grandi e colori dei regni distinti anche per i daltonici.

**Piante:** il proprio castello si salva come codice, si ricostruisce in un'altra partita o si condivide perché altri lo espugnino.

**Le dodici province:** conquista a mappa. I superstiti e l'oro avanzato passano alla battaglia dopo; i signori contrattaccano le province di confine. Le città hanno una **fedeltà** che segue la vostra fama: al giusto qualcuna apre le porte senza combattere, sotto un crudele insorgono, e si domano, si comprano o si perdono.

**Popolo:** taverne e cappelle alzano l'animo; giardini (+animo, −lavoro) e gogne (il contrario) sono il fattore paura. La **fossa di pece** è invisibile al nemico e si incendia se hai un arciere a tiro. Nel **deserto** gli orti crescono solo nelle oasi.

**Pannello di costruzione:** le schede seguono lo scopo (Popolo, Cibo, Risorse, Castello, Esercito, Macchine), divise in gruppi. Nella scheda Consigli il **siniscalco**, se glielo si affida, costruisce da sé case, cibo e botteghe; difese, soldati e tasse restano a chi gioca. **Consigli** dice cosa costruire adesso, guardando edifici, scorte e grado del castello (da Accampamento a Cittadella): un tocco porta la vista dove si può posare. Durante un assalto dice quale truppa ferma chi arriva, quali tiratori mandare sulle mura e quale muro riparare per primo. Sul telefono vista, pausa, velocità, rapporto e menu stanno in un solo pulsante, il braciere.

**Economia:** il pane viene dagli orti o dalla catena fattoria → mulino → forno. Le truppe chiedono armi: arcaio (archi), lanciaio (lance), miniera e fabbro (spade). Il **mercato** compra e vende a lotti e attira **carovane** cariche d'oro, da difendere lungo la strada. Le **stagioni** cambiano i raccolti; in autunno può arrivare una carestia.

**Manovre, duelli, vita del castello:** ogni popolo ha una manovra (`src/manoeuvres.ts`); i signori si sfidano davanti alle mura (`src/duel.ts`) e commentano come si gioca (`src/remarks.ts`); feste e fiere in `src/feasts.ts`.

**Ordini agli edifici:** razioni, scorte, limiti di produzione, tipi di pane, mescita, dazi, lavoro dei prigionieri, addestramento e una dozzina di azioni a tempo, in `src/bylaws.ts`.

**Cronaca miniata:** a fine partita una pagina con i momenti e i nomi, da salvare (`src/manuscript.ts`).

**Campagna:** 29 missioni in sequenza, raccontate dai signori e dal siniscalco, di raccolta, difesa e conquista, ognuna con un obiettivo secondario che dà il 4% di scorte in più nelle missioni. I progressi restano nel browser, con medaglia e tempo migliore.

**Per cominciare:** *Prima partita* dura cinque minuti e spiega tutto giocando; *Addestramento* è una guida completa contro un avversario che non attacca; il grado *Contadino* e l'opzione *molto facile* rallentano gli avversari.

**Terreno che conta:** cave e miniere sotto un monte spesso rendono fino al doppio, accanto a un sasso il solito (`src/rese.ts`, `LODE`); nelle strettoie fra i monti nasce una dogana da contendere (`gaps` in `src/world.ts`). Mentre si posa un edificio si legge quanto renderà e un cerchio ne mostra il raggio (`SCOPE`), anche toccandolo dopo. La campagna, tranne la prima missione, si gioca su questi terreni (`missionTerrain`): sempre gli stessi, ritarati con `tools/prova.ts`.

**Lupi e battuta:** d'inverno i lupi scendono sulla gente isolata; soldati e cani li ricacciano (`prowl` in `src/fauna.ts`, mai nelle missioni). Dalla capanna il signore guida una battuta: più lontano, senza sbagliare, animo in salita.

**Gradi del castello** (scelta facoltativa, spenta): da Accampamento a Cittadella ogni grado sblocca edifici (`LOCKS`), e non si torna indietro.

**Memoria grafica:** chi risparmia (media, leggera) libera i soldati non più in campo da un minuto e mezzo; la leggera non passa mai ai modelli interi e non prepara chi si potrebbe reclutare. Dove la scheda non comprime le immagini si usano grandi la metà. «Ultimo guasto» annota megabyte, compressione, minuti di pagina e ultimo segno di vita.

**Controller:** la levetta sinistra muove un puntatore che fa quel che fa il mouse, la destra sposta la vista, i grilletti avvicinano; A sceglie, X ordina, B annulla, dorsali girano, croce cambia scheda (`src/gamepad.ts`).

**Dalla simulazione al disegno** passano solo gli oggetti cambiati (`src/delta.ts`); la mappa mai. Se un messaggio si perde, si chiede lo stato intero. I monti gettano ombra e nascondono quel che sta dietro, che non si disegna (`masked` in `src/tre/eye.ts`).

**Mappe vive:** nelle partite libere e in rete ogni mappa nasce ogni volta diversa (`src/wild.ts`): monti con la neve in cima, torrenti coi guadi, foreste col sottobosco, prati fioriti; *Il canyon* ha il fiume in fondo a pareti a picco, *Le montagne* catene e pochi passi. Quote e rilievi si leggono dal terreno (`massif` in `src/land.ts`): *roccia* sale verso le cime, *rupe* è a picco. Tra i regni si passa sempre, e la mappa è speculare. Lezioni, sfida della settimana e province tengono il tracciato su cui sono tarate.

**Animali e caccia:** cervi, cinghiali e lupi vivono nei boschi, scappano dagli uomini, e le aquile girano sulle cime (`src/fauna.ts`). La **capanna dei cacciatori**, accanto al bosco, manda due uomini con l’arco a cercare selvaggina fino a trenta caselle: carne e pelli, anche d’inverno, finché ce n’è. Modelli in `tools/fauna.py`; per aggiungerne senza rifare tutto: `export3d.py`, `aggiungi3d.py`, `riduci3d.mjs --modelli`, `studio.cjs`, `aggiungi_sprite.py`.

**Mappe:** otto predefinite e un editor (esporta/importa). **Salvataggi:** tre caselle e file. 

**Qualità grafica** (Opzioni): *alta* usa WebGL, popolani in giro, giorno/notte e meteo (sul telefono solo nella vista 3D); *bassa* è più leggera e carica immagini a metà risoluzione. La versione pubblicata si può installare come app e funziona senza rete.

## Grafica

Edifici, personaggi e macchine sono modelli 3D originali, pre-renderizzati con Blender. Materiali, cielo, alberi, rocce ed erba sono scansioni di [Poly Haven](https://polyhaven.com) con licenza CC0, scaricate dallo script. Anche il terreno è reso in 3D, in lastre che si ripetono senza giunture.

Le persone (`tools/umani.py`, `tools/persone.py`) partono dai dati CC0 di [MakeHuman](http://www.makehumancommunity.org): corpo, scheletro, pelle, occhi e capelli. Tuniche e mantelli sono stoffa simulata su ogni posa; armi, elmi e scudi sono modellati qui. Prima di rendere, estrarre in `$PHOTO_DIR/umani`: [MPFB](https://extensions.blender.org/add-ons/mpfb/) nella cartella `mpfb` e il [pacchetto di base](http://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip) in `beni`. I cavalli (`tools/statua.py`, `tools/cavallo.py`) partono dalla scansione CC0 [Horse Statue 01](https://polyhaven.com/a/horse_statue_01) di Poly Haven, messa in piedi e animata con uno scheletro.

Per rigenerare tutto (Python 3.13; circa tre ore con 4 core):

```bash
pip install bpy pillow
export SPRITE_DIR=/tmp/sprite
for i in 0 1 2 3; do python tools/render_sprites.py --shard $i/4 & done; wait
python tools/render_sprites.py --pack
```

Il titolo del menu è reso da `tools/titolo.py` e l'icona da `tools/icona.py` (Blender; il fuoco è un fluido in tre dimensioni simulato da `tools/rogo.c`). Carattere: [UnifrakturCook](https://fontsource.org/fonts/unifrakturcook) di j. 'mach' wust, SIL Open Font License.

Le cornici dei menu sono radici intrecciate: 40 tratti e 8 angoli tutti diversi, che il gioco accosta a caso per ogni riquadro (`src/frame.ts`). L'edera è [LeafSet017 di ambientCG](https://ambientcg.com/view?id=LeafSet017) (CC0), da scaricare in 2K JPG ed estrarre in `$PHOTO_DIR/LeafSet017`. Per rigenerare cornici e miniature (circa mezz'ora):

```bash
export OUT_DIR=/tmp/menu RENDER_DIR=/tmp/menu
for s in 0 1; do for l in 0 1 2 3; do SERIE=$s LATO=$l SAMPLES=64 python tools/render_menu.py tratti; done; SEME=$s SAMPLES=64 python tools/render_menu.py angoli; done
python tools/render_menu.py fregio; python tools/render_menu.py ritratti
unset OUT_DIR; python tools/render_menu.py miniature; python tools/render_menu.py chiudi
```

Figure dell'enciclopedia e ritratti dei signori (`public/figure`): `GRANDE=4 python tools/render_menu.py ritratti` e `ALTA=1 python tools/signori.py` (volti, peli e panni a mezzo busto), con la stessa `RENDER_DIR`, poi `figure`. La pergamena della campagna è disegnata da `tools/mappa.py`; le tappe sono in `src/menu/tappe.json`.

## Multigiocatore (2-4 giocatori)

Modalità **cooperativa** (alleati contro uno o più signori) o **sfida** (tutti contro tutti). Chi perde la rocca esce; vince l'ultima squadra rimasta. L'host esegue la partita; gli ospiti inviano i comandi. Se un ospite si scollega la partita si ferma: può rientrare al suo posto, oppure l'host prosegue senza di lui. L'host può riprendere l'ultima partita.

### LAN / Wi-Fi

```bash
npm install
npm run lan        # porta 8080, o PORT=9000 npm run lan
```

Il terminale mostra l'indirizzo di rete. Tutti lo aprono; uno sceglie *Multigiocatore › Ospita*, gli altri *Partecipa* e scrivono il codice di 4 caratteri. Il firewall deve consentire la porta. Il traffico non è cifrato e chiunque sulla rete con il codice può entrare.

### WebRTC

Collegamento diretto, anche senza server LAN (basta che tutti aprano il gioco): l'host invia un codice e l'ospite risponde con un altro, una coppia di codici per ogni ospite. Di base funziona sulla stessa rete. *Anche via Internet* usa un server STUN di Google, che vede gli indirizzi IP; senza un server TURN alcune reti non si collegano.

La scheda dell'host deve restare aperta: in secondo piano il browser la rallenta.

I suoni in `public/suoni` sono registrazioni CC0: autori in `public/suoni/CREDITI.txt`. Quelli d'ambiente (vento, folla, incudini, seghe, acqua) nascono nel browser secondo ciò che è inquadrato (`src/ambience.ts`).

Ombre di contatto, bagliore e resa del colore (`src/tre/post.ts`) valgono solo a qualità alta su PC.

Modelli 3D (`public/3d`): gli stessi di `render_sprites.py`. `export3d.py` per edifici e rocce (le forme degli edifici stanno in `edifici.py`: superfici irregolari con scansioni a colori), `export3d_trees.py` per cespugli e canne, `riduci3d.mjs` per le maglie da lontano e per scrivere gli edifici nella forma compressa di `src/tre/knit.ts` (un terzo in meno, stessi punti bit per bit), `alberi.py` per gli alberi (tronco vero e 64 fronde fotografate; da lontano poche fette), `export3d_men.py` per figure e macchine (una maglia, tutte le pose, e tre immagini cotte dal modello fitto: colore, rilievo con ruvidezza, materiale), poi `pack3d.py`. Il motore sta in `src/tre`. Per ultimo `node tools/riduci3d.mjs` aggiunge in coda a ogni modello la maglia ridotta (meshoptimizer), usata da lontano e per le ombre. Le immagini si comprimono in BC7 o ASTC sulla scheda grafica, mentre arrivano (`src/tre/squeeze.ts`).

Resa della vista 3D: ombre di ciò che sta fermo tenute pronte, un solo invio di dati per fotogramma, prima la profondità e poi la luce, ingrandimento bicubico quando il dettaglio scende da solo. Luce sotto le chiome e foglie in controluce seguono le tecniche descritte nella documentazione pubblica di [komorebi](https://github.com/Leonxlnx/komorebi); il codice è nostro. `?fisso` nell'indirizzo tiene il dettaglio pieno, per misurare.

## Lingue

I sorgenti sono in italiano; `npm run build` produce anche `en.html`, sostituendo i testi con quelli di `lingue/en.json` (`tools/lingua.mjs`). Chi non ha il browser in italiano trova l'inglese; si cambia in *Opzioni → Lingua*, con gli stessi salvataggi. Un testo nuovo senza traduzione resta in italiano: `npm run lingua` elenca quelli che mancano. In inglese le battute incise tacciono e parlano le voci del sistema.

## Applicazione per computer

`desktop/` contiene l'applicazione Electron: finestra isolata, nessuna rete tranne WebRTC, F11 per lo schermo intero. In rete ci si collega coi codici.

```bash
cd desktop && npm install
npm start                    # prova
npm run pacchetto            # installatore del sistema in uso, in desktop/pacchetti
DEMO=1 npm run pacchetto     # versione dimostrativa
```

Su GitHub: *Actions → Applicazione per computer* prepara i pacchetti per Windows e Linux. Non sono firmati. La dimostrativa si regola in `src/edizione.ts` (`TRIAL`): prime cinque missioni, due signori, lezioni e assedio a ondate.

## Copyright

© 2026 Riccardo Bortolussi. Tutti i diritti riservati. Il codice è pubblico, ma non è software libero: copia, modifica e ripubblicazione richiedono un permesso scritto. Testo completo in [LICENSE](LICENSE); lo stesso avviso compare all'avvio del gioco (`src/avviso.ts`).
