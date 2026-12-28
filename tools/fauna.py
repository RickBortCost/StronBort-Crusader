"""Gli animali del bosco e dei monti: cervo, cerva, cinghiale, lupo, aquila. Come il cane (cane.py): un campo di distanza fatto di muscoli
fusi con dolcezza, le zampe che girano sulla spalla e sull'anca. Più i fiori di campo e i tronchi caduti."""
import math
import numpy as np
import cane
import edifici as ed
from edifici import moving
from cane import A, cone, melt, surface, wave

rs = None
side = lambda v, y: v + A(0, y, 0)
mix = lambda c, to, k: c + (np.array(to) - c) * np.clip(k, 0, 1)[:, None]
TURN = None                    # chi è a terra si corica su un fianco
def lie(P, N=None):
    if TURN is None: return (P, N) if N is not None else P
    R, o = TURN; Q = P @ R.T + o
    return (Q, N @ R.T) if N is not None else Q

def lay(f, lo, hi, h, coat, fur=.0014):
    g = lambda p: f(p) + fur * (wave(p, 90, 2) + .6 * wave(p, 210, 4)); V, N, F = surface(g, np.array(lo, float), np.array(hi, float), h)
    C = np.clip(coat(V, N) * (1 + .13 * wave(V, 230, 5) + .09 * wave(V, 470, 9))[:, None], .01, 1) ** 2.2 * 1.25
    T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]).reshape(-1); m = ed.info(rs.mat('pelo', (128, 96, 62), rough=.8, noise=.5, scale=60)); uv = np.stack([V[:, 0] + V[:, 1], V[:, 2]], 1) * m['repeat'] * 3
    P, M = lie(V, N); ed.push(P[T], M[T], uv[T], m['sheet'] | int(m['contrast'] * 60) << 8, C[T])

def rod(a, b, r, m, r2=None): ed.rod(tuple(lie(A(*a))), tuple(lie(A(*b))), r, m, r2, 6)
def ball(m, c, r): rs.prim('ico_sphere', m, tuple(lie(A(*c))), r, subdivisions=2, radius=1)
HORN = lambda: rs.mat('corno', (150, 122, 86), rough=.6, noise=.4, scale=30)
NOSE = lambda: rs.mat('naso', (20, 16, 15), rough=.35, noise=.1)

def leg(points, radii, pivot, phase, coat, k, rate, swing, h, hoof=True):
    pts = [A(*p) for p in points]
    def f(p):
        w = [cone(p, a, b, r, t) for (a, b), (r, t) in zip(zip(pts, pts[1:]), zip(radii, radii[1:]))]
        return melt(w, k)
    lo, hi = np.min(pts, 0) - max(radii) * 1.6, np.max(pts, 0) + max(radii) * 1.6
    def make():
        lay(f, lo, hi, h, coat, .0008)
        if hoof: e = pts[-1]; rod(e + A(.004, 0, .012), e + A(.012, 0, -.016), radii[-1] * 1.25, NOSE(), radii[-1] * 1.35)
    if phase is None: return make()
    with moving('dondola', pivot, (0, 1, 0), swing, rate, phase): make()

def antlers(s, aim, up, big=1.):
    """Il palco: due stanghe arcuate con le punte."""
    m = HORN()
    for e in (-1, 1):
        o = side(s - aim * .012 + up * .038, e * .02); line = [o, o + A(-.05, e * .055, .07) * big, o + A(-.075, e * .125, .16) * big, o + A(-.045, e * .16, .26) * big, o + A(.0, e * .15, .335) * big]
        for i, (a, b) in enumerate(zip(line, line[1:])): rod(a, b, .0125 - i * .002, m, .0105 - i * .002)
        for at, d in ((0, (.095, .03, .035)), (1, (.1, .035, .05)), (2, (.095, .02, .07)), (3, (.06, .055, .055)), (3, (-.045, .035, .075))):
            q = line[at] + (line[at + 1] - line[at]) * .35; rod(q, q + A(d[0], d[1] * e, d[2]) * big, .0085, m, .0025)

