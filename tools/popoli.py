"""Rocche, case e caserme dei popoli lontani: cupole e gronde larghe, legno intagliato del Nord, tende di feltro della steppa.

Stesse misure e stesso posto dei modelli comuni: il gioco li mette al loro posto quando il signore è di quel popolo (render.ts, `buildingName`).
"""
import math, random
import numpy as np
import render_sprites as rs
import edifici as ed
import botteghe as bo
from edifici import rnd, box, rod, beam, shell, drum, slab, falda, gable, hiproof, timber, window, slit, door, skirt, rock, logs, barrel, crate, drape, crenels, push, tris, sheet_of

def true(f):
    """Misure vere: niente rialzo delle case basse."""
    def g(*a):
        keep, ed.TALL = ed.TALL, 1.0
        try: return f(*a)
        finally: ed.TALL = keep
    g.__name__ = f.__name__; return g

SAND = np.array((1.12, .98, .78))
BRASS = lambda: rs.mat('ottone', (134, 98, 44), rough=.35, metal=.9)
ENAMEL = lambda: rs.mat('smalto', (34, 66, 78), rough=.35, noise=.5, scale=30)
RED = lambda: rs.cloth('porpora', (126, 34, 30))
GREEN = lambda: rs.cloth('verdone', (44, 84, 62))
FELT = lambda i=0: rs.cloth(f'feltro{i}', ((158, 146, 122), (138, 124, 100), (112, 100, 84))[i])
TAR = lambda: rs.mat('wood pece', (62, 46, 34), rough=.8, noise=.5, scale=18)

def lathe(x, y, profile, name=None, m=None, n=24, tint=1, a0=0, a1=math.tau, wave=0):
    """Solido di rotazione: `profile` è una fila di (raggio, quota) dal basso. `wave`: le pieghe di un telo teso sui pali."""
    p = np.array(profile, float); f = np.linspace(a0, a1, n + 1)
    r = p[:, :1] * (1 - wave * np.abs(np.sin(f * 4))[None] * np.linspace(.35, 1, len(p))[:, None])
    G = np.stack([x + np.cos(f)[None] * r, y + np.sin(f)[None] * r, np.repeat(p[:, 1:], n + 1, 1)], 2)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); own = np.stack([np.repeat((f * p[:, 0].max())[None], len(p), 0), np.repeat(run[:, None], n + 1, 1)], 2)
    if name: return sheet_of(G, name, False, tint, own)
    du, dv = np.gradient(G, axis=1), np.gradient(G, axis=0)
    du[np.linalg.norm(du, axis=2) < 1e-6] = (1e-6, 0, 0)
    N = np.cross(du, dv); L = np.linalg.norm(N, axis=2, keepdims=True); N = np.where(L > 1e-9, N / np.maximum(L, 1e-9), (0, 0, 1.))
    i = ed.info(m); push(tris(G), tris(N), tris(own * i.get('repeat', 1)), i['sheet'] | (128 if i['metal'] else 0) | int(min(1.2, i['contrast']) * 100) << 8, np.array(i['tint']) * tint)

