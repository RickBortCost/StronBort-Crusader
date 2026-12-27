"""Mura, porte e torri dei popoli lontani: pietra chiara e merli a punta, terrapieni con tronchi, carri incatenati.

Quote e ingombri sono quelli delle mura comuni (rs.WALK, rs.GATE, rs.KEEPTOP): gli uomini ci camminano sopra allo stesso modo.
I nomi: muro5mNord, porta0bSteppa, torreOttomani (render.ts, `buildingName`).
"""
import math, random
import numpy as np
import render_sprites as rs
import edifici as ed
import botteghe as bo
from edifici import rod, beam, box, slab, shell, G_, place, side, course, rock, slit, door, skirt, panel, tris
from edifici import rnd
from popoli import true, lathe, dome, pomo, dragon, shield, boards, tug, TAR, BRASS, ENAMEL, RED, FELT

H, W, P = rs.WALK, .2, .28
A, SPRING, D = .29, .74, .32
FAR = {0: -1, 1: 1, 2: 1, 3: -1}
BRICK = lambda: rs.mat('mattone', (120, 74, 56), rough=.9, noise=.5, scale=30)
WICKER = lambda i=0: rs.mat(f'wood vimini{i}', ((150, 118, 74), (128, 98, 60))[i % 2], noise=.6, scale=30)

def arms(mask):
    """I bracci di un nodo: asse, verso, inizio e fine."""
    for i in range(4):
        if mask & (1 << i): f = FAR[i]; yield 0 if i in (0, 2) else 1, f, *((P - .01, .5) if f > 0 else (-.5, -P + .01))
STRAIGHT = {5: 0, 10: 1}

# ---------------------------------------------------------------- Ottomani
LIGHT = np.array((1.24, 1.17, 1.05))
def pale(f):
    """La stessa muratura in calcare chiaro, coi merli a punta."""
    def g(*a):
        keep = ed.push, ed.merlon, ed.swallow
        rock_ = {ed.skin('mura', b)[0] & 127 for b in (False, True)} | {ed.info(rs.stone(i))['sheet'] & 127 for i in range(5)}
        def push(Q, N, T, layer, tint): return keep[0](Q, N, T, layer, np.array(tint) * LIGHT if (np.asarray(layer).flat[0] & 127) in rock_ else tint)
        ed.push = push
        ed.merlon = lambda x, y, z, sx, sy, h, name, cap=True: spear(0 if sx > sy else 1, x if sx > sy else y, y if sx > sy else x, z, max(sx, sy) * 1.12, min(sx, sy), h * 1.35)
        ed.swallow = lambda ax, s, d, z, w, t, h, tint=1: spear(ax, s, d, z, w * 1.1, t, h * 1.12, True)
        try: return f(*a)
        finally: ed.push, ed.merlon, ed.swallow = keep
    return g
def spear(ax, s, d, z, w, t, h, tip=False):
    """Merlo a fiamma: spalle dritte e punta."""
    h *= rnd(.95, 1.04); pts = [(-w / 2, 0), (w / 2, 0), (w / 2, h * .5), (w * .36, h * .74), (0, h), (-w * .36, h * .74), (-w / 2, h * .5)]
    layer, rep, t0 = ed.skin('mura', True); t0 = t0 * rnd(.92, 1.06); at = lambda i, e: (*G_(ax, s + pts[i][0], d + e * t / 2), z + pts[i][1])
    for e in (-1, 1):
        Q = np.array([at(i, e) for k in range(1, 6) for i in (0, k, k + 1)]); N = np.tile((*G_(ax, 0, e), 0.), (len(Q), 1)); ed.push(Q, N, ed.flat_uv(Q, N, rep), layer, t0)
    for i in range(7):
        j = (i + 1) % 7; Q = np.array([at(i, -1), at(j, -1), at(j, 1), at(i, -1), at(j, 1), at(i, 1)]); a, b = pts[i], pts[j]
        n = np.array([b[1] - a[1], a[0] - b[0]]); n /= np.linalg.norm(n); N = np.tile((*G_(ax, n[0], 0), n[1]), (6, 1)); ed.push(Q, N, ed.flat_uv(Q, N, rep), layer, t0)
    if tip: rod((*G_(ax, s, d), z + h - .01), (*G_(ax, s, d), z + h + .05), .016, BRASS(), .003, 6)