DEER = {
    'passo': dict(nape=(.21, 0, .515), throat=(.335, 0, .675), skull=(.37, 0, .715), aim=(.9, 0, -.42)),
    'pascola': dict(nape=(.235, 0, .44), throat=(.375, 0, .21), skull=(.41, 0, .135), aim=(.62, 0, -.78)),
    'terra': dict(nape=(.215, 0, .5), throat=(.37, 0, .6), skull=(.41, 0, .625), aim=(.86, 0, -.5)),
}
def deer(pose='passo', stag=True):
    global TURN
    q = {k: A(*v) for k, v in DEER[pose].items()}; aim = q['aim'] / np.linalg.norm(q['aim']); up = A(-aim[2], 0, aim[0]); s = q['skull']; big = 1.06 if stag else .9
    if pose == 'terra':
        R = np.array([[1, 0, 0], [0, 0, 1.], [0, -1., 0]]); TURN = (R, A(0, -.3, .1))      # sul fianco
    chest, rib, belly, hip = A(.15, 0, .43), A(.03, 0, .43), A(-.11, 0, .445), A(-.23, 0, .455); muzzle = s + aim * .125
    base, dark, pale = np.array((.425, .305, .205) if stag else (.48, .36, .25)), (.2, .14, .1), (.74, .65, .53)
    def coat(V, N):
        c = np.tile(base, (len(V), 1)); c = mix(c, dark, (N[:, 2] - .45) * .55 * (V[:, 2] > .4)); c = mix(c, pale, (-N[:, 2] - .25) * 1.1 * (V[:, 2] > .3)); c = mix(c, dark, (.3 - V[:, 2]) * 1.6)
        c = mix(c, pale, (.085 - np.linalg.norm(V - (hip + A(-.075, 0, .02)), axis=1)) / .03)               # lo specchio chiaro dietro
        if stag and pose != 'pascola': c = mix(c, dark, .6 * (.075 - np.abs(V[:, 0] - .27)) / .05 * (V[:, 2] > .45) * (V[:, 2] < .66))      # la criniera sul collo
        return mix(c, (.13, .1, .08), (.045 - np.linalg.norm(V - muzzle, axis=1)) / .02)
    def body(p):
        o = [cone(p, chest, rib, .108, .108), cone(p, rib, belly, .108, .092), cone(p, belly, hip, .092, .098), cone(p, q['nape'] - A(.05, 0, .06), q['throat'], .082 if stag else .068, .044 if stag else .036), cone(p, A(.16, 0, .5), A(-.2, 0, .515), .045, .045)]
        for e in (-1, 1): o += [cone(p, side(A(.16, 0, .48), e * .045), side(A(.15, 0, .36), e * .055), .058, .042), cone(p, side(hip, e * .04), side(hip - A(-.02, 0, .1), e * .055), .078, .05)]
        o = melt(o, .045); h = [cone(p, s - aim * .01, s + aim * .03, .046, .038), cone(p, s + aim * .03 - up * .008, muzzle - up * .01, .034, .022)]
        for e in (-1, 1): r = side(s - aim * .02 + up * .025, e * .035); h.append(np.maximum(cone(p, r, r + A(-.035, e * .075, .03) if pose != 'pascola' else r + A(-.03, e * .075, .03), .017, .005), -1))
        return melt([o, melt(h, .016)], .025)
    lay(body, (-.36, -.16, .0 if pose == 'pascola' else .28), (.56, .16, .82), .0165, coat)
    for e in (-1, 1): ball(NOSE(), side(s + aim * .035 + up * .014, e * .032), (.0085, .0085, .0085))
    ball(NOSE(), muzzle + aim * .02 - up * .004, (.013, .016, .012))
    if stag: antlers(s, aim, up, 1 if pose != 'pascola' else .92)
    go = pose == 'passo'; still = None
    for e in (-1, 1):
        y = e * .058; bent = pose == 'terra'
        leg([(.15, y, .39), (.14, y, .25), (.152 + bent * .05, y, .13), (.145 + bent * .13, y, .022 + bent * .03)], (.046, .028, .0165, .0165), (.15, 0, .41), (.0 if e > 0 else .5) if go else still, coat, .02, 11, .42, .0125)
        leg([(-.21, y, .4), (-.19, y, .27), (-.255 + bent * .08, y, .16), (-.235 + bent * .14, y, .022 + bent * .03)], (.066, .034, .0175, .0165), (-.22, 0, .43), (.5 if e > 0 else .0) if go else still, coat, .02, 11, .42, .0125)
    t = hip + A(-.09, 0, .035)
    with moving('dondola', t, (0, 0, 1), .5, 4): lay(lambda p: melt([cone(p, t, t + A(-.035, 0, -.055), .02, .01)], .01), t - .08, t + .05, .0125, lambda V, N: np.tile((.6, .47, .33), (len(V), 1)))
    TURN = None

