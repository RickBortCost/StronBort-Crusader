"""Botteghe, magazzini, campi e cantieri della vista 3D, coi loro organi mobili: ruote, argani, magli, campane, mantici.

Stesse misure vere di edifici.py (una casella tre metri, un uomo .6): muri, tetti e travi vengono da lì.
"""
import math, random
import numpy as np
import render_sprites as rs
import edifici as ed
from edifici import beam, box, crate, barrel, chimney, door, falda, gable, hiproof, logs, moving, panel, quoins, rnd, rock, rod, sack, shell, skirt, slab, timber, window, drum, sheet_of, course, drape, tris

CX, CY = .5, -.5
NEW = {}
def real(f):
    """A misure vere: niente allungamento."""
    def build(*a, **k):
        keep, ed.TALL = ed.TALL, 1.0
        try: f(*a, **k)
        finally: ed.TALL = keep
    NEW[f.__name__] = build
    return build

V = lambda *p: np.array(p, float)
ROPE = lambda: rs.mat('corda', (150, 124, 82), noise=.5, scale=60)
DARK = rs.dark
def frame(d):
    """Due direzioni di traverso a `d`."""
    d = np.array(d, float) / np.linalg.norm(d); h = V(0, 0, 1) if abs(d[2]) < .9 else V(1, 0, 0); u = np.cross(d, h); u /= np.linalg.norm(u)
    return d, u, np.cross(d, u)

def ring(c, axis, r, w=.04, n=12, m=None):
    d, u, v = frame(axis); p = [c + (u * math.cos(a) + v * math.sin(a)) * r for a in np.linspace(0, math.tau, n + 1)]
    for a, b in zip(p, p[1:]): beam(a - (b - a) * .06, b + (b - a) * .06, w, m or rs.wood(1))
    return p

def wheel(c, axis, r, w=.04, spokes=6, n=12, hub=.045, iron=False):
    """Ruota a razze col mozzo."""
    c = np.array(c, float); d, u, v = frame(axis); ring(c, axis, r, w, n)
    if iron: ring(c, axis, r + w * .55, w * .5, n, rs.iron())
    for k in range(spokes):
        a = k * math.tau / spokes; beam(c, c + (u * math.cos(a) + v * math.sin(a)) * r, w * .7, rs.wood(k % 2))
    rod(c - d * hub, c + d * hub, hub, rs.wood(0), verts=10); rod(c - d * (hub + .015), c + d * (hub + .015), hub * .45, rs.iron())

def treadwheel(c, axis, r, w=.2):
    """La ruota dove cammina l'uomo: due cerchi e i gradini."""
    c = np.array(c, float); d, u, v = frame(axis)
    for e in (-1, 1): wheel(c + d * w / 2 * e, axis, r, .035, 4, 14, .02)
    for k in range(20):
        a = k * math.tau / 20; q = c + (u * math.cos(a) + v * math.sin(a)) * (r - .012); beam(q - d * w / 2, q + d * w / 2, .03, rs.wood(k % 3))
    rod(c - d * (w / 2 + .12), c + d * (w / 2 + .12), .03, rs.wood(0))

def grindstone(x, y, r=.13, axis=(1, 0, 0), rate=5):
    """Mola sul cavalletto, con la manovella."""
    d, u, v = frame(axis); c = V(x, y, r + .14)
    for e in (-1, 1):
        o = c + d * .075 * e
        for s in (-1, 1): beam(o + V(0, 0, .02), V(*(o[:2] + (u if abs(u[2]) < .5 else v)[:2] * s * .12), 0), .03, rs.wood(1))
    box(x, y, .1, .16 if abs(d[1]) < .5 else .1, .1 if abs(d[1]) < .5 else .16, .05, rs.wood(0))
    with moving('gira', c, d, rate=rate):
        rod(c - d * .032, c + d * .032, r, rs.stone(2), verts=18); rod(c - d * .13, c + d * .13, .013, rs.iron())
        beam(c + d * .13, c + d * .13 + V(0, 0, .07), .016, rs.iron()); rod(c + d * .13 + V(0, 0, .07), c + d * .19 + V(0, 0, .07), .011, rs.wood(2))
        for k in range(5):                             # segni sulla pietra: si vede che gira
            a = k * 1.257; q = c + (u * math.cos(a) + v * math.sin(a)) * r * .72
            for e in (-1, 1): rod(q + d * .03 * e, q + d * .035 * e, .014, rs.stone(4))

def pulley(c, axis, r, rate):
    with moving('gira', c, axis, rate=rate): wheel(c, axis, r, .022, 4, 9, .018)

def rope(a, b, r=.008): rod(a, b, r, ROPE())

def bucket(c, s=1):
    x, y, z = c; rod((x, y, z), (x, y, z + .12 * s), .05 * s, rs.wood(2), .065 * s, 10)
    for q in (.02, .085): rod((x, y, z + q * s), (x, y, z + (q + .014) * s), .064 * s, rs.iron(), cap=False)
    for e in (-1, 1): rod((x + .06 * s * e, y, z + .12 * s), (x, y, z + .2 * s), .005, rs.iron())

def windlass(x, y, base=.0, w=.34, high=.5, rate=2.2, drop=.3, roof=True):
    """Pozzo: vera di pietra, fuso che gira, secchio che va e viene, tettuccio."""
    drum(x, y, base, base + .2, .19, .18, 'sassi', 14, .012); 
    for i in range(10):
        a = i * math.tau / 10; box(x + math.cos(a) * .17, y + math.sin(a) * .17, base + .19, .07, .11, .045, rs.stone(random.choice((0, 2, 4))), (0, 0, a), jit=.008)
    rod((x, y, base + .19), (x, y, base + .2), .13, DARK())
    for e in (-1, 1): beam((x + e * w / 2, y, base), (x + e * w / 2, y, base + high + (.16 if roof else .05)), .04, rs.wood(1))
    c = V(x, y, base + high)
    with moving('gira', c, (1, 0, 0), rate=rate):
        rod(c - V(w / 2 + .05, 0, 0), c + V(w / 2 + .09, 0, 0), .028, rs.wood(0)); beam(c + V(w / 2 + .08, 0, 0), c + V(w / 2 + .08, 0, .1), .02, rs.iron()); rod(c + V(w / 2 + .08, 0, .1), c + V(w / 2 + .15, 0, .1), .012, rs.wood(2))
        for k in range(5): rod(c + V(-.05 + k * .022, 0, 0), c + V(-.032 + k * .022, 0, 0), .036, ROPE(), cap=False)
    rope((x, y, base + .15), (x, y, base + high))
    with moving('sale', c, (0, 0, 1), drop, rate=.9): bucket((x, y, base + .13), .85)
    if roof:
        z = base + high + .12; o = .16
        for e in (-1, 1): falda((x - w / 2 - .08, y + e * o, z), (x + w / 2 + .08, y + e * o, z), (x + w / 2 + .08, y, z + .16), (x - w / 2 - .08, y, z + .16), 'scandole', .008)

def lantern(x, y, z):
    box(x, y, z - .1, .05, .05, .08, rs.mat('lit', (240, 190, 100), emit=(255, 190, 90)), jit=0); box(x, y, z - .02, .07, .07, .015, rs.iron()); box(x, y, z - .115, .07, .07, .015, rs.iron()); rod((x, y, z), (x, y, z - .02), .005, rs.iron())

def table(x, y, sx, sy, h=.24):
    for a in (-1, 1):
        for b in (-1, 1): beam((x + a * (sx / 2 - .03), y + b * (sy / 2 - .03), 0), (x + a * (sx / 2 - .03), y + b * (sy / 2 - .03), h), .035, rs.wood(1))
    n = max(2, round(sy / .09))
    for i in range(n): box(x, y - sy / 2 + (i + .5) * sy / n, h, sx, sy / n - .004, .028, rs.wood(i % 3), jit=.003)

def shed(x0, y0, x1, y1, front, back, name='scandole', posts=2, braces=True):
    """Tettoia a una falda, alta dietro: pali, travi, puntoni."""
    for i in range(posts):
        x = x0 + (x1 - x0) * i / (posts - 1); beam((x, y0, 0), (x, y0, front), .06, rs.wood(1))
        if braces:
            for e in ((1,) if i == 0 else (-1,) if i == posts - 1 else (-1, 1)): beam((x, y0, front - .16), (x + e * .15, y0, front - .01), .035, rs.wood(0))
    beam((x0 - .08, y0, front), (x1 + .08, y0, front), .06, rs.wood(1))
    for i in range(5): x = x0 + (x1 - x0) * i / 4; beam((x, y0 - .08, front - .02 - .08 * (back - front) / (y1 - y0)), (x, y1, back - .03), .04, rs.wood(i % 2))
    k = (back - front) / (y1 - y0)
    falda((x0 - .12, y0 - .16, front + .07 - .16 * k), (x1 + .12, y0 - .16, front + .07 - .16 * k), (x1 + .12, y1 + .13, back + .07 + .13 * k), (x0 - .12, y1 + .13, back + .07 + .13 * k), name, .02)

def house(x0, y0, x1, y1, z, h, base, axis=0, body='rustico', over=.12, name=None, foot=.02):
    shell(x0, y0, x1, y1, 0, z, name=body, foot=foot); gable(x0, y0, x1, y1, z, h, base, axis, over, body='intonaco' if body != 'sassi' else 'rustico', name=name)

