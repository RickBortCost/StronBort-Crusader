# Regni di Brace

Gioco originale di castelli e assedi per browser (PC e mobile). Nome del repository provvisorio.

```bash
npm install
npm run dev     # sviluppo
npm test
npm run build   # dist/
```

**Obiettivo:** resistere a 8 ondate senza perdere la rocca.

| Azione | PC | Mobile |
|---|---|---|
| Spostare la vista | trascinare, WASD, frecce | trascinare (con Muro o Demolisci: due dita) |
| Zoom | rotella | pizzico |
| Costruire | scegliere e cliccare | scegliere e toccare |
| Muovere soldati | clic sul soldato o "Esercito", poi sulla mappa | uguale |
| Annullare | Esc o clic destro | ritoccare il pulsante |
| Menu / pausa | Esc, P | pulsanti in alto |
| Categorie / rocca | 1-5 / spazio | schede / minimappa |

Tre gradi di difficoltà. Dal menu Opzioni: velocità e minimappa.

Arcieri vicino a una torre hanno più gittata. Senza pane o con tasse alte la gente se ne va.

## Grafica

Gli sprite sono modelli 3D originali, pre-renderizzati con Blender. Per rigenerarli (Python 3.13):

```bash
pip install bpy pillow
python tools/render_sprites.py
```

## Multigiocatore (2 giocatori)

Modalità **cooperativa** (insieme contro le ondate) o **sfida** (abbatti la rocca avversaria). L'host esegue la partita; l'ospite invia i comandi. Se l'ospite si scollega la partita si ferma e può riprendere. Le partite in rete non vengono salvate.

### LAN / Wi-Fi

```bash
npm install
npm run lan        # porta 8080, o PORT=9000 npm run lan
```

Il terminale mostra l'indirizzo di rete. Entrambi lo aprono; uno sceglie *Multigiocatore › Ospita*, l'altro *Partecipa* e scrive il codice di 4 caratteri. Il firewall deve consentire la porta. Il traffico non è cifrato e chiunque sulla rete con il codice può entrare.

### WebRTC

Collegamento diretto, anche senza server LAN (basta che entrambi aprano il gioco): l'host invia un codice, l'ospite risponde con un altro. Di base funziona sulla stessa rete. *Anche via Internet* usa un server STUN di Google, che vede gli indirizzi IP; senza un server TURN alcune reti non si collegano.

La scheda dell'host deve restare aperta: in secondo piano il browser la rallenta.