def boar(pose='passo'):
    """Cinghiale: tutto davanti, la cresta di setole, le zanne."""
    global TURN
    root = pose == 'fruga'; aim = A(.72, 0, -.69) if root else A(.93, 0, -.37); aim /= np.linalg.norm(aim); up = A(-aim[2], 0, aim[0]); s = A(.235, 0, .215) if root else A(.25, 0, .27); snout = s + aim * .15
    if pose == 'terra': TURN = (np.array([[1, 0, 0], [0, 0, 1.], [0, -1., 0]]), A(0, -.2, .1))
    base, dark, pale = np.array((.235, .19, .155)), (.09, .075, .065), (.42, .36, .29)
    def coat(V, N):
        c = np.tile(base, (len(V), 1)); c = mix(c, dark, (N[:, 2] - .2) * .8); c = mix(c, pale, .24 * (wave(V, 60, 1) + .7 * wave(V, 150, 3) > .22)); c = mix(c, dark, (.13 - V[:, 2]) * 9)
        return mix(c, pale, (.06 - np.linalg.norm(V - (s + aim * .05 - up * .03), axis=1)) / .05 * .6)
    def body(p):
        o = [cone(p, A(.13, 0, .27), A(.0, 0, .255), .125, .115), cone(p, A(.0, 0, .255), A(-.18, 0, .25), .115, .088), cone(p, A(.13, 0, .35), A(-.17, 0, .3), .05, .035), cone(p, A(.13, 0, .28), s, .11, .07), cone(p, s, snout, .062, .028)]
        for e in (-1, 1): o += [cone(p, side(A(.14, 0, .27), e * .05), side(A(.13, 0, .17), e * .06), .065, .045), cone(p, side(A(-.18, 0, .25), e * .04), side(A(-.17, 0, .16), e * .055), .068, .042)]
        o = melt(o, .04); r = [side(s - aim * .02 + up * .045, e * .045) for e in (-1, 1)]
        return melt([o] + [cone(p, k, k + A(-.012, e * .022, .062), .02, .006) for k, e in zip(r, (-1, 1))], .012)
    lay(body, (-.3, -.16, .0 if root else .1), (.45, .16, .47), .015, coat, .003)
    m = rs.mat('setola', (38, 32, 28), rough=.9, noise=.3)
    for i in range(26): x = .2 - i * .0145; z = .395 - max(0, .1 - x) * .2; rod((x, 0, z - .02), (x - .02, ((i * 7) % 5 - 2) * .004, z + .022 + (i % 3) * .006), .0045, m, .001)
    t = rs.mat('zanna', (222, 212, 188), rough=.45, noise=.2)
    for e in (-1, 1): o = side(snout - aim * .035 - up * .012, e * .024); rod(o, o + A(.006, e * .016, .012), .005, t); rod(o + A(.006, e * .016, .012), o + A(.0, e * .021, .034), .005, t, .0015); ball(NOSE(), side(s + aim * .035 + up * .032, e * .043), (.006, .006, .006))
    ball(rs.mat('grugno', (70, 52, 46), rough=.5, noise=.2), snout + aim * .022, (.013, .022, .02))
    go = pose == 'passo'
    for e in (-1, 1):
        y = e * .062
        leg([(.13, y, .2), (.125, y, .12), (.132, y, .06), (.135, y, .02)], (.045, .026, .0165, .017), (.13, 0, .22), (.0 if e > 0 else .5) if go else None, coat, .02, 14, .46, .012)
        leg([(-.17, y, .2), (-.155, y, .13), (-.19, y, .075), (-.175, y, .02)], (.05, .028, .017, .017), (-.17, 0, .22), (.5 if e > 0 else .0) if go else None, coat, .02, 14, .46, .012)
    q = A(-.262, 0, .27)
    with moving('dondola', q, (0, 0, 1), .6, 6): rod(q, q + A(-.03, 0, -.07), .007, m, .005); rod(q + A(-.03, 0, -.07), q + A(-.032, 0, -.105), .009, m, .002)
    TURN = None