def cliff(x0, x1, y0, y1, h, n=5):
    """Fronte di roccia: una parete spaccata a gradoni, coi massi caduti ai piedi."""
    nx, nv = 34, 26; seed = rnd(0, 50); at = np.random.default_rng(int(seed * 1000))
    blocks = np.stack([at.uniform(-.1, 1.1, 40), at.uniform(-.1, 1.1, 40)], 1); lift = at.uniform(-1, 1, (40, 2))
    u, v = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, nv))
    # profilo: su per la parete, poi il pianoro, poi giù dietro
    up = np.clip(v / .62, 0, 1); back = np.clip((v - .62) / .24, 0, 1); down = np.clip((v - .86) / .14, 0, 1)
    d = ((u[..., None] - blocks[:, 0]) * 1.5) ** 2 + ((v[..., None] - blocks[:, 1]) * 1.2) ** 2; k = d.argmin(2)      # blocchi spaccati
    side = np.clip(np.minimum(u, 1 - u) / .16, 0, 1) ** .6
    step = np.round(up * 3.2 + lift[k, 0] * .35) / 3.2; tall = h * (.62 + .38 * side) * (.88 + .12 * np.sin(u * 9 + seed)) * (1 + .1 * lift[k, 1])
    X = x0 + (x1 - x0) * u + lift[k, 1] * .03; Z = np.maximum(0, tall * (up * .75 + np.clip(step, 0, 1) * .25) * (1 - down) - .0)
    Y = y0 + (y1 - y0) * (.42 * np.clip(step, 0, 1) + .1 * up + .3 * back + .18 * down) + lift[k, 0] * .055 * (v < .8) + .05 * (1 - side)
    X += at.normal(0, .008, X.shape); Y += at.normal(0, .009, X.shape); Z = np.where(v <= 0, 0, np.maximum(0, Z + at.normal(0, .009, X.shape) * (Z > .02))); Z[-1] = 0; Z[:, 0] = Z[:, -1] = 0; Z[:, 1] *= .55; Z[:, -2] *= .55
    P = np.stack([X, Y, Z], 2); P = P if P[0, 0, 0] < P[0, -1, 0] else P[:, ::-1]
    T = tris(P).reshape(-1, 3, 3); N = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    if N[: len(N) // 2, 1].mean() > 0: N = -N; T = T[:, ::-1]
    # le normali seguono metà la faccia e metà la forma: spigoli vivi ma non di carta
    tone = np.repeat(at.uniform(.78, 1.1, len(T)), 3)[:, None] * np.array((.74, .71, .66))
    for m in {rs.stone(1).name: rs.stone(1)}.values():
        i = ed.info(m); PP = T.reshape(-1, 3); NN = np.repeat(N, 3, 0)
        ed.push(PP, NN, ed.flat_uv(PP, NN, i['repeat'] * .7), i['sheet'] | int(min(1.2, i['contrast'] * 1.2) * 100) << 8, np.array(i['tint']) * tone)
    for _ in range(n * 3): rock(rnd(x0, x1), y0 + rnd(-.14, .06), rnd(.03, .085))

def leaves_on(c, r, n, mats, size=.032):
    """Fogliame: foglie sciolte sparse su un volume tondo, con la luce che segue la forma."""
    c, r = np.array(c, float), np.array(r, float)
    for m in mats:
        i = ed.info(m); k = n // len(mats) + 1; d = np.random.default_rng(random.randrange(1 << 30)); q = d.normal(size=(k, 3)); q /= np.linalg.norm(q, axis=1, keepdims=True)
        p = c + q * r * d.uniform(.55, 1.08, (k, 1)); p[:, 2] = np.maximum(p[:, 2], .015); f = q + d.normal(0, .55, (k, 3)); f /= np.linalg.norm(f, axis=1, keepdims=True)
        a = np.cross(f, d.normal(size=(k, 3))); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(f, a); s = size * d.uniform(.7, 1.3, (k, 1))
        K = [p - a * s, p - b * s * .55, p + a * s, p + b * s * .55]; one = np.stack([K[0], K[1], K[2], K[0], K[2], K[3]], 1); P = np.concatenate([one, one[:, ::-1]]).reshape(-1, 3)
        N = np.repeat(np.concatenate([q, q]) * .8 + (0, 0, .35), 6, 0); N /= np.linalg.norm(N, axis=1, keepdims=True)
        ed.push(P, N, ed.flat_uv(P, N, 1), i['sheet'], np.array(i['tint']) * np.repeat(np.tile(d.uniform(.65, 1.25, k), 2), 6)[:, None])

def grass_heads(x, y, h, m, tip): rod((x, y, 0), (x + rnd(-.02, .02), y + rnd(-.02, .02), h), .007, m, .014, 4)

def quintain(x, y, phase=0, kind='dondola'):
    """Fantoccio da addestramento: gira sul palo a ogni colpo."""
    straw, canvas = rs.mat('grain', (142, 118, 76), noise=.3, scale=30), rs.mat('sack', (138, 118, 84), noise=.4, scale=60, bump=.8)
    for k in range(3): a = k * 2.1; beam((x + math.cos(a) * .16, y + math.sin(a) * .16, .01), (x, y, .14), .035, rs.wood(1))
    rod((x, y, 0), (x, y, .3), .026, rs.wood(0)); c = V(x, y, .3)
    with moving(kind, c, (0, 0, 1), 1.1, 1.7, phase, .45):
        rod((x, y, .28), (x, y, .52), .075, canvas, .095, 12); rod((x, y, .56), (x, y, .67), .052, canvas, .05, 10); rod((x, y, .5), (x, y, .57), .03, ROPE())
        rod((x - .26, y, .47), (x + .26, y, .47), .018, rs.wood(1)); rod((x, y, .66), (x, y, .7), .062, rs.iron(), .02, 10)
        rod((x + .22, y - .03, .47), (x + .22, y - .05, .47), .1, rs.wood(2), verts=14); rod((x + .22, y - .05, .47), (x + .22, y - .07, .47), .03, rs.iron())
        rope((x - .24, y, .47), (x - .24, y, .32)); sack(x - .24, y, .16, .75)
        for z in (.34, .44): rod((x, y, z), (x, y, z + .014), .1, ROPE(), cap=False)
        for i in range(6): rod((x + rnd(-.05, .05), y + rnd(-.05, .05), .28), (x + rnd(-.09, .09), y + rnd(-.09, .09), .2), .007, straw, .003, 4)

# ---------------------------------------------------------------- materie prime
@real
def m_boscaiolo():
    """Capanna di tronchi, catasta, e la sega da due sul cavalletto alto."""
    x0, y0, x1, y1 = CX - .86, CY - .12, CX + .06, CY + .72
    for k in range(6):
        z = .05 + k * .092
        for y in (y0, y1): rod((x0 - .08, y, z), (x1 + .08, y, z), .05, rs.wood((k + (y > 0)) % 3))
        for x in (x0, x1): rod((x, y0 - .08, z + .046), (x, y1 + .08, z + .046), .05, rs.wood((k + 1) % 3))
    box((x0 + x1) / 2, (y0 + y1) / 2, 0, x1 - x0 + .02, y1 - y0 + .02, .6, rs.wood(0), jit=0, tint=.45)
    door(CX - .5, y0 - .05, .02, .26, .48); window('x', x1 + .05, CY + .3, .26, .13, .15, lit=True)
    gable(x0 - .02, y0 - .02, x1 + .02, y1 + .02, .655, .52, rs.THATCH, 0, .16, body='assi'); chimney(CX - .66, CY + .42, .5, 1.3, .17)
    # il cavalletto coi segantini
    a, b = V(CX + .16, CY - .62, .5), V(CX + .9, CY - .3, .5); d, u, _ = frame(b - a)
    for q in (.12, .88):
        c = a + (b - a) * q
        for e in (-1, 1): beam(c + V(0, 0, -.02), V(*(c[:2] + u[:2] * e * .2), 0), .045, rs.wood(1))
        beam(c - u * .17 + V(0, 0, -.09), c + u * .17 + V(0, 0, -.09), .04, rs.wood(0))
    rod(a, b, .075, rs.wood(0), .068, 14)
    for e, p in ((-1, a), (1, b)): rod(p + d * .003 * e, p + d * .008 * e, .062, rs.mat('cut', (196, 158, 104), scale=25), verts=14)
    m = a + (b - a) * .55
    with moving('sale', m, (0, 0, 1), .2, rate=5.2):
        for e in (-1, 1): beam(m + d * .0 + V(0, 0, .28 * e - .1) - u * .13, m + V(0, 0, .28 * e - .1) + u * .13, .028, rs.wood(2))
        box(m[0], m[1], m[2] - .38, .008, .06, .56, rs.steel(), (0, 0, math.atan2(u[1], u[0]) - math.pi / 2), jit=0)
        for i in range(9): q = m + u * .034 + V(0, 0, -.36 + i * .06); box(q[0], q[1], q[2], .008, .02, .03, rs.steel(), (0, 0, math.atan2(u[1], u[0]) - math.pi / 2), jit=0)
    logs(CX + .55, CY + .3, 4, .6, 1); logs(CX - .55, CY - .72, 3, .46)
    rod((CX - .08, CY - .5, 0), (CX - .08, CY - .5, .15), .1, rs.wood(2), verts=12); beam((CX - .08, CY - .5, .17), (CX + .1, CY - .58, .36), .02, rs.wood(1)); box(CX - .08, CY - .5, .13, .03, .1, .07, rs.steel(), (0, .5, -.4))
    for _ in range(46): box(CX + rnd(-.2, .85), CY + rnd(-.8, -.2), .006, .05, .014, .006, rs.mat('cut', (196, 158, 104), scale=25), (0, 0, rnd(0, 6)), jit=.002)
    skirt(x0, y0, x1, y1, 14)

@real
def m_cava():
    """Fronte di cava e gru a ruota calcatoria col blocco appeso."""
    cliff(CX - .92, CX + .5, CY + .3, CY + .92, .85, 5)
    for i in range(3):
        for j in range(3 - i): box(CX - .76 + j * .24 + i * .12, CY - .7, i * .15, .22, .2, .148, rs.stone(random.choice((0, 2, 4))), (0, 0, rnd(-.05, .05)), jit=.008)
    b = V(CX + .42, CY + .02, 0); top = b + V(0, 0, 1.32); tip = V(CX - .36, CY - .2, 1.5)
    for dx, dy in ((.3, .26), (-.26, .3), (.3, -.28), (-.24, -.3)): beam(b + V(dx, dy, 0), b + V(0, 0, .72), .055, rs.wood(1))
    beam(b, top, .09, rs.wood(0)); beam(b + V(0, 0, .98), tip, .07, rs.wood(1)); beam(b + V(0, 0, .5), b + (tip - b) * V(.5, .5, 0) + V(0, 0, 1.2), .05, rs.wood(2)); rope(top, tip); beam(top - V(.1, 0, .03), top + V(.1, 0, -.03), .06, rs.wood(1))
    w = b + V(.12, -.1, .36)
    with moving('gira', w, (0, 1, 0), rate=.9): treadwheel(w, (0, 1, 0), .34, .22)
    rope(w + V(0, .16, .02), top + V(0, .02, 0)); pulley(tip, (tip[1] - b[1], b[0] - tip[0], 0), .06, 1.8)
    q = V(tip[0], tip[1], 0); rope(q + V(0, 0, .3), tip, .009)
    with moving('sale', q, (0, 0, 1), .62, rate=.9 * .5):
        box(q[0], q[1], .1, .26, .2, .18, rs.stone(2), jit=.012)
        for e in (-1, 1):
            rope((q[0] + e * .135, q[1], .1), (q[0] + e * .135, q[1], .29)); rope((q[0] + e * .135, q[1], .29), (q[0], q[1], .42))
        rod((q[0], q[1], .41), (q[0], q[1], .46), .02, rs.iron())
    box(CX - .1, CY - .62, 0, .3, .24, .16, rs.stone(0), (0, 0, .4), jit=.02); box(CX + .62, CY - .66, 0, .26, .22, .2, rs.stone(1), (0, 0, -.3), jit=.02)
    beam((CX + .1, CY - .46, .01), (CX + .28, CY - .72, .16), .014, rs.iron()); box(CX + .3, CY - .4, 0, .08, .05, .05, rs.iron()); rod((CX + .3, CY - .4, .04), (CX + .46, CY - .44, .05), .01, rs.wood(1))
    for _ in range(60): rock(CX + rnd(-.9, .9), CY + rnd(-.9, .6), rnd(.012, .045))

def headframe(x, y, high, r, drop):
    """Castelletto della miniera: quattro gambe, la ruota in cima, il secchione nel pozzo."""
    for a in (-1, 1):
        for b in (-1, 1): beam((x + a * .24, y + b * .2, 0), (x + a * .1, y + b * .09, high), .055, rs.wood(1))
        for z in (.34, .7): k = 1 - z / high * .58; beam((x - .24 * k, y + a * .2 * k, z), (x + .24 * k, y + a * .2 * k, z), .035, rs.wood(0)); beam((x + a * .24 * k, y - .2 * k, z), (x + a * .24 * k, y + .2 * k, z), .035, rs.wood(2))
    box(x, y, high, .3, .28, .04, rs.wood(1)); c = V(x, y, high + r + .06)
    for e in (-1, 1): beam((x - .1, y + e * .07, high + .03), (x, y + e * .07, c[2] + .02), .035, rs.wood(1)); beam((x + .1, y + e * .07, high + .03), (x, y + e * .07, c[2] + .02), .035, rs.wood(1))
    with moving('gira', c, (0, 1, 0), rate=2.4): wheel(c, (0, 1, 0), r, .03, 6, 14, .03, iron=True)
    rope((x - r, y, .08), (x - r, y, c[2])); 
    for i in range(4): box(x + (.17 if i == 0 else -.17 if i == 1 else 0), y + (.17 if i == 2 else -.17 if i == 3 else 0), 0, .06 if i < 2 else .4, .4 if i < 2 else .06, .09, rs.wood(i % 3))
    box(x, y, .004, .28, .28, .02, DARK(), jit=0)
    with moving('sale', c, (0, 0, 1), drop, rate=.8):
        bucket((x - r, y, .06), 1.15)
        for _ in range(4): rock(x - r + rnd(-.03, .03), y + rnd(-.03, .03), .022, .2)
    return c

def rails(x, y0, y1, w=.13):
    n = round((y1 - y0) / .13)
    for i in range(n): box(x, y0 + (i + .5) * (y1 - y0) / n, 0, w * 2 + .1, .05, .018, rs.wood(i % 3), jit=.004)
    for e in (-1, 1): box(x + e * w, (y0 + y1) / 2, .018, .018, y1 - y0, .02, rs.iron())

def cart(x, y, load, w=.13):
    for i in range(5): box(x, y - .15 + i * .075, .07, .22, .072, .02, rs.wood(i % 3), jit=.002)
    for e in (-1, 1):
        box(x + e * .12, y, .08, .02, .38, .14, rs.wood(1), (0, e * .12, 0)); box(x, y + e * .18, .08, .24, .02, .14, rs.wood(2))
        for s in (-1, 1): rod((x + e * (w - .012), y + s * .1, .075), (x + e * (w + .014), y + s * .1, .075), .042, rs.iron(), verts=12)
        box(x + e * .13, y - .12, .08, .012, .025, .15, rs.iron()); box(x + e * .13, y + .12, .08, .012, .025, .15, rs.iron())
    for i in range(11): rock(x + rnd(-.08, .08), y + rnd(-.13, .13), rnd(.025, .045), .2) if load is None else box(x + rnd(-.07, .07), y + rnd(-.12, .12), .17, .06, .06, .05, load, (rnd(0, 1), rnd(0, 1), 0), jit=.012)

def mouth(x, y, h=.56, w=.4):
    box(x, y + .06, 0, w, .1, h, DARK(), jit=0)
    for k in range(2):
        for e in (-1, 1): beam((x + e * (w / 2 + .02), y - k * .12, 0), (x + e * (w / 2 - .01), y - k * .12, h), .065, rs.wood(1))
        beam((x - w / 2 - .1, y - k * .12, h + .02), (x + w / 2 + .1, y - k * .12, h + .02), .075, rs.wood(0))
    for i in range(5): box(x - w / 2 + i * w / 4, y - .06, h + .05, w / 4, .24, .025, rs.wood(i % 3), jit=.004)

@real
def m_miniera():
    """Galleria armata nella collina, binari col carrello, castelletto col secchione."""
    cliff(CX - .92, CX + .22, CY + .22, CY + .92, .9, 5)
    for _ in range(9): box(CX - .35 + rnd(-.6, .6), CY + .6 + rnd(-.3, .3), .35 * random.random(), rnd(.2, .36), rnd(.18, .32), rnd(.2, .5), rs.stone(random.choice((0, 1, 2, 4))), (rnd(-.3, .3), rnd(-.3, .3), rnd(0, 3)), jit=.05)
    x = CX - .4; mouth(x, CY + .08); rails(x, CY - .92, CY + .1)
    with moving('sale', (x, CY, 0), (0, -1, 0), .62, rate=.55): cart(x, CY - .16, rs.iron())
    headframe(CX + .5, CY + .3, 1.12, .15, .5)
    for i in range(22): rock(CX + .5 + rnd(-.32, .32), CY - .55 + rnd(-.24, .24), rnd(.02, .07))
    for i in range(9): box(CX + .5 + rnd(-.2, .2), CY - .55 + rnd(-.14, .14), .04, .08, .07, .06, rs.iron(), (rnd(0, 1), rnd(0, 1), rnd(0, 3)), jit=.015)
    beam((CX + .16, CY - .5, .01), (CX + .1, CY - .3, .3), .018, rs.wood(1)); lantern(x + .25, CY - .06, .5); barrel(CX + .84, CY - .24)

@real
def m_scavo():
    """La miniera contesa: una bocca sola, il verricello e il carrello."""
    cliff(CX - .9, CX + .5, CY + .18, CY + .92, .95, 6)
    x = CX - .2; mouth(x, CY + .04, .54, .44); rails(x, CY - .9, CY + .06)
    with moving('sale', (x, CY, 0), (0, -1, 0), .6, rate=.6): cart(x, CY - .2, None)
    windlass(CX + .55, CY - .42, rate=2.4, roof=False)
    for _ in range(40): rock(CX + rnd(-.9, .9), CY + rnd(-.85, .1), rnd(.012, .05))
    lantern(x + .28, CY - .1, .48); crate(CX - .7, CY - .55, 0, .2); barrel(CX - .7, CY - .25)

# ---------------------------------------------------------------- cibo
@real
def m_orto():
    """File di ortaggi, steccato, lo spaventapasseri che ondeggia e il pozzo a bilanciere."""
    soil = rs.mat('zolla', (84, 64, 46), noise=.5, scale=20)
    greens = [rs.mat(f'foglia{i}', c, noise=.4, scale=26) for i, c in enumerate(((74, 96, 44), (92, 108, 52), (62, 84, 50)))]
    for i in range(6):
        y = CY - .66 + i * .22; box(CX - .12, y, 0, 1.36, .13, .045, soil, jit=.012)
        for j in range(12):
            x = CX - .74 + j * .113; kind = i % 3
            if kind == 0:                               # cavoli
                for k in range(5): a = k * 1.257 + j; box(x + math.cos(a) * .024, y + math.sin(a) * .024, .04, .055, .045, .012, greens[0], (math.sin(a) * .9, -math.cos(a) * .9, a), jit=.006)
                box(x, y, .045, .05, .05, .045, greens[1], (0, 0, j), jit=.012)
            elif kind == 1:                             # cipolle e porri
                for k in range(5): rod((x, y, .03), (x + rnd(-.05, .05), y + rnd(-.05, .05), rnd(.13, .2)), .007, greens[k % 3], .002, 4)
            else:                                       # piselli sulle frasche
                rod((x, y, 0), (x + rnd(-.01, .01), y, .3), .007, rs.wood(1))
                for k in range(6): a = rnd(0, 6); box(x + math.cos(a) * .025, y + math.sin(a) * .025, .05 + k * .04, .045, .04, .01, greens[2 - k % 2], (rnd(-.8, .8), rnd(-.8, .8), a), jit=.006)
    for s in np.linspace(-.92, .92, 9):
        for p in ((CX + s, CY - .92), (CX + .92, CY + s), (CX - .92, CY + s), (CX + s, CY + .92)): beam((*p, 0), (p[0] + rnd(-.012, .012), p[1], rnd(.2, .26)), .034, rs.wood(1))
    for z in (.09, .17):
        for a, b in (((-.92, -.92), (.92, -.92)), ((.92, -.92), (.92, .92)), ((-.92, .92), (.92, .92)), ((-.92, -.92), (-.92, .92))): beam((CX + a[0], CY + a[1], z), (CX + b[0], CY + b[1], z + .01), .02, rs.wood(0))
    c = V(CX - .1, CY + .1, 0)
    with moving('dondola', c, (0, 1, 0), .1, 1.9):
        rod(c, c + V(0, 0, .72), .02, rs.wood(1)); rod(c + V(-.27, 0, .52), c + V(.27, 0, .54), .016, rs.wood(0)); rag = rs.cloth('straccio', (112, 82, 58))
        for e in (-1, 1): box(c[0] + e * .15, c[1], .42, .2, .05, .12, rag, (0, e * .1, 0), jit=.02)
        box(c[0], c[1], .3, .18, .09, .26, rag, jit=.02); rod(c + V(0, 0, .58), c + V(0, 0, .7), .055, rs.mat('sack', (138, 118, 84), noise=.4, scale=60, bump=.8), .05)
        rod(c + V(0, 0, .69), c + V(0, 0, .7), .11, rs.mat('grain', (142, 118, 76), noise=.3, scale=30), .1); rod(c + V(0, 0, .7), c + V(0, 0, .78), .06, rs.mat('grain', (142, 118, 76), noise=.3, scale=30), .04)
    p = V(CX + .74, CY + .5, .66); drum(p[0] - .02, CY - .02, 0, .17, .15, .14, 'sassi', 12, .012); rod((p[0] - .02, CY - .02, .16), (p[0] - .02, CY - .02, .172), .1, DARK())
    beam((p[0], p[1], 0), p + V(0, 0, .03), .06, rs.wood(1))
    with moving('dondola', p, (1, 0, 0), .24, 1.1):
        beam(p + V(0, .34, -.05), p + V(0, -.52, .12), .035, rs.wood(0)); box(p[0], p[1] + .32, p[2] - .16, .13, .1, .13, rs.stone(2), jit=.02); rope(p + V(0, -.51, .12), p + V(0, -.51, -.24)); bucket(p + V(0, -.51, -.42), .9)

@real
def m_fattoria():
    """Fienile, campo di grano, covoni e il pozzo."""
    gold = [rs.mat(f'spiga{i}', c, noise=.3, scale=30) for i, c in enumerate(((150, 126, 74), (134, 110, 62), (164, 142, 92)))]
    box(CX - .14, CY - .46, 0, 1.5, .86, .02, rs.mat('zolla', (84, 64, 46), noise=.5, scale=20), jit=.01)
    for i in range(23):
        for j in range(12):
            x, y = CX - .86 + i * .064 + rnd(-.015, .015), CY - .86 + j * .07 + rnd(-.012, .012); h = rnd(.17, .25) + .02 * math.sin(i * .7 + j)
            for _ in range(2): grass_heads(x + rnd(-.02, .02), y + rnd(-.02, .02), h, random.choice(gold), None)
    x0, y0, x1, y1 = CX - .84, CY + .14, CX + .14, CY + .84
    shell(x0, y0, x1, y1, 0, .34, name='sassi', foot=.02); timber(x0 - .02, y0 - .02, x1 + .02, y1 + .02, .33, .72, body='assi', posts=5)
    gable(x0 - .02, y0 - .02, x1 + .02, y1 + .02, .72, .58, rs.THATCH, 0, .14, body='assi')
    for e in (-1, 1): box(CX - .35 + e * .15, y0 - .045, .02, .27, .03, .56, rs.wood(1), jit=.006); beam((CX - .35 + e * .28, y0 - .07, .06), (CX - .35 + e * .03, y0 - .07, .54), .025, rs.wood(0))
    box(CX - .35, y0 - .05, .58, .68, .05, .05, rs.wood(0)); window('x', x1 + .025, CY + .5, .44, .15, .14)
    for x, y in ((.38, .22), (.5, .0), (.72, .12)):     # covoni
        for k in range(16): a = k * .39; rod((CX + x + math.cos(a) * .085, CY + y + math.sin(a) * .085, 0), (CX + x + math.cos(a) * .05, CY + y + math.sin(a) * .05, .24), .018, gold[k % 3], .022, 5)
        rod((CX + x, CY + y, .13), (CX + x, CY + y, .15), .075, ROPE(), cap=False)
    windlass(CX + .56, CY + .58, rate=1.9); skirt(x0, y0, x1, y1, 16)

@real
def m_granaio():
    """Magazzino su pilastri coi funghi di pietra contro i topi, e la puleggia che tira su i sacchi."""
    for i in (-1, 0, 1):
        for j in (-1, 0, 1): rod((CX + i * .5, CY + .1 + j * .42, 0), (CX + i * .5, CY + .1 + j * .42, .18), .06, rs.stone(1), .045, 10); rod((CX + i * .5, CY + .1 + j * .42, .17), (CX + i * .5, CY + .1 + j * .42, .21), .095, rs.stone(2), .08, 10)
    x0, y0, x1, y1 = CX - .58, CY - .38, CX + .58, CY + .58
    for i in range(3): beam((x0 - .06, CY + .1 + (i - 1) * .42, .235), (x1 + .06, CY + .1 + (i - 1) * .42, .235), .07, rs.wood(1))
    box(CX, CY + .1, .26, 1.24, 1.04, .04, rs.wood(0)); timber(x0, y0, x1, y1, .3, .96, body='assi', posts=5)
    gable(x0, y0, x1, y1, .96, .62, rs.THATCH, 1, .16, body='assi')
    box(CX, y0 - .02, .32, .34, .03, .5, DARK(), jit=0)
    for e in (-1, 1): box(CX + e * .27, y0 - .045, .32, .2, .025, .5, rs.wood(1), (0, 0, -e * .15), jit=.004)
    p = V(CX, y0 - .34, 1.36); beam(V(CX, y0 + .1, 1.38), p + V(0, -.05, .03), .06, rs.wood(0)); beam(V(CX, y0 - .03, 1.08), V(CX, y0 - .22, 1.36), .035, rs.wood(1))
    pulley(p - V(0, 0, .05), (0, 1, 0), .06, 2.6); q = V(p[0] - .06, p[1], 0); rope(q + V(0, 0, .36), q + V(0, 0, 1.31))
    with moving('sale', q, (0, 0, 1), .7, rate=.62): sack(q[0], q[1], .1, 1.05); rope(q + V(0, 0, .33), q + V(0, 0, .42), .012)
    for k in range(5): box(CX + .42, y0 - .1 - k * .06, .24 - k * .05, .26, .07, .03, rs.wood(k % 3))
    for x, y in ((-.6, -.62), (-.48, -.7), (-.66, -.78), (.72, -.5)): sack(CX + x, CY + y)
    box(CX - .3, CY - .72, 0, .3, .2, .1, rs.wood(1)); barrel(CX + .76, CY - .74)

@real
def m_mercato():
    """Tre banchi con le tende, la stadera che oscilla, un carretto."""
    cream, red, blue = rs.cloth('cream', (186, 172, 140)), rs.cloth('rosso', (124, 48, 40)), rs.cloth('blu', (52, 72, 104))
    goods = [rs.mat(f'merce{i}', c, noise=.35, scale=24) for i, c in enumerate(((150, 52, 40), (178, 136, 56), (92, 112, 54), (118, 74, 44)))]
    for n, (ox, oy, w) in enumerate(((-.44, .46, .8), (.46, .42, .72), (.34, -.4, .8))):
        x, y = CX + ox, CY + oy; dye = (red, blue, red)[n]
        for a in (-1, 1): beam((x + a * w / 2, y - .24, 0), (x + a * w / 2, y - .24, .64), .042, rs.wood(1)); beam((x + a * w / 2, y + .24, 0), (x + a * w / 2, y + .24, .86), .042, rs.wood(1))
        beam((x - w / 2 - .03, y - .24, .64), (x + w / 2 + .03, y - .24, .64), .035, rs.wood(0)); beam((x - w / 2 - .03, y + .24, .86), (x + w / 2 + .03, y + .24, .86), .035, rs.wood(0))
        k = 8
        for i in range(k):                              # strisce tese, con la balza
            m = dye if i % 2 else cream; a, b = x - w / 2 - .06 + i * (w + .12) / k, x - w / 2 - .06 + (i + 1) * (w + .12) / k; ii = ed.info(m)
            u, v = np.meshgrid(np.linspace(a, b, 3), np.linspace(0, 1, 7)); z = .69 + v * .22 - .05 * np.sin(v * math.pi) - .012 * np.sin((u - a) / (b - a) * math.pi)
            for s in (1, -1): G = np.stack([u, y - .33 + v * .62, z - (.004 if s < 0 else 0)], 2); N = np.tile((0, -.33 * s, .94 * s), (ed.tris(G).shape[0], 1)); ed.push(ed.tris(G), N, ed.tris(np.stack([u, v], 2)) * 2, ii['sheet'] | int(ii['contrast'] * 100) << 8, np.array(ii['tint']))
            box((a + b) / 2, y - .335, .59, b - a, .008, .1, m, (0, 0, 0), jit=.003)
        table(x, y - .06, w - .06, .34, .26)
        for i in range(3):
            cxx = x - w / 3 + i * w / 3; g = goods[(n + i) % 4]; box(cxx, y - .08, .285, .2, .22, .05, rs.wood(2), jit=.004)
            for q in range(14): rod((cxx + rnd(-.075, .075), y - .08 + rnd(-.085, .085), .32), (cxx + rnd(-.075, .075), y - .08 + rnd(-.085, .085), .355), .024, g, .017, 6)
    p = V(CX + .34, CY - .64, .62)                       # la stadera appesa alla trave
    with moving('dondola', p, (0, 1, 0), .16, 2.1):
        rope(p, p - V(0, 0, .1), .005); rod(p + V(-.15, 0, -.1), p + V(.15, 0, -.1), .009, rs.iron())
        for e in (-1, 1):
            for d in (-1, 1): rope(p + V(e * .14, 0, -.1), p + V(e * .14 + d * .045, 0, -.24), .003)
            rod(p + V(e * .14, 0, -.25), p + V(e * .14, 0, -.235), .045, rs.mat('gold', (112, 88, 48), rough=.5, metal=.85), .055, 10)
    c = V(CX - .5, CY - .5, .2)                          # carretto a mano
    for e in (-1, 1): wheel(c + V(0, e * .2, -.02), (0, 1, 0), .17, .03, 6, 12, .03, iron=True)
    for i in range(5): box(c[0], c[1] - .14 + i * .07, c[2] + .02, .6, .066, .025, rs.wood(i % 3), jit=.003)
    for e in (-1, 1): box(c[0], c[1] + e * .17, c[2] + .04, .6, .02, .1, rs.wood(1)); beam(c + V(.28, e * .13, .03), c + V(.62, e * .12, -.02), .026, rs.wood(0))
    for i in range(3): sack(c[0] - .17 + i * .17, c[1] + rnd(-.04, .04), c[2] + .04)
    for x, y in ((-.84, .02), (-.7, -.04), (.86, .0)): barrel(CX + x, CY + y)
    crate(CX + .8, CY - .78); crate(CX - .1, CY - .82)

# ---------------------------------------------------------------- mestieri
def workshop(base, body='rustico'):
    """Casa del mestiere dietro, tettoia da lavoro davanti."""
    x0, y0, x1, y1 = CX - .82, CY + .12, CX + .42, CY + .8
    house(x0, y0, x1, y1, .62, .5, base, 0, body); shed(x0 + .05, CY - .16, x1 - .05, y0, .6, .7, 'scandole' if base != rs.TERRACOTTA else 'coppi', 3)
    door(CX - .55, y0 - .015, .02, .25, .5); window('y', CX + .12, y0 - .005, .28, .15, .17, lit=True); window('x', x1 + .005, CY + .46, .28, .13, .17, lit=True); skirt(x0, y0, x1, y1, 16)

@real
def m_arcaio():
    """Archi appesi, legni in piega, la ruota che torce le corde, il bersaglio."""
    workshop(rs.THATCH); table(CX - .34, CY - .6, .6, .24)
    def bow(x, y, z, tall, a=0):
        p = [V(x + .12 * math.cos(t * 1.4) * math.cos(a) - .02, y + .12 * math.cos(t * 1.4) * math.sin(a), z + tall * (t + 1) / 2) for t in np.linspace(-1, 1, 8)]
        for q, r in zip(p, p[1:]): rod(q, r, .012, rs.wood(2))
        rope(p[0], p[-1], .003)
    for i in range(5): bow(CX - .72 + i * .25, CY - .2, .12, .46)
    for i in range(6): rod((CX - .56 + i * .06, CY - .64, .285), (CX - .24 + i * .05, CY - .56, .285), .006, rs.wood(1))
    w = V(CX + .62, CY - .12, .3)                        # la ruota da corde
    beam((w[0], w[1] - .1, 0), (w[0], w[1] - .06, .32), .035, rs.wood(1)); beam((w[0], w[1] + .1, 0), (w[0], w[1] + .06, .32), .035, rs.wood(1)); box(w[0] - .1, w[1], .05, .5, .1, .04, rs.wood(0))
    with moving('gira', w, (0, 1, 0), rate=3.4): wheel(w, (0, 1, 0), .2, .022, 8, 14, .025)
    beam((w[0] - .32, w[1], 0), (w[0] - .32, w[1], .28), .03, rs.wood(1)); rope(w + V(0, 0, .2), w + V(-.32, 0, -.03)); rope(w + V(0, 0, -.2), w + V(-.32, 0, -.03))
    t = V(CX + .5, CY - .68, .34); straw = rs.mat('grain', (142, 118, 76), noise=.3, scale=30)
    for e in (-1, 1): beam((t[0] - .1, t[1] + e * .16, 0), (t[0] + .03, t[1] + e * .08, .56), .03, rs.wood(1))
    for r, m, o in ((.21, straw, 0), (.14, rs.cloth('rosso', (124, 48, 40)), .012), (.08, rs.cloth('cream', (186, 172, 140)), .02), (.035, rs.cloth('rosso', (124, 48, 40)), .028)): rod(t + V(-.03 if r > .2 else 0, 0, 0), t + V(.045 + o, 0, 0), r, m, verts=16)
    for y, z in ((.05, .06), (-.03, -.1), (.02, .01)): rod(t + V(.05, y, z), t + V(.26, y + .01, z + .03), .006, rs.wood(1)); box(t[0] + .24, t[1] + y, t[2] + z + .012, .05, .004, .03, rs.cloth('cream', (186, 172, 140)))
    barrel(CX + .12, CY - .36)

@real
def m_lanciaio():
    """Tornio a pertica che fa girare l'asta, rastrelliera, mola."""
    workshop(rs.TERRACOTTA); y = CY - .5
    for x in (-.68, .22): beam((CX + x, y - .09, 0), (CX + x, y, .4), .045, rs.wood(1)); beam((CX + x, y + .09, 0), (CX + x, y, .4), .045, rs.wood(1))
    for e in (-1, 1): beam((CX - .72, y + e * .035, .3), (CX + .26, y + e * .035, .3), .035, rs.wood(0))
    c = V(CX - .23, y, .42)
    with moving('gira', c, (1, 0, 0), rate=9):
        rod(c - V(.42, 0, 0), c + V(.42, 0, 0), .019, rs.wood(2)); 
        for k in range(3): rod(c + V(-.03 + k * .03, 0, 0), c + V(-.015 + k * .03, 0, 0), .027, ROPE(), cap=False)
        beam(c + V(-.38, 0, 0), c + V(-.38, 0, .03), .014, rs.iron()); beam(c + V(.38, 0, 0), c + V(.38, 0, .03), .014, rs.iron())
    d = V(CX - .23, y - .2, .04)
    with moving('dondola', V(CX - .23, y + .16, .02), (1, 0, 0), .16, 9 / 2): beam((CX - .23, y + .16, .02), (CX - .23, y - .26, .1), .045, rs.wood(1))
    rope((CX - .23, y - .02, .1), (CX - .23, y, .62)); beam((CX - .23, y + .26, .64), (CX - .23, y - .06, .62), .025, rs.wood(2))
    for i in range(8):
        x = CX + .6 + i * .032; a, b = V(x, CY + .06, .02), V(x + .02, CY + .16, .94); rod(a, b, .011, rs.wood(i % 3)); rod(b, b + V(0, .012, .12), .02, rs.steel(), .001)
    beam((CX + .54, CY + .16, 0), (CX + .54, CY + .16, .62), .04, rs.wood(1)); beam((CX + .9, CY + .16, 0), (CX + .9, CY + .16, .62), .04, rs.wood(1)); beam((CX + .5, CY + .15, .56), (CX + .94, CY + .15, .56), .035, rs.wood(0))
    grindstone(CX + .62, CY - .5, .14, (0, 1, 0), 5.5); crate(CX + .32, CY - .8); logs(CX - .62, CY - .02, 3, .3)

@real
def m_fabbro():
    """Fucina col camino, mantice, maglio a camme sull'incudine, mola."""
    workshop(rs.SLATE, 'sassi'); chimney(CX - .56, CY + .16, 0, 1.5, .3)
    x, y = CX - .56, CY - .1; shell(x - .19, y - .14, x + .19, y + .16, 0, .28, name='sassi', corners=False)
    for i in range(12): box(x + rnd(-.12, .12), y + rnd(-.09, .09), .27, .05, .045, .035, rs.mat('brace', (255, 120, 30), emit=(255, 110, 20)) if i % 3 else DARK(), (0, 0, rnd(0, 3)), jit=.01)
    b = V(CX - .24, CY - .1, .24); hide = rs.mat('cuoio', (92, 62, 40), noise=.4, scale=40)
    box(b[0] + .12, b[1], .16, .34, .2, .03, rs.wood(1)); beam((b[0] + .02, b[1], 0), (b[0] + .02, b[1], .17), .04, rs.wood(0)); beam((b[0] + .22, b[1], 0), (b[0] + .22, b[1], .17), .04, rs.wood(0)); rod(b + V(-.05, 0, -.03), b + V(-.16, 0, .0), .02, rs.iron(), .012)
    with moving('dondola', b + V(-.05, 0, -.03), (0, 1, 0), .13, 2.6):
        box(b[0] + .13, b[1], .25, .32, .2, .025, rs.wood(2), (0, -.18, 0)); box(b[0] + .15, b[1], .19, .24, .17, .06, hide, (0, -.1, 0), jit=.012); beam(b + V(.26, 0, .07), b + V(.42, 0, .11), .022, rs.wood(1))
    a = V(CX + .12, CY - .62, 0)                           # il maglio
    rod(a, a + V(0, 0, .2), .1, rs.wood(0), .09, 12); box(a[0], a[1], .2, .2, .1, .07, rs.iron(), jit=.004); rod(a + V(.1, 0, .245), a + V(.19, 0, .25), .03, rs.iron(), .004)
    box(a[0] - .01, a[1], .272, .1, .035, .02, rs.mat('brace', (255, 120, 30), emit=(255, 110, 20)), jit=.003)
    h = a + V(.0, .42, .34)
    for e in (-1, 1): beam((h[0] + e * .09, h[1], 0), (h[0] + e * .07, h[1], .42), .045, rs.wood(1))
    with moving('batte', h, (-1, 0, 0), .5, 4.4):
        beam(h + V(0, .12, .0), h + V(0, -.42, .02), .045, rs.wood(1)); box(h[0], h[1] - .42, .295, .1, .1, .13, rs.iron(), jit=.004); rod(h - V(.08, 0, 0), h + V(.08, 0, 0), .018, rs.iron())
    grindstone(CX + .64, CY - .56, .14, (0, 1, 0), 6); barrel(CX + .6, CY - .1); barrel(CX - .3, CY - .6)
    for i in range(5): rod((CX + .5 + i * .035, CY + .07, .04), (CX + .5 + i * .035, CY + .1, .56), .008, rs.steel()); box(CX + .5 + i * .035, CY + .085, .14, .05, .012, .014, rs.iron())
    for i in range(6): box(CX - .78 + (i % 3) * .1, CY - .6, .035 * (i // 3), .09, .2, .034, rs.iron(), jit=.003)

@real
def m_officina():
    """Cantiere delle macchine: un mangano a metà, la gru col peso, una ruota da finire."""
    x0, y0, x1, y1 = CX - .84, CY + .2, CX + .34, CY + .84
    shell(x0, y0, x1, y1, 0, .3, name='sassi'); 
    for x in np.linspace(x0, x1, 4):
        for y in (y0 + .02, y1 - .02): beam((x, y, .28), (x, y, .84), .06, rs.wood(1))
    for y in (y0 + .02, y1 - .02): beam((x0 - .06, y, .85), (x1 + .06, y, .85), .06, rs.wood(0))
    box((x0 + x1) / 2, y1 - .06, .28, x1 - x0, .03, .56, rs.wood(2)); gable(x0, y0, x1, y1, .86, .5, rs.THATCH, 0, .14, body='assi')
    c = V(CX - .36, CY - .32, 0)                          # il telaio del mangano
    for e in (-1, 1): beam(c + V(-.42, e * .2, .12), c + V(.42, e * .2, .12), .075, rs.wood(1)); beam(c + V(.02, e * .2, .14), c + V(.02, e * .2, .52), .06, rs.wood(0)); beam(c + V(.26, e * .2, .15), c + V(.04, e * .2, .46), .04, rs.wood(2)); beam(c + V(-.4, e * .2, 0), c + V(-.4, e * .2, .1), .07, rs.wood(0)); beam(c + V(.4, e * .2, 0), c + V(.4, e * .2, .1), .07, rs.wood(0))
    for x in (-.36, .0, .36): beam(c + V(x, -.24, .13), c + V(x, .24, .13), .05, rs.wood(1))
    beam(c + V(.02, -.24, .5), c + V(.02, .24, .5), .06, rs.wood(1)); beam(c + V(-.12, 0, .16), c + V(-.5, 0, .38), .045, rs.wood(2)); rod(c + V(-.16, -.2, .17), c + V(-.16, .2, .17), .05, ROPE())
    b = V(CX + .66, CY + .3, 0); tip = V(CX + .34, CY - .12, 1.12); beam(b, b + V(0, 0, .96), .075, rs.wood(0)); beam(b + V(0, 0, .8), tip, .055, rs.wood(1)); beam(b + V(0, 0, .42), (b + V(0, 0, .8)) * .5 + tip * .5, .04, rs.wood(2)); rope(b + V(0, 0, .96), tip)
    for dx, dy in ((.2, .2), (-.18, .22), (.22, -.18)): beam(b + V(dx, dy, 0), b + V(0, 0, .45), .045, rs.wood(1))
    d = V(b[0], b[1], .3)
    with moving('gira', d, (1, 0, 0), rate=1.6):
        rod(d - V(.17, 0, 0), d + V(.12, 0, 0), .04, rs.wood(0))
        for k in range(4): a = k * math.pi / 2; beam(d - V(.15, 0, 0), d + V(-.15, math.cos(a) * .19, math.sin(a) * .19), .024, rs.wood(1))
    pulley(tip, (tip[1] - b[1], b[0] - tip[0], 0), .05, 2.2); rope((tip[0], tip[1], .4), tip)
    with moving('sale', tip, (0, 0, 1), .34, rate=.8): beam((tip[0] - .26, tip[1] + .1, .3), (tip[0] + .26, tip[1] - .1, .3), .07, rs.wood(1)); rope((tip[0] - .14, tip[1] + .05, .32), (tip[0], tip[1], .46)); rope((tip[0] + .14, tip[1] - .05, .32), (tip[0], tip[1], .46))
    w = V(CX + .52, CY - .6, .3)                          # la ruota sul cavalletto
    for e in (-1, 1): beam((w[0] - .14, w[1] + e * .1, 0), w + V(0, e * .1, 0), .035, rs.wood(1)); beam((w[0] + .14, w[1] + e * .1, 0), w + V(0, e * .1, 0), .035, rs.wood(1))
    with moving('gira', w, (0, 1, 0), rate=1.3): wheel(w, (0, 1, 0), .24, .042, 8, 14, .05, iron=True)
    logs(CX - .5, CY - .78, 3, .7); barrel(CX + .84, CY - .1); crate(CX + .86, CY - .34)
    for _ in range(26): box(CX + rnd(-.7, .8), CY + rnd(-.7, .1), .006, .05, .014, .006, rs.mat('cut', (196, 158, 104), scale=25), (0, 0, rnd(0, 6)), jit=.002)

# ---------------------------------------------------------------- borgo
@real
def m_taverna():
    """Locanda a due piani: insegna che cigola, spiedo che gira sul fuoco, tavoli fuori."""
    x0, y0, x1, y1 = CX - .8, CY - .2, CX + .62, CY + .78
    shell(x0, y0, x1, y1, 0, .62, name='rustico', foot=.02)
    for s in np.linspace(x0, x1, 8): box(s, (y0 + y1) / 2, .6, .06, y1 - y0 + .16, .06, rs.wood(1))
    j = .06; timber(x0 - j, y0 - j, x1 + j, y1 + j, .65, 1.2, posts=7); gable(x0 - j, y0 - j, x1 + j, y1 + j, 1.2, .74, rs.TERRACOTTA, 0, .15)
    door(CX - .12, y0 - .015, .03, .32, .5); lantern(CX + .1, y0 - .07, .56)
    for s in (-.58, .36): window('y', CX + s, y0 - .005, .24, .2, .2, lit=True)
    for s in (-.6, -.22, .16, .5): window('y', CX + s - .05, y0 - j - .005, .84, .15, .2, lit=s != -.22)
    for s in (.02, .5): window('x', x1 + j + .005, CY + s, .84, .15, .2, lit=True)
    window('x', x1 + .005, CY + .3, .26, .16, .18, lit=True); chimney(CX - .56, CY + .5, 1.2, 2.12, .22); chimney(CX + .46, CY + .52, 1.2, 2.0, .18)
    p = V(CX - .4, y0 - .34, .92); beam(V(CX - .4, y0, .96), p + V(0, -.08, .04), .035, rs.wood(0)); rod(V(CX - .4, y0, .76), p + V(0, .08, .02), .012, rs.iron())
    with moving('dondola', p + V(0, 0, .02), (0, 1, 0), .2, 2.0):
        for e in (-1, 1): rod(p + V(0, e * .07, .02), p + V(0, e * .07, -.05), .006, rs.iron())
        box(p[0], p[1], p[2] - .26, .03, .24, .2, rs.wood(1)); 
        for s in (-1, 1): rod(p + V(s * .015, 0, -.15), p + V(s * .024, 0, -.15), .055, rs.mat('gold', (112, 88, 48), rough=.5, metal=.85), verts=12); box(p[0] + s * .02, p[1] + .065, p[2] - .18, .008, .03, .05, rs.mat('gold', (112, 88, 48), rough=.5, metal=.85))
    c = V(CX + .56, CY - .58, .3)                         # lo spiedo
    for e in (-1, 1): beam((c[0] + e * .24, c[1], 0), (c[0] + e * .24, c[1], .33), .028, rs.iron())
    with moving('gira', c, (1, 0, 0), rate=1.4):
        meat = rs.mat('arrosto', (112, 58, 32), noise=.5, scale=22); rod(c - V(.3, 0, 0), c + V(.34, 0, 0), .009, rs.iron()); rod(c - V(.15, 0, 0), c + V(.02, 0, .006), .05, meat, .068, 10); rod(c + V(.02, 0, .006), c + V(.16, 0, 0), .068, meat, .036, 10); beam(c + V(.33, 0, 0), c + V(.33, 0, .07), .012, rs.iron())
        for e in (-1, 1): rod(c + V(e * .1, 0, .04), c + V(e * .16, 0, .1), .016, meat, .01)
    for i in range(9): a = i * .7; box(c[0] + math.cos(a) * .17, c[1] + math.sin(a) * .13, 0, .07, .06, .05, rs.stone(), (0, 0, a), jit=.01)
    for i in range(8): box(c[0] + rnd(-.1, .1), c[1] + rnd(-.07, .07), .01, .07, .03, .035, rs.mat('brace', (255, 120, 30), emit=(255, 110, 20)) if i % 2 else rs.wood(0), (0, 0, rnd(0, 3)), jit=.008)
    for x in (-.62, -.1):
        table(CX + x, CY - .66, .38, .24, .25)
        for e in (-1, 1): box(CX + x, CY - .66 + e * .2, .12, .36, .08, .025, rs.wood(2)); box(CX + x - .13, CY - .66 + e * .2, 0, .03, .06, .12, rs.wood(1)); box(CX + x + .13, CY - .66 + e * .2, 0, .03, .06, .12, rs.wood(1))
        for k in range(3): q = (CX + x - .1 + k * .1, CY - .66 + rnd(-.05, .05)); rod((*q, .278), (*q, .33), .017, rs.wood(1), .02, 8)
    for x, y in ((.78, -.04), (.8, .16), (.79, .06)): barrel(CX + x, CY + y)
    barrel(CX + .79, CY + .06, .24); skirt(x0, y0, x1, y1, 18)

@real
def m_cappella():
    """Navata di conci, abside, e il campanile a vela aperto con la campana che suona."""
    x0, y0, x1, y1 = CX - .44, CY - .42, CX + .44, CY + .84
    shell(x0, y0, x1, y1, 0, .84, rs.keepstone, foot=.03); gable(x0, y0, x1, y1, .84, .62, rs.SLATE, 1, .1, body='conci', beams=False)
    for s in (-.1, .28, .66):
        for e, f in ((1, 'x'), (-1, 'X')):
            wx = CX + e * .445; box(wx, CY + s, .3, .02, .12, .32, rs.mat('lit', (240, 190, 100), emit=(255, 190, 90)), jit=0)
            for k in range(7): a = math.pi * k / 6; box(wx, CY + s - math.cos(a) * .08, .6 + math.sin(a) * .07, .05, .05, .05, rs.stone(2), (a - math.pi / 2, 0, 0), jit=.004)
            for q in (-1, 1): box(wx, CY + s + q * .08, .28, .05, .035, .33, rs.stone(0), jit=.004)
        for e in (-1, 1): box(CX + e * .5, CY + s + .19, 0, .13, .1, .6, rs.stone(2), jit=.012); box(CX + e * .48, CY + s + .19, .6, .09, .1, .12, rs.stone(0), (0, e * .5, 0), jit=.01)
    T = .27; tx, ty = CX, CY - .56; H = 1.62               # la torre
    shell(tx - T, ty - T, tx + T, ty + T, 0, H, rs.keepstone, foot=.04)
    for z in (.86, H - .03): course(0, tx - T, tx + T, ty - T, z, .05, .06); course(0, tx - T, tx + T, ty + T, z, .05, .06); course(1, ty - T, ty + T, tx + T, z, .05, .06); course(1, ty - T, ty + T, tx - T, z, .05, .06)
    door(tx, ty - T - .015, .03, .26, .46)
    for i in range(9): a = math.pi * i / 8; box(tx - math.cos(a) * .19, ty - T - .02, .47 + math.sin(a) * .15, .07, .06, .08, rs.stone(random.choice((0, 2))), (0, a - math.pi / 2, 0), jit=.006)
    for a in (-1, 1):
        for b in (-1, 1): box(tx + a * (T - .05), ty + b * (T - .05), H, .11, .11, .48, rs.stone(2), jit=.006)
    for z in (H + .47,): shell(tx - T - .01, ty - T - .01, tx + T + .01, ty + T + .01, z, z + .1, rs.keepstone, corners=False)
    hiproof(tx - T - .09, ty - T - .09, tx + T + .09, ty + T + .09, H + .57, .62, rs.SLATE, hip=.46)
    gold = rs.mat('gold', (112, 88, 48), rough=.5, metal=.85); box(tx, ty, H + 1.16, .025, .025, .28, gold); box(tx, ty, H + 1.32, .14, .025, .025, gold)
    c = V(tx, ty, H + .44); beam(c - V(T, 0, 0), c + V(T, 0, 0), .04, rs.wood(1))
    bronze = rs.mat('bronzo', (128, 96, 50), rough=.4, metal=.9)
    with moving('dondola', c, (1, 0, 0), .75, 6.28318 / 9 * 1, 0, .35):     # nove secondi: sei di silenzio
        rod(c - V(.07, 0, 0), c + V(.07, 0, 0), .03, rs.wood(0))
        for a, b, r, s in ((-.03, -.07, .04, .07), (-.07, -.17, .07, .086), (-.17, -.24, .086, .1), (-.24, -.29, .1, .145)): rod(c + V(0, 0, a), c + V(0, 0, b), r, bronze, s, 16)
        rod(c + V(0, 0, -.2), c + V(0, 0, -.32), .008, rs.iron(), .02); rod(c + V(0, 0, -.31), c + V(0, 0, -.34), .024, rs.iron())
    for x, y in ((.72, -.5), (.78, -.16), (.7, .2), (-.76, -.34), (-.72, .1)): box(CX + x, CY + y, 0, .13, .035, rnd(.2, .28), rs.stone(random.choice((0, 2, 4))), (rnd(-.08, .08), rnd(-.1, .1), rnd(-.2, .2)), jit=.012)
    skirt(x0, y0, x1, y1, 20)

@real
def m_caserma():
    """Casa d'armi: pietra e graticcio, stendardi, rastrelliere e il fantoccio che gira."""
    x0, y0, x1, y1 = CX - .84, CY - .1, CX + .5, CY + .82
    shell(x0, y0, x1, y1, 0, .78, rs.keepstone, foot=.03); timber(x0 - .05, y0 - .05, x1 + .05, y1 + .05, .8, 1.26, posts=7); gable(x0 - .05, y0 - .05, x1 + .05, y1 + .05, 1.26, .7, rs.SLATE, 0, .14)
    door(CX - .2, y0 - .02, .02, .36, .56)
    for i in range(9): a = math.pi * i / 8; box(CX - .2 - math.cos(a) * .25, y0 - .02, .56 + math.sin(a) * .14, .08, .06, .09, rs.stone(random.choice((0, 2))), (0, a - math.pi / 2, 0), jit=.006)
    red = rs.cloth('orange', (104, 44, 34))
    for s in (-.62, .24): drape(CX + s, y0 - .05, .76, .2, .5, red)
    for s in (-.6, -.2, .2): window('y', CX + s, y0 - .055, .94, .15, .2, lit=s != -.2)
    for s in (.12, .54): window('x', x1 + .055, CY + s, .94, .15, .2, lit=True); ed.slit('x', x1, CY + s, .26)
    T = .24; tx, ty = CX + .66, CY + .62; shell(tx - T, ty - T, tx + T, ty + T, 0, 1.62, rs.keepstone, foot=.04); ed.crenels(tx - T - .03, ty - T - .03, tx + T + .03, ty + T + .03, 1.62, rs.keepstone, 4, .08, .2)
    for z in (.5, 1.1): ed.slit('x', tx + T, ty, z); ed.slit('y', tx, ty - T, z)
    rs.banner_pole(tx, ty, 1.64, .55); quintain(CX + .56, CY - .5)
    y = CY - .62                                          # rastrelliera di lance e scudi
    for x in (-.8, -.2): beam((CX + x, y, 0), (CX + x, y, .5), .04, rs.wood(1))
    beam((CX - .84, y, .44), (CX - .16, y, .44), .035, rs.wood(0))
    for i in range(7): x = CX - .74 + i * .08; rod((x, y - .09, 0), (x, y + .03, .86), .01, rs.wood(i % 3)); rod((x, y + .03, .86), (x, y + .045, .96), .018, rs.steel(), .001)
    for i, q in enumerate((-.7, -.44)): rod((CX + q, y - .1, .16), (CX + q, y - .12, .17), .11, rs.cloth(('rosso', 'blu')[i], ((124, 48, 40), (52, 72, 104))[i]), verts=16); rod((CX + q, y - .12, .17), (CX + q, y - .14, .17), .03, rs.iron())
    barrel(CX + .05, y); crate(CX + .1, CY - .82); skirt(x0, y0, x1, y1, 18)

@real
def m_prigione():
    """Torrione basso con le inferriate, e la gabbia appesa che dondola."""
    x0, y0, x1, y1 = CX - .74, CY - .42, CX + .5, CY + .8
    shell(x0, y0, x1, y1, 0, .98, rs.keepstone, foot=.05); ed.crenels(x0 - .03, y0 - .03, x1 + .03, y1 + .03, .98, rs.keepstone, 7, .1, .2)
    for z in (.5, .92): course(0, x0, x1, y0, z, .05, .05); course(1, y0, y1, x1, z, .05, .05); course(0, x0, x1, y1, z, .05, .05); course(1, y0, y1, x0, z, .05, .05)
    door(CX - .34, y0 - .02, .02, .28, .5)
    for z in (.1, .22, .34): box(CX - .34, y0 - .045, z, .26, .014, .03, rs.iron())
    def grate(f, x, y, z, w=.17, h=.19):
        out = (0, -1) if f == 'y' else (1, 0); a = lambda s, o, q: (x + s if f == 'y' else x + o, y - o if f == 'y' else y + s, q)
        p = a(0, .0, z); box(*p, w if f == 'y' else .03, .03 if f == 'y' else w, h, DARK(), jit=0)
        for k in range(4): s = (k - 1.5) * w / 4; rod(a(s, .025, z), a(s, .025, z + h), .009, rs.iron())
        for q in (.06, .13): rod(a(-w / 2, .025, z + q), a(w / 2, .025, z + q), .007, rs.iron())
        for s in (-1, 1): p = a(s * (w / 2 + .03), .006, z - .03); box(*p, *(.05, .05), h + .06, rs.stone(2), jit=.005)
        p = a(0, .006, z + h); box(*p, *((w + .12, .05) if f == 'y' else (.05, w + .12)), .05, rs.stone(0), jit=.005)
    for s in (.02, .32): grate('y', CX + s, y0, .2)
    for s in (-.2, .16, .52): grate('x', x1, CY + s, .2)
    for s in (-.1, .4): ed.slit('x', x1, CY + s, .6); 
    b = V(CX + .74, CY - .56, 0); beam(b, b + V(0, 0, 1.22), .07, rs.wood(1)); tip = V(CX + .36, CY - .7, 1.2); beam(b + V(0, 0, 1.18), tip, .055, rs.wood(0)); beam(b + V(0, 0, .86), b * .5 + tip * .5 + V(0, 0, .59), .035, rs.wood(2))
    for dx, dy in ((.12, .1), (-.12, .1), (0, -.14)): beam(b + V(dx, dy, 0), b + V(0, 0, .22), .035, rs.wood(1))
    with moving('dondola', tip, (.35, .94, 0), .14, 1.5):
        rod(tip, tip - V(0, 0, .3), .008, rs.iron()); c = tip - V(0, 0, .3)
        for z, r in ((-.04, .06), (-.14, .11), (-.32, .12), (-.5, .11), (-.62, .07)):
            p = [c + V(math.cos(a) * r, math.sin(a) * r, z) for a in np.linspace(0, math.tau, 9)]
            for q, w in zip(p, p[1:]): rod(q, w, .008, rs.iron())
        for k in range(8):
            a = k * math.tau / 8; p = [c + V(math.cos(a) * r, math.sin(a) * r, z) for z, r in ((0, .01), (-.04, .06), (-.14, .11), (-.32, .12), (-.5, .11), (-.62, .07))]
            for q, w in zip(p, p[1:]): rod(q, w, .007, rs.iron())
        rod(c + V(0, 0, -.62), c + V(0, 0, -.6), .08, rs.wood(1), verts=10)
    crate(CX - .76, CY - .7); barrel(CX - .5, CY - .72); skirt(x0, y0, x1, y1, 20)

@real
def m_villaggio():
    """Tre case attorno al pozzo."""
    house(CX - .88, CY + .06, CX - .2, CY + .6, .5, .46, rs.THATCH, 0); house(CX + .1, CY + .26, CX + .84, CY + .84, .54, .5, rs.THATCH, 1, 'sassi'); house(CX + .14, CY - .84, CX + .86, CY - .3, .48, .46, rs.THATCH, 0)
    door(CX - .6, CY + .045, .02, .22, .42); window('y', CX - .34, CY + .055, .22, .12, .14, lit=True); door(CX + .36, CY + .245, .02, .24, .44); window('x', CX + .845, CY + .55, .24, .13, .15, lit=True); door(CX + .44, CY - .855, .02, .22, .4); window('x', CX + .865, CY - .57, .22, .12, .14, lit=True)
    chimney(CX - .76, CY + .42, .5, 1.06, .16); chimney(CX + .28, CY + .68, .5, 1.12, .16); windlass(CX - .42, CY - .44); barrel(CX - .12, CY + .1); logs(CX - .72, CY - .16, 3, .34); crate(CX + .02, CY - .72)
    for q in ((-.88, .06, -.2, .6), (.1, .26, .84, .84), (.14, -.84, .86, -.3)): skirt(CX + q[0], CY + q[1], CX + q[2], CY + q[3], 9)

@real
def m_dogana():
    """Casello di pietra, la sbarra che si alza, le casse del pedaggio."""
    x0, y0, x1, y1 = CX - .78, CY - .02, CX + .2, CY + .74
    shell(x0, y0, x1, y1, 0, .78, rs.keepstone, foot=.03); hiproof(x0 - .12, y0 - .12, x1 + .12, y1 + .12, .78, .56, rs.SLATE)
    door(CX - .44, y0 - .015, .02, .26, .5); window('y', CX - .06, y0 - .005, .3, .14, .18, lit=True)
    for s in (.2, .5): window('x', x1 + .005, CY + s, .3, .13, .18, lit=True)
    p = V(CX - .66, CY - .52, .42); beam((p[0], p[1] - .05, 0), (p[0], p[1] - .05, .5), .055, rs.wood(1)); beam((p[0], p[1] + .05, 0), (p[0], p[1] + .05, .5), .055, rs.wood(1)); q = V(CX + .76, CY - .52, 0); beam(q + V(0, -.05, 0), q + V(0, -.05, .46), .05, rs.wood(1)); beam(q + V(0, .05, 0), q + V(0, .05, .46), .05, rs.wood(1)); beam(q + V(0, -.07, .37), q + V(0, .07, .37), .03, rs.wood(0))
    with moving('batte', p, (0, -1, 0), .95, .7, 0, .45):
        for k in range(9): a, b = p + V(k * .162, 0, 0), p + V((k + 1) * .162, 0, 0); rod(a, b, .028 - k * .0015, rs.wood(k % 2), verts=8); rod(b - V(.02, 0, 0), b, .034 - k * .0015, rs.iron(), cap=False) if k % 3 == 2 else None
        rod(p + V(-.2, 0, 0), p, .03, rs.wood(0)); box(p[0] - .18, p[1], p[2] - .1, .15, .12, .17, rs.stone(2), jit=.015); rod(p - V(0, .08, 0), p + V(0, .08, 0), .014, rs.iron())
    for x, y, s in ((.5, .1, .2), (.72, .24, .17), (.52, .36, .22)): crate(CX + x, CY + y, 0, s)
    crate(CX + .55, CY + .24, .19, .16); sack(CX + .76, CY - .02); rs.banner_pole(CX + .3, CY + .72, 0, 1.1); lantern(CX - .22, CY - .07, .6); skirt(x0, y0, x1, y1, 16)

@real
def m_campo():
    """Terra battuta e steccato intorno alle cinque caselle, coi fantocci e i bersagli."""
    for i in range(11):
        for x, y, flat in ((-.5 + i * .5, .5, True), (-.5 + i * .5, -4.5, True), (-.5, .5 - i * .5, False), (4.5, .5 - i * .5, False)):
            beam((x, y, 0), (x + rnd(-.02, .02), y, rnd(.26, .33)), .05, rs.wood(i % 3))
            if i < 10 and i not in (4, 5):
                a, b = (.5, 0) if flat else (0, -.5)
                for z in (.11, .21): beam((x, y, z), (x + a, y + b, z + rnd(-.01, .02)), .028, rs.wood((i + 1) % 3))
    for _ in range(60): rock(rnd(-.3, 4.3), rnd(-4.3, .3), rnd(.008, .02))
    quintain(-.05, .06, 0); quintain(4.05, .06, .3); quintain(.6, .1, .6); straw = rs.mat('grain', (142, 118, 76), noise=.3, scale=30)
    for x in (2.7, 3.35):
        t = V(x, .16, .38)
        for e in (-1, 1): beam((x + e * .16, .3, 0), (x + e * .07, .18, .6), .035, rs.wood(1))
        for r, m, o in ((.21, straw, 0), (.14, rs.cloth('rosso', (124, 48, 40)), .012), (.08, rs.cloth('cream', (186, 172, 140)), .02), (.035, rs.cloth('rosso', (124, 48, 40)), .028)): rod(t + V(0, .03 if r > .2 else 0, 0), t - V(0, .045 + o, 0), r, m, verts=16)

# ---------------------------------------------------------------- mura che si aprono
def leaves(ax, A, spring, d):
    """I due battenti della porta, coi cardini sugli stipiti."""
    P = lambda s, q, z: V(s, q, z) if ax == 0 else V(q, s, z)
    for e in (-1, 1):
        with moving('cerniera', P(e * (A - .04), d, 0), (0, 0, 1), -e * 1.5):      # si aprono verso l'interno, contro la spalla
            for i in range(3):
                s = e * (A - (i + .5) * A / 3); ed.place(ax, s, d, .02, A / 3 - .006, .05, spring - .03 + math.sqrt(max(0, A * A - s * s)), rs.wood(i % 3), jit=.003)
            for z in (.14, .44, .74):
                ed.place(ax, e * A / 2, d, z, A - .02, .07, .045, rs.iron())
                for i in range(3):
                    for q in (-1, 1): ed.place(ax, e * (A - (i + .5) * A / 3), d + q * .038, z + .012, .022, .014, .022, rs.steel())
    o = d + (-.15 if d < 0 else .15)                        # la grata, che sale nella muratura
    with moving('scorre', P(0, o, 0), (0, 0, 1), .8):
        for i in range(7):
            s = -A + .04 + i * (2 * A - .08) / 6; top = spring + math.sqrt(max(0, A * A - s * s)) - .03; rod(P(s, o, .05), P(s, o, top), .013, rs.iron()); rod(P(s, o, .05), P(s, o, .0), .013, rs.iron(), .002)
        for z in (.16, .32, .48, .64, .78): rod(P(-A + .02, o, z), P(A - .02, o, z), .012, rs.iron())

def m_ponte(mask):
    """Tavolato sul canale, che si alza sul cardine con le sue catene."""
    across = bool(mask & 5); up = bool(mask & 16)
    P = lambda o, p, z: V(p, o, z) if across else V(o, p, z)
    edge = .47 if across else -.47; way = -1 if across else 1; axis = (1, 0, 0) if across else (0, 1, 0)
    for p in (-.47, .47): beam(P(edge, p, 0), P(edge, p, .78), .075, rs.wood(1)); beam(P(edge, p, .5), P(edge - way * .02, p, .77), .04, rs.wood(0))
    beam(P(edge, -.5, .78), P(edge, .5, .78), .065, rs.wood(0))
    def deck():
        for p in (-.25, .25): beam(P(edge, p, .05), P(-edge + way * .02, p, .05), .06, rs.wood(1))
        for i in range(9):
            q = P(edge + way * (.05 + i * .108), 0, .075); box(q[0], q[1], .072, *((.64, .1) if across else (.1, .64)), .03, rs.wood(i % 3), jit=.004)
        for p in (-.28, .28): beam(P(edge + way * .02, p, .112), P(-edge, p, .112), .018, rs.iron())
        for p in (-.31, .31): rod(P(edge, p, .1), P(edge + way * .8, p, .1), .012, rs.iron())
    first = len(ed.SOUP)
    with moving('cerniera', P(edge, 0, .06), axis, -1.45): deck()
    if up:                                                 # già alzato, per i fogli della vista piatta
        ed.MOVES.clear(); R = ed.turn((-1.45, 0, 0) if across else (0, -1.45, 0)); o = P(edge, 0, .06)
        for s in ed.SOUP[first:]: s[0] = (s[0] - o) @ R.T + o; s[1] = s[1] @ R.T; s[4][:, 3] = 1

def m_pontile(way, up=False, chains=False):
    """Il ponte levatoio montato sulla porta: cardine sulla soglia, tavolato largo quanto l'arco, acqua ai due lati. Alzato, chiude il passaggio.
    `way`: da che parte sta la porta (0 ovest, 1 nord, 2 est, 3 sud). Le catene della vista 3D le disegna il gioco, che le accorcia mentre sale."""
    u = V(*((-1, 0), (0, 1), (1, 0), (0, -1))[way], 0); v = V(-u[1], u[0], 0); edge, far = .645, -.54; long = edge - far
    P = lambda a, p, z: u * a + v * p + V(0, 0, z)
    size = lambda a, p: (a, p) if u[0] else (p, a)
    for z, w in ((-.02, .72), (.012, .64)): q = P(-.55, 0, 0); box(q[0], q[1], z, *size(.1, w), .035, rs.stone(1), jit=.006)      # la soglia di pietra sull'altra riva
    first = len(ed.SOUP)
    with moving('cerniera', P(edge, 0, .05), (u[1], -u[0], 0), -1.5):
        for p in (-.23, 0, .23): beam(P(edge, p, .03), P(far, p, .03), .05, rs.wood(1))
        n = 13
        for i in range(n):
            q = P(edge - (i + .5) * long / n, 0, 0); box(q[0], q[1], .055, *size(long / n - .008, .58), .032, rs.wood(i % 3), jit=.004)
        for a in (.12, .5, .88):                            # fasce di ferro coi chiodi, sopra e sotto
            for z in (.092, .0): beam(P(edge - long * a, -.295, z), P(edge - long * a, .295, z), .022, rs.iron())
            for k in range(6):
                q = P(edge - long * a, -.25 + k * .1, 0)
                for z in (.1, -.018): box(q[0], q[1], z, .024, .024, .014, rs.steel())
        for p in (-.27, .27): beam(P(edge, p, .1), P(far, p, .1), .03, rs.wood(0)); ring(P(far + .07, p, .13), v, .03, .012, 10, rs.iron())
    if up:
        ed.MOVES.clear(); o = P(edge, 0, .05); c, s_ = math.cos(-1.5), math.sin(-1.5); w = V(u[1], -u[0], 0); K = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]]); R = np.eye(3) + s_ * K + (1 - c) * K @ K
        for s in ed.SOUP[first:]: s[0] = (s[0] - o) @ R.T + o; s[1] = s[1] @ R.T; s[4][:, 3] = 1
    if chains:
        for p in (-1, 1):
            a = P(.66, p * .23, ed.SLOT); b = P(edge - .1, p * .27, long - .02) if up else P(far + .07, p * .27, .13); n = 3 if up else 16
            pts = [a + (b - a) * (i / n) - V(0, 0, math.sin(math.pi * i / n) * (.02 if up else .07)) for i in range(n + 1)]
            for i in range(n): rod(pts[i], pts[i + 1], .013 if i % 2 else .02, rs.iron(), verts=5)