def bands(ax, s0, s1, d, levels):
    """Ricorsi di mattone fra i corsi di pietra."""
    for z in levels:
        for k in (0, .032): 
            s = s0
            while s < s1 - .01: e = min(s1, s + .1 * rnd(.9, 1.1)); place(ax, (s + e) / 2, d, z + k, e - s - .006, .03, .026, BRICK(), jit=.002); s = e

@pale
def muro_ottomani(mask, grade=0):
    ed.m_muro(mask, grade)
    if mask in STRAIGHT:
        for e in (-1, 1): bands(STRAIGHT[mask], -.5, .5, e * (W + .012), (.34, .78))
        return
    for ax in (0, 1):
        for e in (-1, 1): bands(ax, -P, P, e * (P + .012), (.34, .78, 1.08))
    for ax, f, a, b in arms(mask):
        for e in (-1, 1): bands(ax, a, b, e * (W + .012), (.34, .78))
    if grade: lathe(0, 0, [(.13, H + .12), (.13, H + .3), (.16, H + .32)], 'mura', n=12); dome(0, 0, H + .32, .15, .17, n=12)

@pale
def porta_ottomani(axis, grade=0, opened=False):
    ed.m_porta(axis, grade, opened)
    for e in (-1, 1):
        place(axis, 0, e * (D + .012), 1.45, .62, .025, .13, ENAMEL(), jit=0)                    # la fascia di maioliche
        for i in range(7): place(axis, -.27 + i * .09, e * (D + .028), 1.48, .045, .012, .075, BRASS(), jit=0)
    def cap(e):                                       # ricorsi di mattone e cupole di piombo sui torrioni
        T = ed.FLANK_H
        for d in (-1, 1): bands(axis, -.2, .2, d * (ed.FLANK_D + .012), (.34, .9, 1.62)); lathe(*G_(axis, 0, d * .33), [(.13, T), (.12, T + .34), (.155, T + .37)], 'mura', n=12); dome(*G_(axis, 0, d * .33), T + .37, .145, .22, n=12)
    ed.flanks(axis, cap)

@pale
def torre_ottomani(grade=0):
    ed.m_torre(grade); cx, cy, T, R = .5, -.5, rs.KEEPTOP, .92
    for ax in (0, 1):
        for e in (-1, 1):
            c = (cy if ax == 0 else cx) + e * (R + .012); o = cx if ax == 0 else cy
            for a, b in ((-.74, -.3), (.3, .74)) if ax == 0 and e < 0 else ((-.74, .74),): bands(ax, o + a, o + b, c, (.7,))
            bands(ax, o - .74, o + .74, c, (1.36, 1.92))
    for x in (-1, 1):                                 # torrette d'angolo coi cappucci di piombo
        for y in (-1, 1):
            c = (cx + x * .9, cy + y * .9); lathe(*c, [(.05, T - .46), (.16, T - .26), (.155, T + .34), (.19, T + .37)], 'mura', n=14); dome(*c, T + .37, .18, .26 + .05 * grade, n=14)

