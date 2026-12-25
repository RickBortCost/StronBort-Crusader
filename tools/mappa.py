"""La pergamena della campagna. Le tappe stanno in src/menu/tappe.json, in percentuale.

    python tools/mappa.py            scrive src/menu/campagna.webp
"""
import json, math, os, random
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'menu')
W, H, Q = 1000, 1500, 2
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

stops = [(x * W / 100, y * H / 100) for x, y in json.load(open(os.path.join(HERE, 'tappe.json')))]
yy, xx = np.mgrid[0:H, 0:W].astype('f')

# --- terra e mare: una costa frastagliata che tiene dentro tutte le tappe ---
near = np.min([np.hypot((xx - x) * 1.0, (yy - y)) for x, y in stops], 0)
coast = near + (noise(160) - .5) * 190
land = coast < 146
def spread(mask, r):
    im = Image.fromarray((mask * 255).astype('uint8'))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), 'f') / 255
land = spread(land, 5) > .5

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
def wash(cx, cy, rx, ry, tint, k):
    a = np.clip(1.25 - np.hypot((xx - cx * 10) / rx, (yy - cy * 15) / ry) + (noise(90, 4) - .5) * .9, 0, 1) * (1 - sea) * k
    paper[:] = paper * (1 - a[..., None]) + paper * np.array(tint) * a[..., None]
wash(85, 66, 190, 330, (1.12, .98, .72), .9)     # sabbie
wash(28, 90, 380, 150, (.82, .95, .62), .8)      # campi
wash(25, 62, 260, 130, (.84, .94, .66), .7)
wash(66, 39, 230, 110, (.62, .78, .52), .9)      # selva
wash(36, 24, 330, 130, (1.0, 1.1, 1.26), 1)   # nevi
wash(22, 39, 150, 90, (.66, .68, .78), .8)       # terra della notte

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

taken = [(x, y, 46) for x, y in stops]
track = []
def curve(a, b, k):
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    nx, ny = -(b[1] - a[1]) * k, (b[0] - a[0]) * k
    return [((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * (mx + nx) + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * (my + ny) + t * t * b[1]) for t in np.linspace(0, 1, 40)]
for i, (a, b) in enumerate(zip(stops, stops[1:])):
    track.append(curve(a, b, .22 * (-1) ** i))
    taken += [(x, y, 15) for x, y in track[-1][::3]]
def free(x, y, r):
    if not (20 < x < W - 20 and 20 < y < H - 20) or not land[int(y), int(x)] or not all(land[min(H - 1, int(y + b)), min(W - 1, max(0, int(x + a)))] for a, b in ((r, 0), (-r, 0), (0, r * .4), (0, -r))):
        return False
    if any(math.hypot(x - a, (y - b) * 1.15) < r + c for a, b, c in taken):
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
    spots = [(random.uniform(box[0], box[2]) * 10, random.uniform(box[1], box[3]) * 15) for _ in range(n)]
    for x, y in sorted((q for q in spots if free(*q, r)), key=lambda q: q[1]): draw(x, y)

# fiume della tappa 11, dai monti al mare
river = [(610, 640), (560, 720), (590, 790), (505, 870), (470, 960), (420, 1010), (445, 1090), (380, 1160), (330, 1230), (250, 1260), (120, 1240), (20, 1220)]
fine = []
for i in range(len(river) - 1):
    p0, p1, p2, p3 = river[max(0, i - 1)], river[i], river[i + 1], river[min(len(river) - 1, i + 2)]
    for t in np.linspace(0, 1, 14, endpoint=False):
        fine.append(tuple(.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3) for k in (0, 1)))
start = next(i for i, q in enumerate(fine) if land[int(q[1]), int(q[0])])
end = next(i for i, q in enumerate(fine) if i > start + 8 and not land[int(q[1]), int(q[0])])
fine = fine[start:end + 1]
wide = lambda i: 2.5 + i / len(fine) * 7
bank = [(x + wide(i), y - wide(i) * .3) for i, (x, y) in enumerate(fine)], [(x - wide(i), y + wide(i) * .3) for i, (x, y) in enumerate(fine)]
water = Image.new('L', (W, H), 0); ImageDraw.Draw(water).polygon(bank[0] + bank[1][::-1], fill=255)
wa = np.asarray(water.filter(ImageFilter.GaussianBlur(1)), 'f')[..., None] / 255
paper = paper * (1 - wa) + paper * np.array([.72, .86, .9]) * wa
for b in bank: pen(b, 1.8)
taken += [(x, y, 14) for x, y in fine[::3]]

taken.append((500, 95, 250))                       # cartiglio
sow(500, (12, 14, 88, 33), 38, lambda x, y: mountain(x, y, random.uniform(34, 56), True))
sow(260, (18, 47, 72, 59), 34, lambda x, y: mountain(x, y, random.uniform(28, 44), False))
sow(700, (52, 34, 86, 46), 14, lambda x, y: tree(x, y, random.uniform(24, 32), True))
sow(160, (5, 34, 45, 47), 18, lambda x, y: tree(x, y, random.uniform(20, 28), True))
sow(120, (72, 47, 97, 85), 30, lambda x, y: dune(x, y, random.uniform(24, 36)))
sow(60, (74, 56, 97, 84), 20, lambda x, y: palm(x, y, random.uniform(24, 32)))
sow(40, (8, 60, 60, 98), 30, lambda x, y: village(x, y, 26))
sow(120, (5, 60, 66, 99), 30, lambda x, y: hill(x, y, random.uniform(20, 32)))
sow(120, (5, 60, 70, 99), 18, lambda x, y: tree(x, y, random.uniform(18, 26), False))
sow(60, (5, 62, 70, 99), 16, lambda x, y: field(x, y, 18))
# navi e onde
def wave(x, y): pen([(x - 12, y), (x - 6, y - 4), (x, y), (x + 6, y - 4), (x + 12, y)], 1.2, 120)
for _ in range(500):
    x, y = random.uniform(20, W - 20), random.uniform(180, H - 30)
    if not land[max(0, int(y) - 34):int(y) + 34, max(0, int(x) - 34):int(x) + 34].any() and all(math.hypot(x - a, y - b) > 34 for a, b, c in taken): taken.append((x, y, 20)); wave(x, y)
# strada tratteggiata
for t in track:
    for i in range(3, 37, 3): pen([t[i], t[i + 1]], 3.4, 235)
# rosa dei venti
cx, cy, R = 885, 1405, 62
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
Image.fromarray(out, 'RGBA').save(os.path.join(HERE, 'campagna.webp'), quality=80, method=6)