SHORE = ((-1, 0), (0, 1), (1, 0), (0, -1))        # come i bit di `canal`: ovest, nord, est, sud
def shore(i):
    """Da (lungo la riva, in fuori dall'acqua) a (x, y)."""
    (dx, dy), ax = SHORE[i], SHORE[i][0] == 0
    return (lambda s, d: (s, dy * d) if ax else (dx * d, s)), ax
def m_sponda(i):
    """Riva di terra del fossato: ciottoli in bilico, zolle, pali che la tengono e canne coi piedi nell'acqua."""
    at, ax = shore(i)
    for _ in range(11):
        d = rnd(.33, .47); x, y = at(rnd(-.5, .5), d); ed.rock(x, y, rnd(.022, .055), (d - .5) * 1.1 + .01)
    for k in range(3):
        x, y = at(-.36 + k * .34 + rnd(-.06, .06), .385); rod((x, y, -.3), (x + rnd(-.015, .015), y + rnd(-.015, .015), rnd(.05, .11)), .022, BARK(k), .017, 7)
    x, y = at(-.38, .385); q, w = at(.36, .385)
    for z in (-.06, .015): rod((x, y, z), (q, w, z + rnd(-.02, .02)), .012, BARK(1), .009, 6)
    g = [rs.mat('canna', (92, 104, 52), rough=.9), rs.mat('canna2', (128, 118, 66), rough=.9)]
    for _ in range(3):
        c = rnd(-.45, .45)
        for _ in range(5): x, y = at(c + rnd(-.04, .04), rnd(.27, .34)); rod((x, y, -.3), (x + rnd(-.05, .05), y + rnd(-.05, .05), rnd(.03, .2)), .007, g[random.randrange(2)], .002, 4)
def m_argine(i):
    """Riva murata: tre corsi di conci che scendono nell'acqua e la copertina di lastre."""
    at, ax = shore(i)
    for row, z in enumerate((-.52, -.38, -.24, -.1)):
        s = -.5 - (row % 2) * .09
        while s < .5:
            l = min(rnd(.15, .24), .5 - max(s, -.5)) if s > -.5 else rnd(.15, .2); a, b = max(s, -.5), min(s + l, .5); s += l
            if b - a < .03: continue
            x, y = at((a + b) / 2, .42 + rnd(-.008, .008)); box(x, y, z, *((b - a - .008, .13) if ax else (.13, b - a - .008)), .134, rs.stone(random.choice((0, 1, 2, 4))), jit=.007)
    s = -.5
    while s < .49:
        l = min(rnd(.2, .3), .5 - s); l = .5 - s if .5 - s - l < .08 else l
        x, y = at(s + l / 2, .43); box(x, y, .036, *((l - .01, .2) if ax else (.2, l - .01)), .05, rs.stone(random.choice((1, 2, 2))), jit=.008); s += l
def m_sterro():
    """Terra di scavo: mucchio, cesta, pala piantata, picchetto col filo."""
    dirt = [rs.mat('terra smossa', (88, 66, 44), noise=.5, scale=30), rs.mat('terra smossa2', (70, 52, 36), noise=.5, scale=30)]
    for _ in range(46):
        a, r = rnd(0, math.tau), .3 * math.sqrt(rnd(0, 1)); h = .2 * (1 - (r / .32) ** 1.4); k = rnd(.05, .11)
        box(math.cos(a) * r, math.sin(a) * r * .8, h * rnd(.2, .95) - .02, k, k * rnd(.7, 1.2), k * .7, dirt[random.randrange(2)], (rnd(-.5, .5), rnd(-.5, .5), rnd(0, 3)), jit=.014)
    for _ in range(9): a = rnd(0, math.tau); ed.rock(math.cos(a) * .34, math.sin(a) * .28, rnd(.02, .045))
    rod((.1, .04, .12), (.17, .1, .6), .014, rs.wood(1), verts=7); rod((.135, .12, .6), (.205, .08, .6), .013, rs.wood(1), verts=6)
    rod((-.3, -.22, 0), (-.3, -.22, .13), .075, rs.mat('sack', (138, 118, 84), noise=.4, scale=60, bump=.8), .1, 12); ring(V(-.3, -.22, .13), (0, 0, 1), .1, .012, 14, ROPE())

STICK = lambda i: rs.mat(f'verga{i % 3}', ((112, 86, 56), (92, 70, 46), (128, 104, 70))[i % 3], noise=.5, scale=40)
def fagot(c, d, n=26, long=.74, r=.085):
    """Fascio di verghe legato in due punti; `d` è il verso."""
    c = V(*c); d, u, v = frame(d)
    for i in range(n):
        a, q = rnd(0, math.tau), r * math.sqrt(rnd(0, 1)); o = c + (u * math.cos(a) + v * math.sin(a)) * q; l = long * rnd(.42, .53)
        rod(o - d * l + u * rnd(-.012, .012), o + d * l + v * rnd(-.012, .012), rnd(.009, .017), STICK(i), rnd(.005, .01), 5)
        if i % 4 == 0: e = o + d * l * (1 if i % 8 else -1); rod(e, e + d * (.06 if i % 8 else -.06) + u * rnd(-.05, .05) + v * rnd(-.05, .05), .006, STICK(i), .002, 4)
    for e in (-.2, .2): ring(c + d * e * long, d, r * 1.06, .016, 12, ROPE())
