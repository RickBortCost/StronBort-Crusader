"""Il cane da guardia: un molosso col collare a punte. Il corpo è un campo di distanza (muscoli e ossa fusi con dolcezza)
di cui si prende la superficie, più fitta dove serve; le zampe e la coda sono organi mobili."""
import math
import numpy as np
import edifici as ed
from edifici import moving

rs = None
A = lambda *p: np.array(p, float)

def cone(p, a, b, r1, r2):
    """Distanza da un segmento che si assottiglia."""
    d = b - a; t = np.clip(((p - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (r1 + (r2 - r1) * t)
def egg(p, c, r):
    r = np.array(r, float); q = (p - c) / r; k = np.linalg.norm(q, axis=-1); return (k - 1) * r.min() * np.maximum(1, k * .5 + .5) ** 0
def melt(ds, k):
    """Unione morbida di tutti i pezzi."""
    d = ds[0]
    for e in ds[1:]: h = np.clip(.5 + .5 * (e - d) / k, 0, 1); d = e * (1 - h) + d * h - k * h * (1 - h)
    return d

def surface(f, lo, hi, h):
    """Superficie dove il campo è nullo: un vertice per cubetto attraversato, un quadrato per spigolo."""
    n = [int(math.ceil((b - a) / h)) + 1 for a, b in zip(lo, hi)]; ax = [lo[i] + np.arange(n[i]) * h for i in range(3)]
    P = np.stack(np.meshgrid(*ax, indexing='ij'), -1); D = f(P); S = D < 0
    acc, cnt = np.zeros([m - 1 for m in n] + [3]), np.zeros([m - 1 for m in n])
    cut = []
    for axis in range(3):
        a = [slice(None)] * 3; b = [slice(None)] * 3; a[axis] = slice(0, -1); b[axis] = slice(1, None); a, b = tuple(a), tuple(b)
        X = S[a] != S[b]; ids = np.argwhere(X); da, db = D[a][X], D[b][X]; t = da / (da - db); q = P[a][X].copy(); q[:, axis] += t * h
        o1, o2 = [i for i in range(3) if i != axis]
        for i in (0, 1):
            for j in (0, 1):
                c = ids.copy(); c[:, o1] -= i; c[:, o2] -= j; ok = (c >= 0).all(1) & (c < np.array(acc.shape[:3])).all(1)
                np.add.at(acc, tuple(c[ok].T), q[ok]); np.add.at(cnt, tuple(c[ok].T), 1)
        cut.append((axis, ids, S[a][X]))
    on = cnt > 0; num = np.full(cnt.shape, -1); num[on] = np.arange(on.sum()); V = acc[on] / cnt[on][:, None]; F = []
    for axis, ids, inside in cut:
        o1, o2 = (axis + 1) % 3, (axis + 2) % 3; e1, e2 = np.eye(3, dtype=int)[o1], np.eye(3, dtype=int)[o2]
        c = [ids, ids - e1, ids - e1 - e2, ids - e2]; ok = np.all([(q >= 0).all(1) & (q < np.array(num.shape)).all(1) for q in c], 0)
        q = np.stack([num[tuple(k[ok].T)] for k in c], 1); q[~inside[ok]] = q[~inside[ok]][:, ::-1]; F.append(q)
    F = np.concatenate(F); F = F[(F >= 0).all(1)]
    e = h * .25; N = np.stack([f(V + d) - f(V - d) for d in np.eye(3) * e], 1); N /= np.linalg.norm(N, axis=1)[:, None] + 1e-9
    V -= N * f(V)[:, None] * .8
    return V, N, F

def wave(p, k, s): return np.sin(p[..., 0] * k + s) * np.sin(p[..., 1] * k * 1.3 + s * 2.1 + p[..., 2] * k * .5) * np.sin(p[..., 2] * k * 1.1 + s * .7)

def coat(P, N, head, muzzle):
    """Mantello fulvo tigrato: dorso scuro, ventre e piedi chiari, maschera nera."""
    base, dark, pale = np.array((.50, .385, .27)), np.array((.105, .085, .07)), np.array((.68, .575, .44)); n = len(P); c = np.tile(base, (n, 1))
    mix = lambda c, to, k: c + (to - c) * np.clip(k, 0, 1)[:, None]
    c = mix(c, dark, (N[:, 2] - .15) * .95 * np.clip((P[:, 2] - .15) / .07, 0, 1)); c = mix(c, pale, (-N[:, 2] - .1) * .7)
    c = mix(c, dark, .26 * (wave(P, 95, 1) + .5 * wave(P, 210, 3) > .12)); c = mix(c, pale, (.05 - P[:, 2]) * 11)
    d = np.linalg.norm(P - muzzle, axis=1); c = mix(c, dark * .75, (.062 - d) / .022)
    return np.clip(c * (1 + .16 * wave(P, 420, 5) + .1 * wave(P, 800, 9))[:, None], .01, 1) ** 2.2 * 1.25

def lay(f, lo, hi, h, head, muzzle, fur=.0007, tint=None):
    g = lambda p: f(p) + fur * (wave(p, 170, 2) + .6 * wave(p, 390, 4)); V, N, F = surface(g, lo, hi, h)
    C = coat(V, N, head, muzzle) if tint is None else np.tile(tint, (len(V), 1)); T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]).reshape(-1)
    m = ed.info(rs.mat('pelo', (128, 96, 62), rough=.8, noise=.5, scale=60)); uv = np.stack([V[:, 0] + V[:, 1], V[:, 2]], 1) * m['repeat'] * 3
    ed.push(V[T], N[T], uv[T], m['sheet'] | int(m['contrast'] * 60) << 8, C[T] * np.array((1, 1, 1)))

POSE = {
    'passo': dict(chest=(.075, 0, .187), rib=(0, 0, .197), belly=(-.075, 0, .206), hip=(-.128, 0, .207), nape=(.1, 0, .23), throat=(.166, 0, .288), skull=(.19, 0, .306), aim=(.998, 0, -.17)),
    'seduto': dict(chest=(.052, 0, .182), rib=(.008, 0, .148), belly=(-.035, 0, .105), hip=(-.064, 0, .072), nape=(.066, 0, .235), throat=(.108, 0, .305), skull=(.128, 0, .33), aim=(.995, 0, -.1)),
    'mangia': dict(chest=(.07, 0, .172), rib=(-.002, 0, .19), belly=(-.075, 0, .205), hip=(-.128, 0, .207), nape=(.105, 0, .19), throat=(.168, 0, .12), skull=(.188, 0, .093), aim=(.66, 0, -.75)),
}
def dog(pose='passo'):
    q = {k: A(*v) for k, v in POSE[pose].items()}; aim = q['aim'] / np.linalg.norm(q['aim']); up = A(-aim[2], 0, aim[0]); s = q['skull']; muzzle = s + aim * .072 - up * .017; sit = pose == 'seduto'
    side = lambda v, y: v + A(0, y, 0)
    def body(p):
        along = lambda a, b: cone(p, a, b, .0, .0)
        out = [cone(p, q['chest'] + A(.004, 0, .004), q['rib'], .058, .054), cone(p, q['chest'] - A(-.006, 0, .02), q['rib'] - A(0, 0, .012), .043, .042), cone(p, q['rib'], q['belly'], .053, .039), cone(p, q['belly'], q['hip'], .039, .045),
               cone(p, q['nape'], q['hip'] + A(.0, 0, .022), .034, .024), cone(p, q['nape'] - A(.018, 0, .012), q['throat'], .051, .034), cone(p, q['chest'] + A(.012, 0, .015), q['throat'] - up * .012, .046, .026)]
        for e in (-1, 1): out += [cone(p, side(q['chest'] + A(.0, 0, .028), e * .028), side(q['chest'] + A(.0, 0, -.022), e * .036), .028, .023), cone(p, side(q['hip'], e * .024), side(q['hip'] - A(-.012, 0, .03), e * .03), .032, .027)]
        out = melt(out, .022)
        # il cranio largo, lo stop, il muso corto e le labbra pendenti
        h = [cone(p, s - aim * .012, s + aim * .012, .0315, .029), cone(p, s + aim * .022 - up * .009, s + aim * .058 - up * .012, .0215, .0165), cone(p, s + aim * .014 - up * .02, s + aim * .05 - up * .027, .014, .009)]
        for e in (-1, 1): h += [cone(p, side(s + aim * .006 - up * .008, e * .019), side(s + aim * .026 - up * .014, e * .013), .016, .012), cone(p, side(s + aim * .04 - up * .02, e * .009), side(s + aim * .052 - up * .024, e * .008), .0105, .008)]
        h = melt(h, .01)
        for e in (-1, 1): h = np.minimum(h, melt([cone(p, side(s - aim * .008 + up * .024, e * .023), side(s - aim * .004 - up * .004, e * .0385), .0085, .0095), cone(p, side(s - aim * .012 + up * .02, e * .028), side(s + aim * .008 - up * .012, e * .037), .006, .006)], .008))
        return melt([out, h], .012)
    # il torso è fermo
    lay(body, (-.2, -.075, .0 if pose == 'mangia' or sit else .13), (.3, .075, .4), .0062, s, muzzle)
    nose = rs.mat('naso', (20, 16, 15), rough=.35, noise=.1); rs.prim('ico_sphere', nose, tuple(s + aim * .0755 - up * .006), (.0062, .0085, .006), subdivisions=2, radius=1)
    for e in (-1, 1): rs.prim('ico_sphere', nose, tuple(side(s + aim * .0275 + up * .0055, e * .0165)), (.0042, .0042, .0042), subdivisions=2, radius=1)
    # il collare di cuoio con le punte: difende la gola dai lupi
    c = q['nape'] * .36 + q['throat'] * .64; d = q['throat'] - q['nape']; d /= np.linalg.norm(d); u = A(0, 1, 0); v = np.cross(d, u); hide, iron = rs.mat('cuoio', (92, 58, 36), noise=.4, scale=26), rs.iron()
    ringp = [c - v * .002 + (u * math.cos(t) * .043 + v * math.sin(t) * .049) for t in np.linspace(0, math.tau, 19)]
    for a, b in zip(ringp, ringp[1:]): ed.rod(a - (b - a) * .08, b + (b - a) * .08, .0078, hide)
    for i in range(0, 18, 2): o = (ringp[i] - c); o /= np.linalg.norm(o); ed.rod(ringp[i], ringp[i] + o * .021, .0044, iron, .0006, 6)
    # le zampe: ognuna gira sulla spalla o sull'anca
    def leg(points, radii, pivot, phase, k=.012):
        pts = [A(*p) for p in points]; y = pts[0][1]
        def f(p):
            w = [cone(p, a, b, r, t) for (a, b), (r, t) in zip(zip(pts, pts[1:]), zip(radii, radii[1:]))]
            toes = [cone(p, side(pts[-1], j * .0065) - A(.004, 0, 0), side(pts[-1], j * .0075) + A(.0125, 0, -.001), .0072, .0058) for j in (-1, 0, 1)]
            return melt(w + toes, k)
        lo, hi = np.min(pts, 0) - .045, np.max(pts, 0) + .045; lo[2] = max(lo[2], -.004)
        if phase is None: lay(f, lo, hi, .0055, s, muzzle, .0005); return
        with moving('dondola', pivot, (0, 1, 0), .46, 16, phase): lay(f, lo, hi, .0055, s, muzzle, .0005)
    go = pose == 'passo'
    for e in (-1, 1):
        y = e * .036; x, z = (q['chest'][0], q['chest'][2]); low = z - .187
        if pose == 'mangia': leg([(x, y, z - .005), (x - .006, y * 1.05, .112), (x + .016, y * 1.15, .052), (x + .03, y * 1.2, .011)], (.028, .0185, .0125, .0125), None, None)
        else: leg([(x, y, z - .005), (x - .016, y, .122), (x - .006, y * .97, .056), (x + .002, y * .97, .011)], (.028, .0195, .0125, .0125), (x, 0, z), (.0 if e > 0 else .5) if go else None)
        x, z = q['hip'][0], q['hip'][2]
        if sit: leg([(x + .004, y * 1.0, z + .004), (x + .078, y * 1.5, .085), (x + .02, y * 1.5, .022), (x + .092, y * 1.55, .011)], (.041, .026, .0125, .0125), None, None, .016)
        else: leg([(x + .004, y * .9, z - .012), (x + .026, y * 1.05, .125), (x - .024, y, .07), (x - .01, y, .011)], (.037, .0235, .0125, .012), (x, 0, z), (.5 if e > 0 else .0) if go else None)
    # la coda
    h = q['hip']; line = [h + A(-.03, 0, .016), h + A(-.066, 0, -.002), h + A(-.09, 0, -.034), h + A(-.112, 0, -.05)] if not sit else [h + A(-.03, 0, -.03), h + A(-.066, 0, -.05), h + A(-.105, .012, -.058), h + A(-.135, .034, -.0585)]
    tail = lambda p: melt([cone(p, a, b, r, t) for (a, b), (r, t) in zip(zip(line, line[1:]), ((.013, .0125), (.0125, .011), (.011, .0055)))], .01)
    with moving('dondola', line[0], (0, 0, 1), .34 if not sit else .18, 9 if go else 5): lay(tail, np.min(line, 0) - .025, np.max(line, 0) + .025, .0055, s, muzzle, .0012)
    if pose == 'mangia':
        meat, bone = rs.mat('carne', (128, 38, 30), rough=.4, noise=.5, scale=30), rs.mat('osso', (206, 194, 166), rough=.6, noise=.3); o = muzzle + aim * .02; o[2] = .016
        rs.prim('ico_sphere', meat, tuple(o), (.03, .022, .016), subdivisions=2, radius=1); ed.rod(o - A(0, .055, 0), o + A(0, .05, 0), .006, bone)
        for e in (-1, 1): rs.prim('ico_sphere', bone, tuple(o + A(.004, e * .054, 0)), (.0085, .0085, .0085), subdivisions=2, radius=1)
