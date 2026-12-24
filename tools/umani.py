"""Corpi umani veri per i personaggi: anatomia, scheletro, pelle, capelli e stoffa simulata.

Dati CC0 di MakeHuman, da estrarre in $PHOTO_DIR/umani:
  mpfb/   https://extensions.blender.org/add-ons/mpfb/  (cartella data: base.obj, targets, rigs)
  beni/   http://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip

Misure in metri, x avanti, y a sinistra, z in alto.
"""
import gzip, json, math, os
import numpy as np
import assets

HOME = os.path.join(assets.CACHE, 'umani')
DATA, GOODS = os.path.join(HOME, 'mpfb', 'data'), os.path.join(HOME, 'beni')

def unit(v):
    v = np.asarray(v, float)
    return v / max(1e-9, np.linalg.norm(v))

def basis(main, side):
    """Terna ortonormale: `main` esatto, `side` il più vicino possibile."""
    a = unit(main)
    b = unit(np.asarray(side, float) - a * np.dot(side, a))
    return np.stack([a, b, np.cross(a, b)], 1)

def swing(a0, b0, a1, b1):
    return basis(a1, b1) @ basis(a0, b0).T

def about(axis, deg):
    x, y, z = unit(axis)
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * k @ k

def obj(path):
    """Vertici, uv e facce per gruppo di un .obj."""
    v, vt, groups, name = [], [], {}, ''
    with open(path, encoding='utf8', errors='ignore') as f:
        for line in f:
            p = line.split()
            if not p:
                continue
            if p[0] == 'v':
                v.append([float(x) for x in p[1:4]])
            elif p[0] == 'vt':
                vt.append([float(x) for x in p[1:3]])
            elif p[0] in 'go':
                name = p[1] if len(p) > 1 else ''
            elif p[0] == 'f':
                c = [q.split('/') for q in p[1:]]
                groups.setdefault(name, []).append(([int(q[0]) - 1 for q in c], [int(q[1]) - 1 if len(q) > 1 and q[1] else 0 for q in c]))
    return np.array(v), np.array(vt or [[0, 0]]), groups

def turn_axes(v):                        # da (sinistra, alto, avanti) in decimetri
    return np.stack([v[..., 2], v[..., 0], v[..., 1]], -1) * .1

_base = {}
def base():
    if not _base:
        v, vt, g = obj(os.path.join(DATA, '3dobjs', 'base.obj'))
        rig = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'rig.default.json')))
        w = json.load(open(os.path.join(DATA, 'rigs', 'standard', 'weights.default.json')))['weights']
        rig = rig.get('bones', rig)
        order, left = [], dict(rig)
        while left:
            for k in [k for k, b in left.items() if not b['parent'] or b['parent'] in order]:
                order.append(k)
                del left[k]
        W = np.zeros((len(v), len(order)), 'f')
        for j, k in enumerate(order):
            for i, x in w.get(k, []):
                W[i, j] = x
        _base.update(v=v, vt=vt, g=g, rig=rig, order=order, W=W)
    return _base

def target(name):
    out = np.zeros_like(base()['v'])
    with gzip.open(os.path.join(DATA, 'targets', name + '.target.gz'), 'rt') as f:
        for line in f:
            p = line.split()
            if len(p) == 4 and p[0].isdigit():
                out[int(p[0])] = [float(x) for x in p[1:]]
    return out

