"""Cavallo: il corpo viene da `statua.py` (scansione CC0 messa in piedi), qui ci sono scheletro, trotto, criniera, coda
e finimenti che seguono la superficie. Misure nelle unità di render_sprites (garrese a .58)."""
import math
import numpy as np
import statua

rs = None                        # render_sprites, impostato da chi lo importa
A = np.array

def loft(rings, m, n=22, power=2.0):
    """Superficie chiusa che passa per ellissi: (centro, mezza larghezza, mezza altezza)."""
    c = np.array([r[0] for r in rings], float)
    k = len(rings)
    verts, faces = [], []
    for i in range(k):
        t = c[min(k - 1, i + 1)] - c[max(0, i - 1)]
        t /= np.linalg.norm(t)
        side = np.array([0, 1.0, 0])
        up = np.cross(t, side)
        up /= np.linalg.norm(up)
        if up[2] < -1e-6 or (abs(up[2]) < 1e-6 and up[0] > 0):
            up = -up
        for j in range(n):
            a = j / n * math.tau
            ca, sa = math.cos(a), math.sin(a)
            r = (abs(ca) ** power + abs(sa) ** power) ** (-1 / power)
            verts.append(tuple(c[i] + side * ca * r * rings[i][1] + up * sa * r * rings[i][2]))
    for i in range(k - 1):
        for j in range(n):
            q = (j + 1) % n
            faces.append((i * n + j, i * n + q, (i + 1) * n + q, (i + 1) * n + j))
    faces += [tuple(range(n)), tuple(reversed(range((k - 1) * n, k * n)))]
    me = rs.mesh_from('loft', verts, faces)
    for p in me.polygons:
        p.use_smooth = True
    return rs.link(me, m, (0, 0, 0))