# ---------------------------------------------------------------- Nord
def bank(ax, s0, s1, d, e, high=.3, out=.17):
    """Scarpata di terra ed erba contro i tronchi."""
    n, m = max(3, round((s1 - s0) / .1)), 4; i = ed.info(rs.mat('erba terrapieno', (74, 68, 44), rough=1, noise=.8, scale=9)); s = np.linspace(s0, s1, n + 1)
    G = np.zeros((m + 1, n + 1, 3))
    for k in range(m + 1):
        t = k / m; j = np.array([math.sin(q * 6.283 * 2 + k) * .012 for q in s]) * (0 < k < m); q = d + e * (out * (1 - t) ** .8 + .01) + j; z = high * t ** .75 + j
        G[k] = np.stack([*(G_(ax, s, q)), z], 1)
    du, dv = np.gradient(G, axis=1), np.gradient(G, axis=0); N = np.cross(du, dv); N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    if N[..., 2].mean() < 0: N = -N; G, N = G[:, ::-1], N[:, ::-1]
    ed.push(tris(G), tris(N), tris(np.stack([G[..., 0] + G[..., 1], np.linspace(0, .45, m + 1)[:, None].repeat(n + 1, 1)], 2) * i.get('repeat', 1)), i['sheet'] | int(min(1.2, i['contrast']) * 100) << 8, np.array(i['tint']))
    for k, o in ((0, -1), (-1, 1)):                  # i due fianchi, dove il terrapieno finisce
        c = np.array((*G_(ax, s0 if k == 0 else s1, d), 0.)); o = np.array((*G_(ax, o, 0), 0.))
        for u, v in zip(G[:, 0 if (G[0, 0] - c) @ (G[0, 0] - c) < (G[0, -1] - c) @ (G[0, -1] - c) else -1], G[1:, 0 if (G[0, 0] - c) @ (G[0, 0] - c) < (G[0, -1] - c) @ (G[0, -1] - c) else -1]):
            Q = np.array([c, u, v]); Q = Q if np.cross(Q[1] - Q[0], Q[2] - Q[0]) @ o > 0 else Q[[0, 2, 1]]
            ed.push(Q, np.tile(o, (3, 1)), np.stack([Q[:, 0] + Q[:, 1], Q[:, 2]], 1), i['sheet'], np.array(i['tint']) * .85)
    clod = rs.mat('dirt', (96, 78, 58), rough=1)
    for _ in range(round((s1 - s0) * 10)): t = rnd(0, .8); rs.prim('ico_sphere', clod, (*G_(ax, rnd(s0 + .04, s1 - .04), d + e * (out * (1 - t) ** .8)), high * t ** .75), (rnd(.03, .06), rnd(.03, .06), rnd(.015, .035)), subdivisions=1, radius=1)
    g = [rs.mat(f'erba{k}', c, noise=.4) for k, c in enumerate(((84, 92, 46), (108, 104, 58)))]
    for _ in range(round((s1 - s0) * 16)):
        q, t = rnd(s0 + .03, s1 - .03), rnd(0, 1); x, y = G_(ax, q, d + e * (out * (1 - t) ** .8 + .01)); z = high * t ** .75 - .01
        for _ in range(3): rod((x, y, z), (x + rnd(-.03, .03), y + rnd(-.03, .03), z + rnd(.06, .11)), .006, g[random.randrange(2)], .001, 4)

def fence(ax, s0, s1, d, z0, z1, grade, step=.1, r=.052):
    """Fila di tronchi appuntiti: con i merli uno sì e uno no è più alto."""
    n = max(1, round((s1 - s0) / step))
    for i in range(n):
        s = s0 + (i + .5) * (s1 - s0) / n; bo.trunk(*G_(ax, s, d + rnd(-.008, .008)), z1 + rnd(-.02, .03) + (.2 if grade and i % 3 else 0), r * rnd(.95, 1.05), z=z0, tip=2)
def rail(ax, s0, s1, d, zs, e, tie=True):
    for z in zs:
        beam((*G_(ax, s0, d + e * .055), z), (*G_(ax, s1, d + e * .055), z), .05, TAR())
        if tie: s = (s0 + s1) / 2; lash_(ax, s, d + e * .03, z)
def lash_(ax, s, d, z): bo.lash(*G_(ax, s, d), z, .085, (1, 0, 0) if ax == 0 else (0, 1, 0))
def hoard(ax, s0, s1, d, e, z):
    """Sporto di tavole su mensole, cogli scudi appesi."""
    n = max(1, round((s1 - s0) / .25)); q = d + e * .11
    for i in range(n + 1):
        s = s0 + .03 + (s1 - s0 - .06) * i / n; beam((*G_(ax, s, d), z - .26), (*G_(ax, s, q), z - .03), .035, TAR()); beam((*G_(ax, s, q), z - .04), (*G_(ax, s, q), z + .3), .04, TAR())
    k = max(2, round((s1 - s0) / .085))
    for i in range(k): place(ax, s0 + (i + .5) * (s1 - s0) / k, q, z - .02, (s1 - s0) / k - .006, .022, rnd(.24, .29), rs.wood(i % 3), jit=.003)
    beam((*G_(ax, s0, q + e * .02), z + .27), (*G_(ax, s1, q + e * .02), z + .27), .035, TAR())
def hang(ax, s, d, e, z, i, r=.1):
    """Uno scudo sulla faccia: `shield` guarda solo a sud e a est."""
    if (ax == 0 and e < 0) or (ax == 1 and e > 0): shield(*G_(ax, s, d + e * .02), z, 'y' if ax == 0 else 'x', i, r)