class Body:
    """Una corporatura: forma a riposo, giunture e pesi. `mix` = {target: quanto}."""
    def __init__(self, mix, height=1.8):
        b = base()
        v = b['v'].copy()
        for k, x in mix.items():
            v += target(k) * x
        self.raw = v
        body = sorted({i for f, _ in b['g']['body'] for i in f})
        self.scale = height / ((v[body, 1].max() - v[body, 1].min()) * .1)
        self.v = turn_axes(v) * self.scale
        self.floor = self.v[body, 2].min()
        self.v[:, 2] -= self.floor
        W = b['W'].copy()
        none = W.sum(1) < 1e-6
        W[none, b['order'].index('root')] = 1
        self.W = W / W.sum(1, keepdims=True)
        self.head, self.tail = {}, {}
        for k in b['order']:
            for end, out in (('head', self.head), ('tail', self.tail)):
                e = b['rig'][k][end]
                if e['strategy'] == 'CUBE':
                    out[k] = self.v[sorted({i for f, _ in b['g'][e['cube_name']] for i in f})].mean(0)
                elif e['strategy'] == 'VERTEX':
                    out[k] = self.v[e['vertex_index']]
                elif e['strategy'] == 'MEAN':
                    out[k] = self.v[e['vertex_indices']].mean(0)
                else:
                    raise ValueError(e['strategy'])

    def fit(self, path):
        """Un accessorio (.mhclo) adattato al corpo: vertici, uv, facce e pesi."""
        s, rows, reading, objname = [1, 1, 1], [], False, None
        for line in open(path, encoding='utf8', errors='ignore'):
            p = line.split()
            if not p or p[0].startswith('#'):
                continue
            if p[0] in ('x_scale', 'y_scale', 'z_scale'):
                a, b, d = int(p[1]), int(p[2]), float(p[3])
                k = 'xyz'.index(p[0][0])
                s[k] = abs(self.raw[a, k] - self.raw[b, k]) / d
            elif p[0] == 'obj_file':
                objname = p[1]
            elif p[0] == 'verts':
                reading = True
            elif reading:
                if p[0].isdigit() and len(p) >= 9:
                    rows.append([float(x) for x in p[:9]])
                elif p[0].isdigit() and len(p) == 1:
                    rows.append([float(p[0])] * 3 + [1, 0, 0, 0, 0, 0])
                elif p[0] in ('weights', 'delete_verts', 'verts'):
                    reading = False
        r = np.array(rows)
        idx, bar, off = r[:, :3].astype(int), r[:, 3:6], r[:, 6:9] * s
        co = turn_axes((self.raw[idx] * bar[..., None]).sum(1) + off) * self.scale
        co[:, 2] -= self.floor
        W = (self.W[idx] * bar[..., None]).sum(1).clip(0)
        _, vt, g = obj(os.path.join(os.path.dirname(path), objname))
        return co, vt, [f for part in g.values() for f in part], W / W.sum(1, keepdims=True)