def bend(a, b, l1, l2, sign):
    """Articolazione intermedia di una zampa vista di lato."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    q = min(np.linalg.norm(d), (l1 + l2) * .999)
    u = d / np.linalg.norm(d)
    x = (l1 * l1 - l2 * l2 + q * q) / (2 * q)
    h = math.sqrt(max(0, l1 * l1 - x * x))
    side = np.array([-u[2], 0, u[0]]) * sign
    return a + u * x + side * h, a + u * q

def step(phase, stride, lift):
    """Dove sta lo zoccolo: appoggio lineare, poi volo. Torna (avanti, su, quanto è flesso)."""
    f = phase % 1
    if f < .5:
        return stride * (1 - 4 * f), 0.0, 0.0
    g = (f - .5) * 2
    s = g * g * (3 - 2 * g)
    return stride * (2 * s - 1), lift * math.sin(g * math.pi), math.sin(min(1, g * 1.25) * math.pi)

# --- scheletro ---
RADIUS = {'pelvis': .1, 'loin': .11, 'chest': .11, 'neck1': .09, 'neck2': .07, 'neck3': .06, 'head': .05, 'thigh': .06, 'gaskin': .032, 'hcan': .022, 'hhoof': .026,
          'scap': .04, 'fore': .028, 'fcan': .018, 'fhoof': .024}
LEG = ('thigh', 'gaskin', 'hcan', 'hhoof', 'scap', 'fore', 'fcan', 'fhoof')
_rest = {}
def rest():
    """Punti, facce, ossa (a, b) e pesi; una volta per esecuzione."""
    if _rest: return _rest
    P, F, J = statua.whole(); names, seg = [], []
    for k, r in RADIUS.items():
        if k in LEG:
            for s in (-1, 1): names.append(k + ('R' if s < 0 else 'L')); seg.append((J[k] * [1, -s, 1], r))
        else: names.append(k); seg.append((J[k], r))
    D = np.stack([statua.dist(P, q[0], q[1]) / r for q, r in seg], 1)
    for i, n in enumerate(names):                  # ogni zampa sta dalla sua parte
        if n[:-1] in LEG: D[:, i] += np.clip(P[:, 1] * (1 if n[-1] == 'R' else -1), 0, 1) * 60
    X = D - D.min(1, keepdims=True); W = np.exp(-X * 5); W[X > 1.2] = 0; W /= W.sum(1, keepdims=True)
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); n = np.bincount(E.ravel(), minlength=len(P))[:, None]
    for _ in range(14):
        s = np.zeros_like(W); np.add.at(s, E[:, 0], W[E[:, 1]]); np.add.at(s, E[:, 1], W[E[:, 0]]); W = .5 * W + .5 * s / np.maximum(n, 1)
    N = np.zeros_like(P); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for j in range(3): np.add.at(N, F[:, j], f)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    trunk = W[:, [names.index(k) for k in ('pelvis', 'loin', 'chest')]].sum(1) > .4
    table = []
    for x in np.arange(-.33, .2, .03):             # sagoma del tronco, per sella e gualdrappa
        q = P[trunk & (abs(P[:, 0] - x) < .012)]; top = q[:, 2].max(); side = q[q[:, 2] > top - .16]; mid = float(side[side[:, 1].argmax(), 2])
        table.append((float(x), mid, float(side[:, 1].max()), float(top - mid)))
    _rest.update(P=P, F=F, N=N, W=W, names=names, J={n: q for n, (q, _) in zip(names, seg)}, trunk=table)
    global TRUNK
    TRUNK = table
    return _rest

TRUNK = []
def turned(a, b, na, ang):
    """Osso che ruota nel piano della marcia attorno al suo attacco."""
    c, s = math.cos(ang), math.sin(ang); R = A([[c, 0, -s], [0, 1, 0], [s, 0, c]])
    return R, na - R @ a

def angle(v): return math.atan2(v[2], v[0])

def pose_of(pose, phase):
    """La trasformazione di ogni osso."""
    r = rest(); J, out = r['J'], {}
    walk = pose == 'walk'; bob = A([0, 0, lift(pose, phase)]); rock = math.sin(phase * 2 * math.tau) * .012 if walk else 0
    nod = math.sin(phase * 2 * math.tau + .6) * .035 if walk else 0
    pivot = J['loin'][1]
    for k in ('pelvis', 'loin', 'chest'): out[k] = turned(pivot, None, pivot + bob, rock)
    go = lambda t, p: t[0] @ p + t[1]
    last = out['chest']
    for i, k in enumerate(('neck1', 'neck2', 'neck3', 'head')):
        a = J[k][0]; last = out[k] = turned(a, None, go(last, a), rock * .5 + nod * (i + 1) / 3 * (1 if k != 'head' else .4))
    for s in 'RL':
        for fore in (True, False):
            t = phase + (0 if (s == 'L') == fore else .5)
            dx, up, fold = step(t, .13 if fore else .125, .08 if fore else .06) if walk else ((-.035, 0, 0) if s == 'R' and not fore else (0, 0, 0))
            names = ('scap', 'fore', 'fcan', 'fhoof') if fore else ('thigh', 'gaskin', 'hcan', 'hhoof')
            top, up1, can, hoof = (k + s for k in names); body = out['chest' if fore else 'pelvis']
            swing = dx * (.8 if fore else 1.1) + up * (.8 if fore else 2.2)       # spalla e coscia accompagnano il passo
            out[top] = turned(J[top][0], None, go(body, J[top][0]), rock + swing)
            elbow = go(out[top], J[up1][0]) if not fore else go(out[top], J[up1][0])
            late = max(0, (t % 1) - .36) / .14 if walk and t % 1 < .5 else 0       # il tallone si stacca prima della punta
            tilt = (-1.25 if fore else -.95) * fold - .38 * late * late
            if walk and t % 1 >= .5: tilt -= .38 * max(0, 1 - ((t % 1) - .5) * 6)
            sole = J[hoof][0] * [1, 1, 0] + [.055, 0, 0]; fet = turned(sole, None, sole + [dx, 0, up], tilt); f = go(fet, J[hoof][0])
            l1, l2 = np.linalg.norm(J[up1][1] - J[up1][0]), np.linalg.norm(J[can][1] - J[can][0])
            knee, f2 = bend(elbow, f, l1, l2, 1 if fore else -1)
            out[up1] = turned(J[up1][0], None, elbow, angle(knee - elbow) - angle(J[up1][1] - J[up1][0]))
            out[can] = turned(J[can][0], None, knee, angle(f2 - knee) - angle(J[can][1] - J[can][0]))
            out[hoof] = turned(J[hoof][0], None, f2, tilt)
    return [out[n] for n in r['names']]

class Skin:
    """Porta nella posa punti dati sul cavallo in piedi, legandoli alla pelle più vicina."""
    def __init__(self, pose, phase):
        self.r, self.t = rest(), pose_of(pose, phase); self.P = statua.skin(self.r['P'], self.r['W'], self.t)
    def __call__(self, pts, bone=None):
        pts = np.atleast_2d(A(pts, float)); r = self.r
        if bone: W = np.zeros((len(pts), len(r['names']))); W[:, r['names'].index(bone)] = 1
        else:
            near = np.concatenate([((q[:, None] - r['P'][None, ::3]) ** 2).sum(-1).argmin(1) for q in np.array_split(pts, len(pts) // 60 + 1)]); W = r['W'][near * 3]
        return statua.skin(pts, W, self.t)

def smooth_mesh(name, co, faces, m):
    me = rs.mesh_from(name, [tuple(p) for p in co], [tuple(f) for f in faces]); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return rs.link(me, m, (0, 0, 0)), me

def hide(name, colour, legsc):
    """Mantello con estremità e muso scuri e zoccoli di corno: li dicono due attributi dei punti."""
    m = rs.mat('hide ' + name, colour, rough=.7, noise=.22, scale=7, bump=.03)
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; new, join = nt.nodes.new, nt.links.new
    if 'zone' in nt.nodes: return m
    a, sep = new('ShaderNodeAttribute'), new('ShaderNodeSeparateXYZ'); a.name, a.attribute_name = 'zone', 'zone'
    join(a.outputs['Vector'], sep.inputs[0]); last = b.inputs['Base Color'].links[0].from_socket
    def blend(fac, colour, mode='MIX', amount=None):
        nonlocal last
        mix = new('ShaderNodeMix'); mix.data_type, mix.blend_type = 'RGBA', mode; sock = {s.identifier: s for s in mix.inputs}
        if amount is not None:
            k = new('ShaderNodeMath'); k.operation = 'MULTIPLY'; join(fac, k.inputs[0]); k.inputs[1].default_value = amount; fac = k.outputs[0]
        join(fac, sock['Factor_Float']); join(last, sock['A_Color']); sock['B_Color'].default_value = (*[rs.srgb(v) for v in colour], 1)
        last = next(s for s in mix.outputs if s.identifier == 'Result_Color')
    # pelo corto: fili sottili lungo il corpo, pomellature, dorso scuro e ventre chiaro
    where = new('ShaderNodeTexCoord')
    def noise(scale, stretch, detail, lo, hi):
        g, t, q = new('ShaderNodeMapping'), new('ShaderNodeTexNoise'), new('ShaderNodeMapRange'); g.inputs['Scale'].default_value = stretch
        join(where.outputs['Object'], g.inputs['Vector']); join(g.outputs['Vector'], t.inputs['Vector']); t.inputs['Scale'].default_value, t.inputs['Detail'].default_value = scale, detail
        join(t.outputs['Fac'], q.inputs['Value']); q.inputs['From Min'].default_value, q.inputs['From Max'].default_value = lo, hi; return q.outputs['Result']
    strands, spots = noise(150, (.16, 1, .45), 3, .35, .68), noise(26, (1, 1, 1), 2, .5, .68)
    back, tone = new('ShaderNodeSeparateXYZ'), new('ShaderNodeAttribute'); tone.attribute_name = 'tono'; join(tone.outputs['Vector'], back.inputs[0])
    blend(strands, [v * .55 for v in colour], amount=.6); blend(spots, [min(255, v * 1.25 + 8) for v in colour], amount=.3)
    blend(back.outputs[0], [v * .5 for v in colour], amount=.75); blend(back.outputs[1], [min(255, v * 1.2 + 26) for v in colour], amount=.5)
    for k, z in enumerate((legsc, (40, 34, 28), (12, 9, 7))): blend(sep.outputs[k], z)
    bump = new('ShaderNodeBump'); bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .35, .0015; join(strands, bump.inputs['Height'])
    if b.inputs['Normal'].links: join(b.inputs['Normal'].links[0].from_socket, bump.inputs['Normal'])
    join(bump.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(last, b.inputs['Base Color'])
    return m

EYE = A([.4735, .0385, .672])
def tones(P):
    """Quanto è scuro (dorso, incavi) e quanto chiaro (ventre, interno delle zampe) il pelo."""
    ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1); N = rest()['N']
    return np.stack([ramp(N[:, 2], .35, .95) * (P[:, 2] > .4), ramp(-N[:, 2], .1, .8) * (P[:, 2] > .28) + .5 * ramp(-N[:, 1] * np.sign(P[:, 1]), .3, .9) * (P[:, 2] < .4), np.zeros(len(P))], 1).clip(0, 1)

def zones(P):
    ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1)
    J = rest()['J']; h = J['head']; d = h[1] - h[0]; L = np.linalg.norm(d); t = (P - h[0]) @ d / L; head = (P[:, 0] > .4) & (P[:, 2] > .52)
    low = 1 - ramp(P[:, 2], .12, .25)
    muzzle = ramp(t, L * .72, L * 1.02) * .85 * head
    eye = 1 - ramp(np.minimum(np.linalg.norm((P - EYE) * [1, .7, 1.25], axis=1), np.linalg.norm((P - EYE * [1, -1, 1]) * [1, .7, 1.25], axis=1)), .008, .0125)
    return np.stack([np.maximum(low, muzzle), 1 - ramp(P[:, 2], .032, .037), eye], 1)

# --- finimenti ---
def ring(at, axis, up, n=40, part=None):
    """Il contorno del cavallo tagliato da un piano: punti attorno, da `up` girando verso la sinistra."""
    r = rest(); P = r['P']; at, axis, up = A(at, float), A(axis, float), A(up, float); axis /= np.linalg.norm(axis); up = up - axis * (up @ axis); up /= np.linalg.norm(up); side = np.cross(up, axis); side *= 1 if side[1] > 0 else -1
    k = abs((P - at) @ axis) < .004
    if part: k &= r['W'][:, [r['names'].index(x) for x in part]].sum(1) > .5
    q = P[k] - at; u, v = q @ side, q @ up; a, rad = np.arctan2(u, v), np.hypot(u, v); out = []
    for i in range(n):
        near = abs((a - i / n * math.tau + math.pi) % math.tau - math.pi) < math.tau / n * 1.2
        out.append(rad[near].max() if near.any() else np.nan)
    out = A(out); bad = np.isnan(out); out[bad] = np.interp(np.flatnonzero(bad), np.flatnonzero(~bad), out[~bad], period=n)
    out = (np.roll(out, 1) + out * 2 + np.roll(out, -1)) / 4; t = np.arange(n) / n * math.tau
    return at + side * (np.sin(t) * out)[:, None] + up * (np.cos(t) * out)[:, None]

def ribbon(skin, pts, m, wide=.011, out=.0035, closed=True, bone=None):
    """Striscia di cuoio posata sulla pelle."""
    pts = A(pts, float); n = len(pts); c = pts.mean(0); co, f = [], []
    T = np.roll(pts, -1, 0) - np.roll(pts, 1, 0) if closed else np.gradient(pts, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    r = rest(); near = ((pts[:, None] - r['P'][None]) ** 2).sum(-1).argmin(1); N = r['N'][near]; N = N - T * (N * T).sum(1)[:, None]; N /= np.linalg.norm(N, axis=1, keepdims=True); B = np.cross(T, N)
    for w, e in ((-1, -.002), (-.85, out), (.85, out), (1, -.002)): co.append(pts + B * w * wide / 2 + N * e)
    for j in range(3):
        for i in range(n if closed else n - 1): k = (i + 1) % n; f.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    return smooth_mesh('cinghia', skin(np.concatenate(co), bone), f, m)

def tack(skin, strap, metal, cloth, bob, P):
    J = rest()['J']; h = J['head']; d = (h[1] - h[0]) / np.linalg.norm(h[1] - h[0]); L = np.linalg.norm(h[1] - h[0]); front = A([-d[2], 0, d[0]])
    cut = lambda t, tip=0.0: ring(h[0] + d * L * t, d + front * tip, front, part=('head', 'neck3'))
    nose, brow = cut(.66), cut(.2, .35)
    ribbon(skin, nose, strap, bone='head'); ribbon(skin, brow, strap, bone='head')
    n = 40
    for s in (-1, 1):
        g = lambda t, a: cut(t)[(a * s) % n]
        ribbon(skin, [g(t, 11) for t in (.2, .3, .4, .5, .6, .7, .8)], strap, .009, closed=False, bone='head')       # montante
        ribbon(skin, [g(t, a) for t, a in ((.2, 10), (.1, 9), (.03, 7), (-.03, 4), (-.05, 1))], strap, .01, closed=False)
        bit = skin([g(.82, 11) + [0, s * .004, 0]], 'head')[0]; rs.sphere(*bit, .009, metal)
        by = skin([[.235, s * .075, .6]])[0]; hand = A([.085, s * .025, .64 + bob])
        rs.people().tube([bit, bit * .55 + by * .45 + [0, s * .004, -.012], by, by * .5 + hand * .5 + [0, 0, -.008], hand], [.0032] * 5, strap, 6)
    ribbon(skin, ring((.075, 0, .43), (1, 0, .12), (0, 0, 1), part=('chest', 'loin', 'scapL', 'scapR')), strap, .02)      # sottopancia
    chest = ring((.1, 0, .47), (.4, 0, .92), (.92, 0, -.4), 60, part=('chest', 'neck1', 'scapL', 'scapR', 'loin'))
    ribbon(skin, np.concatenate([chest[-15:], chest[:16]]), strap, .014, closed=False)        # pettorale: dalla sella al petto
    def saddle(x0, x1, w, drop, lift, m, thick=.008, curve=0.0):
        k, n = 30, 11; co, f = [], []
        for i in range(n):
            g = i / (n - 1); x = x0 + (x1 - x0) * g; q = ring((x, 0, .44), (1, 0, 0), (0, 0, 1), 60, ('pelvis', 'loin', 'chest', 'scapL', 'scapR', 'thighL', 'thighR')) - [0, 0, .44]
            for j in range(k):
                a = (j / (k - 1) * 2 - 1) * w; u = (a / math.tau * 60) % 60; u0 = int(u); p = q[u0] * (1 - u + u0) + q[(u0 + 1) % 60] * (u - u0); L = np.linalg.norm(p)
                co.append(p * (1 + lift / L) + [0, 0, .44 + curve * (2 * g - 1) ** 2 * max(0, math.cos(a)) ** 4])
        for i in range(n - 1):
            for j in range(k - 1): f.append((i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j))
        o, _ = smooth_mesh('sella', skin(co, 'loin'), f, m); s = o.modifiers.new('t', 'SOLIDIFY'); s.thickness, s.offset = thick, 1
        z = o.modifiers.new('s', 'SUBSURF'); z.levels = z.render_levels = 1
    if cloth: saddle(-.135, .1, 1.75, 0, .007, cloth, .006)
    saddle(-.085, .07, 1.12, .0, .016, strap, .014, .04)

def cover(skin, pick, out, m):
    """Un pezzo della pelle scostato di poco: collo coperto, testiera."""
    r = rest(); F = r['F'][pick[r['F']].all(1)]; used, i = np.unique(F, return_inverse=True)
    N = r['N'][used]; o, me = smooth_mesh('coperta', skin.P[used] + N * out, i.reshape(-1, 3), m); o.modifiers.new('s', 'SMOOTH').iterations = 6

def caparison(m, trim, bob, sway):
    """Gualdrappa: copre groppa e petto e cade a pieghe fin sotto il ventre."""
    n, rows = 96, 13
    verts, faces = [], []
    for j in range(rows):
        f = j / (rows - 1)
        over, fall = min(1, f / .38), max(0, (f - .38) / .62)
        for i in range(n):
            a = i / n * math.tau
            ca, sa = math.cos(a), math.sin(a)
            r = (abs(ca) ** 2.7 + abs(sa) ** 2.7) ** (-1 / 2.7)
            fold = 1 + (.075 * math.sin(a * 11 + 1.3 * math.sin(a * 3)) + .03 * math.sin(a * 23)) * fall ** 1.3
            grow = math.sin(over * math.pi / 2)
            x = -.038 + ca * r * (.325 * grow + .03 * fall) * (fold if fall else 1) + sway * fall * .05
            y = sa * r * (.132 * grow + .02 * fall) * fold
            top = min(.565, np.interp(x, [t[0] for t in TRUNK], [t[1] + t[3] for t in TRUNK])) - .5 * max(0, x - .2) - .25 * max(0, -.3 - x)
            z = .02 + top - .07 * over ** 2
            verts.append((x, y, z - fall * (.33 + .012 * math.sin(a * 11)) + bob))
    for j in range(rows - 1):
        for i in range(n):
            k = (i + 1) % n
            faces.append((j * n + i, (j + 1) * n + i, (j + 1) * n + k, j * n + k))
    for part, mat in ((faces[:-n], m), (faces[-n:], trim)):
        me = rs.mesh_from('gualdrappa', verts, part)
        for p in me.polygons:
            p.use_smooth = True
        o = rs.link(me, mat, (0, 0, 0))
        s = o.modifiers.new('t', 'SOLIDIFY')
        s.thickness = .005
        z = o.modifiers.new('s', 'SUBSURF')
        z.levels = z.render_levels = 1

def lock(P, path, wide, thick, m, turn):
    """Una ciocca: nastro affusolato con il dorso tondo."""
    path = A(path, float); n = len(path); t = np.linspace(0, 1, n); T = np.gradient(path, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); co, f = [], []; k = 6
    out = A(turn, float)
    for i in range(n):
        o = out - T[i] * (out @ T[i]); o /= np.linalg.norm(o); b = np.cross(T[i], o); w = max(.08, min(1, t[i] * 5 + .55) * (1 - t[i] ** 4))
        for j in range(k): a = j / k * math.tau; co.append(path[i] + b * math.cos(a) * wide * w + o * math.sin(a) * thick * w)
    for i in range(n - 1):
        for j in range(k): q = (j + 1) % k; f.append((i * k + j, i * k + q, (i + 1) * k + q, (i + 1) * k + j))
    f += [tuple(range(k)), tuple(reversed(range((n - 1) * k, n * k)))]
    return co, f

def hair(skin, covered, phase, walk, m):
    """Criniera, ciuffo e coda: ciocche vere, non dipinte."""
    P = rest()['P']; rnd = np.random.default_rng(4); crest = P[(abs(P[:, 1]) < .006) & (P[:, 0] > .1) & (P[:, 0] < .43) & (P[:, 2] > .55)]
    top = lambda x: float(crest[abs(crest[:, 0] - x) < .008][:, 2].max())
    def lay(paths, bone=None):
        co, f, at = [], [], 0
        for path, w, h, out in paths:
            c, q = lock(P, path, w, h, m, out); f += [tuple(i + at for i in x) for x in q]; co += c; at += len(c)
        co = A(co); smooth_mesh('crine', skin(co, bone) if bone != 'tail' else co, f, m)
    sway = math.sin(phase * math.tau) if walk else .15; locks = []
    if not covered:
        half = lambda q: float(P[(np.linalg.norm(P[:, [0, 2]] - q, axis=1) < .012)][:, 1].max(initial=.02))
        for i, x in enumerate(np.concatenate([np.linspace(.115, .41, 25), np.linspace(.12, .4, 21)])):       # più folta a sinistra, ma cade da tutti e due i lati
            s = 1 if i < 25 else -1; x += rnd.normal(0, .003); z = top(min(x, .42)); long = rnd.uniform(.1, .155) if s > 0 else rnd.uniform(.075, .125); back = A([-.5 + rnd.normal(0, .09), 0, -.85]) if x < .36 else A([-.3, 0, -.95])
            pts = []
            for t in np.linspace(0, 1, 6):
                c = A([x, 0, z - .004]) + back * long * t + A([rnd.normal(0, .0025), 0, rnd.normal(0, .002)]); y = half(c[[0, 2]]) if t > .12 else .004
                pts.append([c[0], s * (y + .005 + .004 * rnd.uniform()), c[2] + (.012 if t < .1 else .004 * (1 - t))])
            locks.append((pts, .0155, .005, (0, s, .35)))
        lay(locks)
    front = []
    for i in range(5):                                                            # ciuffo sulla fronte
        y = (i - 2) * .007; front.append(([(.418, y * .5, .748), (.44, y, .752), (.462, y * 1.2, .738), (.478, y * 1.3, .712), (.487, y * 1.2, .685 + .008 * (i % 2))], .0075, .0035, (.8, 0, .6)))
    if not covered: lay(front, 'head')
    dock = skin([[-.338, 0, .487]], 'pelvis')[0]; tail = []
    for i in range(20):                                                           # coda: portata dal dorso, piena a metà, sfrangiata in fondo
        a = i * 2.4; r = .03 * math.sqrt((i + .5) / 20); long = rnd.uniform(.72, 1.08); wave = rnd.uniform(0, 6); pts = []
        for t in np.linspace(0, 1, 9):
            g = t * long; wide = r * (.3 + 1.15 * min(1, g * 2.2) ** .8 - .25 * max(0, g - .6)); trail = .06 if walk else .008
            x = -.05 * math.sin(min(1, g * 2.6) * math.pi / 2) - trail * g ** 1.3; z = .014 * math.sin(min(1, g * 5) * math.pi) - .37 * max(0, g - .04) ** 1.15
            pts.append(dock + [x + math.cos(a) * wide * .8 + .004 * math.sin(wave + g * 7), math.sin(a) * wide * 1.1 + sway * .03 * g * g + .004 * math.cos(wave + g * 6), z])
        tail.append((pts, .015, .006, (math.cos(a) - .3, math.sin(a), 0)))
    lay(tail, 'tail')

def coat_hair(name): return {'grigio': (118, 112, 104), 'sauro': (92, 52, 28), 'baio': (24, 18, 14), 'tiro': (30, 24, 18), 'morello': (14, 12, 11), 'falbo': (30, 24, 18)}[name]

def lift(pose, phase): return -.006 - .01 * math.cos(phase * 2 * math.tau) if pose == 'walk' else 0

def horse(coat, barding, pose, phase):
    name, colour, legsc = coat; r = rest(); skin = Skin(pose, phase); bob = lift(pose, phase); walk = pose == 'walk'; P = rs.people()
    o, me = smooth_mesh('cavallo', skin.P, r['F'], hide(name, colour, legsc))
    me.attributes.new('zone', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', zones(r['P']).astype('f').ravel())
    me.attributes.new('tono', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', tones(r['P']).astype('f').ravel())
    strap = P.leather('finimenti', (58, 34, 20), .42)
    tack(skin, strap, P.brass(), None if barding else P.cloth('sottosella' + name, (112, 40, 34)), bob, P)
    if barding:
        blue, gold = P.cloth('gualdrappa', barding), P.cloth('gualdrappa oro', (168, 132, 58))
        caparison(blue, gold, bob, math.sin(phase * math.tau) if walk else 0)
        w = lambda *k: r['W'][:, [r['names'].index(x) for x in k]].sum(1); Q = r['P']
        cover(skin, (w('neck1', 'neck2', 'neck3') + w('chest', 'scapL', 'scapR') * (Q[:, 0] > .12) * (Q[:, 2] > .44) > .55) & (Q[:, 0] < .405) & (Q[:, 2] < .755), .009, blue)
        h = r['J']['head']; d = (h[1] - h[0]) / np.linalg.norm(h[1] - h[0]); front = A([-d[2], 0, d[0]]); t = (Q - h[0]) @ d
        cover(skin, (w('head', 'neck3') > .6) & (Q[:, 0] > .42) & (r['N'] @ front > .3) & (t > .015) & (t < .135), .006, P.polished())
    hair(skin, bool(barding), phase, walk, rs.mat('crine' + name, coat_hair(name), rough=.55, noise=.7, scale=40, bump=.35, stretch=(1, 1, .12)))
