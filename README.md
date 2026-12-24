# Regni di Brace

Gioco originale di castelli e assedi per browser (PC e mobile). Nome del repository provvisorio.

**[▶ Gioca ora](https://rickbortcost.github.io/StronBort-Crusader/)**

```bash
npm install
npm run dev     # sviluppo
npm test
npm run build   # dist/
npm run test:ui # prove dell'interfaccia (dopo la build; serve `npx playwright install chromium`)
```

**Obiettivo:** abbattere la rocca avversaria (*Conquista*, contro il computer, o in due). *Assedio a ondate*: resistere a 8 ondate.

| Azione | PC | Mobile |
|---|---|---|
| Spostare la vista | trascinare col destro, WASD, frecce | trascinare (con Muro o Demolisci: due dita) |
| Zoom | rotella | pizzico |
| Costruire | scegliere e cliccare | scegliere e toccare |
| Azioni di un edificio | clic sinistro | tocco |
| Selezionare soldati | clic o riquadro col sinistro (Maiusc aggiunge) | tocco |
| Muovere / attaccare | clic destro | tocco sulla destinazione |
| Menu / pausa | Esc, P | pulsanti in alto |
| Categorie / rocca | 1-5 / spazio | schede / minimappa |

Le reclute si schierano al **campo di Marte**. I soldati a piedi salgono su **mura e torri**: lassù tirano più lontano e sono riparati. Le **torri** (2×2) possono montare una **balista** che tira da sola (serve l'officina). Ogni casa ha due popolani: girano per il borgo, scappano in casa davanti al nemico e possono morire. Il **fossato** va riempito per passare, le **porte** possono rovesciare olio bollente, i **genieri** passano il fossato e abbattono le mura, gli **scalatori** aprono un varco con la scala. Il **ponte levatoio** si alza e si abbassa dal suo riquadro. Le macchine possono incendiare gli edifici e il fuoco si propaga: **Ripara** lo spegne.

**Comandi militari:** riquadro a destra con i selezionati; doppio clic per tutti quelli di un tipo; `Ctrl+1…5` salva un gruppo, `1…5` lo richiama; `T` avanza attaccando, `G` pattuglia, `X` ferma; formazioni a blocco, linea o larga; `V` porta dove siete attaccati. Da caserma, officina e campo si fissa il **punto di raduno**. Chi abbatte 3 e poi 7 nemici diventa veterano (★) e colpisce più forte. In LAN, se cade il collegamento si ritenta da soli e l'host può riprendere l'ultima partita. Senza pane o con tasse alte la gente se ne va.

**Avversari:** Barone Fango (facile), Dama di Ferro (mura e catapulte), Conte Corvo (cavalleria, assalti continui), Visir delle Sabbie (difficile, ricco, trabucchi e pece).

**Popolo:** taverne e cappelle alzano l'animo; giardini (+animo, −lavoro) e gogne (il contrario) sono il fattore paura. La **fossa di pece** è invisibile al nemico e si incendia se hai un arciere a tiro. Nel **deserto** gli orti crescono solo nelle oasi.

**Economia:** il pane viene dagli orti o dalla catena fattoria → mulino → forno. Le truppe chiedono armi: arcaio (archi), lanciaio (lance), miniera e fabbro (spade). Il **mercato** compra e vende a lotti e attira **carovane** cariche d'oro, da difendere lungo la strada. Le **stagioni** cambiano i raccolti; in autunno può arrivare una carestia.

**Campagna:** 9 missioni in sequenza, di raccolta, difesa e conquista; i progressi restano nel browser, con medaglia e tempo migliore.

**Mappe:** cinque predefinite e un editor (esporta/importa). **Salvataggi:** tre caselle e file. La prima missione ha una guida passo passo.

**Qualità grafica** (Opzioni): *alta* usa WebGL, popolani in giro, giorno/notte e meteo (questi due solo su computer); *bassa* è più leggera e carica immagini a metà risoluzione. La versione pubblicata si può installare come app e funziona senza rete.

## Grafica

Edifici, personaggi e macchine sono modelli 3D originali, pre-renderizzati con Blender. Materiali, cielo, alberi, rocce ed erba sono scansioni di [Poly Haven](https://polyhaven.com) con licenza CC0, scaricate dallo script. Anche il terreno è reso in 3D, in lastre che si ripetono senza giunture. Per rigenerare tutto (Python 3.13; circa un'ora e mezza con 4 core):

```bash
pip install bpy pillow
export SPRITE_DIR=/tmp/sprite
for i in 0 1 2 3; do python tools/render_sprites.py --shard $i/4 & done; wait
python tools/render_sprites.py --pack
```

## Multigiocatore (2 giocatori)

Modalità **cooperativa** (insieme contro il computer) o **sfida** (abbatti la rocca avversaria). L'host esegue la partita; l'ospite invia i comandi. Se l'ospite si scollega la partita si ferma e può riprendere. Le partite in rete non vengono salvate.

### LAN / Wi-Fi

```bash
npm install
npm run lan        # porta 8080, o PORT=9000 npm run lan
```

Il terminale mostra l'indirizzo di rete. Entrambi lo aprono; uno sceglie *Multigiocatore › Ospita*, l'altro *Partecipa* e scrive il codice di 4 caratteri. Il firewall deve consentire la porta. Il traffico non è cifrato e chiunque sulla rete con il codice può entrare.

### WebRTC

Collegamento diretto, anche senza server LAN (basta che entrambi aprano il gioco): l'host invia un codice, l'ospite risponde con un altro. Di base funziona sulla stessa rete. *Anche via Internet* usa un server STUN di Google, che vede gli indirizzi IP; senza un server TURN alcune reti non si collegano.

La scheda dell'host deve restare aperta: in secondo piano il browser la rallenta.