@true
def muro_nord(mask, grade=0):
    def stretch(ax, s0, s1, n=1):
        slab(*G_(ax, s0, -W - .03), *G_(ax, s1, W + .03), H, 'assi', cell=.2, amp=.004)
        for e in (-1, 1):
            fence(ax, s0, s1, e * W, .0, H + .1, grade); rail(ax, s0, s1, e * W, (.62, 1.0), e, s1 - s0 > .5); bank(ax, s0, s1, e * W, e)
            if grade == 2:
                hoard(ax, s0, s1, e * (W + .04), e, H + .03)
                for i in range(2 if s1 - s0 > .5 else 0): hang(ax, -.25 + i * .5, e * (W + .16), e, H + .14, i + mask)
    if mask in STRAIGHT: return stretch(STRAIGHT[mask], -.5, .5)
    slab(-P, -P, P, P, H + .02, 'assi')
    for ax in (0, 1):
        for e in (-1, 1): fence(ax, -P + .06, P - .06, e * P, 0, H + .16, grade, .08); rail(ax, -P - .04, P + .04, e * P, (.62, 1.04), e, False); bank(ax, -P - .06, P + .06, e * P, e, .26, .13)
    for x in (-1, 1):
        for y in (-1, 1): bo.trunk(x * P, y * P, H + .42 + .1 * grade, .075)
    if grade == 2: hang(0, 0, -P - .05, -1, 1.12, mask, .13); hang(1, 0, P + .05, 1, 1.12, mask + 1, .13)
    for ax, f, a, b in arms(mask): stretch(ax, a, b)

@true
def porta_nord(axis, grade=0, opened=False):
    ax, T = axis, rs.GATE
    for e in (-1, 1):
        for d in (-1, 1): fence(ax, *sorted((e * (A + .02), e * .5)), d * (D - .04), 0, 1.06, 0, .1, .054)
        panel(G_(ax, e * A, -D + .02), G_(ax, e * A, D - .02), 0, 1.06, 'assi', G_(ax, -e, 0), amp=.003, tint=.7)
        panel(G_(ax, e * .5, -D + .02), G_(ax, e * .5, D - .02), 0, T, 'assi', G_(ax, e, 0), amp=0, tint=.7)
        for d in (-1, 1): bo.trunk(*G_(ax, e * .46, d * D), T + .5, .07)
        bank(ax, *sorted((e * (A + .06), e * .5)), D - .02, 1, .2, .1); bank(ax, *sorted((e * (A + .06), e * .5)), -D + .02, -1, .2, .1)
    for d in (-1, 1):                                 # architrave inciso, tavolato e pali incrociati
        beam((*G_(ax, -.56, d * D), 1.1), (*G_(ax, .56, d * D), 1.1), .12, TAR())
        k = 11
        for i in range(k): place(ax, -.45 + i * .09, d * (D - .015), 1.14, .084, .03, T - 1.12, rs.wood(i % 3), jit=.003)
        for q in (-1, 1): beam((*G_(ax, q * .42, d * (D + .015)), 1.18), (*G_(ax, 0, d * (D + .015)), T - .02), .035, TAR())
        for q in (-1, 1): dragon((*G_(ax, q * .52, d * D), 1.12), G_(ax, q, 0) + (0,), .62)
        if grade: hang(ax, 0, d * (D + .02), d, 1.36, 0, .13)
        fence(ax, -.4, .4, d * (D - .03), T - .06, T + .13, grade, .1, .045)
        if grade == 2: hoard(ax, -.5, .5, d * D, d, T + .02); [hang(ax, s, d * (D + .13), d, T + .14, i + 1, .095) for i, s in enumerate((-.3, .3))]
    def tower(e):
        w, d, Q = ed.FLANK_W - .02, ed.FLANK_D - .02, ed.FLANK_H - .1; box(0, 0, .02, *G_(ax, w * 2 - .06, d * 2 - .06), Q - .04, rs.dark(), jit=0)
        for q in (-1, 1): fence(ax, -w, w, q * d, 0, Q, 0, .115, .062); fence(1 - ax, -d + .1, d - .1, q * w, 0, Q, 0, .115, .062)
        for z in (.5, 1.08, 1.66):
            for q in (-1, 1): beam((*G_(ax, -w - .08, q * (d + .06)), z), (*G_(ax, w + .08, q * (d + .06)), z), .05, TAR())
        for q in (-1, 1): bank(ax, -w, w, q * d, q, .22, .1); hang(ax, 0, q * (d + .07), q, 1.36, e + q, .13)
        ed.walkway(ax, w + .065, lambda: rs.wood(1))
        slab(*G_(ax, -w - .05, -d - .05), *G_(ax, w + .05, d + .05), Q, 'assi')
        for x in (-1, 1):
            for y in (-1, 1): beam((*G_(ax, x * w, y * d), Q - .1), (*G_(ax, x * w, y * d), Q + .34), .055, rs.wood(1))
        for q in (-1, 1): fence(ax, -w, w, q * d, Q - .04, Q + .15, grade, .1, .045)
        x, y = G_(ax, w + .1, d + .1); ed.hiproof(-x, -y, x, y, Q + .32, .5, 'wood')
        for q in (-1, 1): dragon((*G_(ax, 0, q * (d - .12)), Q + .72), (*G_(ax, 0, q), 0), .5)
    ed.flanks(ax, tower)
    for d in (-1, 1): ed.windlass(ax, d * D)
    slab(*G_(ax, -.5, -D), *G_(ax, .5, D), 1.04, 'assi'); slab(*G_(ax, -.5, -D), *G_(ax, .5, D), T, 'assi'); soffit(ax)
    gate_leaves(ax, opened)