def m_fascina(way=0): fagot((0, 0, 0), (0, 1, 0) if way else (1, 0, 0))
def m_colmata():
    """Fossato riempito: strati di fascine incrociate, terra gettata sopra, sassi, una pala rotta."""
    for i in range(6): fagot((rnd(-.04, .04), -.42 + i * .168, -.1 + rnd(-.02, .02)), (1, rnd(-.12, .12), 0), 8, .94, .085)
    for i in range(5): fagot((-.36 + i * .18, rnd(-.05, .05), .01 + rnd(-.015, .015)), (rnd(-.14, .14), 1, 0), 9, .9, .075)
    dirt = [rs.mat('terra smossa', (88, 66, 44), noise=.5, scale=30), rs.mat('terra smossa2', (70, 52, 36), noise=.5, scale=30)]
    for _ in range(38): k = rnd(.06, .13); box(rnd(-.46, .46), rnd(-.46, .46), rnd(-.01, .06), k, k * rnd(.7, 1.2), k * .4, dirt[random.randrange(2)], (rnd(-.3, .3), rnd(-.3, .3), rnd(0, 3)), jit=.014)
    for _ in range(8): ed.rock(rnd(-.44, .44), rnd(-.44, .44), rnd(.025, .05), .05)
def m_passerella(way=0):
    """Quattro assi chiodate su due longaroni, da una riva all'altra."""
    q = lambda x, y, z: (y, x, z) if way else (x, y, z)
    for e in (-1, 1): beam(q(-.66, e * .15, .02), q(.66, e * .15, .025), .06, rs.wood(1))
    for i in range(11): l = rnd(.44, .5); box(*q(-.6 + i * .12, rnd(-.015, .015), .055), *((l, .105) if way else (.105, l)), .028, rs.wood(i % 3), (0, 0, rnd(-.05, .05)), jit=.005)
    for e in (-1, 1): lash(*q(e * .5, .15, .03), .05, q(1, 0, 0)); lash(*q(e * .5, -.15, .03), .05, q(1, 0, 0))
def m_fondo(up=0):
    """Il fondo asciutto: pali aguzzi piantati storti, terra secca, sassi."""
    for i in range(3):
        for j in range(3):
            x, y = -.3 + i * .3 + rnd(-.07, .07), -.3 + j * .3 + rnd(-.07, .07); q = V(x + rnd(-.09, .09), y + rnd(-.09, .09), up - .5 + rnd(.26, .36)); b = V(x, y, up - .56); d = (q - b) / np.linalg.norm(q - b)
            rod(b, q, .026, BARK(i + j), .021, 7); rod(q, q + d * .1, .021, PALE(), .002, 5)
    for _ in range(12): ed.rock(rnd(-.42, .42), rnd(-.42, .42), rnd(.018, .045), up - .54)
    dirt = rs.mat('terra smossa2', (70, 52, 36), noise=.5, scale=30)
    for _ in range(10): k = rnd(.05, .1); box(rnd(-.4, .4), rnd(-.4, .4), up - .55, k, k, k * .4, dirt, (0, 0, rnd(0, 3)), jit=.014)

def m_chiusa(way=0, up=0):
    """Chiusa sul fossato: due spalle di conci, la paratia di assi nelle guide, l'argano che la solleva. `up`: aperta."""
    q = lambda x, y, z: (y, x, z) if way else (x, y, z)
    for e in (-1, 1):
        for r in range(7):
            for j in (-1, 1): sx, sy = rnd(.2, .23), rnd(.29, .32); box(*q(e * .39, j * .155 + (.05 if r % 2 else -.05) * j * .3, -.56 + r * .13), *((sy, sx) if way else (sx, sy)), .125, rs.stone(random.choice((0, 1, 2, 4))), jit=.009)
        box(*q(e * .39, 0, .35), *((.68, .28) if way else (.28, .68)), .045, rs.stone(2), jit=.008)
        for j in (-1, 1): beam(q(e * .3, j * .055, -.5), q(e * .3, j * .055, 1.18), .045, rs.wood(1))
        beam(q(e * .3, .05, .62), q(e * .42, .3, .38), .032, rs.wood(0)); beam(q(e * .3, -.05, .62), q(e * .42, -.3, .38), .032, rs.wood(0))
        rod(q(e * .3, -.1, 1.0), q(e * .3, .1, 1.0), .02, rs.iron(), verts=8)
    beam(q(-.42, 0, 1.2), q(.42, 0, 1.2), .07, rs.wood(0))
    lift = .56 if up else 0
    for i in range(6): box(*q(0, rnd(-.004, .004), -.46 + i * .125 + lift), *((.045, .56) if way else (.56, .045)), .118, rs.wood(i % 3), jit=.005)
    for e in (-1, 1): box(*q(e * .16, 0, -.45 + lift), *((.075, .05) if way else (.05, .075)), .86, rs.wood(2), jit=.004)
    for z in (.02, .5): box(*q(0, 0, -.36 + z + lift), *((.06, .54) if way else (.54, .06)), .035, rs.iron(), jit=.002)
    c = V(*q(0, 0, .98))
    rod(q(-.36, 0, .98), q(.4, 0, .98), .042, rs.wood(2), verts=10)
    for e in (-1, 1):
        rope(q(e * .16, .04, .4 + lift), q(e * .16, .04, .98))
        for k in range(5 if up else 3): ring(V(*q(e * .16 - .03 + k * .016, 0, .98)), q(1, 0, 0), .05, .012, 9, ROPE())
    for k in range(4): a = k * math.pi / 2 + .4; rod(q(.44, 0, .98), q(.44, math.cos(a) * .19, .98 + math.sin(a) * .19), .013, rs.wood(0), .01, 6)
    for i in range(4): box(*q(0, -.2 - i * .075, .385), *((.068, 1.02) if way else (1.02, .068)), .026, rs.wood(i % 3), jit=.005)
    for _ in range(5): ed.rock(*q(random.choice((-1, 1)) * rnd(.36, .46), rnd(-.4, .4), rnd(.03, .05)))

@real
def m_catino():
    """La scolta delle gallerie: un catino di rame pieno d'acqua, un tamburo coi ceci, uno sgabello."""
    box(0, 0, 0, .82, .78, .035, rs.stone(2), (0, 0, .06), jit=.012)
    copper = rs.mat('rame', (152, 88, 52), noise=.35, scale=30, metal=.75, rough=.42)
    for k, (z, r) in enumerate(((.07, .17), (.12, .22), (.17, .25), (.215, .268))): ring(V(-.1, -.08, z), (0, 0, 1), r, .03, 26, copper)
    rod((-.1, -.08, .04), (-.1, -.08, .1), .2, copper, .2, 24); rod((-.1, -.08, .185), (-.1, -.08, .19), .25, rs.mat('acqua catino', (46, 62, 64), rough=.08), verts=26)
    for r in (.07, .14, .2): ring(V(-.1, -.08, .192), (0, 0, 1), r, .004, 24, rs.mat('increspa', (120, 140, 140), rough=.2))
    for e in (-1, 1): ring(V(-.1 + e * .29, -.08, .19), (0, 1, 0), .035, .009, 10, rs.iron())
    skin = rs.mat('pelle tesa', (206, 184, 146), noise=.3, scale=20)
    rod((.24, .22, .035), (.24, .22, .22), .13, rs.wood(1), verts=18); rod((.24, .22, .22), (.24, .22, .228), .132, skin, verts=18)
    for z in (.06, .2): ring(V(.24, .22, z), (0, 0, 1), .134, .008, 18, ROPE())
    for i in range(8): a = i * math.tau / 8; rope((.24 + math.cos(a) * .134, .22 + math.sin(a) * .134, .06), (.24 + math.cos(a + .39) * .134, .22 + math.sin(a + .39) * .134, .2), r=.004)
    for _ in range(9): a = rnd(0, math.tau); r = rnd(0, .09); ed.rock(.24 + math.cos(a) * r, .22 + math.sin(a) * r, .011, .232)
    rod((-.26, .27, .2), (-.26, .27, .235), .11, rs.wood(0), verts=16)
    for k in range(3): a = k * math.tau / 3 + .4; rod((-.26 + math.cos(a) * .06, .27 + math.sin(a) * .06, .2), (-.26 + math.cos(a) * .1, .27 + math.sin(a) * .1, .03), .016, rs.wood(1))
    beam((.34, -.3, 0), (.34, -.3, .72), .04, rs.wood(1)); beam((.34, -.3, .68), (.18, -.3, .68), .026, rs.wood(0)); box(.2, -.3, .5, .07, .07, .12, rs.iron(), jit=.003); rod((.2, -.3, .62), (.2, -.3, .68), .005, rs.iron())
    bucket((.3, -.12, .03), .75)

@real
def m_pozzo(squad=False):
    """Pozzo di conci col tettuccio di scandole, l'argano e il secchio che scende e risale."""
    n = 11
    for row in range(3):
        for k in range(n):
            a = (k + row * .5) * math.tau / n; box(math.cos(a) * .27, math.sin(a) * .27, row * .105, .1, .155, .1, rs.stone(random.choice((0, 1, 2, 4))), (0, 0, a), jit=.009)
    for k in range(9): a = k * math.tau / 9 + .2; box(math.cos(a) * .275, math.sin(a) * .275, .315, .14, .19, .04, rs.stone(2), (0, 0, a), jit=.007)
    rod((0, 0, .1), (0, 0, .105), .22, rs.mat('acqua nera', (14, 20, 24), rough=.15), verts=18)
    for e in (-1, 1): beam((e * .3, 0, 0), (e * .3, 0, .96), .055, rs.wood(1)); beam((e * .3, 0, .74), (e * .3, .17, .93), .03, rs.wood(0)); beam((e * .3, 0, .74), (e * .3, -.17, .93), .03, rs.wood(0))
    for e in (-1, 1): falda((-.37, e * .24, .9), (.37, e * .24, .9), (.37, 0, 1.12), (-.37, 0, 1.12), 'scandole', .008)
    beam((-.38, 0, 1.115), (.38, 0, 1.115), .035, rs.wood(0))
    c = V(0, 0, .68)
    with moving('gira', c, (1, 0, 0), rate=1.6):
        rod((-.27, 0, .68), (.27, 0, .68), .045, rs.wood(2), verts=10); rod((.27, 0, .68), (.4, 0, .68), .013, rs.iron()); beam((.4, 0, .68), (.4, 0, .8), .018, rs.iron()); rod((.4, 0, .8), (.49, 0, .8), .014, rs.wood(0))
        for k in range(7): ring(V(-.06 + k * .02, 0, .68), (1, 0, 0), .052, .013, 9, ROPE())
    rope((0, .05, .3), (0, .05, .68))
    with moving('sale', c, (0, 0, 1), .2, rate=.8): bucket((0, .05, .2), .85)
    if squad:                                       # la squadra antincendio: rastrelliera coi secchi, raffi, scala, botte su ruote
        for x in (-.46, .46): beam((x, .43, 0), (x, .43, .92), .05, rs.wood(0))
        for z in (.5, .88): beam((-.5, .43, z), (.5, .43, z), .04, rs.wood(1))
        for i in range(5): rod((-.36 + i * .18, .41, .88), (-.36 + i * .18, .34, .86), .008, rs.iron()); bucket((-.36 + i * .18, .34, .62), .95)
        for i, x in enumerate((-.3, -.12)): rod((x, .5, 0), (x + .05, .47, 1.42), .014, rs.wood(2)); rod((x + .05, .47, 1.42), (x + .05, .47, 1.54), .012, rs.iron(), .002); rod((x + .05, .47, 1.44), (x + .12, .43, 1.38), .009, rs.iron(), .003)
        for x in (.12, .3): beam((x, .55, 0), (x, .47, 1.3), .03, rs.wood(2))
        for i in range(8): beam((.12, .54 - i * .009, .12 + i * .15), (.3, .54 - i * .009, .12 + i * .15), .02, rs.wood(1))
        k = V(-.36, -.3, .25)
        rod(k + V(-.16, 0, 0), k + V(.16, 0, 0), .115, rs.wood(2), .115, 14)
        for q in (-.13, 0, .13): rod(k + V(q - .009, 0, 0), k + V(q + .009, 0, 0), .121, rs.iron(), verts=14)
        for e in (-1, 1): wheel(k + V(0, .15 * e, -.11), (0, 1, 0), .12, .022, 5, 11, .02); beam(k + V(-.2, .1 * e, -.09), k + V(.36, .1 * e, -.05), .025, rs.wood(0))
        ring(V(.4, -.34, .03), (0, 0, 1), .09, .022, 12, ROPE()); ring(V(.4, -.34, .055), (0, 0, 1), .07, .022, 12, ROPE())
    else:
        bucket((-.36, -.33, 0), .8)
    bucket((.4, -.3, .05 if squad else 0), .95); ed.rock(.36, .32, .05); ed.rock(-.4, .28, .04)
    g = [rs.mat(f'erba{i}', q, noise=.4) for i, q in enumerate(((84, 92, 46), (108, 104, 58)))]
    for i in range(12):
        a = rnd(0, math.tau); x, y = math.cos(a) * rnd(.36, .44), math.sin(a) * rnd(.36, .44)
        for _ in range(3): rod((x, y, 0), (x + rnd(-.03, .03), y + rnd(-.03, .03), rnd(.05, .11)), .006, g[i % 2], .001, 4)

@real
def m_gogna():
    """Palco di assi con la berlina, la scaletta e il secchio."""
    for i in range(6): box(0, -.3 + i * .12, .12, .76, .115, .035, rs.wood(i % 3), jit=.004)
    for x in (-.32, .32):
        for y in (-.28, .28): beam((x, y, 0), (x, y, .13), .06, rs.wood(1))
    for e in (-1, 1): beam((e * .27, .06, .14), (e * .27, .06, .78), .07, rs.wood(1)); beam((e * .27, .06, .16), (e * .27, -.14, .16), .05, rs.wood(0)); beam((e * .27, -.12, .18), (e * .27, .04, .38), .035, rs.wood(2))
    for z in (.5, .61): box(0, .06, z, .5, .055, .105, rs.wood(2), jit=.004)
    for x, r in ((-.15, .028), (0, .05), (.15, .028)): rod((x, .028, .608), (x, .092, .608), r, DARK(), verts=12)
    for x in (-.2, .2): box(x, .028, .57, .03, .012, .09, rs.iron())
    rod((.24, .02, .66), (.24, .02, .6), .018, rs.iron()); box(0, -.42, 0, .3, .1, .06, rs.wood(0)); bucket((.4, -.3, 0), .8)
    for _ in range(6): rock(rnd(-.45, .45), rnd(-.48, -.36), rnd(.012, .024))

@real
def m_giardino():
    """Aiuole col vialetto, siepi basse, un alberello e la meridiana."""
    green = [rs.mat(f'foglia{i}', c, noise=.4, scale=26) for i, c in enumerate(((74, 96, 44), (92, 108, 52), (62, 84, 50)))]; soil = rs.mat('zolla', (84, 64, 46), noise=.5, scale=20)
    for a in (-1, 1):
        for b in (-1, 1):
            box(a * .26, b * .26, 0, .36, .36, .03, soil, jit=.01)
            for k in range(5):
                for x, y in ((a * (.1 + k * .08), b * .44), (a * .44, b * (.1 + k * .08))): leaves_on((x, y, .075), (.05, .04, .075), 26, green)
            petal = rs.mat(f'petalo{a}{b}', {(-1, -1): (128, 52, 50), (-1, 1): (160, 138, 70), (1, -1): (156, 150, 142), (1, 1): (98, 74, 118)}[a, b], noise=.2)
            for k in range(13):
                x, y, h = a * rnd(.12, .37), b * rnd(.12, .37), rnd(.08, .15); rod((x, y, .02), (x, y, h), .005, green[2], .004, 4)
                for q in range(2): t = rnd(0, 3); box(x + math.cos(t) * .015, y + math.sin(t) * .015, h * .5, .045, .012, .008, green[q], (.4, 0, t), jit=.004)
                rod((x, y, h), (x, y, h + .014), .008, petal, .022, 6)
    for i in range(16): box(rnd(-.05, .05) if i % 2 else rnd(-.45, .45), rnd(-.45, .45) if i % 2 else rnd(-.05, .05), 0, .09, .07, .012, rs.stone(random.choice((0, 2))), (0, 0, rnd(0, 3)), jit=.01)
    rod((0, 0, 0), (0, 0, .2), .05, rs.stone(2), .035, 10); rod((0, 0, .2), (0, 0, .225), .08, rs.stone(0), verts=12); beam((0, .03, .225), (0, -.04, .28), .008, rs.iron())
    for x in (-.15, .15): beam((x, .47, 0), (x, .47, .62), .03, rs.wood(1))
    beam((-.2, .47, .62), (.2, .47, .62), .03, rs.wood(0))
    for k in range(7):
        for x in (-.15, .15): leaves_on((x, .47, .04 + k * .09), (.035, .035, .05), 9, green)
        leaves_on((-.2 + k * .067, .47, .64), (.045, .04, .035), 12, green)

@real
def m_braciere():
    """Cesto di ferro su treppiede, colmo di brace."""
    for k in range(3):
        a = k * math.tau / 3 + .4; rod((math.cos(a) * .22, math.sin(a) * .22, 0), (math.cos(a) * .09, math.sin(a) * .09, .4), .015, rs.iron()); beam((math.cos(a) * .17, math.sin(a) * .17, .15), (math.cos(a + 2.094) * .17, math.sin(a + 2.094) * .17, .15), .012, rs.iron())
    for r, z in ((.1, .36), (.145, .44), (.175, .53)): ring(V(0, 0, z), (0, 0, 1), r, .018, 14, rs.iron())
    for k in range(12): a = k * math.tau / 12; rod((math.cos(a) * .095, math.sin(a) * .095, .35), (math.cos(a) * .185, math.sin(a) * .185, .57), .008, rs.iron())
    rod((0, 0, .35), (0, 0, .36), .1, rs.iron(), verts=12); coal = rs.mat('brace viva', (255, 110, 30), emit=(255, 96, 24), noise=.6, scale=30)
    for i in range(30): a, r = rnd(0, math.tau), rnd(0, .13); box(math.cos(a) * r, math.sin(a) * r, rnd(.38, .5), .065, .05, .045, coal if i % 3 else DARK(), (rnd(0, 1), rnd(0, 1), rnd(0, 3)), jit=.014)
    for i in range(4): a = i * 1.6; beam((math.cos(a) * .1, math.sin(a) * .1, .46), (-math.cos(a) * .05, -math.sin(a) * .05, .62), .03, rs.mat('fuliggine', (26, 22, 19), rough=.95, noise=.5, scale=20))
    logs(-.32, -.24, 3, .3); bucket((.32, -.2, 0), .9)
    for i in range(5): rod((.32 + rnd(-.02, .02), -.2 + rnd(-.02, .02), .02), (.32 + rnd(-.05, .05), -.2 + rnd(-.05, .05), .38), .006, rs.wood(2))

# ---------------------------------------------------------------- feste e piazza
RED = lambda: rs.cloth('rosso', (124, 48, 40))
CREAM = lambda: rs.cloth('cream', (186, 172, 140))
def tabor(x, y, z, r=.11, h=.17):
    """Tamburo di legno: cerchi, pelle e tiranti di corda."""
    rod((x, y, z), (x, y, z + h), r, rs.wood(2), verts=18); rod((x, y, z + h), (x, y, z + h + .006), r * .97, CREAM(), verts=18)
    for q in (.012, h - .012): ring(V(x, y, z + q), (0, 0, 1), r + .006, .022, 16, rs.wood(1))
    for k in range(12):
        a, b = k * math.tau / 12, (k + 1) * math.tau / 12
        rod((x + math.cos(a) * (r + .012), y + math.sin(a) * (r + .012), z + .02), (x + math.cos(b) * (r + .012), y + math.sin(b) * (r + .012), z + h - .02), .004, ROPE())

@real
def m_palco():
    """Il palco della piazza: tavolato alto, scaletta, ceppo, stendardi neri e due tamburi."""
    H = .3; black = rs.cloth('lutto', (34, 30, 32))
    for i in range(10): box(0, -.54 + i * .12, H - .035, 1.3, .115, .035, rs.wood(i % 3), jit=.004)
    for y in (-.5, 0, .5): beam((-.62, y, H - .06), (.62, y, H - .06), .06, rs.wood(1))
    for x in (-.6, 0, .6):
        for y in (-.54, .54): beam((x, y, 0), (x, y, H - .03), .07, rs.wood(1))
    for x, w in ((-.6, 0), (0, .6)):
        for y in (-.55, .55): beam((x, y, .03), (w, y, H - .08), .035, rs.wood(0))
    for i in range(4): box(.12, -.66 - i * .1, 0, .4, .1, H - .02 - (i + 1) * .06, rs.wood((i + 1) % 3), jit=.004)
    for x in (-.61, .61):                                  # il parapetto dietro, coi drappi neri
        beam((x, .55, H), (x, .55, H + 1.05), .055, rs.wood(1)); drape(x, .52, H + .98, .24, .62, black)
    beam((-.61, .55, H + .28), (.61, .55, H + .28), .035, rs.wood(0)); beam((-.75, .55, H + 1.0), (-.47, .55, H + 1.0), .025, rs.wood(0)); beam((.47, .55, H + 1.0), (.75, .55, H + 1.0), .025, rs.wood(0))
    rod((0, .02, H), (0, .02, H + .16), .12, BARK(0), .11, 14); rod((0, .02, H + .16), (0, .02, H + .165), .108, PALE(), verts=14)
    ring(V(.02, .24, H + .05), (0, 0, 1), .09, .05, 12, rs.wood(2)); rod((.02, .24, H), (.02, .24, H + .06), .09, DARK(), verts=12)
    for i in range(14): a = rnd(0, math.tau); r = rnd(.12, .3); box(math.cos(a) * r, .02 + math.sin(a) * r, H, rnd(.05, .1), .008, .006, rs.mat('grain', (142, 118, 76), noise=.3, scale=30), (0, 0, rnd(0, 3)), jit=.003)
    tabor(-.86, -.5, 0); tabor(.86, -.5, 0)

@real
def m_tavolata():
    """La tavola della festa: tovaglia, panche, pane, brocche, il maiale arrosto."""
    T = .36
    for x in (-.62, 0, .62):
        for y in (-.13, .13): beam((x, -y, 0), (x, y, T - .03), .035, rs.wood(1))
    for i in range(3): box(0, -.13 + i * .13, T - .03, 1.5, .125, .03, rs.wood(i), jit=.003)
    box(0, 0, T, 1.36, .3, .008, CREAM(), jit=.006)
    for e in (-1, 1):
        for i in range(8): box(-.6 + i * .17, e * .2, T - .13 + rnd(-.01, .01), .165, .008, .14, CREAM() if i % 2 else RED(), (e * rnd(-.05, .05), 0, 0), jit=.004)
        box(0, e * .42, .17, 1.4, .14, .03, rs.wood(1), jit=.004)
        for x in (-.55, .55): box(x, e * .42, 0, .05, .12, .17, rs.wood(0), jit=.003)
    crust = rs.mat('pane', (152, 104, 54), noise=.5, scale=30); roast = rs.mat('arrosto', (112, 56, 30), noise=.5, scale=26); clay = rs.mat('coccio', (132, 82, 56), noise=.3, scale=20)
    rod((-.2, 0, T + .06), (.12, 0, T + .06), .062, roast, .05, 12); rod((.12, 0, T + .06), (.2, 0, T + .075), .045, roast, .022, 10); box(-.04, 0, T + .006, .5, .2, .012, rs.wood(2), jit=.004)
    for x in (-.14, .08):
        for y in (-.05, .05): rod((x, y, T + .04), (x + .05, y * 1.5, T + .02), .014, roast, .01, 6)
    for x, y in ((-.5, .06), (-.42, -.07), (.42, .08), (.56, -.02)): rod((x - .05, y, T + .03), (x + .05, y + .01, T + .03), .032, crust, .026, 8)
    for x, y in ((-.62, -.05), (.34, -.08), (.64, .09)): rod((x, y, T), (x, y, T + .07), .032, clay, .042, 10); rod((x, y, T + .07), (x, y, T + .12), .042, clay, .02, 10)
    for i in range(10): x = -.62 + i * .137; y = .1 * (-1) ** i; rod((x, y, T + .006), (x, y, T + .014), .036, rs.wood(2), verts=10); rod((x + .05, y * .7, T), (x + .05, y * .7, T + .04), .013, clay, .016, 8)
    barrel(.95, .25); barrel(.98, -.05); tabor(-.95, .1, 0, .12, .19)

@real
def m_sacello():
    """L'altarino della processione: la croce fiorita tra i ceri."""
    box(0, 0, 0, .62, .44, .07, rs.stone(0), jit=.006); box(0, 0, .07, .46, .3, .24, rs.stone(2), jit=.006); box(0, 0, .31, .54, .36, .03, rs.stone(0), jit=.004); box(0, -.01, .34, .4, .38, .006, CREAM(), jit=.004)
    beam((0, .06, .34), (0, .06, 1.02), .05, rs.wood(1)); beam((-.2, .06, .82), (.2, .06, .82), .045, rs.wood(1))
    wax = rs.mat('cera', (222, 208, 170), noise=.1); flame = rs.mat('brace viva', (255, 110, 30), emit=(255, 96, 24), noise=.6, scale=30)
    for x, h in ((-.17, .13), (-.1, .09), (.1, .1), (.17, .14)): rod((x, -.08, .345), (x, -.08, .345 + h), .013, wax, verts=8); rod((x, -.08, .345 + h), (x, -.08, .385 + h), .008, flame, .002, 6)
    for k in range(34):
        a = rnd(0, math.tau); r = rnd(.26, .36); c = rs.mat(f'petalo{k % 4}', ((168, 60, 56), (190, 166, 84), (186, 180, 170), (116, 88, 140))[k % 4], noise=.2); x, y = math.cos(a) * r, math.sin(a) * r * .75
        rod((x, y, .07), (x, y, .1), .02, c, .012, 6)

# ---------------------------------------------------------------- difese di legno
BARK = lambda i=0: rs.mat(f'wood corteccia{i}', ((92, 72, 52), (112, 92, 68), (78, 64, 50))[i % 3], noise=.5, scale=16)
PALE = lambda: rs.mat('wood fresco', (176, 142, 96), noise=.35, scale=20)
def trunk(x, y, h, r, lean=(0, 0), z=0, tip=2.4, turn=0):
    """Tronco mezzo scortecciato: storto, più grosso al piede, con la punta squadrata a colpi d'ascia."""
    n = 9; k = random.randrange(3); m = BARK(k); bow = (rnd(-.014, .014), rnd(-.014, .014)); f = np.linspace(0, math.tau, n + 1)[:-1] + rnd(0, 1); lump = np.array([rnd(.9, 1.1) for _ in range(n)])
    rows = []
    for v in (0, .3, .68, 1): c = np.array((x + lean[0] * v + bow[0] * math.sin(v * math.pi), y + lean[1] * v + bow[1] * math.sin(v * math.pi), z + (h - z) * v)); q = r * (1.12 - .2 * v); rows.append(np.stack([c[0] + np.cos(f) * q * lump, c[1] + np.sin(f) * q * lump, np.full(n, c[2])], 1))
    G = np.stack(rows); G = np.concatenate([G, G[:, :1]], 1); mid = G[:, :n].mean(1, keepdims=True); N = G - mid; N[..., 2] = 0; N /= np.linalg.norm(N, axis=2, keepdims=True)
    i = ed.info(m); u, v = np.meshgrid(np.linspace(0, r * 6, n + 1), G[:, 0, 2]); ed.push(ed.tris(G), ed.tris(N), ed.tris(np.stack([u + rnd(0, 3), v], 2) * i.get('repeat', 1)), i['sheet'] | int(min(1.2, i['contrast']) * 100) << 8, np.array(i['tint']) * rnd(.82, 1.14))
    w = PALE(); i = ed.info(w); top = np.array((x + lean[0] + rnd(-.01, .01), y + lean[1] + rnd(-.01, .01), h + r * tip * rnd(.85, 1.2)))
    for a in range(0, n, 2):                               # tre-quattro facce piane: i colpi d'ascia
        b = (a + 2) % n if a + 2 <= n else 0; A, B = G[-1, a] + (0, 0, rnd(-.015, .01)), G[-1, b] + (0, 0, rnd(-.015, .01)); C2 = G[-1, a + 1 if a + 1 < n else 0]
        for P in ((A, C2, top), (C2, B, top)):
            P = np.array(P); q = np.cross(P[1] - P[0], P[2] - P[0]); L = np.linalg.norm(q)
            if L < 1e-7: continue
            q /= L; o = P.mean(0) - np.array((x + lean[0], y + lean[1], h)); 
            if q @ o < 0: P = P[[1, 0, 2]]; q = -q
            ed.push(P, np.tile(q, (3, 1)), np.stack([P[:, 0] + P[:, 1], P[:, 2]], 1) * i.get('repeat', 1), i['sheet'] | int(min(1.2, i['contrast']) * 100) << 8, np.array(i['tint']) * rnd(.72, 1))
    if random.random() < .5: a = rnd(0, 6.3); q = z + (h - z) * rnd(.35, .8); rod((x + lean[0] * q / h + math.cos(a) * r * .8, y + lean[1] * q / h + math.sin(a) * r * .8, q), (x + math.cos(a) * r * 1.5, y + math.sin(a) * r * 1.5, q + .015), r * .34, PALE(), r * .3, 6)      # un nodo mozzato