class Pose:
    """Rotazioni globali delle ossa rispetto al riposo, dalla radice in giù."""
    def __init__(self, body, root=(0, 0, 0), pelvis=np.eye(3), chest=None, look=None):
        self.b, self.R, self.T = body, {}, {}
        chest = pelvis if chest is None else chest
        self.set = {'root': pelvis}
        for k, f in (('spine05', .15), ('spine04', .35), ('spine03', .6), ('spine02', .85), ('spine01', 1)):
            self.set[k] = blend(pelvis, chest, f)
        if look is not None:
            for k, f in (('neck01', .25), ('neck02', .5), ('neck03', .75), ('head', 1)):
                self.set[k] = blend(chest, look, f)
        self.shift = np.asarray(root, float)
        self.solve()

    def solve(self):
        rig, h = base()['rig'], self.b.head
        for k in base()['order']:
            p = rig[k]['parent']
            R = self.set.get(k)
            if not p:
                R = np.eye(3) if R is None else R
                at = h[k] + self.shift
            else:
                R = self.R[p] if R is None else R
                at = self.R[p] @ h[k] + self.T[p]
            self.R[k], self.T[k] = R, at - R @ h[k]

    def at(self, bone, end='head'):
        p = getattr(self.b, end)[bone]
        return self.R[bone] @ p + self.T[bone]

    def limb(self, upper, lower, tip, goal, pole, rest_pole):
        """Due ossa verso `goal`; gomito o ginocchio dalla parte di `pole`."""
        h = self.b.head
        a, m, e = h[upper[0]], h[lower[0]], h[tip]
        l1, l2, S = np.linalg.norm(m - a), np.linalg.norm(e - m), self.at(upper[0])
        d = np.asarray(goal, float) - S
        n = min(np.linalg.norm(d), (l1 + l2) * .995)
        u = unit(d)
        x = (n * n + l1 * l1 - l2 * l2) / (2 * n)
        side = unit(np.asarray(pole, float) - u * np.dot(pole, u))
        mid = S + u * x + side * math.sqrt(max(0, l1 * l1 - x * x))
        end = S + u * n
        rest_pole = m - (a + e) / 2 if rest_pole is None else rest_pole
        R1 = swing(m - a, rest_pole, mid - S, side)
        R2 = swing(e - m, rest_pole, end - mid, side)
        for k in upper:
            self.set[k] = R1
        for k in lower:
            self.set[k] = R2
        self.solve()
        return R2

    def arm(self, s, goal, pole=None, grip=None, curl=1.0, palm=None):
        """`s` = 'L' o 'R'. `grip`: direzione del manico dalla parte del pollice."""
        k = 1 if s == 'L' else -1
        pole = (-.55, k * .5, -.65) if pole is None else pole
        sh = self.at(f'upperarm01.{s}')
        goal = np.asarray(goal, float)
        up = unit(goal - sh)
        # la spalla segue il braccio quando si alza o si porta avanti
        rest = unit(self.b.head[f'wrist.{s}'] - self.b.head[f'upperarm01.{s}'])
        now = self.R['spine01'] @ rest
        axis = np.cross(now, up)
        ang = math.degrees(math.asin(min(1, np.linalg.norm(axis))))
        if np.dot(now, up) < 0:
            ang = 180 - ang
        if ang > 25 and np.linalg.norm(axis) > 1e-3:
            self.set[f'clavicle.{s}'] = about(axis, min(26, (ang - 25) * .28)) @ self.R['spine01']
            self.solve()
        R2 = self.limb([f'upperarm01.{s}', f'upperarm02.{s}'], [f'lowerarm01.{s}', f'lowerarm02.{s}'], f'wrist.{s}', goal, pole, None)
        h = self.b.head
        fore0, fore1 = unit(h[f'wrist.{s}'] - h[f'lowerarm01.{s}']), self.at(f'wrist.{s}') - self.at(f'lowerarm01.{s}')
        thumb0 = unit(h[f'finger2-1.{s}'] - h[f'finger5-1.{s}'])
        long0 = unit(h[f'finger3-1.{s}'] - h[f'wrist.{s}'])
        if grip is not None:
            f = unit(fore1)
            g = unit(grip)
            f = unit(f - g * np.dot(f, g) * .75)
            Rh = swing(long0, thumb0, f, g)
        else:
            Rh = swing(long0, thumb0, unit(fore1), (.8, -k * .2, .4) if palm is None else palm)
        self.set[f'lowerarm02.{s}'] = blend(R2, Rh, .5)
        # il polso segue l'avambraccio, la torsione si divide tra le due ossa
        self.set[f'lowerarm02.{s}'] = swing(fore0, (0, 0, 1), fore1, self.set[f'lowerarm02.{s}'] @ np.array([0, 0, 1.]))
        self.set[f'wrist.{s}'] = Rh
        across = thumb0 * k
        flat = unit(np.cross(long0, thumb0))
        for n in range(2, 6):
            # a riposo le dita sono a ventaglio: si riavvicinano
            d = unit(h[f'finger{n}-2.{s}'] - h[f'finger{n}-1.{s}'])
            fan = math.degrees(math.atan2(np.dot(np.cross(d, long0), flat), np.dot(d, long0)))
            tot = about(flat, fan * .85)
            for j, a in enumerate((62, 78, 48)):
                tot = tot @ about(across, a * curl)
                self.set[f'finger{n}-{j + 1}.{s}'] = Rh @ tot
        palm0 = np.cross(long0, thumb0) * k
        tot = about(long0, -k * 30 * curl)
        for j, a in enumerate((10, 26, 30)):
            tot = tot @ about(np.cross(palm0, long0), 0) @ about(across, a * curl)
            self.set[f'finger1-{j + 1}.{s}'] = Rh @ tot
        self.solve()

    def leg(self, s, ankle, foot=0.0, out=8.0, pole=None):
        """`foot`: inclinazione della punta verso il basso, in gradi; `out`: punta in fuori."""
        k = 1 if s == 'L' else -1
        self.limb([f'upperleg01.{s}', f'upperleg02.{s}'], [f'lowerleg01.{s}', f'lowerleg02.{s}'], f'foot.{s}', ankle,
                  (1, k * .18, 0) if pole is None else pole, (1, 0, 0))
        self.set[f'foot.{s}'] = about((0, 0, 1), k * out) @ about((0, 1, 0), foot)
        if foot > 12:                         # la punta resta a terra
            for t in base()['order']:
                if t.startswith('toe') and t.endswith(s):
                    self.set[t] = about((0, 0, 1), k * out) @ about((0, 1, 0), foot * .25)
        self.solve()

    def grip(self, s):
        """Centro della presa: il manico passa di qui."""
        a = np.mean([self.at(f'finger{n}-{j}.{s}') for n in (2, 3, 4, 5) for j in (1, 2, 3)], 0)
        w = self.at(f'finger3-1.{s}') 
        return a * .75 + w * .25

    def skin(self, co, W):
        R = np.stack([self.R[k] for k in base()['order']])
        T = np.stack([self.T[k] for k in base()['order']])
        return np.einsum('vb,bij,vj->vi', W, R, co, optimize=True) + W @ T