def soffit(ax):
    """Il soffitto del passaggio, visto da sotto."""
    for i in range(5): place(ax, -.24 + i * .12, 0, 1.0, .1, D * 2 - .04, .035, rs.wood(i % 3), jit=.002)
def gate_leaves(ax, opened):
    if not opened: return bo.leaves(ax, A, SPRING, -.05 if ax == 0 else .05)
    for e in (-1, 1):
        for i in range(4): place(ax, e * (A - .025), -D + .1 + i * .11, .02, .035, .105, .78, rs.wood(i % 3), jit=.004)
        for z in (.14, .56): place(ax, e * (A - .048), -.04, z, .016, .44, .045, rs.iron())

def loop(f, x, y, z, h=.24):
    """Feritoia nel legno, con la cornice di travetti."""
    ax = 0 if f in 'yY' else 1; s, d = (x, y) if ax == 0 else (y, x); e = 1 if f in 'Yx' else -1
    place(ax, s, d + e * .02, z, .05, .03, h, rs.dark(), jit=0)
    for q in (-1, 1): place(ax, s + q * .042, d + e * .03, z - .02, .03, .045, h + .04, rs.wood(0), jit=.002)
    for q in (-.03, h): place(ax, s, d + e * .034, z + q, .15, .05, .03, rs.wood(1), jit=.002)
@true
def torre_nord(grade=0):
    cx, cy, T, R = .5, -.5, rs.KEEPTOP, .86
    shell(cx - R - .08, cy - R - .08, cx + R + .08, cy + R + .08, 0, .5, name='sassi', corners=False, foot=.08)
    boards(cx - R, cy - R, cx + R, cy + R, .46, 1.24); boards(cx - R + .03, cy - R + .03, cx + R - .03, cy + R - .03, 1.2, T)
    for z in (1.22,):                                 # la gonna di scandole fra i due ordini
        q, o = R - .02, R + .14
        for a, b, c, d in (((-o, -o), (o, -o), (q, -q), (-q, -q)), ((o, -o), (o, o), (q, q), (q, -q)), ((o, o), (-o, o), (-q, q), (q, q)), ((-o, o), (-o, -o), (-q, -q), (-q, q))):
            ed.falda((cx + a[0], cy + a[1], z), (cx + b[0], cy + b[1], z), (cx + c[0], cy + c[1], z + .2), (cx + d[0], cy + d[1], z + .2), 'scandole', .01, tint=(1.0, .86, .72))
    for f, x, y in (('y', 0, -1), ('Y', 0, 1), ('x', 1, 0), ('X', -1, 0)):
        for s in (-.42, 0, .42): loop(f, cx + x * R + (s if y else 0), cy + y * R + (s if x else 0), 1.62)
        for s in (-.42, .42):
            if f != 'y': loop(f, cx + x * R + (s if y else 0), cy + y * R + (s if x else 0), .74)
    door(cx, cy - R - .1, .03, .34, .6)
    slab(cx - R - .04, cy - R - .04, cx + R + .04, cy + R + .04, T, 'assi', cell=.3)
    keep = ed.SOUP; first = len(keep)
    for ax in (0, 1):
        for e in (-1, 1):
            fence(ax, -R + .06, R - .06, e * R, T - .14, T + .17, grade, .12, .056); rail(ax, -R - .05, R + .05, e * R, (T + .02,), e, False)
            if grade == 2:
                hoard(ax, -R, R, e * (R + .03), e, T + .02)
                for i in range(5): hang(ax, -.64 + i * .32, e * (R + .15), e, T + .14, i + ax, .12)
    for x in (-1, 1):
        for y in (-1, 1): bo.trunk(x * R, y * R, T + .46, .085, z=.3); dragon((x * (R + .02), y * (R + .02), T + .4), (x * .7, y * .7, 0), .72)
    for s in keep[first:]: s[0] += (cx, cy, 0)
    rs.banner_pole(cx - .7, cy + .7, T, .6); skirt(cx - R - .16, cy - R - .16, cx + R + .16, cy + R + .16, 34)