def lash(x, y, z, r, axis):
    """Legatura di corda: tre giri e un capo che pende."""
    for k in (-1, 1): ring((x, y, z + k * .014), axis, r, .022, 6, ROPE())
    rod((x + r * .8, y - r * .5, z), (x + r * .9, y - r * .7, z - .09), .006, ROPE(), verts=4)

def berm(on, wide=.17, high=.1):
    """Terra battuta ai piedi, zolle ed erba."""
    m = rs.mat('dirt', (96, 78, 58), rough=1); g = [rs.mat(f'erba{i}', c, noise=.4) for i, c in enumerate(((84, 92, 46), (108, 104, 58)))]
    for dx, dy in on:
        for i in range(5):
            f = .05 + i * .1
            for s in (-1, 1): rs.prim('ico_sphere', m, (dx * f + (s * .1 if dy else 0) + rnd(-.015, .015), dy * f + (s * .1 if dx else 0) + rnd(-.015, .015), .0), (rnd(.08, .11), rnd(.08, .11), high * rnd(.6, 1)), subdivisions=1, radius=1)
        for i in range(5):
            f = rnd(.02, .48); s = random.choice((-1, 1)) * rnd(.14, .24); x, y = dx * f + (s if dy else 0), dy * f + (s if dx else 0)
            for _ in range(4): rod((x, y, 0), (x + rnd(-.03, .03), y + rnd(-.03, .03), rnd(.06, .12)), .006, g[i % 2], .001, 4)
        for i in range(2): s = random.choice((-1, 1)) * rnd(.15, .22); f = rnd(.05, .45); ed.rock(dx * f + (s if dy else 0), dy * f + (s if dx else 0), rnd(.02, .04))

def m_palizzata(mask):
    dirs = [(-1, 0), (0, 1), (1, 0), (0, -1)]; on = [d for i, d in enumerate(dirs) if mask & (1 << i)] or [(1, 0), (-1, 0)]
    trunk(0, 0, .92, .064)
    for dx, dy in on:
        for i in range(1, 5): f = i * .112 + .003; trunk(dx * f + (rnd(-.012, .012) if dy else 0), dy * f + (rnd(-.012, .012) if dx else 0), rnd(.74, .9), rnd(.053, .062))
        ox, oy = (.075 if dy else 0), (-.075 if dx else 0)
        for z in (.24, .6):                                 # traverse di mezzo tronco, legate
            beam((dx * -.02 + ox, dy * -.02 + oy, z), (dx * .5 + ox, dy * .5 + oy, z), .045, rs.wood(1))
            for f in (.115, .34): lash(dx * f + ox * .5, dy * f + oy * .5, z, .098, (1, 0, 0) if dx else (0, 1, 0))
        if dx > 0 or dy > 0: beam((dx * .3 - ox * .4 + (ox * 3.4), dy * .3 + oy * 3.4 - oy * .4, .0), (dx * .3 + ox, dy * .3 + oy, .58), .04, rs.wood(0))       # il puntello
    berm(on)

def m_pali():
    """Cavallo di Frisia: un tronco traversato da pali aguzzi legati a croce."""
    beam((-.5, 0, .25), (.5, .0, .26), .075, BARK(1))
    for i in range(6):
        x = -.42 + i * .168
        for s in (-1, 1):
            a = np.array((x + s * .028, -s * .25, 0.)); b = np.array((x + s * .028 + rnd(-.02, .02), s * .25, .5 + rnd(-.03, .04))); m = BARK(i + (s > 0)); d = (b - a) / np.linalg.norm(b - a)
            rod(a, b, .031, m, .026, 7); rod(b, b + d * .12, .027, PALE(), .002, 5)
        if i % 2: lash(x, 0, .255, .062, (1, 0, 0))
    g = [rs.mat(f'erba{i}', c, noise=.4) for i, c in enumerate(((84, 92, 46), (108, 104, 58)))]
    for i in range(6): ed.rock(rnd(-.42, .42), rnd(-.32, .32), rnd(.018, .036))
    for i in range(9):
        x, y = rnd(-.45, .45), rnd(-.34, .34)
        for _ in range(3): rod((x, y, 0), (x + rnd(-.03, .03), y + rnd(-.03, .03), rnd(.06, .12)), .006, g[i % 2], .001, 4)

def m_trappola():
    """Fossa coi pali sul fondo, orlo di terra smossa, frasche che la nascondono a metà."""
    earth = rs.mat('dirt', (96, 78, 58), rough=1); g = [rs.mat(f'erba{i}', c, noise=.4) for i, c in enumerate(((84, 92, 46), (108, 104, 58)))]
    n = 18; f = np.linspace(0, math.tau, n + 1); wob = np.array([rnd(.92, 1.08) for _ in range(n)]); wob = np.append(wob, wob[0]); i0 = ed.info(rs.mat('terra scura', (30, 23, 17), rough=1))
    P = np.stack([np.cos(f) * .37 * wob, np.sin(f) * .37 * wob, np.full(n + 1, .004)], 1)
    for a, b in zip(P, P[1:]): ed.push(np.array([a, b, (0, 0, .004)]), np.tile((0, 0, 1.), (3, 1)), np.zeros((3, 2)), i0['sheet'], np.array(i0['tint']))
    for i in range(26): a = i * math.tau / 26 + rnd(-.1, .1); r = rnd(.37, .43); rs.prim('ico_sphere', earth, (math.cos(a) * r, math.sin(a) * r, .0), (rnd(.05, .085), rnd(.05, .085), rnd(.025, .055)), subdivisions=1, radius=1)
    for x, y in ((-.17, -.15), (.15, -.18), (0, .02), (-.18, .16), (.19, .14)): rod((x, y, .004), (x + rnd(-.02, .02), y + rnd(-.02, .02), .1), .026, BARK(1), .02, 6); rod((x, y, .1), (x, y, .17), .02, PALE(), .001, 5)
    for i in range(8):                                      # il graticcio di rami, già ceduto da un lato
        q = -.36 + i * .1; a, b = ((q, -.44, .045), (q + rnd(-.06, .06), rnd(.1, .44), .05)) if i % 2 else ((-.44, q, .055), (rnd(0, .44), q + rnd(-.06, .06), .05)); rod(a, b, .012, rs.wood(i % 3), .007, 5)
    leaf = [rs.mat(f'foglia{i}', c, noise=.4) for i, c in enumerate(((78, 96, 44), (112, 108, 54), (104, 78, 44)))]
    for i in range(70):
        a, r = rnd(0, math.tau), .44 * math.sqrt(rnd(.1, 1)); x, y = math.cos(a) * r, math.sin(a) * r
        if x > .02 and y < .1 and r < .34: continue
        box(x, y, rnd(.06, .09), rnd(.05, .09), rnd(.03, .05), .005, leaf[i % 3], (rnd(-.35, .35), rnd(-.35, .35), rnd(0, 3)), jit=.012)
    for i in range(14):
        a = rnd(0, math.tau); x, y = math.cos(a) * .44, math.sin(a) * .44
        for _ in range(3): rod((x, y, 0), (x + rnd(-.03, .03), y + rnd(-.03, .03), rnd(.06, .11)), .006, g[i % 2], .001, 4)
NEW |= {f.__name__: (lambda f: lambda *a: (setattr(ed, 'TALL', 1.0), f(*a))[1])(f) for f in (m_palizzata, m_pali, m_trappola)}

NEW['m_tenda'] = (lambda f: lambda: (setattr(ed, 'TALL', 1.0), f()))(rs.m_tenda)

# ---------------------------------------------------------------- l'acqua: ponti di pietra, porti, barche, ruote
def crosswise(f):
    """`way`=1: lo stesso modello girato di un quarto, fermo, per i fogli della vista piatta."""
    def build(way=0):
        first = len(ed.SOUP); f()
        if way:
            ed.MOVES.clear()
            for q in ed.SOUP[first:]: q[0] = np.stack([-q[0][:, 1], q[0][:, 0], q[0][:, 2]], 1); q[1] = np.stack([-q[1][:, 1], q[1][:, 0], q[1][:, 2]], 1); q[4][:, 3] = 1
    build.__name__ = f.__name__; build.__doc__ = f.__doc__
    return real(build)

SPAN, WIDE, DECK = 4.45, 1.42, .55              # mezza lunghezza, mezza larghezza e quota: gli stessi numeri stanno in src/smooth.ts
def rise(x): f = np.clip((SPAN - np.abs(x)) / 2, 0, 1); return DECK * f * f * (3 - 2 * f)
@crosswise
def m_arcata():
    """Ponte di pietra a tre arcate, a schiena d'asino, coi rostri che fendono la corrente."""
    arches = ((-2.02, .74, .3), (0, .84, .43), (2.02, .74, .3)); foot = -.62
    x = np.unique(np.concatenate([np.linspace(-SPAN, SPAN, 60)] + [c + r * np.cos(np.linspace(0, math.pi, 15)) for c, r, _ in arches]))
    under = np.full_like(x, foot)
    for c, r, h in arches: k = np.abs(x - c) < r - 1e-6; under[k] = -.12 + (h + .12) * np.sqrt(1 - ((x[k] - c) / r) ** 2)
    v = np.linspace(0, 1, 9)[:, None]; par = .2
    for e in (-1, 1):
        z = under * (1 - v) + (rise(x) + par) * v; X = np.broadcast_to(x, z.shape)
        sheet_of(np.stack([X, np.full_like(z, e * WIDE) + .012 * np.sin(X * 9 + z * 14), z], 2), 'mura', e > 0)
        w = np.linspace(0, 1, 3)[:, None]; zi = rise(x) + par * w; Xi = np.broadcast_to(x, zi.shape)
        sheet_of(np.stack([Xi, np.full_like(zi, e * (WIDE - .17)), zi], 2), 'mura', e < 0)
        at = -SPAN + .06                                     # la copertina del parapetto
        while at < SPAN - .1:
            L = rnd(.26, .4); m = min(at + L / 2, SPAN - .06); slope = float(rise(m + .1) - rise(m - .1)) / .2
            box(m, e * (WIDE - .08), float(rise(m)) + par - .01, L - .012, .25, .06, rs.stone(random.choice((0, 2, 2, 4))), (0, -math.atan(slope), 0), jit=.008); at += L
        for c, r, h in arches:                               # i cunei dell'arco
            n = 13
            for i in range(n):
                a = math.pi * (i + .5) / n; k = math.pi / n * math.hypot(r * math.sin(a), (h + .12) * math.cos(a)) * 1.04; q = (c + r * 1.09 * math.cos(a), -.12 + (h + .12) * 1.16 * math.sin(a)); tilt = math.atan2((h + .12) * math.sin(a), r * math.cos(a))
                box(q[0], e * (WIDE + .012), q[1] - .5 * k, .14, .07, k, rs.stone(random.choice((0, 2, 4))), (0, -tilt, 0), jit=.007)
        for c in (-1.03, 1.03):                              # rostri a punta sulle pile
            for r in range(6): k = 1 if r < 5 else .8; box(c, e * (WIDE + .06), foot + r * .13, .32 * k, .32 * k, .125, rs.stone(random.choice((0, 1, 2))), (0, 0, math.pi / 4), jit=.01)
            rod((c, e * (WIDE + .06), foot + .77), (c, e * (WIDE + .02), foot + .95), .15, rs.stone(2), .01, 4)
    y = np.linspace(-WIDE, WIDE, 9)[:, None]
    for c, r, h in arches:                                   # la volta
        a = np.linspace(0, math.pi, 13); X = np.broadcast_to(c - r * np.cos(a), (9, 13)); Z = np.broadcast_to(-.12 + (h + .12) * np.sin(a), (9, 13)); sheet_of(np.stack([X, np.broadcast_to(y, X.shape), Z], 2), 'mura', True, .6)
        for q in (-r, r): z = np.linspace(foot, -.1, 4)[:, None]; Y = np.broadcast_to(y.T, (4, 9)); sheet_of(np.stack([np.full(Y.shape, c + q), Y, np.broadcast_to(z, Y.shape)], 2), 'mura', q > 0, .6)
    y = np.linspace(-WIDE + .15, WIDE - .15, 13)[:, None]; X = np.broadcast_to(x, (13, len(x)))
    sheet_of(np.stack([X, np.broadcast_to(y, X.shape), rise(X) + .012 * np.sin(X * 13) * np.sin(y * 17) - .015 * (np.abs(np.abs(y) - .45) < .12)], 2), 'sassi', tint=.92)
    for e in (-1, 1):                                        # i pilastrini alle testate, e la terra che le rincalza
        for f in (-1, 1): box(e * (SPAN - .08), f * (WIDE - .08), 0, .3, .3, .36, rs.stone(2), jit=.012); box(e * (SPAN - .08), f * (WIDE - .08), .36, .36, .36, .06, rs.stone(0), jit=.01)
        for _ in range(7): ed.rock(e * rnd(3.5, 4.3), random.choice((-1, 1)) * rnd(1.46, 1.7), rnd(.05, .11))

def hull(L, W, H, up, plank=0):
    """Scafo a fasciame: chiglia curva, prua e poppa rialzate. z=0 è il pelo dell'acqua. Ritorna mezza larghezza e quota del bordo a ogni punto."""
    side = lambda u: W * np.maximum(0, 1 - np.abs(u) ** 2.7) ** .72 + .012; top = lambda u: H + up * np.abs(u) ** 2.6; keel = lambda u: -.13 + (H + up * .8 + .13) * np.abs(u) ** 7
    u = np.linspace(-1, 1, 27); t = np.linspace(-1, 1, 15)[:, None]
    def skinof(k, lift): y = side(u) * k * np.sign(t) * np.abs(t) ** .62; return np.stack([np.broadcast_to(u * L * (1 - .02 * (1 - k)), y.shape), y, keel(u) + lift + (top(u) - keel(u) - lift) * np.abs(t) ** 2.4], 2)
    sheet_of(skinof(1, 0), 'assi', True, .62); sheet_of(skinof(.9, .05), 'assi', False, .8)
    for e in (-1, 1):
        for q, w, m in ((1, .042, rs.wood(0)), (.86, .02, rs.wood(1)), (.7, .018, rs.wood(1))):
            p = [V(a * L, e * side(a) * q ** .62 * 1.01, float(keel(a) + (top(a) - keel(a)) * q ** 2.4)) for a in np.linspace(-.985, .985, 17)]
            for a, b in zip(p, p[1:]): beam(a, b, w, m)
        beam((e * L * .97, 0, -.02), (e * L * 1.03, 0, H + up + .08), .05, rs.wood(0))
    for i in range(int(L * 5)): a = -.72 + 1.44 * i / max(1, int(L * 5) - 1); box(a * L, 0, -.045, .1, float(side(a)) * 1.5, .018, rs.wood(i % 3), jit=.004)
    return side, top
def oars(L, side, top, n, long, rate=2.4):
    for e in (-1, 1):
        with moving('dondola', V(0, e * float(side(0)), float(top(0))), (1, 0, 0), .2, rate):
            for i in range(n):
                x = L * (-.5 + i / max(1, n - 1)); y = float(side(x / L)); z = float(top(x / L)) + .03
                a, b = V(x + .04, e * y * .35, z + .09), V(x - .12, e * (y + long), z - .2); rod(a, b, .013, rs.wood(2)); d = (b - a) / np.linalg.norm(b - a)
                box(*(b + d * .06 - V(0, 0, .03)), .075, .17, .014, rs.wood(1), (e * -.36, 0, e * .16), jit=.003)
    for e in (-1, 1):
        for i in range(n): x = L * (-.5 + i / max(1, n - 1)); rod((x, e * float(side(x / L)), float(top(x / L))), (x, e * float(side(x / L)), float(top(x / L)) + .06), .009, rs.iron())
@crosswise
def m_barca():
    """Barca da sbarco: fasciame scuro, tre remi per lato, scudi lungo il bordo."""
    L = 1.32; side, top = hull(L, .42, .17, .2)
    for x in (-.8, -.4, 0, .4, .8): box(x, 0, .07, .11, float(side(x / L)) * 1.86, .026, rs.wood(0 if x else 2), jit=.004)
    oars(L, side, top, 3, .5)
    for e in (-1, 1):
        for i, c in enumerate(((112, 44, 36), (150, 128, 88), (60, 74, 82), (112, 44, 36), (150, 128, 88))):
            x = -.72 + i * .36 + .09; q = V(x, e * (float(side(x / L)) + .02), float(top(x / L)) - .005); rod(q, q + V(0, e * .022, 0), .1, rs.mat(f'scudo{i % 3}', c, noise=.4, scale=20), verts=14); ring(q + V(0, e * .022, 0), (0, 1, 0), .1, .012, 14, rs.iron()); rod(q + V(0, e * .02, 0), q + V(0, e * .05, 0), .028, rs.steel(), .01)
    beam((-L * .9, .1, .1), (-L * 1.1, .16, -.16), .03, rs.wood(1)); box(-L * 1.1, .16, -.22, .13, .02, .16, rs.wood(1), jit=.003)
@crosswise
def m_nave():
    """Barcone da carico: stiva piena, tenda a poppa, timone a remo, due uomini ai remi lunghi."""
    L = 1.62; side, top = hull(L, .52, .24, .22)
    for x in (-.5, .95): box(x, 0, .16, .13, float(side(x / L)) * 1.9, .03, rs.wood(2), jit=.004)
    for x, y in ((-.25, -.18), (-.25, .06), (-.08, .2), (.12, .2), (.02, -.2), (.22, -.2), (.42, -.12)): barrel(x, y, -.03)
    for x, y, z in ((.32, .12, -.03), (.46, .18, -.03), (.4, .1, .06), (.6, .05, -.03), (.62, -.14, -.03), (.08, 0, .1)): sack(x, y, z) if z == -.03 else crate(x, y, z, .15)
    crate(.76, .08, -.02, .19); crate(.74, -.16, -.02, .16)
    sail = rs.cloth('tela cerata', (166, 146, 104)); si = ed.info(sail)                    # la tenda ad arco sui cerchi
    a = np.linspace(0, math.pi, 13)
    for x in (-1.24, -.94, -.64):
        p = [V(x, math.cos(q) * .4, .2 + math.sin(q) * .44) for q in a]
        for b, c in zip(p, p[1:]): rod(b, c, .014, rs.wood(1))
    G = np.stack([np.broadcast_to(np.linspace(-1.3, -.58, 7)[:, None], (7, 13)), np.broadcast_to(np.cos(a) * .415, (7, 13)), .2 + np.sin(a) * .455 - .014 * np.sin(np.linspace(0, math.pi * 4, 7))[:, None] ** 2], 2)
    N = np.broadcast_to(np.stack([np.zeros(13), np.cos(a), np.sin(a)], 1), (7, 13, 3)); ed.push(tris(G), tris(N), tris(G[..., :2] * si['repeat']), si['sheet'] | int(si['contrast'] * 100) << 8, np.array(si['tint']))
    oars(L * .8, side, top, 2, .62, 1.7)
    beam((-L * .9, .14, .3), (-L * 1.16, .22, -.2), .035, rs.wood(1)); box(-L * 1.17, .22, -.28, .16, .022, .2, rs.wood(1), jit=.003); beam((-L * .9, .14, .3), (-L * .72, .05, .42), .025, rs.wood(0))
    rod((L * .93, 0, .4), (L * .93, 0, .78), .014, rs.wood(1)); lantern(L * .93, .05, .72)
def galley(strong=False):
    """Galea: sei remi per lato, sperone, albero con la vela latina serrata, castello di prua con la balista."""
    L = 1.9; side, top = hull(L, .44, .2, .2)
    rod((L * .92, 0, .07), (L * 1.2, 0, .03), .05, rs.wood(0) if not strong else rs.iron(), .022, 8)
    for x in (L * 1.1, L * 1.19): rod((x, 0, .05), (x + .035, 0, .045), .042, rs.iron(), .03, 8)
    for i in range(7): x = -.95 + i * .32; box(x, 0, .09, .09, float(side(x / L)) * 1.86, .024, rs.wood(i % 3), jit=.004)
    box(0, 0, .13, 2.1, .13, .02, rs.wood(1), jit=.003)                                      # la corsia fra i banchi
    oars(L * .62, lambda u: side(np.asarray(u) * .62), lambda u: top(np.asarray(u) * .62), 6, .56, 2.6)
    # il castello di prua, coi merli di tavole, e la balista
    for e in (-1, 1):
        for x in (.98, 1.42): beam((x, e * .24, .05), (x, e * .24, .52), .045, rs.wood(0))
        for i in range(5): box(.98 + i * .11, e * .255, .43, .09, .02, .15 if i % 2 else .1, rs.wood(i % 3), jit=.004)
    for i in range(6): box(.97 + i * .092, 0, .4, .088, .54, .022, rs.wood(i % 3), jit=.004)
    beam((1.2, 0, .41), (1.2, 0, .55), .055, rs.wood(0)); beam((.98, 0, .56), (1.52, 0, .6), .045, rs.wood(1))
    for e in (-1, 1): rod((1.42, 0, .6), (1.3, e * .27, .59), .02, rs.wood(2), .012); rod((1.3, e * .27, .59), (1.06, 0, .585), .005, ROPE(), verts=6)
    rod((1.04, 0, .59), (1.6, 0, .635), .011, rs.wood(2)); rod((1.6, 0, .635), (1.67, 0, .642), .02, rs.iron(), .002, 6)
    # l'albero e l'antenna con la vela serrata a festoni
    rod((.12, 0, 0), (.16, 0, 1.62), .042, rs.wood(1), .026, 10); ring(V(.16, 0, 1.6), (0, 0, 1), .04, .016, 8, rs.iron())
    a, b = V(.92, .04, .92), V(-.86, .04, 1.86); rod(a, b, .028, rs.wood(2), .016, 8); d = b - a
    cloth = rs.cloth('vela', (196, 180, 142) if not strong else (142, 52, 40))
    for i in range(12):
        p, q = a + d * (.05 + i * .075), a + d * (.05 + (i + 1) * .075); k = .062 * math.sin(math.pi * (i + 1.2) / 14) + .022
        rod(p - V(0, 0, k * .7), q - V(0, 0, k * .7 + .008 * (i % 2)), k, cloth, k * .9, 9)
        if i % 2: ring(p - V(0, 0, k * .6), d, k + .006, .007, 9, ROPE())
    for e in (-1, 1): rod((.16, 0, 1.56), (-.35, e * .4, .24), .008, ROPE(), verts=6); rod((.16, 0, 1.56), (.5, e * .38, .24), .008, ROPE(), verts=6)
    # scudi al bordo, tendale a poppa, timone
    for e in (-1, 1):
        for i, c in enumerate(((112, 44, 36), (150, 128, 88), (60, 74, 82)) * 2):
            x = -.98 + i * .34; q = V(x, e * (float(side(x / L)) + .02), float(top(x / L)) + .01); rod(q, q + V(0, e * .022, 0), .088, rs.mat(f'scudo{i % 3}', c, noise=.4, scale=20), verts=14); rod(q + V(0, e * .02, 0), q + V(0, e * .042, 0), .024, rs.iron(), .012, 8)
    for x in (-1.62, -1.28): [beam((x, e * .22, .14), (x, e * .2, .62), .026, rs.wood(1)) for e in (-1, 1)]
    tent = rs.cloth('tendale', (122, 42, 34)); ti = ed.info(tent); t = np.linspace(-1, 1, 9)
    G = np.stack([np.broadcast_to(np.linspace(-1.7, -1.2, 5)[:, None], (5, 9)), np.broadcast_to(t * .27, (5, 9)), np.broadcast_to(.75 - .15 * t * t, (5, 9))], -1)
    N = np.broadcast_to(np.stack([np.zeros(9), t * .7, np.ones(9)], 1) / np.sqrt(1 + (t * .7)[:, None] ** 2), (5, 9, 3))
    ed.push(tris(G), tris(N), tris(G[..., :2] * ti['repeat']), ti['sheet'] | int(ti['contrast'] * 100) << 8, np.array(ti['tint']))
    beam((-L * .9, .14, .2), (-L * 1.06, .22, -.22), .035, rs.wood(1)); box(-L * 1.07, .22, -.28, .15, .022, .2, rs.wood(1), jit=.003)
    if strong:                                       # cinte di ferro, borchie, parapetto più alto, balista doppia
        k = lambda u: -.13 + (.2 + .2 * .8 + .13) * abs(u) ** 7
        us = np.linspace(-.96, .96, 25)
        for e in (-1, 1):
            for q, w in ((.92, .05), (.8, .036)):
                p = [V(u * L, e * (float(side(u)) * q ** .62 + .022), float(k(u) + (float(top(u)) - k(u)) * q ** 2.4)) for u in us]
                for c, d in zip(p, p[1:]): beam(c, d, w, rs.iron())
                for c in p[1::2]: rs.prim('ico_sphere', rs.steel(), tuple(c + V(0, e * .03, 0)), (.02, .012, .02), subdivisions=1, radius=1)
            for i in range(9): x = -.95 + i * .2; y = e * (float(side(x / L)) + .008); z = float(top(x / L)); box(x, y, z + .02, .19, .024, .15, rs.wood(i % 3), jit=.004)
            beam((-1.05, e * float(side(-.55)), .4), (.75, e * float(side(.4)), .4), .035, rs.wood(0))
            for x in (1.0, 1.4): beam((x, e * .27, .4), (x, e * .27, .66), .05, rs.iron())
        rod((1.0, 0, .67), (1.66, 0, .72), .02, rs.iron()); rod((1.5, 0, .7), (1.32, .36, .69), .026, rs.steel(), .014); rod((1.5, 0, .7), (1.32, -.36, .69), .026, rs.steel(), .014)
@crosswise
def m_galea():
    """Galea leggera."""
    galley()
@crosswise
def m_galeaF():
    """Galea col doppio scafo, ferrata, che esce dal cantiere."""
    galley(True)
@crosswise
def m_brulotto():
    """Barca vecchia piena di fascine, botti di pece e stracci: basta una torcia."""
    L = 1.24; side, top = hull(L, .4, .15, .18)
    for x in (-.8, .8): box(x, 0, .07, .11, float(side(x / L)) * 1.86, .026, rs.wood(0), jit=.004)
    for x, y in ((-.42, -.13), (-.42, .13), (.5, -.1), (.5, .14), (.04, 0)): barrel(x, y, -.03)
    for i in range(46):
        x = rnd(-.72, .74); y = rnd(-.24, .24) * float(side(x / L)) / .4; z = .12 + rnd(0, .3) * (1 - abs(x) / 1.1); a = rnd(-.6, .6) + (math.pi / 2 if i % 3 == 0 else 0); l = rnd(.16, .3)
        p = V(math.cos(a) * l, math.sin(a) * l * .7, rnd(-.05, .09)); rod(V(x, y, z) - p, V(x, y, z) + p, rnd(.012, .024), rs.wood(i % 3), rnd(.008, .014), 7)
    pitch = rs.mat('pece', (22, 18, 15), rough=.35)
    for x, y in ((-.3, .2), (.2, -.2), (.6, .05)): rs.prim('ico_sphere', pitch, (x, y, .24), (.11, .09, .05), subdivisions=2, radius=1)
    rag = rs.cloth('stracci', (134, 116, 84))
    for x, y in ((-.55, .02), (.3, .16), (0, -.18)): rs.prim('ico_sphere', rag, (x, y, .32), (.1, .08, .045), subdivisions=2, radius=1)
    rod((-.1, 0, .05), (-.08, 0, .92), .03, rs.wood(0), .02, 8); rod((-.34, 0, .74), (.2, 0, .8), .018, rs.wood(1), .012, 8)
    beam((-L * .9, .1, .1), (-L * 1.1, .16, -.16), .03, rs.wood(1)); box(-L * 1.1, .16, -.22, .13, .02, .16, rs.wood(1), jit=.003)