def blend(a, b, f):
    """Rotazione intermedia."""
    d = a.T @ b
    ang = math.acos(max(-1, min(1, (np.trace(d) - 1) / 2)))
    if ang < 1e-5:
        return b
    ax = np.array([d[2, 1] - d[1, 2], d[0, 2] - d[2, 0], d[1, 0] - d[0, 1]])
    return a @ about(ax, math.degrees(ang) * f)

# --- maglie ---
def part(faces, keep, uv=True):
    """Le facce con tutti i vertici in `keep`, rinumerate: (indici, facce, facce uv)."""
    out = [(f, t) for f, t in faces if all(keep[i] for i in f)]
    used = sorted({i for f, _ in out for i in f})
    new = {i: n for n, i in enumerate(used)}
    return np.array(used, int), [[new[i] for i in f] for f, _ in out], [t for _, t in out]

def normals(co, faces):
    n = np.zeros_like(co)
    q = np.array([f if len(f) == 4 else [*f, f[-1]] for f in faces])
    c = np.cross(co[q[:, 2]] - co[q[:, 0]], co[q[:, 3]] - co[q[:, 1]])
    for k in range(4):
        np.add.at(n, q[:, k], c)
    return n / np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True))

def edges(faces):
    out = {}
    for f in faces:
        for a, b in zip(f, [*f[1:], f[0]]):
            out[(min(a, b), max(a, b))] = out.get((min(a, b), max(a, b)), 0) + 1
    return out

def relax(co, faces, times, amount=.5, hold=None):
    e = np.array(list(edges(faces)))
    for _ in range(times):
        s, n = np.zeros_like(co), np.zeros(len(co))
        for a, b in ((0, 1), (1, 0)):
            np.add.at(s, e[:, a], co[e[:, b]])
            np.add.at(n, e[:, a], 1)
        t = co + (s / np.maximum(1, n)[:, None] - co) * amount
        co = t if hold is None else np.where(hold[:, None], co, t)
    return co

def split(co, W, faces, tags=None):
    """Suddivide ogni quadrilatero in quattro."""
    co, W, new, out = list(co), list(W), {}, []
    tags = None if tags is None else list(tags)
    def mid(ids):
        k = tuple(sorted(ids))
        if k not in new:
            new[k] = len(co)
            co.append(sum(co[i] for i in ids) / len(ids))
            W.append(sum(W[i] for i in ids) / len(ids))
            if tags is not None:
                tags.append(sum(tags[i] for i in ids) / len(ids))
        return new[k]
    for f in faces:
        c = mid(f) if len(f) > 3 else mid(f)
        m = [mid((a, b)) for a, b in zip(f, [*f[1:], f[0]])]
        out += [[f[i], m[i], c, m[i - 1]] for i in range(len(f))]
    return np.array(co), np.array(W), out, None if tags is None else np.array(tags)
