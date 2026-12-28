"""Aggiunge (o rifà) in public/3d solo i modelli nominati, senza toccare gli altri: per chi non ha tutte le scansioni in casa.

    python tools/aggiungi3d.py CARTELLA_MODELLI nome …      poi: node tools/riduci3d.mjs --modelli
Le lastre devono essere già nel pacchetto."""
import gzip, json, os, struct, sys
import numpy as np
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', '3d')
src, names = sys.argv[1], sys.argv[2:]
index = json.load(open(os.path.join(OUT, 'indice.json'))); files = [s['file'] for s in index['sheets']]
for name in names:
    raw = bytearray(open(os.path.join(src, name + '.bin'), 'rb').read()); points = struct.unpack_from('<I', raw, 4)[0]; note = json.load(open(os.path.join(src, name + '.json')))
    v = np.frombuffer(raw, '<u2', points * 10, 20).reshape(-1, 10).copy(); to = np.zeros(64, 'u2')
    for i in np.unique(v[:, 3] & 63): to[i] = files.index(note['lastre'][i].replace(':', '_').replace('/', '_') + '.webp')
    v[:, 3] = (v[:, 3] & 0xffc0) | to[v[:, 3] & 63]; raw[20:20 + points * 20] = v.tobytes()
    open(os.path.join(OUT, name + '.rdb'), 'wb').write(gzip.compress(bytes(raw), 9, mtime=0))
    if name not in index['models']: index['models'].append(name)
    index['moves'].pop(name, None)
    if note.get('moti'): index['moves'][name] = note['moti']
index['models'].sort()
json.dump(index, open(os.path.join(OUT, 'indice.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
