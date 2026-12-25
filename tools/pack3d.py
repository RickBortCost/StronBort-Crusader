"""Raccoglie i modelli di export3d*.py in public/3d: lastre numerate, tutto compresso, e l'indice.

    PHOTO_DIR=… python tools/pack3d.py CARTELLA_MODELLI CARTELLA_FIGURE
"""
import gzip, hashlib, json, os, struct, sys
import numpy as np
from PIL import Image
PHOTO = os.environ['PHOTO_DIR']
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', '3d')
SIDE = 1024
# lastra -> (scansione, colore medio)
SOIL = {'erba': ('grass_ground', (74, 76, 45)), 'secca': ('withered_grass', (112, 97, 70)), 'bosco': ('mud_forest', (72, 60, 45)), 'roccia': ('rocks_ground_02', (104, 98, 88)), 'sabbia': ('sand_01', (148, 126, 96))}

def find(name, *kinds):
    d = os.path.join(PHOTO, name)
    for k in kinds:
        for f in sorted(os.listdir(d)):
            if k in f.lower() and f.lower().endswith(('.jpg', '.png')): return os.path.join(d, f)

def grey(path):
    """Variazioni con media un mezzo."""
    a = np.asarray(Image.open(path).convert('L').resize((SIDE, SIDE), Image.LANCZOS)).astype('f')
    return np.clip(a / a.mean() * 127.5, 0, 255).astype('u1')

def keep(im, name, quality):
    """In due misure: quella piccola è per i telefoni."""
    im.save(os.path.join(OUT, name + '.webp'), quality=quality, method=5, exact=True)
    im.resize((SIDE // 2, SIDE // 2), Image.LANCZOS).save(os.path.join(OUT, name + '-lo.webp'), quality=quality - 4, method=5, exact=True)

def main():
    models, men = sys.argv[1:3]
    os.makedirs(OUT, exist_ok=True)
    sheets, index = [], {'sheets': [], 'models': [], 'men': []}
    def number(name):
        if name not in sheets: sheets.append(name)
        return sheets.index(name)
    for k in SOIL: number('suolo-' + k)
    for f in sorted(os.listdir(models)):
        if not f.endswith('.bin'): continue
        name = f[:-4]; raw = bytearray(open(os.path.join(models, f), 'rb').read()); points = struct.unpack_from('<I', raw, 4)[0]
        own = json.load(open(os.path.join(models, name + '.json')))['lastre']
        v = np.frombuffer(raw, '<u2', points * 10, 20).reshape(-1, 10).copy()
        used = np.unique(v[:, 3] & 63); to = np.zeros(64, 'u2')
        for i in used: to[i] = number(own[i])
        v[:, 3] = (v[:, 3] & 0xffc0) | to[v[:, 3] & 63]
        raw[20:20 + points * 20] = v.tobytes()
        open(os.path.join(OUT, name + '.rdb'), 'wb').write(gzip.compress(bytes(raw), 9, mtime=0))
        index['models'].append(name)
    assert len(sheets) <= 64, sheets
    for f in sorted(os.listdir(men)):
        if not f.endswith('.pose') or not os.path.exists(os.path.join(men, f[:-5] + '.png')): continue
        name = f[:-5]
        open(os.path.join(OUT, name + '.rdb'), 'wb').write(gzip.compress(open(os.path.join(men, f), 'rb').read(), 9, mtime=0))
        keep(Image.open(os.path.join(men, name + '.png')).convert('RGB').resize((SIDE, SIDE), Image.LANCZOS), name, 82)
        index['men'].append(name)
    for s in sheets:
        file = s.replace(':', '_').replace('/', '_') + '.webp'; cut = False
        if s.startswith('suolo-'):
            source, mean = SOIL[s[6:]]
            a = np.asarray(Image.open(find(source, 'diff', 'col')).convert('RGB').resize((SIDE, SIDE), Image.LANCZOS)).astype('f')
            m = a.mean((0, 1)); a = a / m * (np.array(mean) * .7 + m * np.mean(mean) / m.mean() * .3)
            im = Image.fromarray(np.clip(a, 0, 255).astype('u1'))
        elif s == 'liscio': im = Image.new('RGB', (SIDE, SIDE), (128, 128, 128))
        elif s.startswith(('img:', 'albero:')):
            im = Image.open(os.path.join(models, s.replace(':', '_').replace('/', '_') + '.png')).convert('RGBA').resize((SIDE, SIDE), Image.LANCZOS)
            cut = im.getextrema()[3][0] < 250
        else:
            d, h = find(s, 'diff', 'col'), find(s, 'disp', 'height')
            g = grey(d); im = Image.fromarray(np.stack([g, grey(h or d), g], 2))
        keep(im, file[:-5], 84)
        index['sheets'].append({'file': file, 'cut': cut})
    # la versione cambia col contenuto: il browser non tiene modelli vecchi
    h = hashlib.sha1()
    for f in sorted(os.listdir(OUT)):
        if f != 'indice.json': h.update(open(os.path.join(OUT, f), 'rb').read())
    index['version'] = h.hexdigest()[:8]
    json.dump(index, open(os.path.join(OUT, 'indice.json'), 'w'), separators=(',', ':'))
    print('PACCHETTO', len(sheets), 'lastre', len(index['models']), 'modelli', len(index['men']), 'figure', sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) // 1024, 'KB')

main()