# ---------------------------------------------------------------- Steppa
CHAIN = lambda a, b, drop=.08, n=6: [rod(p, q, .012, rs.iron(), verts=4) for p, q in zip(*(lambda k: (k, k[1:]))([tuple(np.array(a) * (1 - t) + np.array(b) * t - (0, 0, drop * math.sin(t * math.pi))) for t in np.linspace(0, 1, n + 1)]))]
def planks(ax, s0, s1, d, z0, z1, e, felt=None):
    """Sponda di carro: tavole coricate, montanti, e magari un feltro appeso."""
    n = max(2, round((z1 - z0) / .13))
    for i in range(n):
        h = (z1 - z0) / n; z = z0 + i * h; s = (s0 + s1) / 2 + rnd(-.006, .006); place(ax, s, d, z, s1 - s0 - .004, .03, h - .007, rs.wood((i + (e > 0)) % 3), jit=.003)
    k = max(1, round((s1 - s0) / .33))
    for i in range(k + 1): s = s0 + .025 + (s1 - s0 - .05) * i / k; beam((*G_(ax, s, d + e * .025), z0 - .04), (*G_(ax, s, d + e * .025), z1 + .02), .035, rs.wood(1))
    if felt and s1 - s0 > .5:
        q = (s0 + s1) / 2; place(ax, q, d + e * .03, z1 - .44, .34, .014, .4, felt, jit=.004); place(ax, q, d + e * .038, z1 - .44, .36, .012, .035, BRASS(), jit=.002)
        for z in (.12, .24): place(ax, q, d + e * .04, z1 - z, .34, .008, .025, RED() if felt.name != RED().name else ENAMEL(), jit=0)
def mantlet(ax, s0, s1, d, z, grade):
    """Riparo di vimini: basso e continuo, o a scudi alti."""
    n = max(1, round((s1 - s0) / .25)); w = (s1 - s0) / n
    for i in range(n):
        s = s0 + (i + .5) * w; h = .15 + (.24 if grade and (i % 2 == 0 or n == 1) else 0)
        for k in range(max(2, round(h / .035))): beam((*G_(ax, s - w / 2 + .01, d + (.006 if k % 2 else -.006)), z + .018 + k * .035), (*G_(ax, s + w / 2 - .01, d + (-.006 if k % 2 else .006)), z + .018 + k * .035), .034, WICKER(k))
        for q in (-1, 0, 1): rod((*G_(ax, s + q * w * .4, d), z - .06), (*G_(ax, s + q * w * .4, d), z + h + .05), .013, rs.wood(1), .006, 5)
def spikes(ax, s0, s1, d, e, z=.62):
    """Lance puntate in fuori, fra i carri."""
    n = max(1, round((s1 - s0) / .25))
    for i in range(n):
        s = s0 + (i + .5) * (s1 - s0) / n + rnd(-.03, .03); a, b = (*G_(ax, s, d), z), (*G_(ax, s + rnd(-.03, .03), d + e * .3), z + .2); rod(a, b, .014, rs.wood(1), verts=5); v = np.array(b) - np.array(a); rod(b, tuple(np.array(b) + v * .22), .017, rs.steel(), .001, 5)