def wolf(pose='passo'):
    """Il lupo viene dal cane: più alto, asciutto, il muso lungo, la coda folta, il manto grigio."""
    base, dark, pale = np.array((.44, .415, .38)), (.13, .125, .12), (.72, .69, .63); sit = pose == 'seduto'; q = {k: A(*v) for k, v in cane.POSE[pose].items()}; aim = q['aim'] / np.linalg.norm(q['aim']); up = A(-aim[2], 0, aim[0]); s = q['skull']; muzzle = s + aim * .09
    def coat(V, N):
        c = np.tile(base, (len(V), 1)); c = mix(c, dark, (N[:, 2] - .2) * .7 * (V[:, 2] > .12)); c = mix(c, pale, (-N[:, 2] - .05) * .9); c = mix(c, (.5, .42, .33), (.13 - V[:, 2]) * 6)
        c = mix(c, pale, (.05 - np.linalg.norm(V - (s + aim * .04 - up * .022), axis=1)) / .02); return mix(c, dark, .22 * (wave(V, 120, 1) > .15))
    def body(p):
        o = [cone(p, q['chest'] + A(.0, 0, .004), q['rib'], .05, .047), cone(p, q['rib'], q['belly'], .047, .034), cone(p, q['belly'], q['hip'], .034, .042), cone(p, q['nape'], q['hip'] + A(0, 0, .022), .032, .024), cone(p, q['nape'] - A(.012, 0, .012), q['throat'], .056, .037), cone(p, q['chest'] + A(.014, 0, .02), q['throat'] - up * .012, .046, .03)]
        for e in (-1, 1): o += [cone(p, side(q['chest'] + A(0, 0, .024), e * .024), side(q['chest'] - A(0, 0, .022), e * .03), .025, .02), cone(p, side(q['hip'], e * .02), side(q['hip'] - A(-.012, 0, .03), e * .026), .03, .025)]
        h = [cone(p, s - aim * .01, s + aim * .012, .029, .026), cone(p, s + aim * .018 - up * .007, muzzle - up * .011, .02, .0105)]
        h = melt(h, .01)
        for e in (-1, 1): r = side(s - aim * .012 + up * .02, e * .017); h = melt([h, cone(p, r, r + up * .031 + A(0, e * .006, 0), .0105, .002)], .006)
        return melt([melt(o, .022), h], .014)
    lay(body, (-.2, -.08, .0 if sit else .12), (.32, .08, .41), .0085, coat, .0016)
    ball(NOSE(), muzzle + aim * .008 - up * .008, (.006, .0075, .006))
    for e in (-1, 1): ball(rs.mat('ambra', (190, 140, 50), rough=.3, noise=.1), side(s + aim * .025 + up * .006, e * .016), (.004, .004, .004))
    for e in (-1, 1):
        y = e * .031; x, z = q['chest'][0], q['chest'][2]
        leg([(x, y, z - .005), (x - .014, y, .122), (x - .004, y, .056), (x + .006, y, .011)], (.026, .017, .0105, .011), (x, 0, z), None if sit else (.0 if e > 0 else .5), coat, .012, 16, .46, .0075, False)
        x, z = q['hip'][0], q['hip'][2]
        leg([(x + .004, y, z + .004), (x + .078, y * 1.5, .085), (x + .02, y * 1.5, .022), (x + .092, y * 1.55, .011)] if sit else [(x + .004, y * .9, z - .012), (x + .026, y * 1.05, .125), (x - .028, y, .07), (x - .01, y, .011)], (.036, .021, .0105, .011), (x, 0, z), None if sit else (.5 if e > 0 else .0), coat, .012, 16, .46, .0075, False)
    h = q['hip']; line = [h + A(-.03, 0, .01), h + A(-.07, 0, -.022), h + A(-.092, 0, -.075), h + A(-.1, 0, -.115)] if not sit else [h + A(-.03, 0, -.03), h + A(-.066, 0, -.045), h + A(-.105, .012, -.05), h + A(-.145, .034, -.05)]
    with moving('dondola', line[0], (0, 0, 1), .22, 5): lay(lambda p: melt([cone(p, a, b, r, t) for (a, b), (r, t) in zip(zip(line, line[1:]), ((.014, .02), (.02, .019), (.019, .006)))], .012), np.min(line, 0) - .035, np.max(line, 0) + .035, .0085, coat, .002)