@crosswise
def m_catena():
    """Un tratto di sbarramento: tronco galleggiante cerchiato di ferro, e tre anelli di catena fino al prossimo."""
    rod((-.4, 0, .02), (.26, 0, .02), .085, rs.wood(0), .078, 12)
    for x in (-.33, -.05, .2): rod((x, 0, .02), (x + .045, 0, .02), .092, rs.iron(), verts=12)
    for i in range(4):
        x = .32 + i * .092
        pts = [V(x + math.cos(a) * .062, (math.sin(a) * .036 if i % 2 else 0), .035 + (0 if i % 2 else math.sin(a) * .036)) for a in np.linspace(0, math.tau, 11)]
        for a, b in zip(pts, pts[1:]): rod(a, b, .0135, rs.iron(), verts=6)
@crosswise
def m_barchino():
    """Barchino da pesca, con la rete a prua e la nassa."""
    L = .62; side, top = hull(L, .22, .1, .12)
    for x in (-.24, .1): box(x, 0, .05, .08, .38, .02, rs.wood(2), jit=.003)
    net = rs.mat('rete', (120, 104, 74), noise=.6, scale=70)
    for i in range(9): a = i * .7; rs.prim('ico_sphere', net, (.34 + math.cos(a) * .06, math.sin(a) * .07, .05 + .01 * i), (.07, .06, .035), subdivisions=1, radius=1)
    for y in (-.05, .05): rod((-.42, y, .13), (.24, y * 1.4, .13), .009, rs.wood(1))
    for k in range(4): ring(V(-.36 + k * .05, .02, .09), (1, 0, 0), .05 - .007 * abs(k - 1.5), .008, 9, rs.wood(2))
@crosswise
def m_molo():
    """Un passo di pontile: pali infissi, traverse, tavole sconnesse, una cima."""
    for x in (-.36, .36):
        for y in (-.3, .3): rod((x, y, -.7), (x + rnd(-.015, .015), y, rnd(.2, .34)), .042, rs.wood(0), .036, 9); ring(V(x, y, .13), (0, 0, 1), .046, .012, 8, ROPE())
        beam((x, -.38, .05), (x, .38, .05), .055, rs.wood(1))
    for i in range(9): box(-.5 + (i + .5) / 9, rnd(-.012, .012), .078, .104, rnd(.66, .74), .028, rs.wood(i % 3), (0, 0, rnd(-.02, .02)), jit=.005)
@crosswise
def m_ruota():
    """Ruota ad acqua da mulino: due cerchi, sedici pale, l'albero che entra nel muro."""
    c = V(0, 0, .4); r = .62
    for x in (-.24, .24): beam((x, -.3, -.6), (x, 0, .42), .06, rs.wood(1)); beam((x, .3, -.6), (x, 0, .42), .06, rs.wood(1)); beam((x, -.34, -.05), (x, .34, -.05), .05, rs.wood(0))
    with moving('gira', c, (1, 0, 0), rate=.9):
        for x in (-.13, .13): wheel(c + V(x, 0, 0), (1, 0, 0), r, .04, 8, 20, .03)
        for k in range(16): a = k * math.tau / 16; q = c + V(0, math.cos(a), math.sin(a)) * r; box(q[0], q[1], q[2] - .009, .3, .17, .018, rs.wood(k % 3), (a, 0, 0), jit=.004)
        rod(c - V(.36, 0, 0), c + V(.95, 0, 0), .045, rs.wood(0), verts=10)
        for x in (-.3, .3): rod(c + V(x - .02, 0, 0), c + V(x + .02, 0, 0), .055, rs.iron(), verts=10)

@real
def m_porto(fort=False):
    """Porto di fiume: la rimessa col tetto di scandole, la gru a ruota che cala le casse, reti e pesce ad asciugare."""
    x0, y0, x1, y1 = CX - .82, CY + .02, CX + .3, CY + .8
    house(x0, y0, x1, y1, .66, .46, rs.THATCH, 0, 'rustico'); skirt(x0, y0, x1, y1, 16)
    box(CX - .42, y0 - .012, .0, .5, .05, .54, DARK(), jit=0)                              # il portone della rimessa, con una barca dentro
    for e in (-1, 1): beam((CX - .42 + e * .28, y0 - .03, 0), (CX - .42 + e * .28, y0 - .03, .6), .06, rs.wood(1)); [box(CX - .42 + e * (.34 + i * .072), y0 - .1 - i * .012, .03, .068, .03, .52, rs.wood(i % 3), (0, 0, e * .16), jit=.004) for i in range(4)]
    beam((CX - .76, y0 - .03, .6), (CX - .08, y0 - .03, .6), .06, rs.wood(0)); window('x', x1 + .005, CY + .42, .3, .13, .18, lit=True)
    # la banchina di conci lungo l'acqua, con le bitte
    for i in range(7):
        for r in range(2): box(CX - .78 + i * .26, CY - .84, -.1 + r * .11, .25, .16, .105, rs.stone(random.choice((0, 1, 2, 4))), jit=.01)
    for x in (-.6, .1, .7): rod((CX + x, CY - .82, .1), (CX + x, CY - .82, .25), .045, rs.wood(0), .055, 10); ring(V(CX + x, CY - .82, .17), (0, 0, 1), .056, .014, 9, ROPE())
    # la gru
    g = V(CX + .56, CY - .3, 0); beam(g, g + V(0, 0, 1.18), .085, rs.wood(1))
    for a in range(4): beam(g + V(math.cos(a * 1.571) * .22, math.sin(a * 1.571) * .22, 0), g + V(0, 0, .34), .045, rs.wood(0))
    tip = g + V(-.24, -.62, 1.36); beam(g + V(.08, .2, 1.08), tip, .06, rs.wood(2)); beam(g + V(0, 0, .8), g + (tip - g) * .55 + V(0, 0, .5), .04, rs.wood(0))
    w = g + V(.14, .28, .34)
    with moving('gira', w, (1, 0, 0), rate=1.3): treadwheel(w, (1, 0, 0), .3, .16)
    rope(w + V(0, 0, .04), g + V(.04, .1, 1.12)); rope(g + V(.04, .1, 1.14), tip + V(0, 0, .02)); ring(tip + V(0, 0, -.04), (1, 0, 0), .04, .014, 9, rs.iron()); rope(tip, tip - V(0, 0, .66))
    with moving('sale', tip, (0, 0, 1), .3, .65): crate(tip[0], tip[1], .5, .17); rope(tip - V(.07, .05, .7), tip - V(0, 0, .56), .006); rope(tip - V(-.07, -.05, .7), tip - V(0, 0, .56), .006)
    # reti stese e pesce appeso
    net = rs.mat('rete', (120, 104, 74), noise=.6, scale=70); a, b = V(CX - .78, CY - .56, 0), V(CX - .04, CY - .62, 0)
    for p in (a, b): beam(p, p + V(0, 0, .58), .035, rs.wood(1))
    beam(a + V(0, 0, .54), b + V(0, 0, .54), .026, rs.wood(0)); sagy = lambda f, z: .05 * math.sin(f * 9) * (1 - z)
    P = lambda f, z: a + (b - a) * f + V(0, -sagy(f, z), .1 + .42 * z + .03 * math.sin(f * math.pi * 3) * (1 - z))
    for i in range(15): f = i / 14; [rod(P(f, k / 4), P(f, (k + 1) / 4), .0045, net) for k in range(4)]
    for k in range(6): z = k / 5; [rod(P(i / 7, z), P((i + 1) / 7, z), .0045, net) for i in range(7)]
    if fort:                                        # il molo fortificato: bastione tondo per la balista, parapetto merlato verso l'acqua
        bx, by, H = CX + .62, CY + .46, 1.16
        drum(bx, by, 0, .16, .5, .46, 'conci', 24, .015); drum(bx, by, .14, H, .43, .39, 'mura', 24, .012)
        for z, r in ((.16, .46), (H - .06, .43)):
            n = round(math.tau * r / .15)
            for i in range(n): a = i * math.tau / n; box(bx + math.cos(a) * r, by + math.sin(a) * r, z, .09, .14, .07, rs.stone(i % 3), (0, 0, a), jit=.01)
        for r in np.linspace(.06, .38, 5): ring(V(bx, by, H + .01), (0, 0, 1), r, .075, 20, rs.wood(int(r * 100) % 3))
        for i in range(9): a = i * math.tau / 9; box(bx + math.cos(a) * .42, by + math.sin(a) * .42, H, .09, .17, .17, rs.stone(i % 3), (0, 0, a), jit=.01)
        for a, z in ((-1.2, .62), (-2.2, .62), (-.2, .62)): box(bx + math.cos(a) * .415, by + math.sin(a) * .415, z, .04, .04, .24, DARK(), (0, 0, a), jit=0)
        for i in range(12):                            # parapetto sulla banchina
            box(CX - .84 + i * .15, CY - .86, .11, .145, .12, .12, rs.stone(i % 3), jit=.01)
            if i % 2 == 0: box(CX - .84 + i * .15, CY - .86, .23, .14, .11, .13, rs.stone((i + 1) % 3), jit=.01)
        for x in (CX - .9, CX + .84):
            box(x, CY - .84, -.1, .24, .24, .62, rs.stone(1), jit=.012); box(x, CY - .84, .52, .29, .29, .05, rs.stone(0), jit=.008); rod((x, CY - .84, .57), (x, CY - .84, .66), .03, rs.iron(), .09, 10)
            for i in range(8): box(x + rnd(-.05, .05), CY - .84 + rnd(-.05, .05), .65, .05, .04, .035, rs.mat('brace viva', (255, 110, 30), emit=(255, 96, 24), noise=.6, scale=30), (rnd(0, 1), rnd(0, 1), rnd(0, 3)), jit=.01)
        barrel(CX - .02, CY - .4)
    else:
        fish = rs.mat('pesce', (150, 158, 160), noise=.3, metal=.35, rough=.4); beam((CX + .34, CY + .1, .5), (CX + .34, CY + .74, .5), .024, rs.wood(1))
        for i in range(8): y = CY + .14 + i * .08; rod((CX + .345, y, .49), (CX + .35, y, .43), .004, ROPE()); rod((CX + .35, y, .43), (CX + .35, y, .36), .012, fish, .026, 7); rod((CX + .35, y, .36), (CX + .35, y, .27), .026, fish, .006, 7)
        table(CX + .72, CY + .5, .3, .5, .24)
        for i in range(5): rod((CX + .64, CY + .32 + i * .09, .285), (CX + .8, CY + .33 + i * .09, .285), .022, fish, .008, 7)
    if not fort: barrel(CX + .5, CY + .66); barrel(CX + .66, CY + .14)
    crate(CX + .1, CY - .3); crate(CX + .24, CY - .16, 0, .19); crate(CX + .11, CY - .3, .15, .13)

@real
def m_cantiere():
    """Cantiere navale: sullo scalo una galea in costruzione, chiglia, ordinate e metà del fasciame; dietro la tettoia dei maestri d'ascia, la gru a ruota, la pece che bolle."""
    X, Y = 1.0, -1.0
    # la tettoia in fondo, aperta davanti
    x0, x1, y0, y1 = X - 1.3, X + .62, Y + .52, Y + 1.32
    for x in np.linspace(x0 + .06, x1 - .06, 5):
        beam((x, y0 + .05, 0), (x, y0 + .05, .84), .085, rs.wood(1)); beam((x, y1 - .05, 0), (x, y1 - .05, .84), .08, rs.wood(0))
        for e in (-1, 1): beam((x, y0 + .05, .58), (x + e * .2, y0 + .05, .84), .04, rs.wood(2))
        box(x, y0 + .05, 0, .17, .17, .07, rs.stone(2), jit=.006)
    for y in (y0 + .05, y1 - .05): beam((x0 - .04, y, .87), (x1 + .04, y, .87), .085, rs.wood(0))
    for i in range(int((x1 - x0) / .1)): box(x0 + .05 + i * .1, y1 - .02, .02, .094, .03, .8 + rnd(-.02, .02), rs.wood(i % 3), jit=.004)
    gable(x0, y0, x1, y1, .92, .5, rs.SLATE, 0, .15, body='assi')
    # sotto: tavole in pila, banco, remi appoggiati
    for k in range(5):
        for i in range(4): box(X - .82, Y + .78 + i * .1, k * .05, .72, .09, .042, rs.wood((i + k) % 3), (0, 0, rnd(-.02, .02)), jit=.004)
    table(X + .02, Y + .92, .56, .28, .3); box(X + .06, Y + .92, .33, .3, .07, .05, rs.wood(2), (0, 0, .3), jit=.004)
    for i in range(5): x = X + .4 + i * .06; rod((x, Y + 1.0, 0), (x + .03, Y + 1.24, 1.02), .014, rs.wood(2)); box(x, Y + .99, .02, .06, .014, .2, rs.wood(1), (-.23, 0, 0), jit=.003)
    # lo scalo: travi in pendenza verso l'acqua e la galea sui puntelli
    for e in (-1, 1): beam((X - 1.34, Y - .38 + e * .24, .1), (X + 1.42, Y - .38 + e * .24, .02), .1, rs.wood(0))
    for i in range(12): x = X - 1.3 + i * .24; box(x, Y - .38, .02, .1, .8, .06, rs.wood(i % 3), (0, 0, rnd(-.03, .03)), jit=.006)
    L, W, H, up, z0 = 1.26, .36, .3, .2, .3; side = lambda u: W * max(0, 1 - abs(u) ** 2.7) ** .72 + .012; top = lambda u: H + up * abs(u) ** 2.6; keel = lambda u: -.13 + (H + up * .8 + .13) * abs(u) ** 7
    P = lambda u, q, e, k=1: V(X + u * L, Y - .38 + e * side(u) * k * q ** .62, z0 + keel(u) + (top(u) - keel(u)) * q ** 2.4)
    new, old = rs.mat('wood nuovo', (138, 108, 74), rough=.8, noise=.4, scale=26), rs.wood(2)
    us = np.linspace(-.985, .985, 21)
    for a, b in zip(us, us[1:]): beam(V(X + a * L, Y - .38, z0 + keel(a) - .02), V(X + b * L, Y - .38, z0 + keel(b) - .02), .055, rs.wood(0))
    for e in (-1, 1): beam((X + e * L * .97, Y - .38, z0 + .02), (X + e * L * 1.03, Y - .38, z0 + H + up + .1), .055, rs.wood(0))
    for u in np.linspace(-.86, .86, 15):
        for e in (-1, 1):
            pts = [P(u, q, e, .94) for q in (.0001, .08, .25, .5, .78, 1)]; pts.append(pts[-1] + V(0, 0, .05 + rnd(0, .03)))
            for a, b in zip(pts, pts[1:]): rod(a, b, .02, new, verts=6)
    qs = np.linspace(.06, .96, 10)
    for e in (-1, 1):
        for i, q in enumerate(qs):
            if e < 0 and i > 5 and i != 9: continue                 # davanti il fasciame arriva a metà
            end = .985 if i < 5 or e > 0 else .985
            seg = [u for u in us if u <= end] if not (e < 0 and i == 5) else [u for u in us if u < .2]
            for a, b in zip(seg, seg[1:]): beam(P(a, q, e), P(b, q, e), .036, new if (i + e) % 3 else old)
    for x in (-.9, -.3, .3, .9):                                     # puntelli
        for e in (-1, 1): beam((X + x, Y - .38 + e * .62, .03), P(x / L, .55, e), .038, rs.wood(1))
        box(X + x, Y - .38, .06, .16, .2, .12, rs.wood(0), jit=.006)
    for i in range(4): x = X - .62 + i * .4; box(x, Y - .38, z0 + .2, .05, side((x - X) / L) * 1.8, .03, new, jit=.004)
    # ponteggio dal lato di chi guarda
    for x in (X - .95, X - .1, X + .75): beam((x, Y - .98, 0), (x, Y - .98, .52), .036, rs.wood(1)); beam((x, Y - .98, .32), (x, Y - .74, .32), .03, rs.wood(1)); beam((x, Y - .76, 0), (x, Y - .76, .36), .034, rs.wood(1))
    for k in range(2): box(X - .1, Y - .92 + k * .11, .335, 1.86, .1, .022, rs.wood(k), jit=.004)
    # la gru a ruota, con la trave appesa
    g = V(X + 1.12, Y + .56, 0); beam(g, g + V(0, 0, 1.72), .1, rs.wood(1))
    for a in range(4): beam(g + V(math.cos(a * 1.571) * .28, math.sin(a * 1.571) * .28, 0), g + V(0, 0, .46), .05, rs.wood(0))
    tip = g + V(-.42, -.8, 1.92); beam(g + V(.12, .22, 1.56), tip, .07, rs.wood(2)); beam(g + V(0, 0, 1.12), g + (tip - g) * .55 + V(0, 0, .72), .045, rs.wood(0))
    w = g + V(.06, .4, .42)
    with moving('gira', w, (1, 0, 0), rate=1.1): treadwheel(w, (1, 0, 0), .36, .2)
    rope(w + V(0, 0, .05), g + V(.05, .12, 1.6)); rope(g + V(.05, .12, 1.62), tip + V(0, 0, .02)); ring(tip + V(0, 0, -.05), (1, 0, 0), .05, .016, 9, rs.iron()); rope(tip, tip - V(0, 0, .72))
    with moving('sale', tip, (0, 0, 1), .22, .6):
        c = tip - V(0, 0, .96); rod(c - V(.34, .05, 0), c + V(.34, .05, 0), .05, new, .042, 8)
        for e in (-1, 1): rope(c + V(e * .2, e * .03, .04), tip - V(0, 0, .7), .007)
    # la pece che bolle, tronchi, ancora, cordame, botti
    k = V(X + 1.12, Y - 1.1, 0)
    for i in range(7): rock(k[0] + math.cos(i * .9) * .19, k[1] + math.sin(i * .9) * .19, .06, 0)
    rod(k + V(0, 0, .09), k + V(0, 0, .3), .15, rs.iron(), .19, 14); rod(k + V(0, 0, .285), k + V(0, 0, .306), .172, rs.mat('pece', (22, 18, 15), rough=.35), verts=14)
    for i in range(3): rod(k + V(-.1 + i * .1, -.2, .03), k + V(-.06 + i * .07, .12, .06), .022, rs.wood(0), verts=6)
    logs(X - 1.02, Y - 1.2, 4, .72, 0); barrel(X + .78, Y - 1.22); barrel(X + 1.3, Y - .74); crate(X + 1.26, Y - .1, 0, .19)
    for r in (.13, .1, .07): ring(V(X - .3, Y - 1.24, .03 + (.13 - r) * .5), (0, 0, 1), r, .022, 14, ROPE())
    a = V(X + .3, Y - 1.2, .03); rod(a, a + V(.02, .3, .03), .018, rs.iron()); rod(a + V(-.13, .05, .02), a, .018, rs.iron(), .01); rod(a + V(.13, .05, .02), a, .018, rs.iron(), .01); ring(a + V(.02, .33, .03), (0, 0, 1), .035, .01, 9, rs.iron())
    chips = rs.mat('cut', (196, 158, 104), scale=25)
    for _ in range(60): box(X + rnd(-1.3, .9), Y + rnd(-1.2, .5), .006, .05, .014, .006, chips, (0, 0, rnd(0, 6)), jit=.002)

@real
def m_faro():
    """Faro: torre tonda sugli scogli, ballatoio su mensole, la lanterna col fuoco sotto il tetto a cono, la capanna del guardiano e la catasta."""
    x, y, H = CX + .06, CY + .06, 2.2
    for i in range(26): a = i * math.tau / 26; rock(x + math.cos(a) * rnd(.66, .84), y + math.sin(a) * rnd(.66, .84), rnd(.06, .15), 0)
    drum(x, y, 0, .34, .72, .66, 'conci', 28, .02); drum(x, y, .3, H, .6, .46, 'mura', 28, .012)
    for z, r in ((.33, .655), (1.2, .55), (H - .1, .49)):
        n = round(math.tau * r / .17)
        for i in range(n): a = i * math.tau / n; box(x + math.cos(a) * r, y + math.sin(a) * r, z, .1, .16, .075, rs.stone(i % 3), (0, 0, a), jit=.01)
    # la porta con tre gradini, e le finestrelle a spirale
    door(x, y - .69, .12, .32, .56)
    for i in range(9): a = math.pi * i / 8; box(x - math.cos(a) * .22, y - .68, .64 + math.sin(a) * .12, .09, .09, .09, rs.stone(i % 3), (0, a - math.pi / 2, 0), jit=.008)
    for i in range(3): box(x, y - .78 - i * .1, 0, .42 + i * .06, .13, .13 - i * .042, rs.stone(2), jit=.012)
    for i, (z, a) in enumerate(((.95, -1.2), (1.0, .35), (1.5, -.4), (1.62, -1.75), (1.85, .5))):
        r = .6 - (z - .3) * .075; c = V(x + math.cos(a) * r, y + math.sin(a) * r, z)
        box(c[0], c[1], z, .07, .1, .22, rs.mat('lit', (240, 190, 100), emit=(255, 190, 90)) if i % 2 else DARK(), (0, 0, a), jit=0)
        for e in (-1, 1): box(c[0] - math.sin(a) * .075 * e, c[1] + math.cos(a) * .075 * e, z - .02, .1, .05, .26, rs.stone(2), (0, 0, a), jit=.005)
        box(c[0], c[1], z + .22, .11, .2, .06, rs.stone(0), (0, 0, a), jit=.006); box(c[0], c[1], z - .05, .12, .2, .045, rs.stone(1), (0, 0, a), jit=.006)
    # il ballatoio
    n = 16
    for i in range(n):
        a = i * math.tau / n; u = V(math.cos(a), math.sin(a), 0); o = V(x, y, H)
        beam(o + u * .44 - V(0, 0, .22), o + u * .7 - V(0, 0, .02), .05, rs.wood(0)); beam(o + u * .4, o + u * .74, .05, rs.wood(1))
        beam(o + u * .7, o + u * .7 + V(0, 0, .3), .03, rs.wood(1))
    for r in np.linspace(.34, .74, 7): ring(V(x, y, H + .035), (0, 0, 1), r, .058, 28, rs.wood(int(r * 100) % 3))
    for z in (.17, .3): ring(V(x, y, H + z), (0, 0, 1), .7, .026, 24, rs.wood(2))
    # la lanterna: basamento di conci, colonnine, braciere
    drum(x, y, H, H + .2, .34, .33, 'conci', 20, .008)
    for i in range(8): a = i * math.tau / 8 + .2; beam((x + math.cos(a) * .32, y + math.sin(a) * .32, H + .18), (x + math.cos(a) * .32, y + math.sin(a) * .32, H + .82), .045, rs.wood(0))
    for z in (.2, .8): ring(V(x, y, H + z), (0, 0, 1), .32, .035, 16, rs.iron())
    rod((x, y, H + .2), (x, y, H + .3), .05, rs.iron(), .15, 14)
    coal = rs.mat('brace viva', (255, 110, 30), emit=(255, 96, 24), noise=.6, scale=30)
    for i in range(26): a, r = rnd(0, math.tau), rnd(0, .13); box(x + math.cos(a) * r, y + math.sin(a) * r, H + rnd(.28, .36), .07, .05, .045, coal if i % 3 else DARK(), (rnd(0, 1), rnd(0, 1), rnd(0, 3)), jit=.014)
    # il tetto a cono, di scandole
    for i in range(12):
        a, b = i * math.tau / 12, (i + 1) * math.tau / 12; R, r = .56, .05; z0, z1 = H + .76, H + 1.3
        falda((x + math.cos(a) * R, y + math.sin(a) * R, z0), (x + math.cos(b) * R, y + math.sin(b) * R, z0), (x + math.cos(b) * r, y + math.sin(b) * r, z1), (x + math.cos(a) * r, y + math.sin(a) * r, z1), 'scandole', .0, over=False)
    rod((x, y, H + 1.26), (x, y, H + 1.42), .035, rs.iron(), .02); rod((x, y, H + 1.4), (x, y, H + 1.62), .01, rs.iron(), .003); rs.prim('ico_sphere', rs.iron(), (x, y, H + 1.44), (.045, .045, .045), subdivisions=2, radius=1)
    # la capanna del guardiano, appoggiata alla torre
    x0, x1, y0, y1 = CX - .94, CX - .3, CY - .1, CY + .62
    shell(x0, y0, x1, y1, 0, .56, name='sassi'); falda((x0 - .1, y0 - .1, .5), (x0 - .1, y1 + .1, .5), (x1 + .12, y1 + .1, .98), (x1 + .12, y0 - .1, .98), 'scandole', .015)
    for yy in np.linspace(y0, y1, 5): beam((x0 - .1, yy, .47), (x1 + .1, yy, .93), .04, rs.wood(0))
    door(CX - .62, y0 - .02, .02, .22, .4)
    # fascine per il fuoco, l'olio, le nasse
    logs(CX - .7, CY - .62, 5, .5, 0); logs(CX - .66, CY - .8, 3, .44, 0); barrel(CX + .74, CY - .74); barrel(CX + .86, CY - .52); crate(CX + .82, CY + .84, 0, .2)
    for r in (.12, .09, .06): ring(V(CX + .5, CY - .86, .03 + (.12 - r) * .5), (0, 0, 1), r, .022, 14, ROPE())
    skirt(CX - .9, CY - .9, CX + .92, CY + .9, 40)

