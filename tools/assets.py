"""Materiali, cielo e modelli fotografici di Poly Haven (licenza CC0), scaricati una volta sola."""
import json, os, urllib.request

CACHE = os.environ.get('PHOTO_DIR') or os.path.join(os.path.expanduser('~'), '.cache', 'regni-di-brace')

def fetch(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        request = urllib.request.Request(url, headers={'User-Agent': 'regni-di-brace-tools'})
        with urllib.request.urlopen(request, timeout=300) as r, open(path + '.part', 'wb') as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
        os.replace(path + '.part', path)
    return path

def listing(name):
    with open(fetch(f'https://api.polyhaven.com/files/{name}', os.path.join(CACHE, name, 'files.json'))) as f:
        return json.load(f)

def texture(name, res='1k'):
    """(colore, rilievo) del materiale; il rilievo manca se non esiste."""
    files, out = listing(name), []
    for kind in ('Diffuse', 'Displacement'):
        entry = files.get(kind)
        out.append(entry and fetch(entry[res]['jpg']['url'], os.path.join(CACHE, name, f'{kind}_{res}.jpg')))
    return out

def hdri(name, res='1k'):
    return fetch(listing(name)['hdri'][res]['hdr']['url'], os.path.join(CACHE, name, f'{res}.hdr'))

def model(name, res='1k'):
    entry = listing(name)['gltf'][res]['gltf']
    base = os.path.join(CACHE, name)
    for rel, part in entry['include'].items():
        path = os.path.normpath(os.path.join(base, rel))
        if not path.startswith(base + os.sep):
            raise ValueError(rel)
        fetch(part['url'], path)
    return fetch(entry['url'], os.path.join(base, name + '.gltf'))
