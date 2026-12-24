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
| Categorie / rocca | 1-4 / spazio | schede / minimappa |

Tre gradi di difficoltà. Dal menu Opzioni: velocità e minimappa.

Arcieri vicino a una torre hanno più gittata. Senza pane o con tasse alte la gente se ne va.

## Grafica

Gli sprite sono modelli 3D originali, pre-renderizzati con Blender. Per rigenerarli (Python 3.13):

```bash
pip install bpy pillow
python tools/render_sprites.py
```
