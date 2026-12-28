"""Mette i disegni nuovi (tools/studio.cjs) in fogli in coda a quelli che ci sono, e le icone nuove in coda alle miniature: gli altri non cambiano.

    SPRITE_DIR=cartella python tools/aggiungi_sprite.py [--icona nome] nome …"""
import json, os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.environ['SPRITE_DIR']; W = 2048
names = sys.argv[1:]; icons = [names.pop(names.index('--icona') + 1) for _ in range(names.count('--icona'))]; names = [n for n in names if n != '--icona']
path = os.path.join(ROOT, 'src', 'atlas.json'); atlas = {k: v for k, v in json.load(open(path)).items() if k not in names}
if names:
    first = max(v[6] for v in atlas.values()) + 1; items = []
    for n in names:
        im = Image.open(os.path.join(SRC, n + '.png')).convert('RGBA'); ox, oy = json.load(open(os.path.join(SRC, n + '.json')))
        a = im.getchannel('A').point(lambda v: max(0, v - 14) * 255 // 241); im.putalpha(a); bb = a.getbbox(); items.append((n, im.crop(bb), ox - bb[0], oy - bb[1]))
    items.sort(key=lambda i: -i[1].height); x = y = row = page = 0; sheets = [Image.new('RGBA', (W, W))]
    for n, im, ox, oy in items:
        if x + im.width > W: x, y, row = 0, y + row + 2, 0
        if y + im.height > W: x = y = row = 0; page += 1; sheets.append(Image.new('RGBA', (W, W)))
        sheets[page].paste(im, (x, y)); atlas[n] = [x, y, im.width, im.height, ox, oy, first + page, 1.5]; x += im.width + 2; row = max(row, im.height)
    for i, s in enumerate(sheets):
        s = s.crop((0, 0, W, (s.getbbox()[3] + 3) // 2 * 2)); s.save(os.path.join(ROOT, 'public', f'sprites{first + i}.webp'), quality=86, method=6)
        s.resize((s.width // 2, s.height // 2), Image.LANCZOS).save(os.path.join(ROOT, 'public', f'sprites{first + i}-lo.webp'), quality=82, method=6)
    json.dump(dict(sorted(atlas.items())), open(path, 'w'), separators=(',', ':')); print(len(sheets), 'fogli da', first, len(names), 'disegni')
menu = os.path.join(ROOT, 'src', 'menu')
for k in icons:
    known = json.load(open(os.path.join(menu, 'miniature.json'))); sheet = Image.open(os.path.join(menu, 'miniature.webp')).convert('RGBA'); cell = sheet.width // 8
    if k not in known: known.append(k)
    i = known.index(k); big = Image.new('RGBA', (sheet.width, -(-len(known) // 8) * cell)); big.paste(sheet, (0, 0))
    im = Image.open(os.path.join(SRC, 'icona-' + k + '.png')).convert('RGBA'); im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 225 else 0).getbbox()); z = (cell - 6) / max(im.size); im = im.resize((round(im.width * z), round(im.height * z)), Image.LANCZOS)
    x, y = i % 8 * cell, i // 8 * cell; big.paste((0, 0, 0, 0), (x, y, x + cell, y + cell)); big.paste(im, (x + (cell - im.width) // 2, y + (cell - im.height) // 2))
    big.save(os.path.join(menu, 'miniature.webp'), quality=88, method=6); json.dump(known, open(os.path.join(menu, 'miniature.json'), 'w'), separators=(',', ':')); print('icona', k, i)