def dome(x, y, z, r, h, tint=(.95, 1.08, 1.16), n=28):
    """Cupola rivestita di piombo, con le costole e il pomo d'ottone."""
    k = np.linspace(0, math.pi / 2, 9)
    lathe(x, y, [(r * math.cos(a) ** .9 if a < 1.57 else .004, z + h * math.sin(a)) for a in k], 'scandole', n=n, tint=np.array(tint))
    for i in range(max(8, n // 2)):
        a = i * math.tau / max(8, n // 2); q = [(x + math.cos(a) * r * 1.005 * math.cos(b), y + math.sin(a) * r * 1.005 * math.cos(b), z + h * 1.005 * math.sin(b)) for b in k[::2]]
        for u, v in zip(q, q[1:]): rod(u, v, .009, rs.steel(), verts=4)
    pomo(x, y, z + h)

def pomo(x, y, z, s=1):
    rod((x, y, z - .03), (x, y, z + .2 * s), .012 * s, BRASS(), .005 * s, 6)
    for q, r in ((.02, .04), (.085, .028), (.135, .018)): lathe(x, y, [(.004, z + (q - r / s * .8) * s), (r * s, z + q * s), (.004, z + (q + r / s * .8) * s)], m=BRASS(), n=8)

def cone(x, y, z, r, h, name='scandole', tint=1, n=14, over=.04): lathe(x, y, [(r + over, z - .02), ((r + over) * .55, z + h * .42), (.004, z + h)], name, n=n, tint=tint)

def arch(x, y, z, w, h, m=None, face='y', deep=.03):
    """Arco a punta: conci alternati attorno a un vuoto scuro."""
    out = -1 if face == 'y' else 1; T = (lambda s, d, k: (x + s, y + out * d, z + k)) if face == 'y' else (lambda s, d, k: (x + out * d, y + s, z + k))
    pts = [(-w / 2, 0), (-w / 2, h * .62)] + [(-w / 2 * math.cos(t) ** .8, h * (.62 + .38 * math.sin(t))) for t in np.linspace(.2, 1.45, 6)] + [(0, h)]
    pts += [(-s, k) for s, k in pts[-2::-1]]
    c = np.array(T(0, .012, h * .4)); i = ed.info(m or rs.dark())
    for a, b in zip(pts, pts[1:]):
        P = np.array([T(a[0], .012, a[1]), T(b[0], .012, b[1]), c]); n = np.array(T(0, 1, 0)) - T(0, 0, 0)
        if np.cross(P[1] - P[0], P[2] - P[0]) @ n < 0: P = P[[1, 0, 2]]
        push(P, np.tile(n, (3, 1)), P[:, :2], i['sheet'] | int(min(1.2, i['contrast']) * 100) << 8, np.array(i['tint']))
    for q, (a, b) in enumerate(zip(pts, pts[1:])):
        beam(T(a[0], deep, a[1]), T(b[0], deep, b[1]), .06, rs.stone(0 if q % 2 else 4) if q % 2 else rs.mat('stone rossa', (142, 86, 66), noise=.3))

def lattice(face, x, y, z, w=.17, h=.26):
    """Finestra con la grata di legno e lo sportello."""
    window(face, x, y, z, w, h, lit=True); o = .03
    T = (lambda s, k: (x + s, y - o, z + k)) if face == 'y' else (lambda s, k: (x + o, y + s, z + k))
    for i in range(4): s = (i / 3 - .5) * w; rod(T(s, 0), T(s, h), .006, rs.wood(1), verts=4)
    for i in range(4): k = i / 3 * h; rod(T(-w / 2, k), T(w / 2, k), .006, rs.wood(1), verts=4)

# ------------------------------------------------------------------ Ottomani
@true
def rocca_ottomani():
    cx, cy = 1.0, -1.0; E, H = 1.14, 1.2
    shell(cx - 1.42, cy - 1.42, cx + 1.42, cy + 1.42, 0, .14, name='sassi', corners=False, foot=.03); slab(cx - 1.42, cy - 1.42, cx + 1.42, cy + 1.42, .14, 'conci', tint=SAND)
    shell(cx - E, cy - E, cx + E, cy + E, .12, H, name='mura', corners=False, foot=.05, tint=SAND)
    for z in (.42, .72, 1.0):                         # corsi di mattoni
        for q in (-1, 1): box(cx, cy + q * (E + .004), z, E * 2, .02, .045, rs.mat('stone cotto', (150, 88, 64), noise=.35)); box(cx + q * (E + .004), cy, z, .02, E * 2, .045, rs.mat('stone cotto', (150, 88, 64), noise=.35))
    slab(cx - E, cy - E, cx + E, cy + E, H, 'conci', tint=SAND)
    for i in range(12):                               # merli a punta
        s = (i - 5.5) * .18
        for x, y, f in ((cx + s, cy - E, 0), (cx + s, cy + E, 0), (cx - E, cy + s, 1), (cx + E, cy + s, 1)):
            box(x, y, H, .06 if f else .115, .115 if f else .06, .13, rs.stone(i % 3), jit=.004); box(x, y, H + .11, .05 if f else .08, .08 if f else .05, .08, rs.stone(i % 3), (math.pi / 4, 0, 0) if f else (0, math.pi / 4, 0), jit=0)
    for sx in (-1, 1):                                # torrette sottili coi cappucci di piombo
        for sy in (-1, 1):
            x, y = cx + sx * 1.1, cy + sy * 1.1; r = .19
            drum(x, y, .1, 2.02, r + .03, r, 'mura', 12, .006, tint=SAND)
            for z in (1.32, 1.98): drum(x, y, z, z + .07, r + .05, r + .05, 'conci', 12, 0, tint=SAND)
            for a in range(6): t = a * math.tau / 6; rod((x + math.cos(t) * (r - .02), y + math.sin(t) * (r - .02), 2.05), (x + math.cos(t) * (r - .02), y + math.sin(t) * (r - .02), 2.3), .022, rs.stone(0), verts=6)
            drum(x, y, 2.3, 2.36, r + .03, r + .03, 'conci', 12, 0); cone(x, y, 2.36, r, .5, tint=(.95, 1.08, 1.16)); pomo(x, y, 2.84, .7)
            for q in range(3): slit('y' if sy < 0 else 'Y', x, y + sy * r, .5 + q * .3, .16, .035)
    M = .72; T = 1.98                                 # la sala della cupola
    shell(cx - M, cy - M, cx + M, cy + M, H - .02, T, name='mura', corners=False, tint=SAND)
    for q in (-1, 1):
        for s in (-.42, 0, .42): lattice('y', cx + s, cy - M - .004, H + .24, .17, .3); lattice('x', cx + M + .004, cy + s, H + .24, .17, .3)
        ed.course_at(0, cx - M, cx + M, cy + q * M, T - .05, .06, .08); ed.course_at(1, cy - M, cy + M, cx + q * M, T - .05, .06, .08)
    slab(cx - M - .04, cy - M - .04, cx + M + .04, cy + M + .04, T + .01, 'scandole', tint=(.95, 1.08, 1.16))
    for sx in (-1, 1):
        for sy in (-1, 1): drum(cx + sx * .55, cy + sy * .55, T, T + .1, .17, .17, 'conci', 12, 0, tint=SAND); dome(cx + sx * .55, cy + sy * .55, T + .1, .17, .16, n=12)
    drum(cx, cy, T, T + .3, .6, .58, 'mura', 24, 0, tint=SAND)
    for i in range(12): t = i * math.tau / 12; box(cx + math.cos(t) * .585, cy + math.sin(t) * .585, T + .06, .03, .1, .17, rs.dark(), (0, 0, t), jit=0)
    drum(cx, cy, T + .28, T + .33, .63, .63, 'conci', 24, 0); dome(cx, cy, T + .33, .6, .56, n=32)
    # il portale: nicchia a punta con le maioliche
    box(cx, cy - E - .06, .14, .92, .14, 1.12, rs.stone(0), jit=.004); box(cx, cy - E - .135, .3, .8, .02, .9, ENAMEL(), jit=0)
    for i in range(9): box(cx - .4 + i * .1, cy - E - .148, 1.02, .05, .012, .05, BRASS(), (0, math.pi / 4, 0), jit=0)
    arch(cx, cy - E - .15, .14, .46, .8); box(cx, cy - E - .155, .14, .4, .02, .5, rs.wood(0), jit=0)
    for z in (.25, .45): box(cx, cy - E - .17, z, .38, .015, .035, BRASS(), jit=0)
    for s in (-.74, .74): drape(cx + s, cy - E - .03, 1.02, .2, .56, RED())
    for s in (-.7, 0, .7): slit('x', cx + E, cy + s, .5, .22); slit('X', cx - E, cy + s, .5, .22); slit('Y', cx + s, cy + E, .5, .22)
    for i in range(3): box(cx, cy - 1.6 + i * .1, 0, 1.0, .1, .05 + i * .05, rs.stone(2), jit=.006)
    skirt(cx - 1.44, cy - 1.44, cx + 1.44, cy + 1.44, 30, .04)

@true
def casa_ottomani(kind=0):
    cx, cy = .5, -.5 + (.08 if kind == 1 else 0); a, b = ((.6, .5), (.52, .58), (.62, .46))[kind]; low = .56; j = .13; high = 1.14
    shell(cx - a, cy - b, cx + a, cy + b, 0, low, name=('rustico', 'sassi', 'rustico')[kind], foot=.02)
    for s in np.linspace(-a, a, 6): box(cx + s, cy, low - .02, .055, b * 2 + j * 2.3, .055, rs.wood(1))
    for s in np.linspace(-a + .08, a - .08, 4): beam((cx + s, cy - b, low - .2), (cx + s, cy - b - j, low), .035, rs.wood(1))
    timber(cx - a - j, cy - b - j, cx + a + j, cy + b + j * .3, low + .03, high, posts=6, braces=False)
    hiproof(cx - a - j - .2, cy - b - j - .2, cx + a + j + .2, cy + b + j * .3 + .2, high + .02, .4, rs.TERRACOTTA, hip=.4)
    # lo sporto chiuso di legno sopra la porta
    w = .2; y = cy - b - j - .1
    box(cx + (.1 if kind else -.1), y, low + .04, w * 2, .2, .5, rs.wood(1), jit=.004)
    for s in (-.1, .1): lattice('y', cx + (.1 if kind else -.1) + s, y - .1, low + .2, .13, .24)
    for s in (-.46, .46) if kind != 1 else (-.38, .44): lattice('y', cx + s, cy - b - j - .004, low + .18, .14, .26)
    for s in (-.3, .02, .32): lattice('x', cx + a + j + .004, cy + s * (b / .5) - .04, low + .18, .13, .26)
    door(cx + (.1 if kind else -.1), cy - b - .015, .03, .25, .44); window('y', cx + (-.3 if kind else .3), cy - b - .005, .2, .13, .16); window('x', cx + a + .005, cy, .22, .13, .16)
    ed.chimney(cx - .3, cy + .2, .9, high + .55, .15)
    if kind == 0:                                     # pergola
        for x in (cx + a + .16, cx + a + .5):
            for q in (-.3, .3): rod((x, cy + q, 0), (x, cy + q, .55), .022, rs.wood(0))
        for q in (-.3, 0, .3): beam((cx + a + .02, cy + q, .56), (cx + a + .56, cy + q, .56), .028, rs.wood(1))
        leaf = [rs.mat(f'foglia{i}', c, noise=.4) for i, c in enumerate(((70, 98, 42), (92, 116, 50)))]
        for i in range(60): box(cx + a + rnd(.02, .58), cy + rnd(-.38, .38), rnd(.55, .63), .07, .06, .008, leaf[i % 2], (rnd(-.4, .4), rnd(-.4, .4), rnd(0, 3)), jit=.01)
        rod((cx + a + .3, cy - .1, .2), (cx + a + .3, cy - .1, .22), .12, rs.wood(2), verts=10); rod((cx + a + .3, cy - .1, 0), (cx + a + .3, cy - .1, .2), .025, rs.wood(1))
    elif kind == 1:                                   # muretto di cortile e giare
        for p, q in (((cx - .6, cy - .98), (cx + .6, cy - .98)), ((cx + .62, cy - .98), (cx + .62, cy - .6))): ed.panel(p, q, 0, .2, 'rustico', (0, -1) if p[1] == q[1] else (1, 0)); k = np.array((0, .07) if p[1] == q[1] else (-.07, 0)); ed.panel(np.array(q) + k, np.array(p) + k, 0, .2, 'rustico', k / .07); beam((*(np.array(p) + k / 2), .21), (*(np.array(q) + k / 2), .21), .1, rs.stone(2))
        for i in range(3): lathe(cx + .4 - i * .17, cy - .8, [(.03, 0), (.065, .07), (.05, .14), (.028, .17), (.036, .19)], m=rs.mat('coccio', (156, 92, 62), noise=.3), n=10)
    else:
        falda((cx + a + .55, cy + .4, .42), (cx + a + .55, cy - .3, .42), (cx + a, cy - .3, .6), (cx + a, cy + .4, .6), 'coppi', .02)
        for q in (-.25, .35): rod((cx + a + .48, cy + q, 0), (cx + a + .48, cy + q, .44), .025, rs.wood(0))
        logs(cx + a + .24, cy, 4, .5, 1); barrel(cx + a + .2, cy - .5)
    skirt(cx - a, cy - b, cx + a, cy + b, 24)

def pavilion(x, y, r, wall, h, m, trim, open_=True):
    """Tenda da campo rotonda: telo a spicchi, frange, pomo."""
    lathe(x, y, [(r * 1.02, 0), (r * .97, wall)], m=m, n=32, a0=-math.pi / 2 + (.3 if open_ else 0), a1=1.5 * math.pi - (.3 if open_ else 0))
    lathe(x, y, [(r * 1.12, wall - .05), (r * 1.08, wall + .02), (r * .62, wall + h * .42), (r * .25, wall + h * .78), (.01, wall + h)], m=trim, n=32, wave=.07)
    for i in range(24): a = i * math.tau / 24; box(x + math.cos(a) * r * 1.09, y + math.sin(a) * r * 1.09, wall - .11, .012, r * .2, .08, trim if i % 2 else m, (0, 0, a), jit=.004)
    for i in range(8):
        a = i * math.tau / 8 + .2; rod((x + math.cos(a) * r * 1.05, y + math.sin(a) * r * 1.05, wall), (x + math.cos(a) * r * 1.62, y + math.sin(a) * r * 1.62, 0), .005, rs.mat('corda', (150, 128, 90)), verts=4)
        rod((x + math.cos(a) * r * 1.62, y + math.sin(a) * r * 1.62, 0), (x + math.cos(a) * r * 1.66, y + math.sin(a) * r * 1.66, .06), .012, rs.wood(1), verts=5)
    if open_:
        lathe(x, y, [(r * .5, .01), (r * .48, wall * .95)], m=rs.dark(), n=6, a0=-math.pi / 2 - .5, a1=-math.pi / 2 + .5)
        for s in (-1, 1): a = -math.pi / 2 + s * .33; rod((x + math.cos(a) * r, y + math.sin(a) * r, 0), (x + math.cos(a) * r, y + math.sin(a) * r, wall), .018, rs.wood(0), verts=6)
    pomo(x, y, wall + h, .8)

def racks(x, y, n=6, bows=False):
    for q in (0, .62): beam((x + q, y, 0), (x + q, y, .5), .04, rs.wood(1))
    beam((x - .04, y, .44), (x + .66, y, .44), .035, rs.wood(0))
    for i in range(n):
        q = x + .07 + i * .48 / (n - 1)
        if bows:
            p = [(q, y - .05 + .05 * math.sin(t * math.pi * 3), .12 + t * .5) for t in np.linspace(0, 1, 7)]
            for a, b in zip(p, p[1:]): rod(a, b, .011, rs.wood(0), verts=5)
        else: rod((q, y - .09, 0), (q, y + .03, .84), .01, rs.wood(i % 3)); rod((q, y + .03, .84), (q, y + .045, .95), .018, rs.steel(), .001)

@true
def caserma_ottomani():
    cx, cy = .5, -.5
    pavilion(cx - .28, cy + .26, .56, .52, .82, RED(), GREEN()); pavilion(cx + .6, cy + .42, .3, .36, .5, FELT(0), RED()); pavilion(cx + .56, cy - .42, .27, .34, .46, FELT(1), GREEN())
    racks(cx - .82, cy - .66); rs.banner_pole(cx - .9, cy - .4, .02, 1.2)
    for i in range(3): a = i * 2.1; rod((cx + .05 + math.cos(a) * .1, cy - .66 + math.sin(a) * .1, 0), (cx + .05, cy - .66, .42), .012, rs.wood(1))
    lathe(cx + .05, cy - .66, [(.004, .12), (.07, .15), (.085, .22), (.075, .24)], m=rs.mat('rame', (156, 92, 60), rough=.4, metal=.8), n=12); logs(cx + .05, cy - .66, 3, .2)
    box(cx - .28, cy - .5, .002, .5, .5, .012, RED(), jit=0); barrel(cx + .95, cy); crate(cx + .92, cy - .16); crate(cx + .96, cy - .13, .16, .11)

# ------------------------------------------------------------------ Nord
def dragon(a, d, s=1):
    """Testa di drago intagliata in cima al colmo: collo che si alza, muso, cresta."""
    a = np.array(a, float); d = np.array(d, float); up = np.array([0, 0, 1.]); q = [a - d * .1 * s, a + d * .1 * s + up * .06 * s, a + d * .17 * s + up * .2 * s, a + d * .15 * s + up * .33 * s, a + d * .24 * s + up * .42 * s, a + d * .37 * s + up * .39 * s]
    for i, (u, v) in enumerate(zip(q, q[1:])): rod(u, v, (.05, .044, .038, .04, .038)[i] * s, TAR(), (.044, .038, .036, .042, .018)[i] * s, 6)
    for i in range(3): p = q[1 + i] - d * .03 * s; rod(p, p - d * .06 * s + up * .05 * s, .016 * s, TAR(), .003, 5)
    rod(q[4], q[4] + up * .08 * s - d * .05 * s, .014 * s, TAR(), .003, 5)

def shield(x, y, z, face, i, r=.12):
    c = ((132, 44, 34), (44, 62, 88), (176, 140, 60), (52, 84, 56))[i % 4]; m = rs.mat(f'wood scudo{i % 4}', c, noise=.35); d = np.array((0, -1, 0) if face == 'y' else (1, 0, 0), float); p = np.array((x, y, z), float)
    rod(p, p + d * .02, r, m, verts=16); rod(p + d * .02, p + d * .05, .035, rs.steel(), .02, 10)
    for k in range(16):
        a, b = k * math.tau / 16, (k + 1) * math.tau / 16; e = (lambda t: p + d * .02 + (np.array((math.cos(t), 0, math.sin(t))) if face == 'y' else np.array((0, math.cos(t), math.sin(t)))) * r); rod(e(a), e(b), .008, rs.iron(), verts=4)

def boards(x0, y0, x1, y1, z0, z1, step=.12):
    """Parete di tavole ritte coi pali d'angolo."""
    shell(x0, y0, x1, y1, z0, z1, name='assi', corners=False, tint=.72)
    for a, b, f in (((x0, y0), (x1, y0), 0), ((x0, y1), (x1, y1), 0), ((x0, y0), (x0, y1), 1), ((x1, y0), (x1, y1), 1)):
        n = max(2, round((b[f] - a[f]) / step))
        for i in range(n + 1): s = a[f] + (b[f] - a[f]) * i / n; p = (s, a[1]) if not f else (a[0], s); beam((*p, z0), (*p, z1), .028, TAR() if i % 2 else rs.wood(1))
    for x in (x0, x1):
        for y in (y0, y1): rod((x, y, z0), (x, y, z1 + .02), .055, TAR(), verts=8)
    for z in (z0 + .04, z1 - .03):
        for y in (y0, y1): beam((x0, y, z), (x1, y, z), .06, TAR())
        for x in (x0, x1): beam((x, y0, z), (x, y1, z), .06, TAR())

def crossed(x0, y0, x1, y1, z, h, axis, s=1, name='scandole', tint_beams=True, over=.14):
    """Tetto ripido a due falde con le tavole incrociate e i draghi alle punte."""
    gable(x0, y0, x1, y1, z, h, rs.SLATE, axis, over, 'assi', True, name)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; half = (y1 - y0 if axis == 0 else x1 - x0) / 2
    for e in (-1, 1):
        o = (x0 if e < 0 else x1) + e * (over + .02) if axis == 0 else (y0 if e < 0 else y1) + e * (over + .02)
        T = (lambda k, v: (o, cy + k, v)) if axis == 0 else (lambda k, v: (cx + k, o, v))
        for q in (-1, 1): beam(T(q * (half + over), z - over * h / half + .06), T(-q * .1, z + h * (1 + .1 / half) + .06), .055, TAR())
        dragon(T(0, z + h + .1), (e, 0, 0) if axis == 0 else (0, e, 0), s)

@true
def rocca_nord():
    cx, cy = 1.0, -1.0
    shell(cx - 1.42, cy - 1.42, cx + 1.42, cy + 1.42, 0, .3, name='sassi', corners=False, foot=.09); slab(cx - 1.42, cy - 1.42, cx + 1.42, cy + 1.42, .3, 'sassi', tint=.8)
    A, B = 1.08, .92; z1 = 1.12                       # primo ordine
    boards(cx - A, cy - B, cx + A, cy + B, .28, z1)
    for a, b, c, d in (((cx - A - .26, cy - B - .26), (cx + A + .26, cy - B - .26), (cx + .66, cy - .5), (cx - .66, cy - .5)), ((cx + A + .26, cy - B - .26), (cx + A + .26, cy + B + .26), (cx + .66, cy + .5), (cx + .66, cy - .5)),
                       ((cx + A + .26, cy + B + .26), (cx - A - .26, cy + B + .26), (cx - .66, cy + .5), (cx + .66, cy + .5)), ((cx - A - .26, cy + B + .26), (cx - A - .26, cy - B - .26), (cx - .66, cy - .5), (cx - .66, cy + .5))):
        falda((*a, z1 - .12), (*b, z1 - .12), (*c, 1.64), (*d, 1.64), 'scandole', .02, tint=(1.0, .86, .72))
    boards(cx - .64, cy - .48, cx + .64, cy + .48, 1.5, 2.02, .1)          # secondo ordine
    crossed(cx - .7, cy - .54, cx + .7, cy + .54, 2.02, .86, 0, 1.0)
    for s in (-.4, 0, .4): window('y', cx + s, cy - .5, 1.7, .11, .2, lit=True)
    for s in (-.22, .22): window('x', cx + .66, cy + s, 1.7, .11, .2, lit=True)
    # la torretta sul colmo, con la guglia
    boards(cx - .2, cy - .2, cx + .2, cy + .2, 2.6, 3.02, .1); hiproof(cx - .29, cy - .29, cx + .29, cy + .29, 3.0, .5, rs.SLATE, hip=.49); rs.banner_pole(cx, cy, 3.4, .42)
    # portico
    P = cy - B - .02; crossed(cx - .34, P - .42, cx + .34, P + .1, .96, .5, 1, .8, over=.08)
    for s in (-.32, .32): rod((cx + s, P - .4, .28), (cx + s, P - .4, .98), .05, TAR(), verts=8); rod((cx + s, P - .4, .58), (cx + s, P - .4, .64), .068, rs.wood(0), verts=8)
    box(cx, P - .035, .3, .34, .03, .6, rs.wood(0), jit=0)
    for z in (.42, .72): box(cx, P - .055, z, .32, .015, .04, rs.iron(), jit=0)
    for i, s in enumerate((-.92, -.68, -.46, .46, .68, .92)): shield(cx + s, cy - B - .03, .76, 'y', i)
    for i, s in enumerate((-.7, -.44, -.18, .1, .38, .66)): shield(cx + A + .03, cy + s, .76, 'x', i + 1)
    for i in range(3): box(cx, cy - 1.72 + i * .11, 0, .8, .12, .08 + i * .1, rs.stone(2), jit=.01)
    for s in (-1.24, 1.24):                           # pali intagliati ai lati
        rod((cx + s, cy - 1.26, .28), (cx + s, cy - 1.26, 1.2), .055, TAR(), .04, 8); dragon((cx + s, cy - 1.26, 1.2), (0, -1, 0), .9)
    logs(cx - 1.2, cy + .3, 5, .7, 1); barrel(cx + 1.26, cy + 1.1, .3); skirt(cx - 1.44, cy - 1.44, cx + 1.44, cy + 1.44, 50, .07)

def longhouse(x0, x1, cy, half, wall, h, tint, dragons=.8, turf=False):
    """Casa lunga: muri bassi di sasso, paglia che scende quasi a terra e colmo ricurvo."""
    shell(x0 + .1, cy - half + .1, x1 - .1, cy + half - .1, 0, wall + .12, name='sassi', foot=.05)
    n = 5; xs = np.linspace(x0, x1, n + 1); bow = lambda x: 1 - .32 * abs((x - (x0 + x1) / 2) / ((x1 - x0) / 2)) ** 2.2
    for a, b in zip(xs, xs[1:]):
        for e in (-1, 1): falda((a, cy + e * half * bow(a) * 1.08, wall), (b, cy + e * half * bow(b) * 1.08, wall), (b, cy, wall + h * (.9 + .1 * (2 - 2 * bow(b)))), (a, cy, wall + h * (.9 + .1 * (2 - 2 * bow(a)))), 'paglia', .01, tint=tint)
    ed.ridge([(x, cy, wall + h * (.9 + .1 * (2 - 2 * bow(x))) + .01) for x in xs], .06, 'paglia')
    for x, e in ((x0 + .09, -1), (x1 - .09, 1)):
        w = half * bow(x) * .98; k = wall + h * .93; P = np.array([(x, cy - w, wall * .6), (x, cy + w, wall * .6), (x, cy, k)]); N = np.tile((e, 0, 0.), (3, 1)); P = P if np.cross(P[1] - P[0], P[2] - P[0])[0] * e > 0 else P[[1, 0, 2]]
        l, rep, t = ed.skin('assi', True); push(P, N, P[:, 1:] * rep, l, t * .75)
        o = x + e * .1
        for q in (-1, 1): beam((o, cy + q * (w + .06), wall - .04), (o, cy - q * .1, k + .12), .055, TAR())
        dragon((o, cy, k + .08), (e, 0, 0), dragons)
    for i in range(5):                                # pertiche che tengono la paglia
        x = x0 + (x1 - x0) * (i + .5) / 5
        for e in (-1, 1): rod((x, cy + e * half * bow(x) * 1.06, wall + .09), (x, cy + e * .05, wall + h * .98), .012, rs.wood(1), verts=5)

@true
def casa_nord(kind=0):
    cx, cy = .5, -.5; tint = ((1, 1, 1), (.66, .8, .5), (.86, .8, .74))[kind]
    longhouse(cx - .86, cx + .82, cy + .1, .6, .3, .92, tint, .8)
    x = cx + (-.1, .2, -.3)[kind]; y = cy - .5            # l'ingresso sul fianco
    gable(x - .2, y - .16, x + .2, y + .3, .5, .3, rs.THATCH, 1, .07, 'assi'); boards(x - .19, y - .15, x + .19, y + .3, 0, .5, .13); box(x, y - .165, .02, .22, .03, .42, rs.wood(0), jit=0); box(x, y - .185, .2, .2, .015, .03, rs.iron(), jit=0)
    box(cx + .1, cy + .1, 1.22, .24, .2, .05, TAR()); shield(x + .34, cy - .52, .3, 'y', kind, .1)
    window('x', cx + .75, cy + .1, .38, .13, .15, lit=True)
    if kind == 0: logs(cx + .52, cy - .72, 5, .5, 0); barrel(cx + .94, cy - .5)
    elif kind == 1:                                   # il pesce a seccare
        for q in (-.62, -.1): rod((cx - .1 + q, cy - .86, 0), (cx - .1 + q, cy - .86, .46), .02, rs.wood(1))
        beam((cx - .76, cy - .86, .44), (cx - .16, cy - .86, .44), .022, rs.wood(0))
        for i in range(9): box(cx - .72 + i * .065, cy - .86, .27, .03, .01, .15, rs.mat('pesce', (168, 158, 140), noise=.4), (0, rnd(-.1, .1), 0), jit=.006)
        barrel(cx + .7, cy - .72); barrel(cx + .86, cy - .62)
    else:
        for i in range(8): box(cx - .8 + i * .2, cy - .92, 0, .03, .03, rnd(.2, .28), rs.wood(i % 3))
        for z in (.09, .18): beam((cx - .82, cy - .92, z), (cx + .62, cy - .92, z), .022, rs.wood(1))
        crate(cx + .76, cy - .64)

@true
def caserma_nord():
    cx, cy = .5, -.5; x0, x1, y0, y1 = cx - .86, cx + .6, cy - .06, cy + .84
    shell(x0 - .06, y0 - .06, x1 + .06, y1 + .06, 0, .2, name='sassi', corners=False, foot=.05); boards(x0, y0, x1, y1, .18, .82); crossed(x0 - .02, y0 - .02, x1 + .02, y1 + .02, .82, .84, 0, .95)
    door(cx - .14, y0 - .03, .2, .3, .5)
    for i, s in enumerate((-.7, -.46, .16, .4)): shield(cx + s, y0 - .03, .52, 'y', i, .13)
    for i, s in enumerate((.14, .42, .68)): shield(x1 + .03, cy + s, .52, 'x', i + 2, .13)
    racks(cx - .84, cy - .62); bo.quintain(cx + .56, cy - .52)
    # la barca tirata in secca
    k = 9; bx, by = cx + .06, cy - .82; ring = []
    for i in range(k):
        f = i / (k - 1) * 2 - 1; w = .11 * (1 - abs(f) ** 2.4) + .004; z = .02 + .14 * abs(f) ** 3; ring.append([(bx + f * .5, by - w, z + .13), (bx + f * .5, by - w * .7, z + .04), (bx + f * .5, by, z), (bx + f * .5, by + w * .7, z + .04), (bx + f * .5, by + w, z + .13)])
    G = np.array(ring).transpose(1, 0, 2); own = np.stack(np.meshgrid(np.linspace(0, 1, k), np.linspace(0, .3, 5)), 2)
    sheet_of(G, 'assi', False, .7, own); sheet_of(G + (0, 0, .008), 'assi', True, .55, own); dragon((bx + .5, by, .22), (1, 0, 0), .5); rs.banner_pole(x0 + .1, y0 - .1, .02, 1.5)

# ------------------------------------------------------------------ Steppa
def ger(x, y, r, wall, h, felt, band, z=0, door_=True):
    """Tenda di feltro: parete tonda, funi incrociate, tetto a cono schiacciato e corona aperta."""
    lathe(x, y, [(r * 1.03, z), (r * 1.02, z + wall * .5), (r, z + wall)], m=felt, n=28)
    lathe(x, y, [(r * 1.07, z + wall - .05), (r * 1.05, z + wall + .02), (r * .62, z + wall + h * .55), (r * .2, z + wall + h * .97)], m=felt, n=28, tint=1.06)
    for q, w in ((.18, .05), (wall - .1, .06)): lathe(x, y, [(r * 1.045, z + q), (r * 1.045, z + q + w)], m=band, n=28)
    lathe(x, y, [(r * 1.085, z + wall - .06), (r * 1.075, z + wall - .01)], m=band, n=28)
    cord = rs.mat('corda', (120, 98, 68)); n = 12
    for i in range(n):
        a, b = i * math.tau / n, (i + 1.5) * math.tau / n; p = lambda t, k, u: (x + math.cos(t) * r * k, y + math.sin(t) * r * k, z + u)
        rod(p(a, 1.075, wall + .03), p(a, .64, wall + h * .57), .006, cord, verts=4); rod(p(a, .64, wall + h * .57), p(b, .22, wall + h * .98), .006, cord, verts=4)
    lathe(x, y, [(r * .22, z + wall + h * .94), (r * .22, z + wall + h * 1.04), (r * .17, z + wall + h * 1.04)], m=rs.wood(0), n=16); rod((x, y, z + wall + h * .97), (x, y, z + wall + h * .98), r * .18, rs.dark(), verts=14)
    for i in range(4): a = i * math.pi / 4; rod((x - math.cos(a) * r * .2, y - math.sin(a) * r * .2, z + wall + h * 1.03), (x + math.cos(a) * r * .2, y + math.sin(a) * r * .2, z + wall + h * 1.03), .008, rs.wood(1), verts=4)
    if door_:
        w = min(.3, r * .55); k = wall * .86; box(x, y - r * 1.0, z, w + .08, .1, k + .05, rs.wood(0), jit=.003); box(x, y - r * 1.0 - .045, z + .02, w, .03, k, rs.mat('wood dipinto', (150, 62, 38), noise=.3), jit=0)
        for s in (-1, 1): box(x + s * w * .25, y - r - .064, z + k * .3, w * .3, .01, k * .45, rs.mat('wood ocra', (186, 138, 62), noise=.3), jit=0)

def tug(x, y, h, z=0, s=1):
    """Insegna di crini in cima a un'asta."""
    rod((x, y, z), (x, y, z + h), .018 * s, rs.wood(1), verts=6); rod((x, y, z + h - .03), (x, y, z + h), .1 * s, BRASS(), verts=12); rod((x, y, z + h), (x, y, z + h + .14 * s), .02 * s, rs.steel(), .002, 6)
    m = rs.mat('crini', (36, 28, 24), rough=.9)
    for i in range(16): a = i * math.tau / 16; r = .09 * s; rod((x + math.cos(a) * r, y + math.sin(a) * r, z + h - .03), (x + math.cos(a) * r * 1.15 + rnd(-.01, .01), y + math.sin(a) * r * 1.15, z + h - .34 * s * rnd(.85, 1.1)), .016 * s, m, .004, 5)

@true
def rocca_steppa():
    cx, cy = 1.0, -1.0; Z = .34
    shell(cx - 1.38, cy - 1.38, cx + 1.38, cy + 1.38, 0, Z, name='sassi', corners=False, foot=.08); slab(cx - 1.38, cy - 1.38, cx + 1.38, cy + 1.38, Z, 'assi', tint=.8)
    for i in range(44):                               # parapetto di pali, aperto davanti
        f = i / 44 * 4; q = int(f); t = (f - q) * 2.72 - 1.36
        x, y = ((cx + t, cy - 1.36), (cx + 1.36, cy + t), (cx - t, cy + 1.36), (cx - 1.36, cy - t))[q]
        if q == 0 and abs(t) < .42: continue
        h = rnd(.4, .5); rod((x, y, Z - .1), (x, y, Z + h), .045, rs.wood(i % 3), .04, 7); rod((x, y, Z + h), (x, y, Z + h + .09), .04, rs.wood(i % 3), .004, 7)
    ger(cx, cy + .16, .98, .74, .92, FELT(0), RED(), Z)
    for i in range(14):                               # greche cucite sul feltro
        a = i * math.tau / 14 + .1; p = lambda k, u: (cx + math.cos(a) * .98 * k, cy + .16 + math.sin(a) * .98 * k, Z + u); rod(p(1.05, .72), p(.66, .74 + .92 * .5), .026, RED() if i % 2 else ENAMEL(), .02, 5)
    lathe(cx, cy + .16, [(.24, Z + 1.62), (.2, Z + 1.7), (.012, Z + 2.02)], m=RED(), n=14, wave=.05); pomo(cx, cy + .16, Z + 2.02)
    ger(cx - .98, cy - .98, .36, .36, .32, FELT(1), RED(), Z); ger(cx + .98, cy - .98, .36, .36, .32, FELT(1), ENAMEL(), Z)
    for s in (-.46, .46): tug(cx + s, cy - 1.3, 1.5, Z)
    for i in range(3): box(cx, cy - 1.66 + i * .1, 0, .8, .11, .1 + i * .1, rs.wood(i), jit=.008)
    box(cx, cy - 1.06, Z + .004, .4, .62, .012, RED(), jit=0)
    # vedetta di pali sul retro
    for sx in (-1, 1):
        for sy in (-1, 1): rod((cx + .95 + sx * .24, cy + 1.05 + sy * .24, Z), (cx + .95 + sx * .17, cy + 1.05 + sy * .17, 2.7), .035, rs.wood(1), verts=7)
    for z in (1.0, 1.7): beam((cx + .74, cy + .84, z), (cx + 1.16, cy + .84, z + .5), .03, rs.wood(0)); beam((cx + 1.17, cy + .84, z), (cx + 1.17, cy + 1.26, z + .5), .03, rs.wood(0))
    box(cx + .95, cy + 1.05, 2.3, .52, .52, .05, rs.wood(0)); hiproof(cx + .62, cy + .72, cx + 1.28, cy + 1.38, 2.72, .32, rs.THATCH, hip=.48)
    for q in (-.24, .24): beam((cx + .7, cy + 1.05 + q, 2.52), (cx + 1.2, cy + 1.05 + q, 2.52), .03, rs.wood(1)); beam((cx + .95 + q, cy + .8, 2.52), (cx + .95 + q, cy + 1.3, 2.52), .03, rs.wood(1))
    skirt(cx - 1.42, cy - 1.42, cx + 1.42, cy + 1.42, 36, .06)

@true
def casa_steppa(kind=0):
    cx, cy = .5, -.5; ger(cx - .08, cy + .08, .7, .52, .5, FELT(kind), (RED(), ENAMEL(), GREEN())[kind])
    rod((cx + .2, cy + .28, .8), (cx + .2, cy + .28, 1.3), .03, rs.iron(), verts=8)
    if kind == 0:                                     # il carro
        x, y = cx + .74, cy - .62; box(x, y, .16, .3, .46, .03, rs.wood(1)); 
        for s in (-1, 1): bo.wheel((x + s * .19, y + .05, .14), (1, 0, 0), .14); beam((x + s * .1, y - .22, .18), (x + s * .1, y - .5, .05), .025, rs.wood(0)); box(x + s * .14, y, .19, .02, .46, .1, rs.wood(2))
        ed.sack(x - .05, y + .1, .19); ed.sack(x + .06, y - .04, .19)
    elif kind == 1:                                   # pelli a stendere
        for q in (0, .56): rod((cx - .84 + q, cy - .86, 0), (cx - .84 + q, cy - .86, .5), .02, rs.wood(1))
        beam((cx - .88, cy - .86, .48), (cx - .24, cy - .86, .48), .02, rs.wood(0)); drape(cx - .68, cy - .87, .47, .2, .34, rs.cloth('pelle', (138, 98, 62))); drape(cx - .42, cy - .87, .47, .2, .3, rs.cloth('pelle2', (104, 76, 54))); barrel(cx + .74, cy - .5)
    else:
        for i in range(9): a = -1.2 + i * .28; rod((cx - .08 + math.cos(a) * .98, cy + .02 + math.sin(a) * .98, 0), (cx - .08 + math.cos(a) * .98, cy + .02 + math.sin(a) * .98, .3), .018, rs.wood(i % 3), verts=5)
        for z in (.1, .22):
            for i in range(8): a, b = -1.2 + i * .28, -.92 + i * .28; rod((cx - .08 + math.cos(a) * .98, cy + .02 + math.sin(a) * .98, z), (cx - .08 + math.cos(b) * .98, cy + .02 + math.sin(b) * .98, z), .012, rs.wood(1), verts=4)
        logs(cx - .7, cy - .76, 3, .4)

@true
def caserma_steppa():
    cx, cy = .5, -.5; ger(cx - .34, cy + .36, .54, .46, .42, FELT(1), RED()); ger(cx + .56, cy + .5, .38, .38, .32, FELT(2), ENAMEL()); racks(cx - .84, cy - .64, 6, True); tug(cx + .16, cy - .3, 1.45)
    for q in (0, .66): rod((cx + .24 + q, cy - .62, 0), (cx + .24 + q, cy - .62, .36), .028, rs.wood(1), verts=7)       # la stanga dei cavalli
    beam((cx + .18, cy - .62, .34), (cx + .96, cy - .62, .34), .035, rs.wood(0))
    for q in (.36, .7): lathe(cx + q, cy - .62, [(.1, .36), (.085, .42), (.004, .43)], m=rs.cloth('sella', (118, 62, 40)), n=12)
    box(cx + .55, cy - .84, 0, .5, .16, .12, rs.wood(1)); box(cx + .55, cy - .84, .1, .44, .1, .03, rs.mat('fieno', (164, 140, 78), noise=.5)); bo.quintain(cx - .02, cy - .78)

FOLK = {'Ottomani': (rocca_ottomani, casa_ottomani, caserma_ottomani), 'Nord': (rocca_nord, casa_nord, caserma_nord), 'Steppa': (rocca_steppa, casa_steppa, caserma_steppa)}
def jobs():
    out = {}
    for folk, (keep, home, barracks) in FOLK.items():
        out['rocca' + folk] = keep; out['caserma' + folk] = barracks
        for i in range(3): out[f'casa{folk}{i or ""}'] = lambda f=home, i=i: f(i)
    return out