def eagle():
    """L'aquila, ad ali aperte: penne remiganti sfrangiate, coda a ventaglio, capo dorato."""
    dark, gold = np.array((.2, .145, .1)), (.55, .4, .2)
    coat = lambda V, N: mix(mix(np.tile(dark, (len(V), 1)), gold, (V[:, 0] - .09) * 12), (.36, .27, .19), .5 * (wave(V, 160, 2) > .2))
    lay(lambda p: melt([cone(p, A(.07, 0, 0), A(-.09, 0, 0), .038, .024), cone(p, A(.08, 0, .006), A(.135, 0, .012), .028, .02)], .02), (-.14, -.06, -.06), (.18, .06, .06), .008, coat)
    beak = rs.mat('becco', (206, 160, 60), rough=.4, noise=.2); rod((.148, 0, .012), (.176, 0, -.002), .009, beak, .002)
    m = [rs.mat('penna0', (62, 46, 33), rough=.8, noise=.4, scale=50), rs.mat('penna1', (84, 64, 46), rough=.8, noise=.4, scale=50)]
    def feather(a, b, w, k):
        a, b = A(*a), A(*b); d = (b - a) / np.linalg.norm(b - a); u = np.cross(d, A(0, 0, 1)); u /= np.linalg.norm(u); K = [a - u * w * .5, a + u * w * .5, b + u * w * .42 - d * w * .4, b, b - u * w * .42 - d * w * .4]
        for f in (1, -1):
            P = np.array([K[i] for i in ((0, 1, 2, 0, 2, 3, 0, 3, 4) if f > 0 else (2, 1, 0, 3, 2, 0, 4, 3, 0))]); n = np.cross(P[1] - P[0], P[2] - P[0]); n /= np.linalg.norm(n); i = ed.info(m[k % 2]); ed.push(P + n * .001, np.tile(n, (9, 1)), P[:, :2] * 8, i['sheet'], np.array(i['tint']))
    for i in range(7): t = (i - 3) * .13; feather((-.09, (i - 3) * .008, .002), (-.09 - math.cos(t) * .13, math.sin(t) * .13, .0), .036, i)
    for e in (-1, 1):
        with moving('dondola', (0, e * .03, .01), (1, 0, 0), .11 * e, 1.6):
            for i in range(17):
                f = i / 16; root = A(.055 - f * .03 - max(0, f - .6) * .05, e * (.03 + f * .3), .012 + f * .02); a = -.05 + f ** 2.2 * 1.35; L = .13 + .1 * f; feather(root, root + A(-math.cos(a) * L, e * math.sin(a) * L, .012 + f * .02), .034, i)
            for i in range(9): f = i / 8; feather((.075 - f * .03, e * (.03 + f * .27), .02 + f * .02), (.0 - f * .02, e * (.04 + f * .28), .022 + f * .02), .044, i + 1)
            rod((.06, e * .02, .012), (.045, e * .2, .026), .015, m[1], .011); rod((.045, e * .2, .026), (.0, e * .34, .034), .011, m[1], .005)

