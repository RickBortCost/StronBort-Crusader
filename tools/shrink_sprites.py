"""Fogli a metà risoluzione per la qualità bassa (li chiama render_sprites.py)."""
import json, math, os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def shrink():
    with open(os.path.join(ROOT, 'src', 'atlas.json')) as f:
        atlas = json.load(f)
    def half(page):
        sheet = Image.open(os.path.join(ROOT, 'public', f'sprites{page}.webp')).convert('RGBA')
        out = Image.new('RGBA', (math.ceil(sheet.width / 2), math.ceil(sheet.height / 2)), (0, 0, 0, 0))
        for x, y, w, h, _, _, p, _ in atlas.values():
            if p != page:
                continue
            # uno sprite alla volta, perché i vicini non si impastino
            small = sheet.crop((x, y, x + w, y + h)).resize((max(1, round(w / 2)), max(1, round(h / 2))), Image.LANCZOS)
            out.paste(small, (round(x / 2), round(y / 2)))
        out.save(os.path.join(ROOT, 'public', f'sprites{page}-lo.webp'), quality=84, method=6)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(half, sorted({v[6] for v in atlas.values()})))

if __name__ == '__main__':
    shrink()
