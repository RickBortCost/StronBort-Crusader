"""La carta della campagna: Europa e Mediterraneo veri. I luoghi stanno in tools/luoghi.json (longitudine, latitudine).

    python tools/mappa.py            scrive src/menu/campagna.webp e src/menu/tappe.json (dove stanno i sigilli, in percentuale)
"""
import json, math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'menu')
W, H, Q = 1800, 1600, 2
random.seed(11)
rnd = np.random.default_rng(11)
INK = (58, 36, 20)

def noise(scale, octaves=5):
    """Rumore morbido 0..1, sommando griglie casuali ingrandite."""
    out, k = np.zeros((H, W), 'f'), 1.0
    for _ in range(octaves):
        n = Image.fromarray(rnd.random((max(2, H // scale + 2), max(2, W // scale + 2)), 'f'))
        out += k * np.asarray(n.resize((W, H), Image.BICUBIC)); k *= .55; scale = max(1, scale // 2)
    return (out - out.min()) / (out.max() - out.min())

yy, xx = np.mgrid[0:H, 0:W].astype('f')

# --- terra e mare: le coste vere (Natural Earth, dominio pubblico; coste.json: [buco, punti lon/lat]) ---
WEST, EAST, SOUTH, NORTH = -8.5, 45.5, 27.5, 61.5
merc = lambda lat: math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))
def at(lon, lat): return (lon - WEST) / (EAST - WEST) * W, (merc(NORTH) - merc(lat)) / (merc(NORTH) - merc(SOUTH)) * H
TOOLS = os.path.dirname(os.path.abspath(__file__))
places = [at(*q) for q in json.load(open(os.path.join(TOOLS, 'luoghi.json')))]      # dove accadde, nell'ordine delle missioni
# i sigilli si scostano finché non si coprono; un filo li lega al luogo vero
GAP, pins = 105, [list(q) for q in places]
for step in range(6000):
    for i, p in enumerate(pins):
        dx, dy = (places[i][0] - p[0]) * .004, (places[i][1] - p[1]) * .004
        for j, q in enumerate(pins):
            if i != j:
                ex, ey = p[0] - q[0] + random.uniform(-.01, .01) + (i - j) * .001, p[1] - q[1] + random.uniform(-.01, .01); r = math.hypot(ex, ey) or 1
                if r < GAP: dx += ex / r * (GAP - r) * .25; dy += ey / r * (GAP - r) * .25
            ex, ey = p[0] - places[j][0], p[1] - places[j][1]; r = math.hypot(ex, ey) or 1
            if i != j and r < 58: dx += ex / r * (58 - r) * .08; dy += ey / r * (58 - r) * .08     # né coprono il luogo di un altro
        p[0] = min(W - 70, max(70, p[0] + dx)); p[1] = min(H - 70, max(70, p[1] + dy))
stops = [tuple(p) for p in pins]
json.dump([[round(x / W * 100, 2), round(y / H * 100, 2)] for x, y in stops], open(os.path.join(HERE, 'tappe.json'), 'w'))
yy, xx = np.mgrid[0:H, 0:W].astype('f')
shape = Image.new('L', (W * 2, H * 2), 0); sd = ImageDraw.Draw(shape)
for hole, ring in sorted(json.load(open(os.path.join(TOOLS, 'coste.json')))): sd.polygon([(x * 2, y * 2) for x, y in (at(*q) for q in ring)], fill=0 if hole else 255)
def pond(points): sd.polygon([(x * 2, y * 2) for x, y in (at(*q) for q in points)], fill=0)
pond([(26.9, 58.9), (27.6, 59.0), (28.0, 58.6), (27.6, 58.2), (28.0, 57.9), (27.7, 57.9), (27.4, 58.3)])       # Peipus
pond([(30.8, 60.9), (31.6, 61.2), (32.6, 61.0), (32.9, 60.6), (32.4, 60.2), (31.6, 60.2), (31.1, 59.9), (31.0, 60.4)])
pond([(35.48, 31.75), (35.6, 31.75), (35.55, 31.1), (35.42, 31.1)])                                          # mar Morto
land = np.asarray(shape.resize((W, H), Image.LANCZOS)) > 127
def spread(mask, r):
    im = Image.fromarray((mask * 255).astype('uint8'))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), 'f') / 255

# --- carta ---
paper = np.array([226, 198, 148], 'f') * (.86 + .22 * noise(240)[..., None]) * (.95 + .1 * noise(6, 2)[..., None])
fibre = np.asarray(Image.fromarray(rnd.random((H, W // 14 + 1), 'f')).resize((W, H), Image.BICUBIC))
paper *= (.975 + .05 * fibre)[..., None]
for _ in range(7):                       # macchie di umido
    x, y, r = random.uniform(0, W), random.uniform(0, H), random.uniform(60, 190)
    d = np.hypot(xx - x, yy - y) + (noise(80, 3) - .5) * 60
    paper *= (1 - .07 * np.exp(-((d - r) / 7) ** 2) - .035 * (d < r))[..., None]
sea = spread(~land, 2)
paper = paper * (1 - sea[..., None]) + paper * np.array([.80, .90, .92]) * sea[..., None]
shore = np.clip(spread(land, 16) * 2, 0, 1) * sea
paper *= (1 - .10 * shore)[..., None]
def wash(lon, lat, wide, tall, tint, k):
    cx, cy = at(lon, lat); px = W / (EAST - WEST)
    a = np.clip(1.25 - np.hypot((xx - cx) / (wide * px), (yy - cy) / (tall * px)) + (noise(110, 4) - .5) * .9, 0, 1) * (1 - sea) * k
    paper[:] = paper * (1 - a[..., None]) + paper * np.array(tint) * a[..., None]
wash(20, 24, 40, 11, (1.13, .98, .72), .95); wash(39, 31, 9, 8, (1.13, .98, .72), .9)        # deserti
wash(3, 48, 10, 6, (.82, .95, .62), .8); wash(12, 44, 5, 6, (.86, .95, .66), .7)              # campi
wash(18, 53, 14, 6, (.68, .82, .56), .85); wash(32, 55, 14, 7, (.64, .78, .54), .9)           # selve
wash(30, 61, 26, 4, (.98, 1.08, 1.22), .9); wash(10, 46.8, 5, 1.6, (1.0, 1.08, 1.18), .8)     # nevi
wash(38, 48, 12, 4, (1.06, 1.0, .74), .8)                                                     # steppa

# --- inchiostro, disegnato al doppio e ridotto ---
ink = Image.new('L', (W * Q, H * Q), 0)
d = ImageDraw.Draw(ink)
fill = Image.new('L', (W * Q, H * Q), 0)          # tratti che coprono ciò che sta dietro
f = ImageDraw.Draw(fill)
def pen(points, w=2.0, tone=220):
    p = [(x * Q + random.gauss(0, .5), y * Q + random.gauss(0, .5)) for x, y in points]
    for a, b in zip(p, p[1:]):
        d.line([a, b], fill=tone, width=max(1, round(w * Q * random.uniform(.75, 1.2))), joint='curve')
def blot(points):
    p = [(x * Q, y * Q) for x, y in points]
    d.polygon(p, fill=0); f.polygon(p, fill=255)

# la costa e le linee d'acqua
edge = np.asarray(Image.fromarray((land * 255).astype('uint8')).resize((W * Q, H * Q), Image.BICUBIC).filter(ImageFilter.GaussianBlur(2)), 'f') / 255
lines = np.exp(-((edge - .5) / .32) ** 2) * 235
for r, k in ((9, 105), (17, 75), (27, 50)):
    s = np.asarray(Image.fromarray((land * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)).resize((W * Q, H * Q), Image.BICUBIC), 'f') / 255
    lines = np.maximum(lines, np.exp(-((s - .16) / (.35 / r)) ** 2) * k * (edge < .3))
ink.paste(Image.fromarray(lines.astype('uint8')))
d = ImageDraw.Draw(ink)

taken = [(x, y, 62) for x, y in stops] + [(x, y, 26) for x, y in places]
def free(x, y, r):
    if not (20 < x < W - 20 and 20 < y < H - 20) or not land[int(y), int(x)] or not all(land[min(H - 1, int(y + b)), min(W - 1, max(0, int(x + a)))] for a, b in ((r, 0), (-r, 0), (0, r * .4), (0, -r))):
        return False
    if any(math.hypot(x - a, (y - b) * 1.05) < r + c for a, b, c in taken):
        return False
    taken.append((x, y, r * .8)); return True

def mountain(x, y, s, snow):
    w, h = s * random.uniform(.8, 1.05), s * random.uniform(1.0, 1.35)
    L = [(x - w + w * t + random.gauss(0, 1.5), y - h * t ** .85) for t in np.linspace(0, 1, 8)]
    R = [(x + w * t + random.gauss(0, 1.5), y - h * (1 - t) ** 1.1) for t in np.linspace(0, 1, 9)]
    blot(L + R); pen(L, 2); pen(R, 2.6)
    for i in range(1, 8):                 # tratteggio in ombra
        a = R[i]; n = random.uniform(.25, .5) * h * (1 - i / 11)
        pen([a, (a[0] - n * .32, a[1] + n * .8)], 1.3, 170)
    if snow:
        pen([(x - w * .28, y - h * .66), (x - w * .1, y - h * .56), (x + w * .02, y - h * .7), (x + w * .16, y - h * .58), (x + w * .3, y - h * .66)], 1.4, 150)
def tree(x, y, s, pine):
    if pine:
        blot([(x - s * .36, y), (x, y - s * 1.3), (x + s * .36, y)])
        for k in (0, .33, .62):
            z = 1 - k
            pen([(x - s * .38 * z, y - s * 1.2 * k), (x, y - s * (1.2 * k + .55)), (x + s * .38 * z, y - s * 1.2 * k), (x - s * .3 * z, y - s * 1.2 * k + 1)], 1.6)
        pen([(x + s * .05, y - s), (x + s * .22, y - s * .1)], 2.2, 150)
    else:
        c = [(x + math.cos(t) * s * .42 * random.uniform(.88, 1.1), y - s * .72 + math.sin(t) * s * .4 * random.uniform(.88, 1.1)) for t in np.linspace(0, math.tau, 12)]
        c[-1] = c[0]; blot(c); pen(c, 1.7); pen([(x, y - s * .34), (x, y)], 2.2)
        for t in (.2, .7, 1.1): pen([(x + math.cos(t) * s * .3, y - s * .72 + math.sin(t) * s * .3), (x + math.cos(t) * s * .12, y - s * .72 + math.sin(t) * s * .22)], 1.4, 150)
def dune(x, y, s):
    c = [(x - s + 2 * s * t, y - math.sin(t * math.pi) ** 1.4 * s * .42 * (1 + .3 * t)) for t in np.linspace(0, 1, 14)]
    pen(c, 1.9)
    for i in range(7, 12): pen([c[i], (c[i][0] - s * .12, c[i][1] + s * .17)], 1.2, 130)
def palm(x, y, s):
    pen([(x, y), (x + s * .08, y - s * .5), (x + s * .02, y - s)], 2.4)
    for a in (-2.8, -2.3, -1.4, -.8, -.25, .1): pen([(x + s * .02, y - s), (x + math.cos(a) * s * .3, y - s + math.sin(a) * s * .24), (x + math.cos(a) * s * .5, y - s + math.sin(a) * s * .16 + s * .1)], 1.7)
def hill(x, y, s):
    pen([(x - s, y), (x - s * .6, y - s * .34), (x, y - s * .46), (x + s * .6, y - s * .3), (x + s, y)], 1.8)
    for k in (.35, .55, .75): pen([(x + s * k, y - s * (.42 - k * .3)), (x + s * (k - .08), y - s * .06)], 1.2, 130)
def field(x, y, s):
    for k in range(4): pen([(x - s, y + k * 6), (x + s * .9, y + k * 6 - 3)], 1.1, 130)
def village(x, y, s):
    for k in (-1, 1, 0):
        a, b, w = x + k * s * .55, y + (0 if k else s * .25), s * .3
        blot([(a - w, b), (a - w, b - w), (a, b - w * 2), (a + w, b - w), (a + w, b)])
        pen([(a - w, b), (a - w, b - w), (a, b - w * 2), (a + w, b - w), (a + w, b), (a - w, b)], 1.6); pen([(a - w * 1.2, b - w * .8), (a, b - w * 2.1), (a + w * 1.2, b - w * .8)], 2)

def sow(n, box, r, draw):
    (x0, y1), (x1, y0) = at(box[0], box[1]), at(box[2], box[3])
    spots = [(random.uniform(x0, x1), random.uniform(y0, y1)) for _ in range(n)]
    for x, y in sorted((q for q in spots if free(*q, r)), key=lambda q: q[1]): draw(x, y)
def along(points, n, r, wide, draw):
    p = [at(*q) for q in points]
    for k in range(n):
        t = random.uniform(0, len(p) - 1.001); i = int(t); f = t - i
        x, y = p[i][0] + (p[i + 1][0] - p[i][0]) * f + random.gauss(0, wide), p[i][1] + (p[i + 1][1] - p[i][1]) * f + random.gauss(0, wide)
        if free(x, y, r): draw(x, y)
def river(points):
    p = [at(*q) for q in points]; fine = []
    for i in range(len(p) - 1):
        p0, p1, p2, p3 = p[max(0, i - 1)], p[i], p[i + 1], p[min(len(p) - 1, i + 2)]
        for t in np.linspace(0, 1, 9, endpoint=False):
            fine.append(tuple(.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3) for k in (0, 1)))
    fine = [q for q in fine if 0 < q[0] < W - 1 and 0 < q[1] < H - 1 and land[int(q[1]), int(q[0])]]
    for i, (a, b) in enumerate(zip(fine, fine[1:])):
        if math.hypot(a[0] - b[0], a[1] - b[1]) < 60: pen([a, b], 1.6 + 1.6 * i / len(fine), 165)
    taken.extend((x, y, 5) for x, y in fine[::4])
river([(9.4, 46.7), (9.5, 47.5), (7.6, 47.6), (8.3, 49.3), (7.6, 50.4), (6.7, 51.4), (4.4, 51.9)])                                            # Reno
river([(8.5, 48.0), (10.9, 48.8), (13.5, 48.6), (16.4, 48.2), (19, 47.7), (18.9, 46), (20.5, 44.8), (22.6, 44.4), (23.5, 43.8), (27, 44.1), (28, 45.3), (29.6, 45.2)])     # Danubio
river([(4.6, 47.6), (3.3, 48.3), (2.3, 48.9), (1.1, 49.4), (.2, 49.45)]); river([(4, 44.8), (4, 46.5), (2.2, 47.8), (.3, 47.3), (-2, 47.25)])  # Senna, Loira
river([(6.5, 46.4), (4.85, 45.7), (4.8, 44), (4.7, 43.4)]); river([(1, 42.8), (1.4, 43.6), (.2, 44.4), (-.6, 45)])                                 # Rodano, Garonna
river([(7.2, 44.7), (8.7, 45.05), (10.5, 45), (12.4, 45)]); river([(15.5, 50.4), (14.3, 50.9), (12, 52), (10, 53.5)])                                   # Po, Elba
river([(19, 49.7), (21.2, 51.5), (19, 52.8), (18.8, 54.3)]); river([(32, 55), (32, 53), (30.6, 50.5), (33, 49), (35, 48), (33, 46.6)])                       # Vistola, Dnepr
river([(38.6, 54), (39, 52), (40, 50), (43, 48.6), (41, 47.5), (39.4, 47.2)]); river([(32.8, 26), (31.5, 27.5), (31, 29), (31.2, 30.1), (30.5, 31.4)])                # Don, Nilo
river([(39.5, 39.4), (38.5, 37.5), (38.2, 36.3), (40, 35.4), (42, 34)]); river([(35.6, 33.1), (35.55, 32.6), (35.55, 31.8)])                                 # Eufrate, Giordano

for ridge, n, wide in (([(6.6, 44.3), (7, 45.8), (9.5, 46.6), (12, 47), (14.5, 46.9)], 90, 11), ([(-1.5, 43), (.8, 42.7), (2.8, 42.4)], 26, 6), ([(8.8, 44.4), (11, 44.1), (13.2, 42.7), (15, 41), (16.2, 39.3)], 40, 6),
        ([(18.5, 49.3), (22, 49), (24.8, 47.5), (25.8, 45.6), (23, 45.3)], 46, 9), ([(15.6, 44.6), (18.5, 43), (20.4, 41.6), (21.4, 39.6)], 36, 8), ([(30, 37), (33.5, 37), (36.5, 38), (40, 39), (43.5, 39.5)], 60, 14),
        ([(37, 44.5), (41, 43.5), (45, 42.7)], 44, 10), ([(-6.5, 32), (-3, 33.8), (2, 34.8), (8, 35.5)], 60, 14), ([(-6, 43), (-4.5, 40.4), (-3, 37.2)], 30, 16), ([(-4.5, 57.2), (-3.5, 56.8)], 12, 14), ([(6.5, 60), (8.5, 61)], 26, 18), ([(36, 34.2), (35.9, 33.3)], 6, 4)):
    along(ridge, n * 3, 17, wide, lambda x, y: mountain(x, y, random.uniform(17, 27), y < at(0, 45)[1]))
sow(430, (13, 50, 44, 61), 13, lambda x, y: tree(x, y, random.uniform(20, 27), True))
sow(260, (6, 47.5, 16, 53.5), 14, lambda x, y: tree(x, y, random.uniform(18, 25), True))
sow(130, (12, 56, 20, 61), 13, lambda x, y: tree(x, y, random.uniform(20, 27), True))
sow(150, (-8, 27.5, 34, 34), 24, lambda x, y: dune(x, y, random.uniform(22, 34))); sow(90, (34, 27.5, 45, 35), 22, lambda x, y: dune(x, y, random.uniform(20, 30)))
sow(70, (-4, 28, 45, 33), 18, lambda x, y: palm(x, y, random.uniform(22, 30)))
sow(70, (-5, 43.5, 6, 51), 24, lambda x, y: village(x, y, 20)); sow(26, (-4, 50.5, 1.5, 54), 20, lambda x, y: village(x, y, 18)); sow(30, (8, 38, 27, 46), 20, lambda x, y: village(x, y, 18)); sow(16, (27, 37.5, 36, 41), 22, lambda x, y: village(x, y, 18))
sow(260, (-8, 36, 30, 56), 15, lambda x, y: tree(x, y, random.uniform(16, 23), False))
sow(160, (-8, 37, 44, 52), 20, lambda x, y: hill(x, y, random.uniform(17, 25)))
sow(90, (-5, 43, 12, 52), 14, lambda x, y: field(x, y, 14))
# nomi dei mari
def words(text, lon, lat, size, turn=0):
    f = ImageFont.truetype(os.environ.get('CARATTERE', '/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf'), size * Q)
    w = int(f.getlength(text)) + 20; im = Image.new('L', (w, size * Q * 2), 0); ImageDraw.Draw(im).text((10, size * Q * .3), text, font=f, fill=200)
    im = im.rotate(turn, expand=True, resample=Image.BICUBIC); x, y = at(lon, lat)
    ink.paste(200, (int(x * Q - im.width / 2), int(y * Q - im.height / 2)), im)
    for k in range(-5, 6): taken.append((x + k * w / Q / 11 * math.cos(math.radians(turn)), y - k * w / Q / 11 * math.sin(math.radians(turn)), 24))
words('Mare Mediterraneo', 19, 34.4, 25); words('Mare del Nord', 3, 56.3, 21, 60); words('Mar Nero', 34.3, 43.2, 21); words('Oceano', -6.4, 46.3, 21, 74); words('Mar Baltico', 19.6, 57.1, 17, 58); words('Mar Tirreno', 11.8, 39.9, 16); words('Egeo', 25.0, 38.7, 14, 70)
# navi e onde
def wave(x, y): pen([(x - 12, y), (x - 6, y - 4), (x, y), (x + 6, y - 4), (x + 12, y)], 1.2, 120)
for _ in range(500):
    x, y = random.uniform(20, W - 20), random.uniform(30, H - 30)
    if not land[max(0, int(y) - 34):int(y) + 34, max(0, int(x) - 34):int(x) + 34].any() and all(math.hypot(x - a, y - b) > 34 for a, b, c in taken): taken.append((x, y, 20)); wave(x, y)
# i luoghi veri, e il filo fino al sigillo
for (x, y), (a, b) in zip(places, stops):
    r = math.hypot(a - x, b - y)
    if r > 12: pen([(x, y), (a, b)], 2.6, 235)
    d.ellipse([(x - 6.5) * Q, (y - 6.5) * Q, (x + 6.5) * Q, (y + 6.5) * Q], fill=245)
# rosa dei venti
cx, cy, R = *at(-5.2, 58.6), 66
if True:
    for r in (R * .62, R * .56): pen([(cx + math.cos(a) * r, cy + math.sin(a) * r) for a in np.linspace(0, math.tau, 40)], 1.3, 190)
    for k in range(8):
        a, r = k * math.pi / 4, R if k % 2 == 0 else R * .6
        tip, l, m = (cx + math.cos(a) * r, cy + math.sin(a) * r), (cx + math.cos(a + .39) * R * .2, cy + math.sin(a + .39) * R * .2), (cx + math.cos(a - .39) * R * .2, cy + math.sin(a - .39) * R * .2)
        d.polygon([(p[0] * Q, p[1] * Q) for p in (tip, l, (cx, cy))], fill=215); pen([tip, m, (cx, cy)], 1.5)

mask = np.asarray(ink.filter(ImageFilter.GaussianBlur(.6)).resize((W, H), Image.LANCZOS), 'f')[..., None] / 255
mask *= (.72 + .36 * noise(10, 2))[..., None]     # penna più o meno carica
pic = paper * (1 - mask) + np.array(INK, 'f') * mask

# bordi strappati e bruniti
rim = np.minimum.reduce([xx, W - 1 - xx, yy, H - 1 - yy]) + (noise(70, 6) - .5) * 26
pic *= (1 - .62 * np.exp(-np.maximum(rim, 0) / 17))[..., None] * (1 - .22 * np.exp(-np.maximum(rim, 0) / 90))[..., None]
alpha = np.clip((rim - 5) * .8, 0, 1) * 255
for x in (W / 3, 2 * W / 3): pic *= (1 - .10 * np.exp(-((xx - x) / 2.2) ** 2) - .05 * np.exp(-((xx - x - 8) / 12) ** 2))[..., None]    # pieghe
for y in (H / 4, H / 2, 3 * H / 4): pic *= (1 - .10 * np.exp(-((yy - y) / 2.2) ** 2) - .05 * np.exp(-((yy - y - 8) / 12) ** 2))[..., None]
out = np.dstack([np.clip(pic, 0, 255), alpha]).astype('uint8')
Image.fromarray(out, 'RGBA').save(os.path.join(HERE, 'campagna.webp'), quality=78, method=6)