def flowers(k):
    """Un cespo di fiori di campo: papaveri e fiordalisi, o margherite e ranuncoli."""
    r = np.random.default_rng(40 + k); stem = rs.mat('stelo', (112, 138, 66), rough=.9, noise=.4); tint = [((178, 34, 24), (62, 74, 150)), ((222, 216, 200), (206, 166, 44)), ((128, 70, 140), (214, 208, 190))][k]; m = [rs.mat(f'petalo{k}{i}', c, rough=.8, noise=.25) for i, c in enumerate(tint)]; heart = rs.mat('cuore', (70, 54, 22), rough=.9)
    for i in range(20):
        a, d = r.uniform(0, 6.28), r.uniform(0, 1) ** .6 * .42; x, y = math.cos(a) * d, math.sin(a) * d; h = r.uniform(.1, .2); top = A(x + r.uniform(-.03, .03), y + r.uniform(-.03, .03), h); ed.rod((x, y, 0), tuple(top), .0035, stem, .0025)
        for j in range(2): b = r.uniform(0, 6.28); ed.rod((x, y, .005), (x + math.cos(b) * .05, y + math.sin(b) * .05, h * r.uniform(.3, .7)), .005, stem, .001)
        q = m[int(r.uniform() > .6)]; n = 5; w = r.uniform(.028, .042); info = ed.info(q)
        for j in range(n):
            b, c = j * math.tau / n, (j + 1) * math.tau / n; p = lambda t, l, z: top + A(math.cos(t) * l, math.sin(t) * l, z); P = np.array([top, p(b, w, .007), p((b + c) / 2, w * 1.35, .012), top, p((b + c) / 2, w * 1.35, .012), p(c, w, .007)]); P = P if np.cross(P[1] - P[0], P[2] - P[0])[2] > 0 else P[::-1]; ed.push(P, np.tile((0, 0, 1.), (6, 1)), P[:, :2] * 6, info['sheet'], np.array(info['tint']) * r.uniform(.8, 1.15))
        ball(heart, top + A(0, 0, .004), (.005, .005, .004))

def log(k):
    """Un tronco caduto, col ceppo spezzato, i rami monchi, il muschio e i funghi."""
    r = np.random.default_rng(70 + k); bark, cut, moss, cap = rs.wood(0), rs.mat('cut', (176, 142, 98), scale=25), rs.mat('muschio', (74, 92, 38), rough=.95, noise=.6, scale=40), rs.mat('fungo', (170, 96, 52), rough=.6, noise=.3)
    a, b = A(-.42, .05, .085), A(.44, -.06, .065); n = 7; line = [a + (b - a) * i / n + A(0, math.sin(i * 1.7 + k) * .016, math.sin(i * 1.1) * .007) for i in range(n + 1)]
    for i, (p, q) in enumerate(zip(line, line[1:])): ed.rod(p, q, .088 - i * .0035, bark, .0845 - i * .0035, 12)
    d = (b - a) / np.linalg.norm(b - a); ed.rod(b + d * .001, b + d * .004, .055, cut, .05, 12)
    for i in range(9): t = i * .7; ed.rod(a - d * .0 + A(0, math.cos(t) * .05, math.sin(t) * .05), a - d * r.uniform(.05, .14) + A(0, math.cos(t) * .06, math.sin(t) * .06), .02, cut if i % 2 else bark, .003)
    for i in range(5): p = a + (b - a) * r.uniform(.15, .9); t = r.uniform(.3, 2.8); ed.rod(p, p + A(r.uniform(-.05, .1), math.cos(t) * .2, abs(math.sin(t)) * .2), .017, bark, .005)
    for i in range(34): p = a + (b - a) * r.uniform(0, 1); rs.prim('ico_sphere', moss, tuple(p + A(0, r.uniform(-.055, .055), .07)), (r.uniform(.02, .05), r.uniform(.015, .03), .014), subdivisions=1, radius=1)
    for i in range(8): p = a + (b - a) * r.uniform(.1, .9) + A(0, .09 * (1 if i % 2 else -1), r.uniform(.0, .05)); rs.prim('ico_sphere', cap, tuple(p), (.022, .017, .007), subdivisions=1, radius=1)

def jobs():
    out = {'cervo': lambda: deer(), 'cervop': lambda: deer('pascola'), 'cervot': lambda: deer('terra'), 'cerva': lambda: deer(stag=False), 'cervap': lambda: deer('pascola', False), 'cervat': lambda: deer('terra', False),
           'cinghiale': lambda: boar(), 'cinghialef': lambda: boar('fruga'), 'cinghialet': lambda: boar('terra'), 'lupo': lambda: wolf(), 'lupos': lambda: wolf('seduto'), 'aquila': eagle}
    return out | {f'fiori{k}': lambda k=k: flowers(k) for k in range(3)} | {f'tronco{k}': lambda k=k: log(k) for k in range(2)}