@true
def muro_steppa(mask, grade=0):
    felts = (FELT(0), RED(), FELT(1), ENAMEL())
    def wagon(ax, s0, s1, wheels):
        slab(*G_(ax, s0, -W - .03), *G_(ax, s1, W + .03), H, 'assi', cell=.2, amp=.004); place(ax, (s0 + s1) / 2, 0, .1, s1 - s0, .3, .5, rs.dark(), jit=0)
        for e in (-1, 1):
            planks(ax, s0, s1, e * W, .3, H - .02, e, random.choice(felts)); beam((*G_(ax, s0, e * (W - .02)), .27), (*G_(ax, s1, e * (W - .02)), .27), .06, rs.wood(0))
            for s in wheels: bo.wheel((*G_(ax, s, e * (W + .075)), .21), (0, 1, 0) if ax == 0 else (1, 0, 0), .21, .045, 8, 14)
            mantlet(ax, s0, s1, e * (W + .02), H, grade)
            if grade == 2: spikes(ax, s0, s1, e * (W + .02), e)
            CHAIN((*G_(ax, s0, e * (W + .05)), .5), (*G_(ax, s1, e * (W + .05)), .5), .1)
    if mask in STRAIGHT: return wagon(STRAIGHT[mask], -.5, .5, (-.27, .27))
    slab(-P, -P, P, P, H + .02, 'assi'); box(0, 0, 0, P * 1.9, P * 1.9, H - .04, rs.dark(), jit=0)
    for ax in (0, 1):
        for e in (-1, 1): planks(ax, -P, P, e * P, .02, H, e, felts[(mask + ax) % 4]); mantlet(ax, -P, P, e * (P - .01), H + .02, grade)
    for x in (-1, 1):
        for y in (-1, 1): rod((x * P, y * P, 0), (x * P, y * P, H + .3), .05, rs.wood(1), .04, 8)
    if grade: tug(0, 0, .95 if grade == 1 else 1.15, H)
    for ax, f, a, b in arms(mask): wagon(ax, a, b, ())

@true
def porta_steppa(axis, grade=0, opened=False):
    ax, T = axis, rs.GATE
    for e in (-1, 1):
        a, b = sorted((e * (A + .01), e * .5)); place(ax, (a + b) / 2, 0, 0, b - a - .02, D * 2 - .06, 1.04, rs.dark(), jit=0)
        for d in (-1, 1): planks(ax, a, b, d * (D - .02), .02, 1.06, d); bo.wheel((*G_(ax, e * .4, d * (D + .06)), .15), (0, 1, 0) if ax == 0 else (1, 0, 0), .15, .04, 6, 12)
        panel(G_(ax, e * A, -D + .02), G_(ax, e * A, D - .02), 0, 1.06, 'assi', G_(ax, -e, 0), amp=.003, tint=.8); panel(G_(ax, e * .5, -D + .02), G_(ax, e * .5, D - .02), 0, T, 'assi', G_(ax, e, 0), amp=0, tint=.8)
        for d in (-1, 1): rod((*G_(ax, e * .47, d * D), 0), (*G_(ax, e * .47, d * D), T + .1), .05, rs.wood(1), .035, 8)
    slab(*G_(ax, -.5, -D), *G_(ax, .5, D), T, 'assi'); soffit(ax)
    for d in (-1, 1):
        planks(ax, -.5, .5, d * (D - .01), 1.05, T - .02, d); place(ax, 0, d * (D + .03), 1.12, .7, .016, .34, RED(), jit=.004)
        for i in range(5): place(ax, -.26 + i * .13, d * (D + .042), 1.24, .05, .01, .1, BRASS(), (0, 0, 0), jit=.002)
        for i in range(9): place(ax, -.32 + i * .08, d * (D + .032), 1.06, .03, .014, .06, RED(), jit=.003)
        mantlet(ax, -.5, .5, d * (D - .01), T, grade)
        if grade == 2: spikes(ax, -.5, .5, d * D, d, T - .1)
        ed.windlass(ax, d * D)
    def tower(e):
        w, d, Q = ed.FLANK_W - .02, ed.FLANK_D - .02, ed.FLANK_H - .1; box(0, 0, .02, *G_(ax, w * 2 - .05, d * 2 - .05), Q - .04, rs.dark(), jit=0)
        for q in (-1, 1):
            planks(ax, -w, w, q * d, .02, .98, q); planks(1 - ax, -d, d, q * w, .02, .98, q); bo.wheel((*G_(ax, 0, q * (d + .07)), .2), (0, 1, 0) if ax == 0 else (1, 0, 0), .2, .05, 8, 16)
            place(ax, 0, q * d, .98, w * 2, .035, Q - 1.0, FELT(q % 3), jit=.008); place(1 - ax, 0, q * w, .98, d * 2, .035, Q - 1.0, FELT((e + 1) % 3), jit=.008)
            place(ax, 0, q * (d + .02), 1.2, w * 2 - .02, .012, .06, RED(), jit=.003); place(ax, 0, q * (d + .02), Q - .16, w * 2 - .02, .012, .06, ENAMEL(), jit=.003)
            beam((*G_(ax, -w - .06, q * (d + .03)), Q - .02), (*G_(ax, w + .06, q * (d + .03)), Q - .02), .06, rs.wood(0)); beam((*G_(ax, -w - .06, q * (d + .03)), .99), (*G_(ax, w + .06, q * (d + .03)), .99), .05, rs.wood(0))
            mantlet(ax, -w, w, q * d, Q, max(1, grade))
        for x in (-1, 1):
            for y in (-1, 1): rod((*G_(ax, x * w, y * d), 0), (*G_(ax, x * w, y * d), Q + .22), .045, rs.wood(1), .035, 8)
        ed.walkway(ax, w + .03, lambda: rs.wood(0))
        slab(*G_(ax, -w - .03, -d - .03), *G_(ax, w + .03, d + .03), Q, 'assi'); tug(0, 0, .62 + .08 * grade, Q, 1.1)
    ed.flanks(ax, tower)
    gate_leaves(ax, opened)