@real
def m_ospedale():
    """Spedale dei monaci: la corsia di pietra con la croce, il portico coi letti, l'orto dei semplici, le bende stese."""
    x0, y0, x1, y1 = CX - .86, CY + .06, CX + .84, CY + .84
    shell(x0, y0, x1, y1, 0, .86, rs.keepstone, foot=.03); gable(x0, y0, x1, y1, .86, .62, rs.SLATE, 0, .13, body='conci', beams=False)
    lit = rs.mat('lit', (240, 190, 100), emit=(255, 190, 90)); linen = rs.cloth('lino', (178, 170, 150)); red = rs.cloth('croce', (120, 34, 28))
    # il campanile a vela sul colmo, con la croce
    c = V(x0 + .2, (y0 + y1) / 2, 1.36)
    for e in (-1, 1): box(c[0], c[1] + e * .13, 1.3, .13, .09, .4, rs.stone(1), jit=.008)
    for i in range(7): a = math.pi * i / 6; box(c[0], c[1] - math.cos(a) * .13, 1.68 + math.sin(a) * .1, .13, .08, .08, rs.stone(i % 3), (a - math.pi / 2, 0, 0), jit=.006)
    bronze = rs.mat('bronzo', (128, 96, 50), rough=.4, metal=.9); beam(c + V(0, -.13, .34), c + V(0, .13, .34), .025, rs.wood(0))
    with moving('dondola', c + V(0, 0, .34), (0, 1, 0), .6, .7, 0, .35): rod(c + V(0, 0, .3), c + V(0, 0, .2), .035, bronze, .075, 14)
    box(c[0], c[1], 1.8, .03, .03, .26, rs.iron()); box(c[0], c[1], 1.94, .03, .15, .03, rs.iron())
    # il portico davanti: pilastri, archi di legno, falda; sotto, tre letti
    yp = y0 - .56
    falda((x0 + .06, yp - .1, .56), (x1 - .06, yp - .1, .56), (x1 - .06, y0 + .01, .8), (x0 + .06, y0 + .01, .8), 'scandole', .015)
    for i, x in enumerate(np.linspace(x0 + .12, x1 - .12, 5)):
        box(x, yp, 0, .15, .15, .07, rs.stone(0), jit=.008); rod((x, yp, .07), (x, yp, .42), .05, rs.stone(1), .045, 12); box(x, yp, .42, .13, .13, .05, rs.stone(2), jit=.006)
        beam((x, yp, .47), (x, y0, .72), .045, rs.wood(1))
        if i < 4:
            for e, q in ((1, x), (-1, x + (x1 - x0 - .24) / 4)): beam((q, yp, .38), (q + e * .13, yp, .52), .035, rs.wood(2))
    beam((x0 + .04, yp, .52), (x1 - .04, yp, .52), .07, rs.wood(0))
    for i in range(9): box(x0 + .14 + i * .178, (yp + y0) / 2, 0, .172, .5, .035, rs.stone(i % 3), jit=.008)
    def bed(x, y, man=False):
        for a in (-1, 1):
            for b in (-1, 1): beam((x + a * .09, y + b * .19, .03), (x + a * .09, y + b * .19, .16 if b < 0 else .26), .025, rs.wood(1))
        box(x, y, .12, .2, .4, .03, rs.wood(0), jit=.003); box(x, y, .15, .19, .39, .035, linen, jit=.006); box(x, y + .15, .185, .15, .08, .035, linen, (0, 0, .1), jit=.006)
        box(x, y - .06, .185, .2, .26, .022, rs.cloth('coperta', (92, 62, 44)) if man else red, jit=.008)
        if man: rod((x, y - .14, .2), (x, y + .08, .21), .05, rs.cloth('coperta', (92, 62, 44)), .06, 10); rs.prim('ico_sphere', rs.mat('carne', (176, 128, 98), noise=.2), (x, y + .155, .245), (.042, .05, .042), subdivisions=2, radius=1); rod((x - .03, y + .165, .262), (x + .03, y + .165, .262), .028, linen, verts=8)
    bed(CX - .52, y0 - .26, True); bed(CX - .2, y0 - .26); bed(CX + .5, y0 - .26, True)
    door(CX + .16, y0 - .015, .03, .26, .5)
    for i in range(9): a = math.pi * i / 8; box(CX + .16 - math.cos(a) * .19, y0 - .02, .5 + math.sin(a) * .13, .07, .05, .07, rs.stone(i % 3), (0, a - math.pi / 2, 0), jit=.006)
    for yy in (CY + .28, CY + .6): window('x', x1 + .005, yy, .34, .13, .24, lit=True)
    for xx in (-.6, -.2, .3, .62): box(CX + xx, y1 + .005, .36, .12, .02, .26, lit, jit=0); box(CX + xx, y1 + .02, .32, .18, .05, .04, rs.stone(0), jit=.004)
    # sul timpano la croce rossa su fondo chiaro
    box(x1 + .02, (y0 + y1) / 2, .98, .02, .22, .22, linen, jit=0); box(x1 + .032, (y0 + y1) / 2, 1.0, .012, .05, .18, red, jit=0); box(x1 + .032, (y0 + y1) / 2, 1.065, .012, .18, .05, red, jit=0)
    # l'orto dei semplici, a riquadri
    herb = [rs.mat(f'erba{k}', q, noise=.5, scale=40) for k, q in enumerate(((74, 92, 48), (96, 104, 62), (62, 80, 56)))]; bloom = [rs.mat(f'fiore{k}', q, noise=.2) for k, q in enumerate(((112, 88, 138), (186, 166, 92), (176, 170, 160)))]
    for n, x in enumerate((-.66, -.3, .06)):
        for e in (-1, 1): beam((CX + x - .16, CY - .76 + e * .13, .03), (CX + x + .16, CY - .76 + e * .13, .03), .035, rs.wood(1)); beam((CX + x + e * .16, CY - .9, .03), (CX + x + e * .16, CY - .62, .03), .035, rs.wood(0))
        box(CX + x, CY - .76, 0, .3, .25, .035, rs.mat('terriccio', (62, 46, 32), noise=.6, scale=30), jit=.008)
        for i in range(16):
            u, v, h = CX + x + rnd(-.13, .13), CY - .76 + rnd(-.1, .1), rnd(.05, .13); rod((u, v, .03), (u + rnd(-.02, .02), v + rnd(-.02, .02), .03 + h), .013, herb[(n + i) % 3], .004, 5)
            if i % 3 == 0: rod((u, v, .03 + h), (u, v, .05 + h), .012, bloom[n], .006, 6)
    # le bende al sole
    a, b = V(CX + .34, CY - .88, 0), V(CX + .86, CY - .6, 0)
    for q in (a, b): beam(q, q + V(0, 0, .5), .03, rs.wood(1))
    rope(a + V(0, 0, .47), b + V(0, 0, .47), .006); w = math.atan2(b[1] - a[1], b[0] - a[0])
    for i in range(6): q = a + (b - a) * (.12 + i * .15); h = rnd(.18, .3); box(q[0], q[1], .47 - h, .06, .008, h, linen, (rnd(-.06, .06), 0, w), jit=.006)
    barrel(CX + .88, CY - .28); bucket((CX + .74, CY - .4, 0), .8); skirt(x0, y0, x1, y1, 22)

@crosswise
def m_carretta():
    """Carretta dei feriti: due ruote, la lettiga di tela, le stanghe. Il muso è a destra."""
    for e in (-1, 1): wheel((-.02, e * .17, .15), (0, 1, 0), .13, .022, 8, 14, .026, True); beam((-.34, e * .12, .19), (.5, e * .1, .24), .026, rs.wood(1))
    rod((-.02, -.18, .15), (-.02, .18, .15), .016, rs.iron())
    for x in (-.32, -.02, .24): beam((x, -.13, .2), (x, .13, .2), .024, rs.wood(0))
    linen = rs.cloth('lino', (178, 170, 150)); box(-.05, 0, .21, .56, .22, .022, linen, jit=.008); box(-.27, 0, .23, .1, .16, .04, linen, (0, 0, .06), jit=.008)
    beam((-.34, -.12, .19), (-.34, -.12, .36), .022, rs.wood(2)); beam((-.34, .12, .19), (-.34, .12, .36), .022, rs.wood(2)); beam((-.34, -.13, .35), (-.34, .13, .35), .022, rs.wood(0))
    for e in (-1, 1): beam((.2, e * .1, .23), (.22, e * .1, .0), .02, rs.wood(2))

@real
def m_bazar():
    """La fiera di stagione: il carrozzone del mercante, due banchi con le tende a righe, tappeti, anfore, balle di stoffa, la gabbia dei falchi."""
    cream, red, blue, gold = rs.cloth('cream', (186, 172, 140)), rs.cloth('rosso', (124, 48, 40)), rs.cloth('blu', (52, 72, 104)), rs.cloth('ocra', (150, 108, 46))
    clay = rs.mat('coccio', (132, 82, 56), noise=.3, scale=20); bronze = rs.mat('bronzo', (128, 96, 50), rough=.4, metal=.9)
    # il carrozzone a botte
    for x in (-.62, .06):
        for e in (-1, 1): wheel((x, .5 + e * .27, .19), (0, 1, 0), .17, .028, 8, 14, .034, True)
    box(-.28, .5, .3, 1.02, .44, .045, rs.wood(0), jit=.005)
    for e in (-1, 1):
        for i in range(8): box(-.72 + i * .126, .5 + e * .22, .34, .12, .024, .3, rs.wood(i % 3), jit=.004)
    for e in (-1, 1): [box(-.78 if e < 0 else .22, .32 + i * .09, .34, .024, .085, .36, rs.wood(i % 3), jit=.004) for i in range(5)]
    n = 9; arc = [V(0, .5 - math.cos(math.pi * i / n) * .27, .62 + math.sin(math.pi * i / n) * .27) for i in range(n + 1)]
    for k in range(6):
        for i in range(n): p, q = arc[i], arc[i + 1]; a = math.atan2(q[2] - p[2], q[1] - p[1]); m = (p + q) / 2; box(-.7 + k * .17, m[1], m[2] - .01, .168, np.linalg.norm(q - p) + .008, .016, (red, cream)[k % 2], (a, 0, 0), jit=.003)
    for k in range(3): [beam(V(-.79 + k * .51, 0, 0) + arc[i], V(-.79 + k * .51, 0, 0) + arc[i + 1], .024, rs.wood(1)) for i in range(n)]
    for e in (-1, 1): beam((.22, .5 + e * .1, .3), (.86, .5 + e * .07, .1), .032, rs.wood(1))
    rod((-.82, .3, .62), (-.82, .3, .5), .03, rs.mat('lit', (240, 190, 100), emit=(255, 190, 90)), .026, 8)
    # i banchi
    goods = [rs.mat(f'merce{i}', q, noise=.35, scale=24) for i, q in enumerate(((150, 52, 40), (178, 136, 56), (92, 112, 54), (118, 74, 44)))]
    for x, dye in ((-.42, blue), (.46, gold)):
        w = .66; y = -.38; table(x, y, w, .3, .27)
        for a in (-1, 1): beam((x + a * w / 2, y - .22, 0), (x + a * w / 2, y - .22, .62), .035, rs.wood(1)); beam((x + a * w / 2, y + .2, 0), (x + a * w / 2, y + .2, .8), .035, rs.wood(1))
        for i in range(8):
            u = x - w / 2 - .04 + (i + .5) * (w + .08) / 8
            for k in range(3): f = (k + .5) / 3; box(u, y - .27 + f * .52, .62 + f * .2 - .03 * math.sin(f * math.pi), (w + .08) / 8 - .002, .19, .012, dye if i % 2 else cream, (.36, 0, 0), jit=.003)
            box(u, y - .275, .54, (w + .08) / 8 - .004, .01, .09, dye if i % 2 else cream, (rnd(-.1, .1), 0, 0), jit=.004)
    for i in range(6): x = -.68 + i * .1; rod((x, -.36, .3), (x, -.36, .34), .04, rs.wood(2), .045, 10); rod((x, -.36, .335), (x, -.36, .375), .038, goods[i % 4], .004, 10)      # spezie a cono
    for i in range(5): x = .24 + i * .11; rod((x, -.46, .33), (x, -.27, .33), .032, (red, blue, cream, gold, red)[i], verts=10)                                     # rotoli di stoffa
    # tappeti, anfore, balle, spade in una cesta
    box(.52, .22, 0, .5, .36, .014, red, (0, 0, .2), jit=.004); box(.52, .22, .014, .38, .25, .006, gold, (0, 0, .2), jit=.003); box(.52, .22, .02, .28, .16, .005, blue, (0, 0, .2), jit=.003)
    for x, y in ((.86, -.08), (.94, .1), (.82, .06)): rod((x, y, 0), (x, y, .12), .03, clay, .062, 12); rod((x, y, .12), (x, y, .21), .062, clay, .028, 12); rod((x, y, .21), (x, y, .27), .024, clay, .034, 10)
    for x, y in ((-.92, .02), (-.86, -.16)): sack(x, y)
    rod((-.04, -.2, 0), (-.04, -.2, .2), .07, rs.wood(2), .085, 12)
    for i in range(5): a = i * 1.26; rod((-.04, -.2, .1), (-.04 + math.cos(a) * .07, -.2 + math.sin(a) * .07, .42), .008, rs.iron()); rod((-.04 + math.cos(a) * .07, -.2 + math.sin(a) * .07, .42), (-.04 + math.cos(a) * .085, -.2 + math.sin(a) * .085, .5), .012, bronze)
    crate(.9, -.42); crate(.9, -.42, .15, .12); barrel(-.94, -.44)
    beam((0, .02, 0), (0, .02, 1.25), .04, rs.wood(1))
    for i in range(5): box(.05 + i * .06, .02, 1.02 + i * .012, .062, .008, .2 - i * .036, gold if i % 2 else red, jit=.004)

@real
def m_locanda():
    """Locanda di posta: il casone col passo carraio, la stalla con le rastrelliere, l'abbeveratoio, l'insegna a ferro di cavallo."""
    x0, y0, x1, y1 = CX - .84, CY + .02, CX + .3, CY + .84; iron = rs.iron()
    shell(x0, y0, x1, y1, 0, .6, name='sassi', foot=.03); j = .05; timber(x0 - j, y0 - j, x1 + j, y1 + j, .63, 1.1, posts=6); gable(x0 - j, y0 - j, x1 + j, y1 + j, 1.1, .66, rs.TERRACOTTA, 0, .14)
    for s in np.linspace(x0, x1, 7): box(s, (y0 + y1) / 2, .58, .06, y1 - y0 + .14, .06, rs.wood(1))
    # il passo carraio ad arco, col portone aperto
    a = CX - .52; rod((a, y0 - .012, .3), (a, y0 + .01, .3), .2, DARK(), verts=20); box(a, y0 - .001, 0, .4, .02, .3, DARK(), jit=0)
    for i in range(11): t = math.pi * i / 10; box(a - math.cos(t) * .235, y0 - .02, .3 + math.sin(t) * .235 - .035, .07, .06, .075, rs.stone(i % 3), (0, t - math.pi / 2, 0), jit=.006)
    for e in (-1, 1):
        for i in range(4): box(a + e * .235, y0 - .02, i * .078, .075, .06, .074, rs.stone((i + e) % 3), jit=.006)
        for i in range(3): box(a + e * (.24 + i * .062), y0 - .075, .02, .06, .022, .44, rs.wood(i), jit=.003)
        for z in (.1, .36): box(a + e * .3, y0 - .09, z, .19, .01, .025, iron, jit=0)
    door(CX + .02, y0 - .015, .03, .2, .42); lantern(CX + .17, y0 - .06, .5); lantern(CX - .22, y0 - .06, .5)
    for s in (-.66, -.34, 0, .2): window('y', CX + s, y0 - j - .005, .78, .14, .18, lit=s != -.34)
    for s in (.24, .6): window('x', x1 + j + .005, CY + s, .78, .14, .18, lit=True)
    chimney(CX - .6, CY + .56, 1.1, 1.94, .2); chimney(CX + .1, CY + .6, 1.1, 1.84, .17)
    # l'insegna: un ferro di cavallo dorato che dondola
    gold = rs.mat('gold', (132, 100, 50), rough=.45, metal=.85); p = V(CX - .22, y0 - .34, .96); beam(V(p[0], y0, 1.0), p + V(0, -.1, .04), .035, rs.wood(0)); rod(V(p[0], y0, .78), p + V(0, .06, .02), .012, iron)
    with moving('dondola', p + V(0, 0, .02), (0, 1, 0), .2, 1.8):
        for e in (-1, 1): rod(p + V(0, e * .07, .02), p + V(0, e * .07, -.05), .006, iron)
        box(p[0], p[1], p[2] - .27, .03, .24, .22, rs.wood(1))
        for s in (-1, 1):
            for i in range(9): t = -.5 + i * (math.pi + 1) / 8; q = V(p[0] + s * .024, p[1] + math.cos(t) * .065, p[2] - .16 + math.sin(t) * .07); rs.prim('ico_sphere', gold, tuple(q), (.012, .02, .02), subdivisions=1, radius=1)
    # la stalla: tettoia, poste, rastrelliera col fieno
    hay = rs.mat('fieno', (158, 132, 74), noise=.6, scale=44); sx0, sx1, sy0, sy1 = CX + .4, CX + .92, CY - .16, CY + .8
    for y in np.linspace(sy0, sy1, 4): beam((sx1, y, 0), (sx1, y, .56), .055, rs.wood(1)); beam((sx1, y, .54), (CX + .32, y, .8), .04, rs.wood(0)); beam((sx1, y, .38), (sx1 - .12, y, .59), .03, rs.wood(2))
    beam((sx1, sy0 - .06, .56), (sx1, sy1 + .06, .56), .055, rs.wood(1)); falda((sx1 + .12, sy0 - .12, .53), (sx1 + .12, sy1 + .1, .53), (CX + .3, sy1 + .1, .86), (CX + .3, sy0 - .12, .86), 'scandole', .015)
    for k in range(2):
        y = sy0 + (k + 1) * (sy1 - sy0) / 3
        for z in (.1, .22, .34): beam((sx0, y, z), (sx1 - .02, y, z), .03, rs.wood((k + int(z * 10)) % 3))
    for k in range(3):
        y = sy0 + (k + .5) * (sy1 - sy0) / 3
        for i in range(5): beam((sx0 - .02, y - .1 + i * .05, .2), (sx0 + .1, y - .1 + i * .05, .42), .014, rs.wood(2))
        for i in range(26): u = V(sx0 + rnd(0, .09), y + rnd(-.12, .12), rnd(.24, .42)); rod(u, u + V(rnd(-.03, .06), rnd(-.05, .05), rnd(-.05, .05)), .006, hay, .003, 4)
        for i in range(18): u = V(sx0 + rnd(.06, .5), y + rnd(-.13, .13), .008); rod(u, u + V(rnd(-.07, .07), rnd(-.07, .07), .004), .006, hay, .004, 4)
    # l'abbeveratoio di pietra e il palo coi cavalli da cambiare: selle e finimenti
    tx, ty = CX + .02, CY - .52
    for e in (-1, 1): box(tx, ty + e * .1, 0, .5, .05, .19, rs.stone(e % 3), jit=.008); box(tx + e * .235, ty, 0, .05, .17, .19, rs.stone(2), jit=.008)
    box(tx, ty, .13, .42, .16, .012, rs.mat('acqua', (54, 78, 84), rough=.12, noise=.1), jit=0); rod((tx - .3, ty + .02, 0), (tx - .3, ty + .02, .42), .032, rs.wood(1)); rod((tx - .3, ty + .02, .38), (tx - .18, ty + .01, .34), .016, iron)
    rx = CX - .6
    for e in (-1, 1): beam((rx + e * .24, CY - .62, 0), (rx + e * .24, CY - .62, .34), .045, rs.wood(1))
    beam((rx - .3, CY - .62, .32), (rx + .3, CY - .62, .32), .045, rs.wood(0)); hide = rs.mat('cuoio', (92, 58, 36), noise=.4, scale=26)
    for x in (rx - .1, rx + .12):
        for i in range(7): t = math.pi * (i + .5) / 7; box(x, CY - .62 + math.cos(t) * .085, .3 + math.sin(t) * .075, .15, .045, .02, hide, (t - math.pi / 2, 0, 0), jit=.004)
        rod((x, CY - .7, .3), (x, CY - .705, .12), .006, iron); ring(V(x, CY - .705, .1), (0, 1, 0), .025, .01, 8, iron)
    wheel((CX + .345, CY + .02, .2), (1, .35, 0), .17, .028, 8, 14, .03, True); barrel(CX - .92, CY - .12); sack(CX - .88, CY - .34); bucket((tx + .34, ty + .02, 0), .85); crate(CX + .74, CY - .42, 0, .2); logs(CX - .1, CY - .84, 4, .36, 0)
    skirt(x0, y0, x1, y1, 24)

@real
def m_casello():
    """Casello: la torretta del gabelliere, la sbarra col contrappeso sulla strada, il banco coi sacchetti, il pietrone della tariffa."""
    iron, gold = rs.iron(), rs.mat('gold', (132, 100, 50), rough=.45, metal=.85); x0, y0, x1, y1 = CX - .84, CY + .1, CX - .02, CY + .86; j = .06
    shell(x0, y0, x1, y1, 0, .78, name='sassi', foot=.04); quoins(x0, y0, x1, y1, 0, .78); timber(x0 - j, y0 - j, x1 + j, y1 + j, .81, 1.24, posts=4); hiproof(x0 - j, y0 - j, x1 + j, y1 + j, 1.24, .58, rs.TERRACOTTA)
    for s in np.linspace(x0 + .04, x1 - .04, 6): box(s, (y0 + y1) / 2, .765, .055, y1 - y0 + .17, .055, rs.wood(1))
    door(CX - .56, y0 - .015, .03, .22, .46); lantern(CX - .74, y0 - .06, .56); lantern(x1 + .06, CY + .3, .56)
    window('y', CX - .22, y0 - .012, .3, .2, .24, lit=True); window('x', x1 + .012, CY + .58, .34, .15, .2, lit=True)
    for s in (-.64, -.42, -.2): window('y', CX + s, y0 - j - .005, .93, .13, .17, lit=s == -.42)
    for s in (.34, .64): window('x', x1 + j + .005, CY + s, .93, .13, .17, lit=True)
    # lo sportello: davanzale, tettuccio, la bilancia e le monete
    box(CX - .22, y0 - .09, .285, .3, .16, .025, rs.wood(1)); falda((CX - .41, y0 - .2, .57), (CX - .03, y0 - .2, .57), (CX - .03, y0 + .01, .69), (CX - .41, y0 + .01, .69), 'scandole', .012)
    for e in (-1, 1): beam((CX - .22 + e * .15, y0, .16), (CX - .22 + e * .15, y0 - .14, .285), .025, rs.wood(0))
    rod((CX - .28, y0 - .1, .31), (CX - .28, y0 - .1, .4), .005, iron); rod((CX - .33, y0 - .1, .395), (CX - .23, y0 - .1, .395), .004, iron)
    for e in (-1, 1): rod((CX - .28 + e * .05, y0 - .1, .35), (CX - .28 + e * .05, y0 - .1, .356), .02, gold, verts=12)
    for i in range(9): u = V(CX - .15 + rnd(-.045, .045), y0 - .1 + rnd(-.035, .035), .311 + .004 * (i % 3)); rod(u, u + V(0, 0, .004), .0095, gold, verts=10)
    # la strada battuta, coi solchi dei carri e i cigli di pietra
    dirt = rs.mat('dirt', (96, 78, 58), rough=1)
    for e in (-1, 1):
        for i in range(16): rod((CX + .5 + e * .15 + rnd(-.015, .015), CY - .95 + i * .12, -.012), (CX + .5 + e * .15 + rnd(-.015, .015), CY - .81 + i * .12, -.012), .02, dirt, verts=8)
    for e in (-1, 1):
        for i in range(9): rock(CX + .5 + e * .37 + rnd(-.02, .02), CY - .88 + i * .22 + rnd(-.04, .04), rnd(.035, .062))
    # la sbarra: due piedritti, il palo a strisce che si alza, il contrappeso di pietra
    p = V(CX + .1, CY - .3, .4)
    for e in (-1, 1): beam((p[0], p[1] + e * .06, 0), (p[0], p[1] + e * .06, .52), .06, rs.wood(0)); beam((p[0], p[1] + e * .06, .03), (p[0] - .16, p[1] + e * .06, .0), .04, rs.wood(1))
    rod(p - V(0, .1, 0), p + V(0, .1, 0), .016, iron); beam((CX + .92, CY - .3, 0), (CX + .92, CY - .3, .36), .06, rs.wood(0))
    for e in (-1, 1): beam((CX + .92, CY - .3 + e * .035, .34), (CX + .92, CY - .3 + e * .045, .46), .022, rs.wood(1))
    red, white = rs.mat('cloth pedaggio', (104, 42, 32), rough=.9), rs.mat('cloth calce', (148, 138, 116), rough=.9)
    with moving('batte', p, (0, -1, 0), 1.0, .75, pause=.45):
        beam(p - V(.24, 0, 0), p + V(.1, 0, 0), .06, rs.wood(1))
        for i in range(8): beam(p + V(.08 + i * .094, 0, 0), p + V(.176 + i * .094, 0, 0), .046 - i * .0018, red if i % 2 else white)
        for k in range(3): box(p[0] - .25 + rnd(-.01, .01), p[1], -.09 + p[2] + k * .052, .13, .13, .05, rs.stone(k), (0, 0, rnd(-.2, .2)))
        ring(V(p[0] - .25, p[1], p[2]), (1, 0, 0), .07, .012, 10, iron); rod(p + V(.72, 0, -.02), p + V(.72, 0, -.15), .004, ROPE())
    # la pietra con la tariffa, il forziere, un barile, lo stendardo
    box(CX - .66, CY - .5, 0, .24, .09, .42, rs.stone(1), (.04, 0, .1), jit=.012); rod((CX - .66, CY - .47, .41), (CX - .66, CY - .53, .41), .118, rs.stone(1), verts=16)
    for i in range(5): box(CX - .66 + .004 * i, CY - .55 - .001 * i, .36 - i * .055, .15 - (i % 2) * .04, .006, .014, rs.dark(), (.04, 0, .1), jit=0)
    crate(CX - .3, CY - .48, 0, .2); box(CX - .3, CY - .48, .2, .22, .2, .03, rs.wood(0)); rod((CX - .4, CY - .48, .235), (CX - .2, CY - .48, .235), .07, rs.wood(1), verts=14)
    for e in (-1, 1): ring(V(CX - .3 + e * .07, CY - .48, .2), (1, 0, 0), .115, .014, 14, iron)
    barrel(CX - .9, CY - .1); sack(CX - .86, CY - .32); sack(CX - .1, CY - .62)
    skirt(x0, y0, x1, y1, 22)

@real
def m_canile():
    """Canile: tre cucce di tronchi sotto un tetto di scandole, il recinto di pali, la paglia, le ciotole, le ossa e le catene."""
    iron = rs.iron(); x0, x1, y0, y1 = CX - .86, CX + .42, CY + .26, CY + .84; hay = rs.mat('fieno', (158, 132, 74), noise=.6, scale=44); bone = rs.mat('osso', (206, 194, 166), rough=.6, noise=.3)
    shell(x0, y0, x1, y1, 0, .16, name='sassi', foot=.03); n = 3; w = (x1 - x0) / n
    for i in range(6): beam((x0 - .03, y1, .19 + i * .062), (x1 + .03, y1, .19 + i * .062), .066, rs.wood(i % 3)); beam((x0, y0 - .03, .19 + i * .062), (x0, y1 + .03, .19 + i * .062), .066, rs.wood((i + 1) % 3)); beam((x1, y0 - .03, .19 + i * .062), (x1, y1 + .03, .19 + i * .062), .066, rs.wood((i + 2) % 3))
    for k in range(n + 1): beam((x0 + k * w, y0, 0), (x0 + k * w, y0, .56), .07, rs.wood(1)); beam((x0 + k * w, y0 + .04, .3), (x0 + k * w, y1, .3), .03, rs.wood(0))
    for k in range(n):
        c = x0 + (k + .5) * w; box(c, y0 + .02, 0, .22, .1, .3, DARK(), jit=0)
        for e in (-1, 1):
            for i in range(3): box(c + e * (.138 + i * .034), y0 - .02, 0, .032, .024, .5, rs.wood((k + i) % 3), jit=.003)
        for i in range(7): t = math.pi * i / 6; box(c - math.cos(t) * .12, y0 - .032, .285 + math.sin(t) * .055, .05, .022, .032, rs.wood(1), (0, t - math.pi / 2, 0), jit=.002)
        box(c, y0 - .02, .37, w - .06, .024, .14, rs.wood(k), jit=.003); box(c, y0 - .036, .41, .13, .008, .055, rs.wood(2), jit=0)
        for i in range(40): u = V(c + rnd(-.13, .13), y0 - rnd(-.05, .16), .008 + rnd(0, .02)); rod(u, u + V(rnd(-.06, .06), rnd(-.06, .05), rnd(-.004, .02)), .0055, hay, .003, 4)
        rod((c + .19, y0 - .045, .26), (c + .19, y0 - .06, .26), .02, iron, verts=10); q = [V(c + .19, y0 - .06, .25), V(c + .2, y0 - .08, .1), V(c + .17, y0 - .16, .012), V(c + .06, y0 - .24, .012)]
        for a, b in zip(q, q[1:]):
            m = max(2, int(np.linalg.norm(b - a) / .02))
            for i in range(m): u = a + (b - a) * (i + .5) / m; ring(u, (0, 1, 0) if i % 2 else (1, 0, 0), .009, .0045, 6, iron)
    falda((x0 - .1, y0 - .16, .54), (x1 + .1, y0 - .16, .54), (x1 + .1, y1 + .08, .84), (x0 - .1, y1 + .08, .84), 'scandole', .018)
    beam((x0 - .1, y0 - .13, .53), (x1 + .1, y0 - .13, .53), .05, rs.wood(1))
    for k in range(n + 1): beam((x0 + k * w, y0 - .13, .49), (x0 + k * w, y1 + .04, .765), .04, rs.wood(0))
    # il recinto: pali storti legati, col cancelletto aperto
    def fence(a, b, m):
        a, b = V(*a, 0), V(*b, 0)
        for i in range(m + 1): u = a + (b - a) * i / m; top = rnd(.36, .43); beam(u, u + V(rnd(-.02, .02), rnd(-.02, .02), top), .04, rs.wood(i % 3))
        for z in (.13, .28): beam(a + V(0, 0, z), b + V(0, 0, z + rnd(-.02, .02)), .028, rs.wood(1))
        for i in range(m * 3): u = a + (b - a) * (i + .5) / (m * 3); rod(u + V(rnd(-.01, .01), rnd(-.01, .01), .02), u + V(rnd(-.015, .015), rnd(-.015, .015), rnd(.29, .36)), .011, rs.wood(i % 3), .007, 5)
    fence((CX - .9, CY + .22), (CX - .9, CY - .84), 5); fence((CX - .9, CY - .84), (CX + .2, CY - .84), 5); fence((CX + .6, CY - .84), (CX + .88, CY - .84), 2); fence((CX + .88, CY - .84), (CX + .88, CY + .74), 7); fence((CX + .5, CY + .74), (CX + .88, CY + .74), 2)
    fence((CX + .24, CY - .84), (CX + .4, CY - .52), 2)
    # le ciotole di legno, l'acqua, le ossa, il ceppo con la mannaia
    for cx, cy, m in ((CX - .5, CY - .22, rs.mat('carne', (112, 40, 32), rough=.5, noise=.5, scale=30)), (CX - .02, CY - .3, rs.mat('acqua', (54, 78, 84), rough=.12, noise=.1))):
        rod((cx, cy, 0), (cx, cy, .055), .07, rs.wood(1), .095, 14); rod((cx, cy, .05), (cx, cy, .058), .08, m, verts=14); ring(V(cx, cy, .052), (0, 0, 1), .09, .016, 14, rs.wood(0))
    for i in range(7):
        a = rnd(0, 6.28); u = V(CX + rnd(-.7, .6), CY + rnd(-.7, .1), .012); d = V(math.cos(a), math.sin(a), 0) * .045; rod(u - d, u + d, .0065, bone)
        for e in (-1, 1): rs.prim('ico_sphere', bone, tuple(u + d * e), (.011, .011, .01), subdivisions=1, radius=1)
    rod((CX + .62, CY + .4, 0), (CX + .62, CY + .4, .2), .105, rs.wood(1), .1, 14); box(CX + .6, CY + .38, .2, .13, .006, .07, rs.steel(), (0, .2, .5), jit=0); rod((CX + .66, CY + .41, .26), (CX + .76, CY + .47, .3), .011, rs.wood(2))
    beam((CX + .7, CY - .1, 0), (CX + .7, CY - .1, .62), .06, rs.wood(0)); beam((CX + .7, CY - .1, .58), (CX + .5, CY - .1, .6), .035, rs.wood(1))
    for i in range(3): ring(V(CX + .52 + i * .06, CY - .1, .5), (0, 1, 0), .032, .01, 12, rs.mat('cuoio', (92, 58, 36), noise=.4, scale=26)); rod((CX + .52 + i * .06, CY - .1, .59), (CX + .52 + i * .06, CY - .1, .53), .004, ROPE())
    for i in range(90): u = V(CX + rnd(-.8, .8), CY + rnd(-.76, .2), .006); rod(u, u + V(rnd(-.06, .06), rnd(-.06, .06), .003), .005, hay, .003, 4)
    skirt(x0, y0, x1, y1, 16)