@true
def torre_steppa(grade=0):
    cx, cy, T, R = .5, -.5, rs.KEEPTOP, .84; first = len(ed.SOUP)
    box(0, 0, .1, R * 1.9, R * 1.9, T - .2, rs.dark(), jit=0)
    for ax in (0, 1):
        for e in (-1, 1):
            planks(ax, -R, R, e * R, .34, 1.12, e)
            for i in range(3): s = -.56 + i * .56; place(ax, s, e * (R - .005), 1.12, .55, .03, T - 1.14, (FELT(i), FELT((i + 1) % 3))[ax], jit=.008); place(ax, s, e * (R + .015), 1.3, .53, .012, .05, RED(), jit=.003); place(ax, s, e * (R + .015), 1.94, .53, .012, .05, ENAMEL(), jit=.003)
            for q in (-1, 1): beam((*G_(ax, q * R, e * (R + .03)), 1.16), (*G_(ax, 0, e * (R + .03)), T - .04), .045, rs.wood(1))
            beam((*G_(ax, -R - .05, e * (R + .02)), 1.12), (*G_(ax, R + .05, e * (R + .02)), 1.12), .07, rs.wood(0)); beam((*G_(ax, -R - .05, e * (R + .02)), T - .03), (*G_(ax, R + .05, e * (R + .02)), T - .03), .07, rs.wood(0))
            for s in (-.5, .5): bo.wheel((*G_(ax, s, e * (R + .09)), .3), (0, 1, 0) if ax == 0 else (1, 0, 0), .3, .06, 8, 18) if ax == 1 else None
            mantlet(ax, -R, R, e * (R + .03), T, grade)
            if grade == 2: spikes(ax, -R, R, e * R, e, T - .16)
    for x in (-1, 1):
        for y in (-1, 1): rod((x * (R + .05), y * (R + .05), 0), (x * R, y * R, T + .36), .07, rs.wood(1), .05, 8); tug(x * R, y * R, .62 + .1 * grade, T + .1)
    slab(-R - .04, -R - .04, R + .04, R + .04, T, 'assi', cell=.3); door(0, -R - .03, .03, .34, .6)
    for s in ed.SOUP[first:]: s[0] += (cx, cy, 0)
    skirt(cx - R - .08, cy - R - .08, cx + R + .08, cy + R + .08, 30)

KIT = {'Ottomani': (muro_ottomani, porta_ottomani, torre_ottomani), 'Nord': (muro_nord, porta_nord, torre_nord), 'Steppa': (muro_steppa, porta_steppa, torre_steppa)}
def jobs():
    """nome -> (nome comune, funzione): il nome comune dà misure e rovina."""
    out = {}
    for folk, (wall, gate, tower) in KIT.items():
        for g, q in enumerate(rs.GRADES):
            for k in range(16): out[f'muro{k}{q}{folk}'] = (f'muro{k}{q}', lambda f=wall, k=k, g=g: f(k, g))
            for a in (0, 1): out[f'porta{a}{q}{folk}'] = (f'porta{a}{q}', lambda f=gate, a=a, g=g: f(a, g)); out[f'porta{a}{q}{folk}A'] = (f'porta{a}{q}A', lambda f=gate, a=a, g=g: f(a, g, True))
            out[f'torre{q}{folk}'] = (f'torre{q}', lambda f=tower, g=g: f(g))
    return out