@real
def m_cacciatore():
    """Capanna dei cacciatori: tronchi e muschio, il palco di corna sulla porta, le pelli tese ai telai, la selvaggina appesa, gli archi alla rastrelliera, la carne sul fumo."""
    x0, y0, x1, y1 = CX - .84, CY - .02, CX + .2, CY + .78; bone = rs.mat('corno', (150, 122, 86), rough=.6, noise=.4, scale=30); hides = [rs.mat(f'pelle{i}', c, rough=.85, noise=.5, scale=22) for i, c in enumerate(((132, 92, 58), (96, 70, 50), (158, 124, 86)))]; moss = rs.mat('muschio', (74, 92, 38), rough=.95, noise=.6, scale=40)
    for k in range(6):
        z = .05 + k * .092
        for y in (y0, y1): rod((x0 - .1, y, z), (x1 + .1, y, z), .051, rs.wood((k + (y > y0)) % 3))
        for x in (x0, x1): rod((x, y0 - .1, z + .046), (x, y1 + .1, z + .046), .051, rs.wood((k + 1) % 3))
    box((x0 + x1) / 2, (y0 + y1) / 2, 0, x1 - x0 + .02, y1 - y0 + .02, .6, rs.wood(0), jit=0, tint=.42)
    door(CX - .3, y0 - .05, .02, .26, .48); window('x', x1 + .05, CY + .36, .26, .13, .15, lit=True)
    gable(x0 - .02, y0 - .02, x1 + .02, y1 + .02, .655, .56, 'scandole', 0, .2, body='assi'); chimney(CX - .6, CY + .5, .5, 1.36, .16)
    for _ in range(60):
        t = rnd(0, .8); u = rnd(x0 - .12, x1 + .12); e = random.choice((-1, 1)); w = (y1 - y0) / 2 + .02; rs.prim('ico_sphere', moss, (u, (y0 + y1) / 2 + e * (1 - t) * w, .672 + t * .56), (rnd(.02, .06), rnd(.02, .045), .009), (-e * math.atan2(.56, w), 0, 0), subdivisions=1, radius=1)
    # il palco di corna sopra la porta, e un altro sul colmo
    for cx, cy, cz, s in ((CX - .3, y0 - .09, .64, .62), (x1 + .22, (y0 + y1) / 2, 1.2, .8)):
        for e in (-1, 1):
            o = V(cx, cy, cz); q = [o, o + V(e * .06, -.02, .06) * s, o + V(e * .15, -.03, .15) * s, o + V(e * .17, -.02, .26) * s, o + V(e * .14, 0, .34) * s]
            for i, (a, b) in enumerate(zip(q, q[1:])): rod(a, b, .013 - i * .002, bone, .011 - i * .002)
            for i, d in ((1, (.03, -.07, .05)), (2, (.05, -.06, .07)), (3, (.06, -.03, .05))): rod(q[i], q[i] + V(d[0] * e, d[1], d[2]) * s, .008, bone, .002)
    # le pelli tese sui telai, legate coi lacci
    for cx, cy, w, h, m, a in ((CX + .56, CY + .66, .4, .5, 0, .18), (CX + .78, CY + .22, .34, .44, 2, 1.25)):
        d = V(math.cos(a), math.sin(a), 0); n = V(-d[1], d[0], 0); c = V(cx, cy, 0)
        for e in (-1, 1): beam(c + d * w / 2 * e, c + d * w / 2 * e + V(0, 0, h + .16) - n * .06, .034, rs.wood(1))
        for z in (.12, h + .1): beam(c - d * (w / 2 + .05) + V(0, 0, z) - n * .06 * z / h, c + d * (w / 2 + .05) + V(0, 0, z) - n * .06 * z / h, .028, rs.wood(0))
        k = 14; edge = []
        for i in range(k): t = i * math.tau / k; r = 1 + .16 * math.cos(4 * t) - .07 * math.cos(2 * t); z = .11 + h / 2 + math.sin(t) * h * .37 * r; edge.append(c + d * math.cos(t) * w * .36 * r + V(0, 0, z) - n * (.06 * z / h + .004))
        mid = sum(edge) / k; info = ed.info(hides[m])
        for i in range(k):
            tri_ = np.array([mid, edge[i], edge[(i + 1) % k]])
            for f in (1, -1): P = tri_[::f]; N = np.tile(n * -f, (3, 1)); ed.push(P + N * .003, N, ed.flat_uv(P, N, 4), info['sheet'] | int(info['contrast'] * 60) << 8, np.array(info['tint']) * (.86 + .2 * math.sin(i * 2.3)))
            u = edge[i] - mid; rod(edge[i], mid + u * 1.28, .0035, ROPE())
    # la trave della selvaggina: una lepre, due fagiani, un cosciotto
    for x in (CX + .3, CX + .9): beam((x, CY - .22, 0), (x, CY - .22, .74), .05, rs.wood(1)); beam((x, CY - .22, .5), (x + (.13 if x < CX + .5 else -.13), CY - .22, .72), .028, rs.wood(0))
    beam((CX + .24, CY - .22, .75), (CX + .96, CY - .22, .75), .045, rs.wood(0)); hare = rs.mat('lepre', (140, 112, 78), rough=.9, noise=.5, scale=40); meat = rs.mat('carne', (128, 46, 36), rough=.4, noise=.5, scale=30); plume = [rs.mat('fagiano', (120, 58, 30), rough=.7, noise=.6, scale=50), rs.mat('fagianocapo', (28, 66, 52), rough=.5, noise=.4)]
    q = V(CX + .42, CY - .22, .73); rope(q, q - V(0, 0, .08)); rs.prim('ico_sphere', hare, tuple(q - V(0, 0, .2)), (.036, .034, .1), subdivisions=2, radius=1); rs.prim('ico_sphere', hare, tuple(q - V(0, 0, .32)), (.028, .026, .036), subdivisions=2, radius=1)
    for e in (-1, 1): rod(q - V(-e * .012, 0, .09), q - V(-e * .02, 0, .15), .011, hare); rod(q - V(-e * .01, 0, .34), q - V(-e * .022, 0, .42), .01, hare, .004)
    for i in (0, 1): q = V(CX + .56 + i * .11, CY - .22, .73); rope(q, q - V(0, 0, .07)); rs.prim('ico_sphere', plume[0], tuple(q - V(0, 0, .15)), (.034, .036, .07), subdivisions=2, radius=1); rs.prim('ico_sphere', plume[1], tuple(q - V(0, 0, .245)), (.016, .016, .03), subdivisions=1, radius=1); rod(q - V(0, 0, .09), q - V(.0, -.05, -.07), .008, plume[0], .002)
    q = V(CX + .81, CY - .22, .73); rope(q, q - V(0, 0, .08)); rs.prim('ico_sphere', meat, tuple(q - V(0, 0, .19)), (.045, .04, .095), subdivisions=2, radius=1); rod(q - V(0, 0, .27), q - V(0, 0, .33), .012, rs.mat('osso', (206, 194, 166), rough=.6, noise=.3))
    # la rastrelliera degli archi e la faretra
    for x in (CX - .84, CX - .5): beam((x, CY - .36, 0), (x, CY - .3, .5), .034, rs.wood(1))
    for z in (.18, .46): beam((CX - .9, CY - .345 + z * .07, z), (CX - .44, CY - .345 + z * .07, z), .028, rs.wood(0))
    for i in range(3):
        x = CX - .78 + i * .11; p = [V(x + .055 * math.sin(math.pi * t / 8), CY - .37 + t * .008, .03 + t * .083) for t in range(9)]
        for a, b in zip(p, p[1:]): rod(a, b, .0085, rs.wood(2))
        rod(p[0], p[-1], .0022, ROPE())
    rod((CX - .5, CY - .4, .02), (CX - .47, CY - .35, .26), .036, hides[1], .042, 10)
    for i in range(6): a = i * 1.05; o = V(CX - .472 + math.cos(a) * .02, CY - .354 + math.sin(a) * .02, .24); rod(o, o + V(.006, .006, .1), .0035, rs.wood(2)); rod(o + V(.004, .004, .06), o + V(.007, .007, .105), .009, rs.mat('impenna', (206, 196, 176), noise=.2), .006)
    # il fuoco che affumica, coi sassi attorno e le strisce di carne
    fx, fy = CX + .02, CY - .62
    for i in range(11): a = i * math.tau / 11; rock(fx + math.cos(a) * .13, fy + math.sin(a) * .13, rnd(.028, .042))
    for i in range(6): a = i * 1.05; rod((fx + math.cos(a) * .1, fy + math.sin(a) * .1, .012), (fx, fy, .06), .015, rs.mat('wood carbone', (34, 29, 26), rough=.95, noise=.5, scale=26))
    rs.prim('ico_sphere', rs.mat('brace', (255, 110, 30), emit=(255, 100, 24)), (fx, fy, .02), (.05, .05, .018), subdivisions=1, radius=1)
    for e in (-1, 1):
        for s in (-1, 1): beam((fx + e * .25, fy + s * .1, 0), (fx + e * .25, fy - s * .02, .46), .024, rs.wood(1))
    beam((fx - .3, fy, .43), (fx + .3, fy, .43), .022, rs.wood(0))
    for i in range(9): x = fx - .2 + i * .05; box(x, fy, .43 - rnd(.1, .16), .024, .007, .13, meat, (0, 0, rnd(-.4, .4)), jit=.004)
    logs(CX - .64, CY - .72, 4, .44); rod((CX + .56, CY - .62, 0), (CX + .56, CY - .62, .16), .1, rs.wood(2), verts=12); beam((CX + .56, CY - .62, .17), (CX + .7, CY - .7, .34), .02, rs.wood(1)); box(CX + .56, CY - .62, .13, .03, .1, .07, rs.steel(), (0, .5, -.4))
    skirt(x0, y0, x1, y1, 18)

@real
def m_cane(pose='passo'):
    import cane
    cane.rs = rs; cane.dog(pose)

@real
def m_covo():
    """Covo di briganti: la grotta fra i massi, tende di stracci, il fuoco col paiolo, il bottino, la palizzata storta."""
    coal = rs.mat('wood carbone', (34, 29, 26), rough=.95, noise=.5, scale=26); rag = [rs.cloth(f'cencio{i}', q) for i, q in enumerate(((104, 88, 66), (88, 72, 58), (116, 100, 78)))]; bone = rs.mat('osso', (186, 176, 150), noise=.3, scale=20)
    # i massi, a mezzaluna dietro, con la bocca scura
    for i in range(26):
        t = -.25 + i * (math.pi + .5) / 25; r = rnd(.72, .98); h = .24 + .3 * math.sin(max(0, min(math.pi, t))) + rnd(-.06, .08); rock(CX + math.cos(t) * r, CY + math.sin(t) * r * .92, h * .8, h * .3)
    for i in range(12): t = .5 + i * .2; rock(CX + math.cos(t) * .8, CY + .06 + math.sin(t) * .76, rnd(.16, .26), rnd(.42, .62))
    rs.prim('ico_sphere', DARK(), (CX - .06, CY + .27, .14), (.22, .16, .3), subdivisions=3, radius=1)
    for e in (-1, 1): beam((CX - .06 + e * .25, CY + .28, 0), (CX - .06 + e * .2, CY + .3, .5), .05, rs.wood(1))
    beam((CX - .36, CY + .28, .48), (CX + .24, CY + .28, .5), .055, rs.wood(0))
    rs.prim('ico_sphere', bone, (CX - .06, CY + .24, .56), (.05, .055, .055), subdivisions=2, radius=1)
    for e in (-1, 1): rs.prim('ico_sphere', DARK(), (CX - .06 + e * .02, CY + .19, .565), (.013, .013, .015), subdivisions=1, radius=1); rod((CX - .06 + e * .03, CY + .25, .59), (CX - .06 + e * .13, CY + .24, .7), .016, bone, .004, 6)
    # due tende di stracci
    for (tx, ty), w, m in (((-.64, -.14), .4, 0), ((.66, .06), .36, 1)):
        x, y = CX + tx, CY + ty; H = .4
        for e in (-1, 1): beam((x - .17, y + e * .03 - e * w / 2, 0), (x + .02 - .17, y + e * .03, H + .06), .025, rs.wood(1)); beam((x + .22, y + e * .03 - e * w / 2, 0), (x + .22, y + e * .03, H + .06), .025, rs.wood(1))
        rod((x - .22, y, H), (x + .28, y, H), .018, rs.wood(0))
        for e in (-1, 1):
            for i in range(5):
                for k in range(3): f = (k + .5) / 3; box(x - .19 + i * .105, y + e * w / 2 * (1 - f), H * f - .1, .112, .012, .215, rag[(i + k + m) % 3], (e * .4, 0, rnd(-.03, .03)), jit=.008)
    # il fuoco e il paiolo
    fx, fy = CX + .02, CY - .2
    for i in range(9): a = i * .7; box(fx + math.cos(a) * .15, fy + math.sin(a) * .14, 0, .07, .06, .05, rs.stone(i % 3), (0, 0, a), jit=.01)
    for i in range(9): box(fx + rnd(-.08, .08), fy + rnd(-.07, .07), .01, .09, .026, .03, rs.mat('brace', (255, 120, 30), emit=(255, 110, 20)) if i % 2 else coal, (0, 0, rnd(0, 3)), jit=.008)
    for i in range(3): a = i * 2.1 + .4; beam((fx + math.cos(a) * .2, fy + math.sin(a) * .2, 0), (fx - math.cos(a) * .02, fy - math.sin(a) * .02, .46), .022, rs.wood(1))
    with moving('dondola', (fx, fy, .44), (0, 1, 0), .09, 1.3): rod((fx, fy, .44), (fx, fy, .26), .006, rs.iron()); rod((fx, fy, .14), (fx, fy, .25), .06, rs.iron(), .08, 12)
    # il bottino: casse aperte, sacchi, botti, una ruota di carro
    gold = rs.mat('gold', (170, 128, 56), rough=.4, metal=.85)
    crate(CX + .42, CY - .5, 0, .24); crate(CX + .66, CY - .4, 0, .2); box(CX + .42, CY - .5, .235, .2, .2, .012, DARK(), jit=0)
    for i in range(22): rs.prim('ico_sphere', gold, (CX + .42 + rnd(-.08, .08), CY - .5 + rnd(-.08, .08), .25 + rnd(0, .02)), (.018, .018, .007), subdivisions=1, radius=1)
    for x, y in ((.24, -.62), (.6, -.64), (.8, -.56)): sack(CX + x, CY + y)
    barrel(CX + .84, CY - .24); wheel((CX - .84, CY - .2, .19), (1, .5, .2), .17, .028, 8, 14, .03, True)
    # pali appuntiti e lo straccio nero
    for i in range(9):
        t = math.pi * 1.08 + i * .17; x, y = CX + math.cos(t) * .92, CY + math.sin(t) * .84
        if i != 4: h = rnd(.34, .52); lx, ly = rnd(-.05, .05), rnd(-.05, .05); rod((x, y, 0), (x + lx, y + ly, h), .032, BARK(i % 2), .028, 8); rod((x + lx, y + ly, h), (x + lx * 1.2, y + ly * 1.2, h + .09), .028, PALE(), .003, 8)
    p = V(CX - .3, CY - .78, 0); beam(p, p + V(0, 0, 1.12), .035, rs.wood(1))
    for i in range(6): box(p[0] + .035 + i * .055, p[1], .84 + abs(i - 2) * .008, .057, .008, .24 - i * .02, rs.cloth('nero', (36, 32, 32)), (rnd(-.1, .1), 0, 0), jit=.012)
    for i in range(7): q = (CX + rnd(-.3, .3), CY + rnd(-.5, .1)); rod((*q, .012), (q[0] + rnd(-.09, .09), q[1] + rnd(-.09, .09), .014), .009, bone, .009, 6)

@real
def m_gara(ringed=False):
    """La gara della fiera: due bersagli di paglia in fondo al prato, oppure il cerchio dei lottatori; bandierine, tavola e premio."""
    straw = rs.mat('paglia', (164, 136, 80), noise=.6, scale=50); face = [rs.cloth('bianco', (186, 178, 158)), rs.cloth('rosso', (132, 44, 36)), rs.cloth('blu', (52, 72, 104)), rs.cloth('ocra', (170, 124, 48))]; gold = rs.mat('gold', (176, 134, 60), rough=.35, metal=.9)
    if not ringed:
        # i bersagli, in fondo a sinistra, rivolti a destra
        for y in (-.36, .36):
            c = V(-1.72, y, .42); d = V(.96, 0, .26)
            for e in (-1, 1): beam((-1.66, y + e * .2, 0), (-1.72, y + e * .06, .84), .04, rs.wood(1))
            beam((-2.02, y, 0), (-1.7, y, .8), .04, rs.wood(0)); beam((-1.66, y - .22, .16), (-1.66, y + .22, .16), .035, rs.wood(2))
            rod(c - d * .05, c + d * .03, .3, straw, verts=24)
            for r in (.27, .2, .13): ring(c + d * .034, d, r, .02, 20, ROPE())
            for i, r in enumerate((.25, .185, .12, .055)): rod(c + d * (.034 + i * .006), c + d * (.041 + i * .006), r, face[(0, 2, 1, 3)[i]], verts=22)
            for _ in range(4):
                q = c + V(0, rnd(-.15, .15), rnd(-.14, .14)); rod(q + d * .05, q + d * .34, .008, rs.wood(2)); [box(*(q + d * .31), .06, .004, .035, face[0], (a, -.26, 0), jit=0) for a in (0, 1.57)]
    else:
        # il cerchio dei lottatori: corda, paletti, sabbia
        sand = rs.mat('sabbia', (156, 132, 92), noise=.5, scale=40); R = .98; ox = 0
        rod((ox, 0, 0), (ox, 0, .018), R - .04, sand, R - .07, 40)
        pts = [V(ox + math.cos(i * math.tau / 12) * R, math.sin(i * math.tau / 12) * R, 0) for i in range(12)]
        for i, q in enumerate(pts):
            beam(q, q + V(0, 0, .42), .045, rs.wood(i % 3)); rod(q + V(0, 0, .42), q + V(0, 0, .45), .034, face[1 + i % 3], .02, 8)
            if i != 8:                                      # da qui si entra
                n = pts[(i + 1) % 12]
                for z in (.2, .36): m = (q + n) / 2 + V(0, 0, z - .03); rope(q + V(0, 0, z), m, .009); rope(m, n + V(0, 0, z), .009)
    # pennoni con le bandierine tese fra loro
    A, B = (V(-1.35, 1.12, 0), V(1.35, 1.12, 0)) if ringed else (V(-2.1, 1.02, 0), V(2.1, 1.02, 0))
    for q in (A, B): beam(q, q + V(0, 0, 1.3), .045, rs.wood(1)); rs.prim('ico_sphere', gold, tuple(q + V(0, 0, 1.34)), (.04, .04, .04), subdivisions=2, radius=1)
    for i in range(15):
        f, g = i / 15, (i + 1) / 15; at = lambda t: A + (B - A) * t + V(0, 0, 1.24 - .7 * t * (1 - t)); rope(at(f), at(g), .006); q = at((f + g) / 2)
        for k in range(3): box(q[0], q[1], q[2] - .055 * (k + 1), .13 - k * .042, .006, .056, face[1 + i % 3], (rnd(-.12, .12), 0, 0), jit=.003)
    # il premio sul ceppo: coppa d'oro e corona d'alloro
    x, y = (-1.12, .86) if ringed else (.2, .8); rod((x, y, 0), (x, y, .34), .13, BARK(0), .12, 14); rod((x, y, .34), (x, y, .346), .118, PALE(), verts=14); rod((x, y, .346), (x, y, .37), .05, gold, .02, 12); rod((x, y, .37), (x, y, .42), .013, gold, .02, 8); rod((x, y, .42), (x, y, .52), .025, gold, .06, 14)
    leaf = rs.mat('alloro', (66, 84, 44), noise=.4)
    for i in range(16): a = i * math.tau / 16; rs.prim('ico_sphere', leaf, (x + math.cos(a) * .1, y + math.sin(a) * .1, .36), (.026, .016, .014), subdivisions=1, radius=1)
    dx = 0 if ringed else .75; table(.1 + dx, 1.24, .5, .24, .28); barrel(.52 + dx, 1.26); barrel(.7 + dx, 1.3); tabor(1.12 if ringed else -.5, .92, 0)
    for i in range(4): q = (-.05 + dx + i * .1, 1.24 + rnd(-.05, .05)); rod((*q, .31), (*q, .37), .018, rs.wood(1), .022, 8)

@real
def m_rudere(kind=0):
    """Quel che resta dopo un incendio: muri smozzicati e neri, travi carbonizzate cadute di traverso, cenere, e a volte il camino."""
    coal = rs.mat('wood carbone', (34, 29, 26), rough=.95, noise=.5, scale=26); ash = rs.mat('cenere', (112, 106, 98), rough=1, noise=.6, scale=30); soot = rs.mat('fuliggine', (26, 22, 19), rough=.95, noise=.5, scale=20)
    first = len(ed.SOUP); a, b = ((.66, .54), (.54, .66), (.68, .6))[kind]; name = ('rustico', 'sassi', 'rustico')[kind]; ph = kind * 2.1
    def stump(x, y, w, d, h, t):                  # un pezzo di muro, più nero verso l'alto
        shell(x - w / 2, y - d / 2, x + w / 2, y + d / 2, 0, h * .55, name=name, corners=False, tint=t * .78); shell(x - w / 2 + rnd(-.01, .01), y - d / 2, x + w / 2, y + d / 2 + rnd(-.01, .01), h * .55, h, name=name, corners=False, tint=t * .4)
        for _ in range(2): rock(x + rnd(-w, w) * .4, y + rnd(-d, d) * .3, rnd(.03, .05), h - .02)
    per = [(-a + 2 * a * i / 8, -b, 0) for i in range(9)] + [(a, -b + 2 * b * i / 8, 1) for i in range(1, 9)] + [(a - 2 * a * i / 8, b, 0) for i in range(1, 9)] + [(-a, b - 2 * b * i / 8, 1) for i in range(1, 8)]
    for i, (x, y, side) in enumerate(per):
        h = .02 + .34 * abs(math.sin(i * .71 + ph)) + .12 * math.sin(i * .33 + ph * 2) + rnd(-.09, .09)
        if x > 0 and y > 0: h += .26                # l'angolo dietro regge di più
        if i in (3 + kind, 4 + kind, 12) or h < .08:  # la porta, e i varchi: solo sassi per terra
            for _ in range(5): rock(CX + x + rnd(-.1, .1), CY + y + rnd(-.1, .1), rnd(.03, .08))
            continue
        w = 2 * (b if side else a) / 8 + .02
        stump(CX + x, CY + y, *((.11, w) if side else (w, .11)), min(h, .85), rnd(.85, 1.05))
    # cenere e calcinacci dentro
    for _ in range(9): rs.prim('ico_sphere', ash if _ % 3 else soot, (CX + rnd(-a, a) * .7, CY + rnd(-b, b) * .7, 0), (rnd(.14, .28), rnd(.14, .28), rnd(.03, .09)), subdivisions=2, radius=1)
    for _ in range(60): rock(CX + random.gauss(0, a * .75), CY + random.gauss(0, b * .75), rnd(.015, .05))
    # le travi del tetto: un capo sul muro, l'altro per terra
    for i in range(9):
        t = i * 2.4 + ph; p = V(CX + math.cos(t) * a * rnd(.8, 1.05), CY + math.sin(t) * b * rnd(.8, 1.05), rnd(.3, .62) if i % 3 else .06); q = V(CX - math.cos(t + .5) * a * rnd(.1, .8), CY - math.sin(t + .5) * b * rnd(.1, .8), rnd(.04, .1))
        beam(p, q, rnd(.045, .075), coal)
    for i in range(3):                              # montanti rimasti in piedi, bruciati a punta
        x, y = ((a, b), (a, -b * .2), (-a * .3, b))[i]; h = rnd(.75, 1.1); beam((CX + x * .96, CY + y * .96, 0), (CX + x * .94 + rnd(-.05, .05), CY + y * .94, h * .8), .08, coal); rod((CX + x * .94, CY + y * .94, h * .78), (CX + x * .93, CY + y * .93, h), .036, coal, .006, 7)
    if kind != 1: chimney(CX + a * (.55 if kind else -.5), CY + b * .7, 0, 1.05 if kind else .86, .24)
    for _ in range(14): box(CX + rnd(-a, a), CY + rnd(-b, b), rnd(0, .05), rnd(.08, .2), rnd(.03, .06), .02, coal if _ % 2 else rs.wood(0), (rnd(-.3, .3), rnd(-.2, .2), rnd(0, 3)), jit=.006, tint=.5)
    # la fuliggine: a lingue, più fitta dentro e in alto
    for part in ed.SOUP[first:]:
        P = part[0]; C = part[4] = np.array(part[4], float); x, y, z = P[:, 0] - CX, P[:, 1] - CY, P[:, 2]
        inside = 1 - np.clip((np.maximum(np.abs(x) / a, np.abs(y) / b) - .82) / .2, 0, 1); lick = np.sin(x * 9 + y * 7 + ph) * .16 + np.sin(x * 21 - y * 17) * .1
        soot_ = np.clip(.12 + z * 1.15 + lick + inside * .62, 0, 1); C[:, :3] *= (1 - .84 * soot_)[:, None]

def apply():
    for n, f in NEW.items(): setattr(rs, n, f)
    def ponte(mask):
        keep, ed.TALL = ed.TALL, 1.0
        try: m_ponte(mask)
        finally: ed.TALL = keep
    rs.m_ponte = ponte
    for f in (m_sponda, m_argine, m_sterro, m_fascina, m_colmata, m_passerella, m_fondo, m_chiusa): setattr(rs, f.__name__, (lambda f: lambda *a: (setattr(ed, 'TALL', 1.0), f(*a)))(f))
    rs.m_pontile = lambda *a: (setattr(ed, 'TALL', 1.0), m_pontile(*a))
