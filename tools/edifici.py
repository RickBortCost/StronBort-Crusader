"""Edifici della vista 3D: superfici continue coperte da scansioni a colori di murature e tetti veri, su forme irregolari.

Una unità è una casella, circa tre metri: un uomo è alto .6. Sostituisce i mattoncini di render_sprites.py;
i modelli che non hanno una versione qui usano le stesse funzioni (`shell`, `hiproof`, `box`…) riscritte sotto.
"""
import math, random
import numpy as np
import render_sprites as rs

MOVES = []                     # parti che si muovono: come, attorno a cosa, quanto
NOW = 0                        # la parte che si sta costruendo (0: ferma)
SOUP = []                      # pezzi: posizione, normale, uv, lastra, tinta (vertici sciolti, tre per faccia)
TALL = 1.0                     # le case di render_sprites erano basse: si alzano tutte dello stesso tanto
FULL = 64                      # bit: la lastra è a colori
# nome -> (scansione, ripetizioni per unità in trentaduesimi, tinta)
SKIN = {
    'mura': ('castle_wall_slates', 28, (.84, .83, .81)), 'conci': ('medieval_blocks_05', 30, (.84, .82, .79)),
    'sassi': ('stone_wall', 32, (.8, .77, .72)), 'intonaco': ('worn_mossy_plasterwall', 28, (1.12, 1.02, .86)),
    'rustico': ('plaster_stone_wall_02', 32, (.95, .9, .82)), 'coppi': ('roof_07', 34, (1.0, .66, .5)),
    'scandole': ('roof_slates_02', 28, (.4, .41, .45)), 'paglia': ('reed_roof_04', 32, (.5, .41, .28)),
    'assi': ('weathered_planks', 36, (.95, .9, .84)),
}
KIND = {'gira': 0, 'dondola': 1, 'sale': 2, 'batte': 3, 'scorre': 4, 'cerniera': 5}
class moving:
    """Quello che si crea nel blocco è un organo mobile, mosso dalla scheda grafica (shaders.ts, `stir`).

    gira: `rate` radianti al secondo; dondola: `amount` radianti, `rate`; sale: va e viene di `amount` lungo l'asse;
    batte: si alza piano di `amount` radianti e ricade; scorre e cerniera: seguono un'apertura da 0 a 1 data dal gioco.
    `phase` sfasa, `pause` è la parte del giro in cui sta fermo."""
    def __init__(self, kind, pivot, axis, amount=1, rate=1, phase=0, pause=0):
        a = np.array(axis, float); a /= np.linalg.norm(a)
        self.row = [KIND[kind], *map(float, pivot), *map(float, a), amount, rate, phase, pause]
    def __enter__(self):
        global NOW
        assert not NOW and len(MOVES) < 8, 'troppe parti'
        MOVES.append([round(v, 4) for v in self.row]); NOW = len(MOVES); return self
    def __exit__(self, *_):
        global NOW
        NOW = 0

sheet = None                   # la mette export3d: nome della lastra -> numero
info = None                    # idem: materiale di render_sprites -> tinta, lastra…

def rnd(a, b): return random.uniform(a, b)

def push(P, N, T, layer, tint):
    P = np.asarray(P, float).reshape(-1, 3).copy(); n = len(P)
    C = np.ones((n, 4)); C[:, :3] = tint; C[:, 3] = 1 + NOW
    SOUP.append([P, np.asarray(N, float).reshape(-1, 3), np.asarray(T, float).reshape(-1, 2), np.full(n, layer, 'i'), C])

def skin(name, moving):
    photo, rep, tint = SKIN[name]
    return sheet('colore:' + photo) | FULL | ((rep if moving else 0) << 8), rep / 32, np.array(tint) * .7      # il gioco rimoltiplica: così ci sta anche più di uno

def flat_uv(P, N, rep):
    """La trama segue le caselle: il gioco la fa scorrere con la posizione, così muri vicini combaciano."""
    a = np.abs(N); up = a[:, 2] > .7; side = a[:, 0] > a[:, 1]
    return np.stack([np.where(up | ~side, P[:, 0], P[:, 1]), np.where(up, P[:, 1], P[:, 2])], 1) * rep

def tris(G):
    """Griglia (righe, colonne, k) -> vertici sciolti di due triangoli per casella."""
    a, b, c, d = G[:-1, :-1], G[:-1, 1:], G[1:, 1:], G[1:, :-1]
    return np.stack([a, b, c, a, c, d], 2).reshape(-1, G.shape[-1])

def rough(p, amp, period=True):
    """Gobbe dolci; a passo intero lungo il muro, così il tratto dopo riprende da dove finisce questo."""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; w = math.tau
    s = np.sin(w * (x + y) + 3.1 * z + 1) + .7 * np.sin(w * 2 * (x - y) - 5.3 * z) + .6 * np.sin(w * 3 * (x + y) + 9.7 * z + 2) + .5 * np.sin(17 * z + w * 4 * (x - y))
    return s * amp / 2

def sheet_of(G, name, flip=False, tint=1, own=None):
    """Una superficie a griglia. `own`: coordinate proprie, per le falde; altrimenti la trama segue il mondo."""
    du = np.gradient(G, axis=1); dv = np.gradient(G, axis=0)
    N = np.cross(du, dv); N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    if flip: N = -N
    layer, rep, t = skin(name, own is None)
    P, M = tris(G), tris(N)
    T = tris(own * rep) if own is not None else None
    if T is None:
        face = np.repeat(M.reshape(-1, 3, 3).mean(1), 3, 0); T = flat_uv(P, face, rep)
    push(P, M, T, layer, t * tint)

def panel(a, b, z0, z1, name, out, cell=.13, amp=.012, lean=0, tint=1, foot=0):
    """Parete verticale da `a` a `b`; `out` è il verso in cui guarda. `foot`: quanto si allarga alla base."""
    a, b = np.array(a, float), np.array(b, float); z0, z1 = z0 * TALL, z1 * TALL
    nu, nv = max(1, round(np.linalg.norm(b - a) / cell)), max(1, round((z1 - z0) / cell))
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
    G = np.zeros((nv + 1, nu + 1, 3)); G[..., :2] = a + (b - a) * u[..., None]; G[..., 2] = z0 + (z1 - z0) * v
    push_ = rough(G, amp) - lean * v + foot * np.clip(1 - (G[..., 2]) / .4, 0, 1) ** 1.6
    G[..., :2] += np.array(out, float) * push_[..., None]
    sheet_of(G, name, np.cross([*(b - a), 0], [0, 0, 1])[:2] @ np.array(out, float) < 0, tint)

def slab(x0, y0, x1, y1, z, name, cell=.25, amp=.006, tint=1):
    """Piano orizzontale."""
    z *= TALL
    x, y = np.meshgrid(np.linspace(x0, x1, max(1, round((x1 - x0) / cell)) + 1), np.linspace(y0, y1, max(1, round((y1 - y0) / cell)) + 1))
    G = np.stack([x, y, np.full_like(x, z)], 2); G[..., 2] += rough(G, amp)
    sheet_of(G, name, tint=tint)

BOX = np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])
CORNER = np.array([(x, y, z) for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)])

def solid(V, name=None, m=None, tint=1, grain=None):
    """Otto vertici -> parallelepipedo storto, con una scansione a colori o un materiale di render_sprites."""
    P = V[BOX].reshape(-1, 3); N = np.cross(P[1::3] - P[::3], P[2::3] - P[::3]); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    if ((P[::3] - V.mean(0)) * N).sum() < 0: N = -N
    N = np.repeat(N, 3, 0)
    if name:
        layer, rep, t = skin(name, True); return push(P, N, flat_uv(P, N, rep), layer, t * tint)
    i = info(m); layer = i['sheet'] | (128 if i['metal'] else 0) | int(min(1.2, i['contrast']) * 100) << 8
    Q = P if grain is None else P @ grain          # venatura lungo il lato maggiore
    M = N if grain is None else N @ grain
    T = flat_uv(Q, M, i.get('repeat', 1)) + np.array([rnd(0, 5), rnd(0, 5)])
    push(P, N, T, layer, np.array(i['tint']) * tint)

def turn(rot):
    cx, cy, cz = (math.cos(v) for v in rot); sx, sy, sz = (math.sin(v) for v in rot)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]); Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]); Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Z @ Y @ X

def stretch(m): return m.name.startswith('brace') or m.name == 'lit'

def box(x, y, z, sx, sy, sz, m, rot=(0, 0, 0), bevel=0, jit=None, tint=None):
    """Come rs.box, ma nessuno spigolo è perfetto."""
    name = m.name if m else ''; stone, wood = name.startswith(('stone', 'keep')), name.startswith('wood')
    if jit is None: jit = min(sx, sy, sz) * (.16 if stone else .1 if wood else 0)
    V = CORNER * (sx, sy, sz) + np.array([[rnd(-jit, jit) for _ in range(3)] for _ in range(8)])
    R = turn(rot); V = V @ R.T
    V += (x, y, z + sz / 2); V[:, 2] *= TALL
    grain = None
    if wood:
        k = int(np.argmax((sx, sy, sz * TALL)))
        # la scansione del legno ha le fibre lungo v: si porta v sul lato lungo
        grain = R @ {0: np.array([[0, 0, 1.], [0, 1, 0], [1, 0, 0]]), 1: np.array([[1., 0, 0], [0, 0, 1], [0, 1, 0]]), 2: np.eye(3)}[k]
    solid(V, m=m, tint=tint if tint is not None else rnd(.82, 1.12) if stone or wood else 1, grain=grain)
    return Dummy()
class Dummy: pass

def rod(a, b, r, m, r2=None, verts=10, cap=True):
    a, b = np.array(a, float) * (1, 1, TALL), np.array(b, float) * (1, 1, TALL)
    r2 = r if r2 is None else r2; n = 5 if r < .012 else 6 if r < .05 else 8 if r < .12 else 14
    d = b - a; L = np.linalg.norm(d)
    if L < 1e-6: return
    d /= L; h = np.array([1., 0, 0]) if abs(d[2]) > .9 else np.array([0, 0, 1.]); u = np.cross(h, d); u /= np.linalg.norm(u); w = np.cross(d, u)
    t = np.linspace(0, math.tau, n + 1)[:, None]; ring = np.cos(t) * u + np.sin(t) * w
    wob = 1 + (rnd(-.08, .08) if m.name.startswith('wood') else 0)
    G = np.stack([a + ring * r * wob, b + ring * r2 / wob]); S = np.stack([ring, ring])
    i = info(m); layer = i['sheet'] | (128 if i['metal'] else 0) | int(min(1.2, i['contrast']) * 100) << 8; rep = i.get('repeat', 1); o = rnd(0, 5)
    U = np.stack([np.stack([t[:, 0] * max(r, r2) * rep + o, np.full(n + 1, o)], 1), np.stack([t[:, 0] * max(r, r2) * rep + o, np.full(n + 1, o + L * rep)], 1)])
    tint = np.array(i['tint']) * (rnd(.85, 1.1) if m.name.startswith('wood') else 1)
    push(tris(G), tris(S), tris(U), layer, tint)
    if cap and r > .015:
        for c, q, e in ((a, r, -d), (b, r2, d)):
            if q < .01: continue
            P = np.stack([np.stack([c, c + ring[k] * q, c + ring[k + 1] * q]) for k in range(n)]).reshape(-1, 3)
            push(P, np.tile(e, (len(P), 1)), (P @ np.stack([u, w], 1)) * rep, layer, tint)

def drum(x, y, z0, z1, r0, r1, name, n=22, amp=.012, bulge=0, tint=1):
    """Torre tonda."""
    z0, z1 = z0 * TALL, z1 * TALL; nv = max(1, round((z1 - z0) / .16)); rep = round(math.tau * r0 * SKIN[name][1] / 32) / (math.tau * r0) if r0 > .2 else SKIN[name][1] / 32
    t, v = np.meshgrid(np.linspace(0, math.tau, n + 1), np.linspace(0, 1, nv + 1)); z = z0 + (z1 - z0) * v
    r = r0 + (r1 - r0) * v + bulge * np.sin(v * math.pi) + amp * (np.sin(t * 5 + z * 7) + np.sin(t * 9 - z * 11)) / 2
    G = np.stack([x + np.cos(t) * r, y + np.sin(t) * r, z], 2)
    sheet_of(G, name, False, tint, np.stack([t * r0 * rep / (SKIN[name][1] / 32), z], 2))

# ---------------------------------------------------------------- muri di case
def stonework(f):
    return 'conci' if f is rs.keepstone else 'sassi'

def quoins(x, y, z0, z1, dx, dy, size=.17, m=2, h=.13):
    """Cantonali: pietre lunghe e corte alternate sullo spigolo. (dx, dy) guarda fuori."""
    z, i = z0, random.randrange(2)
    while z < z1 - .03:
        k = min(h * rnd(.8, 1.25) / TALL, z1 - z); a, b = (size * rnd(.95, 1.2), size * rnd(.55, .7))[::1 if i % 2 else -1]
        box(x - dx * (a / 2 - .014), y - dy * (b / 2 - .014), z, a, b, k - .006, rs.stone(random.choice((0, 2, 2, 4))), jit=.007)
        z += k; i += 1

def shell(x0, y0, x1, y1, z0, z1, stonef=None, t=.08, course=.11, length=.22, name=None, corners=None, foot=0, tint=1):
    name = name or stonework(stonef)
    for a, b, out in (((x0, y0), (x1, y0), (0, -1)), ((x1, y1), (x0, y1), (0, 1)), ((x0, y1), (x0, y0), (-1, 0)), ((x1, y0), (x1, y1), (1, 0))):
        panel(a, b, z0, z1, name, out, foot=foot, tint=tint)
    slab(x0, y0, x1, y1, z1 - .012, name, tint=.55)
    if corners if corners is not None else (z1 - z0) * TALL > .3 and min(x1 - x0, y1 - y0) > .5:
        for x, dx in ((x0, -1), (x1, 1)):
            for y, dy in ((y0, -1), (y1, 1)): quoins(x, y, z0, z1, dx, dy)

def wall(x0, y0, x1, y1, z0, z1, thick, stonef=None, course=.11, length=.22):
    d = np.array([x1 - x0, y1 - y0]); d = d / np.linalg.norm(d); n = np.array([d[1], -d[0]]) * thick / 2
    a, b = np.array([x0, y0]), np.array([x1, y1])
    for s in (1, -1): panel(a + n * s, b + n * s, z0, z1, stonework(stonef), n * s / (thick / 2))
    slab(min(x0, x1) - abs(n[0]), min(y0, y1) - abs(n[1]), max(x0, x1) + abs(n[0]), max(y0, y1) + abs(n[1]), z1, stonework(stonef))

def merlon(x, y, z, sx, sy, h, name, cap=True):
    """Merlo in muratura con la sua lastra: altezze diverse, qualcuno sbrecciato."""
    h *= rnd(.88, 1.1); broken = random.random() < .12
    V = CORNER * (sx * rnd(.92, 1.05), sy, h) + np.array([[rnd(-.012, .012) for _ in range(3)] for _ in range(8)])
    if broken:
        for k in random.sample([1, 3, 5, 7], 2): V[k, 2] -= h * rnd(.25, .5)
    V += (x, y, z + h / 2); V[:, 2] *= TALL
    solid(V, name, tint=rnd(.88, 1.06))
    if cap and not broken: box(x, y, z + h - .004, sx * 1.12, sy * 1.2, .032, rs.stone(random.choice((0, 2, 4))), jit=.008)

def crenels(x0, y0, x1, y1, z, stonef=None, n=4, t=.11, h=.13):
    name = stonework(stonef); spots = set()
    for i in range(n):
        f = i / (n - 1)
        for x, y in ((x0 + t / 2 + (x1 - x0 - t) * f, y0 + t / 2), (x0 + t / 2 + (x1 - x0 - t) * f, y1 - t / 2), (x0 + t / 2, y0 + t / 2 + (y1 - y0 - t) * f), (x1 - t / 2, y0 + t / 2 + (y1 - y0 - t) * f)):
            spots.add((round(x, 4), round(y, 4)))
    low = h * .45                                   # muretto continuo sotto i merli
    for a, b, o in (((x0, y0), (x1, y0), (0, -1)), ((x1, y1), (x0, y1), (0, 1)), ((x0, y1), (x0, y0), (-1, 0)), ((x1, y0), (x1, y1), (1, 0))):
        a, b, o = np.array(a), np.array(b), np.array(o); panel(a, b, z, z + low, name, o, cell=.2)
        d = (b - a) / np.linalg.norm(b - a); panel(a - o * t + d * t, b - o * t - d * t, z, z + low, name, -o, cell=.2)
        c, e = (a + b) / 2 - o * t / 2, np.abs(b - a) + np.abs(o) * t
        slab(c[0] - e[0] / 2, c[1] - e[1] / 2, c[0] + e[0] / 2, c[1] + e[1] / 2, z + low, name)
    for x, y in sorted(spots): merlon(x, y, z + low, t * 1.25, t * 1.05, h * .85, name)

# ---------------------------------------------------------------- tetti
def falda(a, b, c, d, name, sag=.03, over=True, tint=1):
    """Falda: gronda a-b, colmo d-c. Il colmo cede un poco al centro, le file ondeggiano."""
    a, b, c, d = (np.array(p, float) for p in (a, b, c, d))
    e = (b - a) / np.linalg.norm(b - a); up = (c + d) / 2 - (a + b) / 2; up -= e * (up @ e); hi = np.linalg.norm(up); up /= hi
    n = np.cross(e, up); n = n if n[2] > 0 else -n
    nu, nv = max(2, round(np.linalg.norm(b - a) / .15)), max(2, round(hi / .15))
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)); u, v = u[..., None], v[..., None]
    G = (a + (b - a) * u) * (1 - v) + (d + (c - d) * u) * v
    along = (G - a) @ e; climb = (G - a) @ up
    G[..., 2] -= sag * np.sin(u[..., 0] * math.pi) * (.3 + .7 * v[..., 0]) + .02 * np.sin(v[..., 0] * math.pi)
    G += n * (.009 * (np.sin(along * 9 + a[0] * 7) * np.sin(climb * 11 + a[1] * 5)))[..., None]
    flip = np.cross(b - a, d - a) @ n < 0
    own = np.stack([along + rnd(0, 1), climb], 2)
    sheet_of(G, name, flip, tint, own)
    thick = .05 if name != 'paglia' else .11       # sotto: il tavolato, e lo spessore della gronda
    D = G - n * thick
    sheet_of(D, 'assi', not flip, .45, own)
    for line in (0,):
        F = np.stack([D[line], G[line]]); sheet_of(F, name if name == 'paglia' else 'assi', False, .7, np.stack([np.stack([along[line], np.zeros(nu + 1)], 1), np.stack([along[line], np.full(nu + 1, thick)], 1)]))
    for col in (0, -1):
        F = np.stack([D[:, col], G[:, col]]); sheet_of(F, name if name == 'paglia' else 'assi', False, .7, np.stack([np.stack([climb[:, col], np.zeros(nv + 1)], 1), np.stack([climb[:, col], np.full(nv + 1, thick)], 1)]))
    if name == 'coppi':                             # bocche dei coppi sulla gronda
        L = np.linalg.norm(b - a); k = max(3, round(L / .075)); layer, rep, t0 = skin(name, False)
        for i in range(k):
            f = (i + .5) / k; p = a + (b - a) * f; p[2] -= sag * math.sin(f * math.pi) * .3
            p = p + n * rnd(.0, .012) - up * rnd(.012, .035); arc = np.linspace(0, math.pi, 4)[:, None]
            ring = np.cos(arc) * e * .034 + np.sin(arc) * n * .03
            S = np.stack([p + ring, p + up * .14 + ring * .8]); M = np.stack([ring, ring]); M = M / np.linalg.norm(M, axis=2, keepdims=True)
            q = np.linspace(0, .06, 4); o = rnd(0, 1)
            push(tris(S), tris(M), tris(np.stack([np.stack([q + o, np.full(4, o)], 1), np.stack([q + o, np.full(4, o + .14)], 1)]) * rep), layer, t0 * rnd(.75, 1.15))
    return G

def ridge(line, r, name):
    """Colmo: pezzi corti uno dietro l'altro, mai allineati."""
    line = [np.array(p, float) for p in line]
    layer, rep, t = skin(name, False)
    for a, b in zip(line, line[1:]):
        k = max(1, round(np.linalg.norm(b - a) / .13)); d = (b - a) / np.linalg.norm(b - a); u = np.cross(d, (0, 0, 1.)); u /= np.linalg.norm(u); w = np.cross(u, d)
        f = np.linspace(-.35, math.pi + .35, 7)[:, None]; ring = np.cos(f) * u + np.sin(f) * w
        for i in range(k):
            p, q = a + (b - a) * i / k, a + (b - a) * (i + 1.15) / k; o = np.array([rnd(-.005, .005) for _ in range(3)]); g = r * rnd(.94, 1.1); z = rnd(0, 1)
            push(tris(np.stack([p + o + ring * g * 1.06, q + o + ring * g * .92])), tris(np.stack([ring, ring])), tris(np.stack([np.concatenate([f * r + z, np.full_like(f, z)], 1), np.concatenate([f * r + z, np.full_like(f, z + .14)], 1)])) * rep, layer, t * rnd(.72, 1.0))

def cover(base):
    return 'paglia' if base == rs.THATCH else 'scandole' if base == rs.SLATE else 'coppi'

def hiproof(x0, y0, x1, y1, z, h, base, rows=11, hip=.32, name=None):
    """Padiglione col colmo: nessuna piramide perfetta."""
    name = name or cover(base); z, h = z * TALL, h * (1 + (TALL - 1) * .55)
    w, l = x1 - x0, y1 - y0; along = w >= l
    if min(w, l) < .7: hip = .45
    s = (w if along else l) * hip; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    A, B, C, D = (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)
    p, q = ((x0 + s, cy, z + h), (x1 - s, cy, z + h)) if along else ((cx, y0 + s, z + h), (cx, y1 - s, z + h))
    t = rnd(.93, 1.05)
    if along: sides = ((A, B, q, p), (B, C, q, q), (C, D, p, q), (D, A, p, p))
    else: sides = ((A, B, p, p), (B, C, q, p), (C, D, q, q), (D, A, p, q))
    for f in sides: falda(*f, name, .035 if max(w, l) > 1 else .015, tint=t)
    r = .03 if name != 'paglia' else .05
    m = (np.array(p) + np.array(q)) / 2; m[2] -= .03 if max(w, l) > 1 else .012
    ridge([p, m, q], r, name)
    for c, e in ((A, p), (B, q if along else p), (C, q), (D, p if along else q)): ridge([c, e], r * .85, name)

def gable(x0, y0, x1, y1, z, h, base, axis=0, over=.12, body='intonaco', beams=True, name=None, sag=.05):
    """Tetto a due falde sopra i muri dati: colmo lungo x (0) o y (1), timpani veri sui lati corti."""
    global TALL
    name = name or cover(base); z, h = z * TALL, h * (1 + (TALL - 1) * .55); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    half = (y1 - y0 if axis == 0 else x1 - x0) / 2; drop = over * h / half
    T = (lambda s, d, k: (s, d, k)) if axis == 0 else (lambda s, d, k: (d, s, k))
    s0, s1, c = (x0, x1, cy) if axis == 0 else (y0, y1, cx)
    for e in (-1, 1):
        falda(T(s0 - over, c + e * (half + over), z - drop + .085), T(s1 + over, c + e * (half + over), z - drop + .085), T(s1 + over, c, z + h + .085), T(s0 - over, c, z + h + .085), name, sag)
    ridge([T(s0 - over - .01, c, z + h + .09), T((s0 + s1) / 2, c, z + h + .09 - sag), T(s1 + over + .01, c, z + h + .09)], .034 if name != 'paglia' else .06, name)
    for s, o in ((s0, -1), (s1, 1)):               # timpani
        rows = 6; G = np.zeros((rows + 1, 7, 3))
        for j in range(rows + 1):
            f = j / rows; w = half * (1 - f)
            for i in range(7): G[j, i] = T(s, c + w * (i / 3 - 1), z + h * f)
        n = T(o, 0, 0); G += np.array(n) * rough(G, .006)[..., None]
        flip = np.cross(G[0, 6] - G[0, 0], G[-1, 3] - G[0, 0]) @ np.array(n, float) < 0
        sheet_of(G, body, flip)
        if beams:
            keep, TALL = TALL, 1.0
            at = s + o * .012; w = rs.wood
            for e in (-1, 1): beam(T(at, c + e * half, z), T(at, c, z + h), .05, w(1))
            beam(T(at, c - half, z + .02), T(at, c + half, z + .02), .055, w(1)); beam(T(at, c, z), T(at, c, z + h - .03), .05, w(0))
            beam(T(at, c - half * .52, z + h * .47), T(at, c + half * .52, z + h * .47), .045, w(1))
            TALL = keep

def beam(a, b, w, m):
    """Trave squadrata a mano tra due punti: un po' storta."""
    a, b = np.array(a, float) * (1, 1, TALL), np.array(b, float) * (1, 1, TALL); d = b - a; L = np.linalg.norm(d); d /= L
    h = np.array([1., 0, 0]) if abs(d[0]) < .6 else np.array([0, 1., 0])
    u = np.cross(d, h); u /= np.linalg.norm(u); v = np.cross(d, u); mid = (a + b) / 2 + u * rnd(-.012, .012) + v * rnd(-.003, .003)
    R = np.stack([u, v, d], 1); i = info(m); layer = i['sheet'] | int(min(1.2, i['contrast']) * 100) << 8; o = rnd(0, 5); t = np.array(i['tint']) * rnd(.8, 1.1)
    rings = []
    for c, k in ((a, 1.05), (mid, .94), (b, 1.0)):
        s = w / 2 * k; rings.append(np.array([c + u * x * s + v * y * s for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))]))
    G = np.stack(rings)
    for q in range(4):
        F = G[:, q:q + 2]; N = np.cross(F[0, 1] - F[0, 0], d); N /= np.linalg.norm(N)
        if N @ (F.mean((0, 1)) - G[:, :4].mean((0, 1))) < 0: N = -N
        U = np.array([[(o + q * w, o + k * L / 2), (o + q * w + w, o + k * L / 2)] for k in range(3)]) * i.get('repeat', 1)
        P = tris(F); push(P, np.tile(N, (len(P), 1)), tris(U), layer, t)
    for c, e in ((G[0], -d), (G[-1], d)):
        P = c[[0, 1, 2, 0, 2, 3]]; push(P, np.tile(e, (6, 1)), P[:, :2], layer, t)

# ---------------------------------------------------------------- aperture
def window(face, x, y, z, w=.14, h=.2, lit=False):
    """Finestra incassata: vano scuro o acceso, telaio, davanzale, uno scuro socchiuso."""
    m = rs.mat('lit', (240, 190, 100), emit=(255, 190, 90)) if lit else rs.dark(); f = face == 'y'
    def put(s, out, z, ls, ld, lz, m, **k): box(x + s if f else x + out, y - out if f else y + s, z, ls if f else ld, ld if f else ls, lz, m, **k)
    put(0, .004, z, w, .02, h, m)
    put(0, .02, z - .035, w + .09, .06, .035, rs.wood(1)); put(0, .018, z + h, w + .09, .05, .04, rs.wood(1))
    for s in (-1, 1): put(s * (w / 2 + .012), .014, z, .028, .035, h, rs.wood(1))
    put(0, .012, z, .016, .018, h, rs.wood(0)); put(0, .012, z + h * .5, w, .018, .014, rs.wood(0))
    if w >= .12:
        for s in (-1, 1):
            if random.random() < .75: put(s * (w + .035), .022, z - .01, w * .5 + .02, .016, h + .02, rs.wood(random.randrange(3)))

def slit(face, x, y, z, h=.26, w=.045):
    """Feritoia con le spalle in pietra."""
    f = face in 'yY'; o = 1 if face in 'yx' else -1
    def put(s, out, z, ls, ld, lz, m, **k): box(x + s if f else x + o * out, y - o * out if f else y + s, z, ls if f else ld, ld if f else ls, lz, m, **k)
    put(0, .006, z, w, .03, h, rs.dark(), jit=0)
    for s in (-1, 1):
        for k in range(2): put(s * (w / 2 + .045), .004, z + k * h / 2, rnd(.07, .1), .036, h / 2 - .008, rs.stone(random.choice((0, 2, 4))), jit=.006)
    put(0, .004, z - .06, w + .15, .04, .055, rs.stone(2), jit=.007); put(0, .004, z + h, w + .17, .04, .06, rs.stone(0), jit=.007)

def door(x, y, z, w=.26, h=.38):
    for i in range(5): box(x - w / 2 + (i + .5) * w / 5, y, z, w / 5 - .004, .03, h * rnd(.985, 1), rs.wood(i % 3), jit=.002)
    for k in (.08, h - .09): box(x, y - .02, z + k, w, .012, .03, rs.iron())
    for s in (-1, 1): box(x + s * (w / 2 + .025), y - .01, z - .01, .05, .06, h + .03, rs.wood(1))
    box(x, y - .012, z + h, w + .13, .07, .06, rs.wood(0))
    box(x, y - .07, z - .02, w + .1, .13, .035, rs.stone(1))

def skirt(x0, y0, x1, y1, k=26, big=.05):
    """Sassi franati ed erba lungo i muri."""
    for _ in range(k):
        t = random.random(); s = random.randrange(4); o = abs(random.gauss(0, .05)) + .01; r = rnd(.012, big)
        x, y = ((x0 + (x1 - x0) * t, y0 - o), (x0 + (x1 - x0) * t, y1 + o), (x0 - o, y0 + (y1 - y0) * t), (x1 + o, y0 + (y1 - y0) * t))[s]
        rock(x, y, r)
def rock(x, y, r, z=0):
    box(x, y, z - r * .4, r * rnd(1.4, 2.2), r * rnd(1.2, 1.8), r * rnd(1, 1.5) / TALL, rs.stone(), (rnd(-.4, .4), rnd(-.4, .4), rnd(0, 3)), jit=r * .28)
def rubble(x, y, r=.05): rock(x, y, r)

def crate(x, y, z=0, s=.16):
    a = rnd(0, 1.5); box(x, y, z, s, s, s * .9 / TALL, rs.wood(2), (0, 0, a), jit=.004)
    for k in (.02, s * .74): box(x, y, z + k / TALL, s * 1.07, s * 1.07, .02 / TALL, rs.wood(1), (0, 0, a), jit=.002)
def logs(x, y, n=4, L=.5, axis=0):
    for r in range(n):
        for i in range(n - r):
            o = (i - (n - r - 1) / 2) * .075 + rnd(-.004, .004); z = (.036 + r * .064) / TALL; e = rnd(-.02, .02)
            a, b = ((x - L / 2 + e, y + o, z), (x + L / 2 + e, y + o, z)) if axis == 0 else ((x + o, y - L / 2 + e, z), (x + o, y + L / 2 + e, z))
            rod(a, b, .037, rs.wood(random.randrange(3)))
def barrel(x, y, z=0.0):
    k = 1 / TALL
    rod((x, y, z), (x, y, z + .12 * k), .07, rs.wood(2), .085); rod((x, y, z + .12 * k), (x, y, z + .24 * k), .085, rs.wood(2), .07)
    for q in (.05, .17): rod((x, y, z + q * k), (x, y, z + (q + .02) * k), .084, rs.iron(), cap=False)

# ---------------------------------------------------------------- mura
G_ = lambda ax, s, d: (s, d) if ax == 0 else (d, s)
def place(ax, s, d, z, ls, ld, h, m, bevel=0, **k):
    return box(s, d, z, ls, ld, h, m, **k) if ax == 0 else box(d, s, z, ld, ls, h, m, **k)
def side(ax, s0, s1, d, z0, z1, name='mura', **k):
    """Le due facce di un muro spesso 2d."""
    for e in (-1, 1): panel(G_(ax, s0, e * d), G_(ax, s1, e * d), z0, z1, name, G_(ax, 0, e), **k)
def run(ax, s0, s1, z0, z1, thick, low=False, high=False, d=0, course=.1, length=.2, stonef=None):
    h = thick / 2
    for e in (-1, 1): panel(G_(ax, s0, d + e * h), G_(ax, s1, d + e * h), z0, z1, 'mura', G_(ax, 0, e))
    for s, o in ((s0, -1), (s1, 1)): panel(G_(ax, s, d - h), G_(ax, s, d + h), z0, z1, 'mura', G_(ax, o, 0), amp=0)
    a, b = G_(ax, s0, d - h), G_(ax, s1, d + h); slab(min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1]), z1, 'mura')
def course(ax, s0, s1, d, z, h=.06, deep=.05, step=.24):
    """Fila di pietre sporgenti, ognuna diversa."""
    s = s0
    while s < s1 - .01:
        e = s1 if s1 - s < step * 1.5 else s + step * rnd(.7, 1.3)
        place(ax, (s + e) / 2, d, z, e - s - .006, deep * rnd(.85, 1.15), h, rs.stone(random.choice((0, 2, 4))), jit=.006); s = e
def studs(ax, s0, s1, d, z0, z1, n):
    """Conci che sporgono dalla faccia, e qualche buca pontaia."""
    for i in range(n):
        s, z = rnd(s0 + .08, s1 - .08), rnd(z0, z1); e = 1 if d > 0 else -1
        if i % 4 == 3: place(ax, s, d - e * .004, z, .04, .03, .04, rs.dark(), jit=0)
        else: place(ax, s, d - e * .012, z, rnd(.1, .2), .05, rnd(.05, .09), rs.stone(random.choice((0, 1, 2, 4))), jit=.008)

def swallow(ax, s, d, z, w, t, h, tint=1):
    """Merlo a coda di rondine, in muratura."""
    w *= rnd(.94, 1.06); h *= rnd(.92, 1.06); q = lambda: rnd(-.008, .008)
    pts = [(-w / 2, 0), (w / 2, 0), (w / 2 + .012 + q(), h + q()), (w * .24, h * .86 + q()), (q(), h * .56), (-w * .24, h * .86 + q()), (-w / 2 - .012 + q(), h + q())]
    fan = [(0, 1, 4), (1, 2, 3), (1, 3, 4), (0, 4, 5), (0, 5, 6)]; layer, rep, t0 = skin('mura', True); t0 = t0 * tint * rnd(.88, 1.05)
    at = lambda i, e: (*G_(ax, s + pts[i][0], d + e * t / 2), (z + pts[i][1]) * TALL)
    for e in (-1, 1):
        P = np.array([at(i, e) for f in fan for i in f]); N = np.tile((*G_(ax, 0, e), 0), (len(P), 1)); push(P, N, flat_uv(P, N, rep), layer, t0)
    for i in range(7):
        j = (i + 1) % 7; P = np.array([at(i, -1), at(j, -1), at(j, 1), at(i, -1), at(j, 1), at(i, 1)]); a, b = pts[i], pts[j]
        n = np.array([b[1] - a[1], a[0] - b[0]]); n /= np.linalg.norm(n); N = np.tile((*G_(ax, n[0], 0), n[1]), (6, 1)); push(P, N, flat_uv(P, N, rep), layer, t0)

def parapet(ax, s0, s1, z, grade, half, sides=(-1, 1), merlons=None, step=.25, scale=1.0, ends=False):
    out = half + (.07 if grade == 2 else 0); low = (.13 if grade else .17) * scale; T = .095
    spots = merlons if merlons is not None else [s0 + step / 2 + i * step for i in range(round((s1 - s0) / step))][::2]
    for e in sides:
        if grade == 2:                              # beccatelli: mensole a due sbalzi
            n = max(1, round((s1 - s0) / .167))
            for i in range(n):
                s = s0 + (i + .5) * (s1 - s0) / n
                place(ax, s, e * (half + .012), z - .23, .07, .07, .1, rs.stone(1), jit=.006)
                place(ax, s, e * (half + .035), z - .14, .075, .12, .1, rs.stone(4), jit=.006)
            course(ax, s0, s1, e * (half + .03), z - .045, .05, .16)
        for f in (0, 1):                            # muretto, dentro e fuori
            panel(G_(ax, s0, e * (out - f * T)), G_(ax, s1, e * (out - f * T)), z, z + low, 'mura', G_(ax, 0, e * (1 - 2 * f)), cell=.25, amp=.006)
        a, b = G_(ax, s0, e * out), G_(ax, s1, e * (out - T)); slab(min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1]), z + low, 'mura')
        if ends:
            for s, o in ((s0, -1), (s1, 1)): panel(G_(ax, s, e * out), G_(ax, s, e * (out - T)), z, z + low, 'mura', G_(ax, o, 0), amp=0)
        if grade == 0: course(ax, s0, s1, e * (out - T / 2), z + low - .004, .035, T * 1.2)
        for s in spots if grade else ():
            c = G_(ax, s, e * (out - T / 2))
            if grade == 1: merlon(*c, z + low - .005, *G_(ax, .165 * scale, T), .2 * scale, 'mura')
            else:
                swallow(ax, s, e * (out - T / 2), z + low - .005, .185 * scale, T, .3 * scale)
                place(ax, s, e * (out + .001), z + low + .02, .024, .006, .1 * scale, rs.dark(), jit=0)

def footing(ax, s0, s1, grade, half, low=False, high=False): pass

def m_muro(mask, grade=0):
    H, W = rs.WALK, .2; links = [bool(mask & (1 << i)) for i in range(4)]
    foot = .13 if grade == 2 else .06
    if mask in (5, 10):
        ax = 0 if mask == 5 else 1
        side(ax, -.5, .5, W, 0, H, foot=foot, lean=.0)
        slab(*G_(ax, -.5, -W - .02), *G_(ax, .5, W + .02), H, 'mura', cell=.2, amp=.01)
        if ax == 1: pass
        for e in (-1, 1):
            course(ax, -.5, .5, e * W, H - .05, .055, .07); studs(ax, -.5, .5, e * W, .35, H - .2, 6)
            if grade == 2: course(ax, -.5, .5, e * W, .5, .045, .05)
        parapet(ax, -.5, .5, H, grade, .23)
        for _ in range(5): rock(*G_(ax, rnd(-.48, .48), random.choice((-1, 1)) * (W + foot + rnd(0, .06))), rnd(.012, .04))
        return
    P = .28; top = H + .12
    for a, b, o in (((-P, -P), (P, -P), (0, -1)), ((P, P), (-P, P), (0, 1)), ((-P, P), (-P, -P), (-1, 0)), ((P, -P), (P, P), (1, 0))):
        panel(a, b, 0, top, 'mura', o, foot=foot)
    slab(-P, -P, P, P, top, 'mura')
    for x in (-1, 1):
        for y in (-1, 1): quoins(x * (P + .004), y * (P + .004), .2, top - .06, x, y, .15)
    for ax in (0, 1):
        for e in (-1, 1): course(ax, -P - .01, P + .01, e * P, top - .05, .055, .06)
        parapet(ax, -P, P, top + .004 * ax, grade, P + .015 + .003 * ax, merlons=(-P + .08, P - .08) if grade else (), scale=.95 + .02 * ax, ends=True)
    for i, on in enumerate(links):
        if not on: continue
        ax = 0 if i in (0, 2) else 1; far = {0: -1, 1: 1, 2: 1, 3: -1}[i]
        s0, s1 = (P - .01, .5) if far > 0 else (-.5, -P + .01)
        side(ax, s0, s1, W, 0, H, foot=foot)
        a, b = G_(ax, s0, -W - .02), G_(ax, s1, W + .02); slab(*a, *b, H, 'mura', cell=.2, amp=.01)
        for e in (-1, 1): course(ax, s0, s1, e * W, H - .05, .055, .07); studs(ax, s0, s1, e * W, .35, H - .2, 1)
        parapet(ax, s0, s1, H, grade, .23, merlons=(far * .375,))

def m_scala(way, tower=False):
    ax, far = ((0, 1), (0, -1), (1, -1), (1, 1))[way]
    n, S0, S1 = 9, -.44, .5 if tower else .76; h, tread = rs.WALK / n, (.36 - S0) / 8
    for e in (-1, 1):                               # fianchi a gradoni, in muratura
        for k in range(n):
            a = S0 + tread * k; b = S0 + tread * (k + 1) if k < n - 1 else S1
            panel(G_(ax, a * far, e * .3), G_(ax, b * far, e * .3), 0, (k + 1) * h - .02, 'mura', G_(ax, 0, e), amp=.004)
    for k in range(n):
        a, b = S0 + tread * k, S0 + tread * (k + 1) if k < n - 1 else S1
        panel(G_(ax, a * far, -.3), G_(ax, a * far, .3), k * h, (k + 1) * h, 'mura', G_(ax, -far, 0), amp=.003)
        for q in range(3):                          # pedate consumate, in tre lastre
            place(ax, (a + b) / 2 * far - .01 * far, (q - 1) * .21, (k + 1) * h - .034, b - a + .03, .205, .036, rs.stone(random.choice((0, 2, 4))), jit=.006)
    place(ax, (S0 - .04) * far, 0, 0, .09, .66, .03, rs.stone(1), jit=.008)
    if tower:
        place(ax, .497 * far, 0, rs.WALK, .02, .34, .5, rs.stone(2)); place(ax, .482 * far, 0, rs.WALK, .02, .24, .43, rs.dark(), jit=0)
    else:
        place(ax, .785 * far, 0, rs.WALK - .012, .37, .42, .03, rs.stone(2))
        for e in (-1, 1): place(ax, .77 * far, e * .235, rs.WALK - .02, .13, .09, .24, rs.stone(2))

# i due torrioni ai fianchi della porta: dove stanno, quanto sono larghi e fondi, quanto salgono
FLANK, FLANK_W, FLANK_D, FLANK_H = .59, .25, .5, 1.98
SLOT = 1.3                                          # da dove escono le catene del ponte levatoio
def flanks(ax, build):
    """Ripete `build` (centrato nell'origine, con s lungo le mura) ai due lati del passaggio."""
    for e in (-1, 1):
        first = len(SOUP); build(e)
        for s in SOUP[first:]: s[0] += (*G_(ax, e * FLANK, 0), 0)
def windlass(ax, d):
    """Le due bocche delle catene sopra l'arco, con la carrucola di ferro."""
    o = 1 if d > 0 else -1
    for e in (-1, 1):
        place(ax, e * .23, d + o * .012, SLOT - .07, .11, .03, .17, rs.stone(2), jit=.004); place(ax, e * .23, d + o * .03, SLOT - .045, .05, .012, .11, rs.dark(), jit=0)
        c = lambda s: (*G_(ax, s, d + o * .035), SLOT); rod(c(e * .23 - .035), c(e * .23 + .035), .026, rs.iron(), verts=10)
def walkway(ax, w, m):
    """Le porticine dei torrioni: chi fa la ronda entra dal muro ed esce sopra l'arco."""
    for x in (-1, 1):
        for z, h in ((1.2, .5), (rs.GATE, .32)):
            place(ax, x * (w + .008), 0, z, .02, .26, h, rs.dark(), jit=0)
            for y in (-1, 1): place(ax, x * (w + .016), y * .155, z, .045, .06, h, m(), jit=.004)
            place(ax, x * (w + .02), 0, z + h - .01, .06, .4, .06, m(), jit=.004)
def bastion(ax, e, grade):
    """Torrione in muratura: scarpa, cantonali, feritoie, cordoli e il suo parapetto."""
    w, d, H = FLANK_W, FLANK_D, FLANK_H; foot = .11 if grade == 2 else .07
    for a, b, o in (((-w, -d), (w, -d), (0, -1)), ((w, d), (-w, d), (0, 1)), ((-w, d), (-w, -d), (-1, 0)), ((w, -d), (w, d), (1, 0))):
        panel(G_(ax, *a), G_(ax, *b), 0, H, 'mura', G_(ax, *o), cell=.13, amp=.014, foot=foot)
    for x in (-1, 1):
        for y in (-1, 1): p, q = G_(ax, x * (w + .006), y * (d + .006)), G_(ax, x, y); quoins(*p, .1, H - .08, *q, .17)
    for y in (-1, 1):
        for z in (.72, 1.46): slit(('Y' if y > 0 else 'y') if ax == 0 else ('x' if y > 0 else 'X'), *G_(ax, 0, y * d), z)
        for z in (.52, 1.18, H - .06): course(ax, -w, w, y * d, z, .055, .06)
        studs(ax, -w, w, y * d, .8, H - .25, 2)
    for x in (-1, 1): course(1 - ax, -d, d, x * w, H - .06, .055, .06); course(1 - ax, -d, d, x * w, 1.18, .05, .05)
    walkway(ax, w, lambda: rs.stone(2))
    slab(*G_(ax, -w - .02, -d - .02), *G_(ax, w + .02, d + .02), H, 'mura')
    parapet(ax, -w, w, H, grade, d, merlons=(-.17, .17), ends=True, scale=.95)
    parapet(1 - ax, -d, d, H + .004, grade, w, merlons=(-.4, 0, .4), ends=True, scale=.92)
def crest(ax, d, z, cloth=(96, 40, 32)):
    """Lo stemma scolpito sopra l'arco, sotto la sua tettoia di pietra."""
    o = 1 if d > 0 else -1; gold = lambda: rs.mat('gold', (112, 88, 48), rough=.5, metal=.85)
    place(ax, 0, d + o * .014, z - .03, .25, .035, .27, rs.stone(2), jit=.004); place(ax, 0, d + o * .034, z, .18, .02, .2, rs.mat('stemma', cloth, rough=.7), jit=.002)
    place(ax, 0, d + o * .046, z, .032, .012, .2, gold()); place(ax, 0, d + o * .046, z + .1, .18, .012, .032, gold())
    place(ax, 0, d + o * .035, z + .24, .3, .09, .035, rs.stone(1), jit=.004)

def m_porta(axis, grade=0, opened=False):
    ax, H, D = axis, rs.GATE, .32; A, SPRING = .29, .74; foot = .09 if grade == 2 else .04
    for e in (-1, 1):                               # piedritti: fuori, dentro il passaggio
        a, b = sorted((e * .5, e * A)); side(ax, a, b, D, 0, H, foot=foot)
        panel(G_(ax, e * A, -D), G_(ax, e * A, D), 0, SPRING + .02, 'mura', G_(ax, -e, 0), amp=.004)
        panel(G_(ax, e * .5, -D), G_(ax, e * .5, D), 0, H, 'mura', G_(ax, e, 0), amp=0)
        for d in (-1, 1):
            for z in np.arange(.05, H - .15, .14): place(ax, e * (.455 + .012 * (int(z / .14) % 2)), d * (D - .012), z, rnd(.09, .13), .09, .132, rs.stone(random.choice((0, 2, 2))), jit=.008)
    n = 12
    for i in range(n):                              # muratura sopra l'arco
        s0, s1 = -A + i * 2 * A / n, -A + (i + 1) * 2 * A / n; s = (s0 + s1) / 2; z = SPRING + math.sqrt(max(0, A * A - s * s))
        side(ax, s0, s1, D, z, H, cell=.2)
        z0, z1 = (SPRING + math.sqrt(max(0, A * A - q * q)) for q in (s0, s1))      # intradosso
        G = np.array([[(*G_(ax, q, d), w * TALL) for q, w in ((s0, z0), (s1, z1))] for d in (-D, D)]); sheet_of(G, 'mura', np.cross(G[0, 1] - G[0, 0], G[1, 0] - G[0, 0])[2] > 0, .7)
    for i in range(11):
        a = math.pi * (i + .5) / 11; r = A + .06; k = .15 if i == 5 else rnd(.105, .135)
        for d in (-1, 1):
            m = rs.stone(random.choice((0, 2, 4))); z = SPRING + math.sin(a) * r - k / 2
            if ax == 0: box(math.cos(a) * r, d * (D - .015), z, .092, .08, k, m, (0, math.pi / 2 - a, 0), jit=.006)
            else: box(d * (D - .015), math.cos(a) * r, z, .08, .092, k, m, (a - math.pi / 2, 0, 0), jit=.006)
    slab(*G_(ax, -.5, -D - .03), *G_(ax, .5, D + .03), H, 'mura')
    for e in (-1, 1): course(ax, -.5, .5, e * D, H - .06, .06, .07); studs(ax, -.5, .5, e * D, H - .4, H - .2, 3)
    parapet(ax, -.36, .36, H, grade, D + .03, merlons=(-.133, .133))
    flanks(ax, lambda e: bastion(ax, e, grade))
    for d in (-1, 1): windlass(ax, d * D); crest(ax, d * D, 1.17 if grade < 2 else 1.14)
    if opened:
        for e in (-1, 1):
            for i in range(4): place(ax, e * (A - .025), -D + .1 + i * .11, .02, .035, .105, .78, rs.wood(i % 3), jit=.004)
            for z in (.14, .56): place(ax, e * (A - .048), -.04, z, .016, .44, .045, rs.iron())
        for i in range(5):
            s = -.2 + i * .1; place(ax, s, .1, SPRING + .06, .022, .022, math.sqrt(A * A - s * s), rs.iron())
        place(ax, 0, .1, SPRING + .13, .46, .02, .022, rs.iron())
    else:
        import botteghe
        botteghe.leaves(ax, A, SPRING, -.05 if ax == 0 else .05)

def m_torre(grade=0):
    cx, cy, H, R = .5, -.5, rs.KEEPTOP, .92; first = len(SOUP); foot = (.05, .05, .1)[grade]
    for a, b, o in (((-R, -R), (R, -R), (0, -1)), ((R, R), (-R, R), (0, 1)), ((-R, R), (-R, -R), (-1, 0)), ((R, -R), (R, R), (1, 0))):
        panel(a, b, 0, H, 'mura', o, cell=.15, amp=.02, foot=foot)
    for x in (-1, 1):
        for y in (-1, 1): quoins(x * (R + .01), y * (R + .01), .06, H - .08, x, y, .23, h=.15)
    for f, x, y in (('y', 0, -1), ('Y', 0, 1), ('x', 1, 0), ('X', -1, 0)):
        for z, spots in ((.6, (-.42, .42)), (1.15, (0,)), (1.62, (-.42, .42))):
            for s in spots:
                if f == 'y' and z == .6: continue
                slit(f, x * R + (s if y else 0), y * R + (s if x else 0), z)
        ax = 0 if y else 1; d = (y or x) * R
        studs(ax, -R, R, d, .5, H - .3, 13); course(ax, -R, R, d, H - .07, .07, .07)
        if grade: course(ax, -R, R, d, .92, .05, .05); course(ax, -R, R, d, 1.48, .05, .05)
    door(0, -R - .03, .03, .34, .6)
    for i in range(7):
        a = math.pi * i / 6; box(-math.cos(a) * .24, -R - .02, .64 + math.sin(a) * .1, .1, .07, .09, rs.stone(random.choice((0, 2))), (0, a - math.pi / 2, 0))
    slab(-R - .02, -R - .02, R + .02, R + .02, H, 'mura'); slab(-.84, -.84, .84, .84, H + .012, 'assi', cell=.4)
    for ax in (0, 1):
        parapet(ax, -.96, .96, H + .004 * ax, grade, .95 + .003 * ax, merlons=(-.87, -.52, -.17, .17, .52, .87) if ax == 0 else (-.52, -.17, .17, .52), scale=1.12 + .02 * ax, ends=True)
    rs.banner_pole(-.8, .8, H, .6)
    skirt(-R - .1, -R - .1, R + .1, R + .1, 34)
    for s in SOUP[first:]: s[0] += (cx, cy, 0)

# ---------------------------------------------------------------- case
def timber(x0, y0, x1, y1, z0, z1, body='intonaco', posts=4, braces=True):
    """Parete a graticcio sui quattro lati."""
    for a, b, o in (((x0, y0), (x1, y0), (0, -1)), ((x1, y1), (x0, y1), (0, 1)), ((x0, y1), (x0, y0), (-1, 0)), ((x1, y0), (x1, y1), (1, 0))):
        panel(a, b, z0, z1, body, o, amp=.01, cell=.18)
        a, b, o = np.array(a, float) + np.array(o) * .012, np.array(b, float) + np.array(o) * .012, np.array(o)
        q = lambda f, z: (*(a + (b - a) * f), z)
        for z in (z0 + .025, z1 - .025): beam(q(-.005, z), q(1.005, z), .058, rs.wood(1))
        f = [i / (posts - 1) + (rnd(-.03, .03) if 0 < i < posts - 1 else 0) for i in range(posts)]
        for v in f: beam(q(v, z0), q(v, z1), .055, rs.wood(random.choice((0, 1, 1))))
        if braces:
            beam(q(f[0], z0 + (z1 - z0) * .1), q(f[1], z1 - .05), .042, rs.wood(1)); beam(q(f[-1], z0 + (z1 - z0) * .1), q(f[-2], z1 - .05), .042, rs.wood(1))

def chimney(x, y, z0, z1, w=.2):
    shell(x - w / 2, y - w / 2, x + w / 2, y + w / 2, z0, z1, name='sassi', corners=False)
    for q in (z1, z1 + .05): box(x, y, q, w + (.08 if q == z1 else .02), w + (.08 if q == z1 else .02), .045, rs.stone(1), jit=.01)
    box(x, y, z1 + .09, w * .55, w * .55, .012, rs.dark(), jit=0)

def m_casa(kind=0, tiled=False):
    """Casa a due piani: pietra sotto, graticcio che sporge sopra. Tre disegni diversi, di paglia e scandole; `tiled`: rifatta coi coppi."""
    global TALL
    keep, TALL = TALL, 1.0
    cx, cy = .5, -.5; ax = 1 if kind == 1 else 0; low = .62; a, b = (.66, .52) if ax == 0 else (.52, .66)
    if kind == 1: cx -= .12
    if kind == 2: cy += .1
    shell(cx - a, cy - b, cx + a, cy + b, 0, low, name='rustico' if kind != 2 else 'sassi', foot=.02)
    j = .06; high = 1.16 if kind != 2 else 1.05
    for s in np.linspace(-a, a, 6): box(cx + s, cy, low - .02, .06, b * 2 + j * 2.6, .06, rs.wood(1))
    timber(cx - a - j, cy - b - j, cx + a + j, cy + b + j, low + .03, high, posts=5 if ax == 0 else 4)
    base = rs.TERRACOTTA if tiled else (rs.THATCH, rs.SLATE, rs.THATCH)[kind]
    gable(cx - a - j, cy - b - j, cx + a + j, cy + b + j, high, .72 if kind != 2 else .85, base, ax, .15)
    door(cx - .2, cy - b - .015, .03, .26, .5)
    window('y', cx + .3, cy - b - .005, .26, .14, .18, lit=True)
    for s in (-.36, .3): window('y', cx + s * a / .66, cy - b - j - .005, low + .2, .15, .2, lit=s < 0)
    for s in (-.25, .22): window('x', cx + a + j + .005, cy + s, low + .2, .14, .2, lit=s > 0)
    window('x', cx + a + .005, cy + .05, .26, .13, .17)
    chimney(cx - .32, cy + (.26 if ax == 0 else .3), .9, high + .82)
    if kind == 0:                                   # tettoia della legna sul fianco
        logs(cx + a + .17, cy + .15, 4, .5, 1); barrel(cx + a + .15, cy - .42); crate(cx - .5, cy - b - .17)
    elif kind == 1:
        x0, x1 = cx + a, cx + a + .5
        for y in (-.5, .1):
            rod((x1 - .06, cy + y, 0), (x1 - .06, cy + y, .52), .032, rs.wood(0))
        beam((x1 - .06, cy - .56, .53), (x1 - .06, cy + .16, .53), .05, rs.wood(1))
        falda((x1 + .06, cy + .24, .5), (x1 + .06, cy - .64, .5), (x0, cy - .64, .74), (x0, cy + .24, .74), 'coppi' if tiled else 'scandole', .02)
        logs(x0 + .2, cy - .2, 4, .55, 1); barrel(x1 - .2, cy + .42); barrel(x1 - .02, cy + .5)
    else:
        for i in range(9): box(cx - .72 + i * .17, cy - b - .26, 0, .025, .025, rnd(.17, .24), rs.wood(i % 3))
        for z in (.07, .14): beam((cx - .74, cy - b - .26, z), (cx + .68, cy - b - .26, z), .02, rs.wood(1))
        barrel(cx + a + .14, cy - .3); crate(cx + a + .16, cy + .1)
    skirt(cx - a, cy - b, cx + a, cy + b, 30)
    TALL = keep

def m_rocca():
    """Il mastio: cortina con torrette, e la casa del signore che la domina."""
    global TALL
    keep, TALL = TALL, 1.0
    cx, cy = 1.0, -1.0; k = rs.keepstone; E = 1.12; H = 1.42
    shell(cx - 1.42, cy - 1.42, cx + 1.42, cy + 1.42, 0, .14, name='sassi', corners=False, foot=.03); slab(cx - 1.42, cy - 1.42, cx + 1.42, cy + 1.42, .14, 'sassi', tint=.85)
    shell(cx - E, cy - E, cx + E, cy + E, .1, H, k, corners=False, foot=.07)
    for ax, d in ((0, -E), (0, E), (1, -E), (1, E)):
        c, o = (cx, cy) if ax == 0 else (cy, cx)
        for s0, s1 in ((-.84, .84),): course_at(ax, c + s0, c + s1, o + d, H - .07, .07, .08); course_at(ax, c + s0, c + s1, o + d, .78, .05, .05)
    slab(cx - E, cy - E, cx + E, cy + E, H, 'conci'); crenels(cx - E - .03, cy - E - .03, cx + E + .03, cy + E + .03, H, k, n=9, t=.13, h=.27)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = cx + sx * 1.08, cy + sy * 1.08; r = .29
            drum(x, y, .1, 2.0, r + .05, r, 'conci', 18, .012); drum(x, y, 1.86, 2.02, r, r + .06, 'conci', 18, 0); drum(x, y, 2.02, 2.16, r + .06, r + .06, 'conci', 18, 0)
            slab(x - r, y - r, x + r, y + r, 2.05, 'conci')
            for i in range(7):
                a = i * math.tau / 7 + .3; box(x + math.cos(a) * (r + .015), y + math.sin(a) * (r + .015), 2.15, .1, .17, .17 * rnd(.9, 1.08), rs.stone(random.choice((0, 2, 4))), (0, 0, a), jit=.01, tint=rnd(1.1, 1.3))
            for i in range(3): box(x + sx * (r + .012), y + (i - 1) * .001, .5 + i * .5, .03, .045, .22, rs.dark(), jit=0); box(x, y + sy * (r + .012), .5 + i * .5, .045, .03, .22, rs.dark(), jit=0)
    M = .64; T = 2.5
    shell(cx - M, cy - M, cx + M, cy + M, H - .02, T, k)
    for q in (-1, 1):
        course(0, cx - M, cx + M, cy + q * M, T - .06, .06, .08); course(1, cy - M, cy + M, cx + q * M, T - .06, .06, .08)
        for s in (-.28, .28):
            window('y', cx + s, cy - M - .005, 1.86, .15, .28, lit=True); window('x', cx + M + .005, cy + s, 1.86, .15, .28, lit=True)
    hiproof(cx - M - .12, cy - M - .12, cx + M + .12, cy + M + .12, T, .86, rs.SLATE, hip=.36)
    chimney(cx - .38, cy + .3, T - .1, 3.36, .18)
    for s in (-.58, .58): slit('y', cx + s, cy - E, .95, .28); slit('x', cx + E, cy + s, .95, .28); slit('X', cx - E, cy + s, .95, .28); slit('Y', cx + s, cy + E, .95, .28)
    slit('x', cx + E, cy, .95, .28)
    for i in range(6): box(cx - .25 + i * .1, cy - E - .05, .14, .096, .05, .62 + .2 * math.sqrt(max(0, 1 - ((i - 2.5) / 3) ** 2)), rs.wood(i % 3), jit=.003)
    for z in (.26, .56): box(cx, cy - E - .085, z, .58, .02, .045, rs.iron())
    for s in (-1, 1):
        for i in range(5): box(cx + s * (.36 + .015 * (i % 2)), cy - E - .05, .14 + i * .125, .13, .12, .12, rs.stone(random.choice((0, 2, 4))), jit=.008)
    for i in range(9):
        a = math.pi * i / 8; box(cx - math.cos(a) * .36, cy - E - .05, .74 + math.sin(a) * .3, .12, .12, .125, rs.stone(random.choice((0, 2, 4))), (0, a - math.pi / 2, 0), jit=.007)
    for i in range(3): box(cx, cy - 1.52 + i * .1, 0, .84, .1, .05 + i * .05, rs.stone(2), jit=.008)
    red = rs.cloth('orange', (104, 44, 34))
    for s in (-.66, .66): drape(cx + s, cy - E - .03, 1.3, .2, .56, red)
    rs.banner_pole(cx, cy, 3.32, .5)
    skirt(cx - 1.44, cy - 1.44, cx + 1.44, cy + 1.44, 44, .045)
    TALL = keep

def course_at(ax, s0, s1, d, z, h, deep): course(ax, s0, s1, d, z, h, deep)

def drape(x, y, z, w, h, m):
    """Drappo che pende con le pieghe."""
    i = info(m); u, v = np.meshgrid(np.linspace(0, 1, 9), np.linspace(0, 1, 7))
    G = np.stack([x + (u - .5) * w * (1 - .08 * v), y - .02 - .018 * np.sin(u * 14) * (.3 + v), z - v * h - .03 * np.abs(u - .5) * 0 + np.where(v == 1, .05 * np.abs(np.sin(u * math.pi * 1.5)), 0)], 2)
    du, dv = np.gradient(G, axis=1), np.gradient(G, axis=0); N = np.cross(dv, du); N /= np.linalg.norm(N, axis=2, keepdims=True)
    if N[..., 1].mean() > 0: N = -N
    push(tris(G), tris(N), tris(np.stack([u * w, v * h], 2) * i.get('repeat', 1)), i['sheet'] | int(min(1.2, i['contrast']) * 100) << 8, np.array(i['tint']))
    rod((x - w * .6, y - .02, z), (x + w * .6, y - .02, z), .014, rs.wood(1))

def m_mulino():
    global TALL
    keep, TALL = TALL, 1.0
    cx, cy = .5, -.5
    drum(cx, cy, 0, 1.75, .62, .44, 'rustico', 24, .016); drum(cx, cy, 0, .22, .68, .63, 'sassi', 24, .02)
    drum(cx, cy, 1.72, 1.82, .5, .5, 'assi', 24, 0, tint=.7)
    t, v = np.meshgrid(np.linspace(0, math.tau, 25), np.linspace(0, 1, 6)); r = .56 * (1 - v) ** .85 + .015   # cappello di paglia
    G = np.stack([cx + np.cos(t) * r, cy + np.sin(t) * r, 1.8 + .62 * v + .012 * np.sin(t * 7)], 2); sheet_of(G, 'paglia', False, 1, np.stack([t * .5, v * .8], 2))
    door(cx, cy - .635, .03, .26, .52); window('y', cx + .02, cy - .525, 1.1, .13, .17, lit=True); window('x', cx + .55, cy, .85, .13, .18)
    hub = np.array((cx, cy - .72, 1.6)); rod((cx, cy - .3, 1.62), hub, .05, rs.wood(0)); sail = rs.cloth('tela', (178, 164, 130)); si = info(sail)
    axle = moving('gira', hub, (0, 1, 0), rate=.62); axle.__enter__()
    for k in range(4):
        a = k * math.pi / 2 + .42; d, e = np.array((math.cos(a), 0, math.sin(a))), np.array((-math.sin(a), 0, math.cos(a))); L = 1.08
        beam(hub, hub + d * L, .045, rs.wood(1))
        for j in range(8): rod(hub + d * (.22 + j * .12) - e * .02, hub + d * (.22 + j * .12) + e * .24, .009, rs.wood(1))
        for q in (.12, .24): rod(hub + d * .2 + e * q, hub + d * L + e * q, .009, rs.wood(0))
        f = .92 if k % 2 else .62; u, w = np.meshgrid(np.linspace(.22, .22 + (L - .24) * f, 7), np.linspace(.01, .235, 4))      # tela tirata, qualcuna ammainata
        P = hub + u[..., None] * d + w[..., None] * e; P[..., 1] += .012 + .022 * np.sin((w / .235) * math.pi)
        push(tris(P), np.tile((0, -1, 0), (tris(P).shape[0], 1)), tris(np.stack([u, w], 2) * si['repeat']), si['sheet'] | int(si['contrast'] * 100) << 8, np.array(si['tint']))
    axle.__exit__()
    for x, y in ((.72, -.62), (.6, -.74), (.8, -.45)): sack(cx + x, cy + y)
    barrel(cx - .66, cy - .62); crate(cx + .75, cy + .1); skirt(cx - .5, cy - .5, cx + .5, cy + .5, 20)
    TALL = keep

def m_forno():
    """Casa del fornaio col forno a cupola accanto."""
    global TALL
    cx, cy = .5, -.5; z = TALL
    shell(cx - .68, cy - .12, cx + .12, cy + .68, 0, .52, name='rustico'); hiproof(cx - .8, cy - .24, cx + .24, cy + .8, .52, .5, rs.TERRACOTTA)
    door(cx - .3, cy - .135, .02, .24, .36); window('x', cx + .125, cy + .3, .24, .12, .15, lit=True)
    keep, TALL = TALL, 1.0
    x, y = cx + .34, cy - .36; drum(x, y, 0, .3, .4, .38, 'sassi', 16, .02)
    t, v = np.meshgrid(np.linspace(0, math.tau, 19), np.linspace(0, math.pi / 2, 7)); R = .35 * np.cos(v) + .002
    sheet_of(np.stack([x + np.cos(t) * R, y + np.sin(t) * R, .29 + .34 * np.sin(v) + .008 * np.sin(t * 5)], 2), 'intonaco', False, (.62, .5, .42), np.stack([t * .3, v * .35], 2))
    slab(x - .3, y - .3, x + .3, y + .3, .3, 'sassi')
    box(x, y - .34, .3, .24, .09, .2, rs.dark(), jit=0); box(x, y - .375, .31, .15, .03, .09, rs.mat('brace', (255, 120, 30), emit=(255, 110, 20)), jit=0)
    for i in range(7):
        a = math.pi * i / 6; box(x - math.cos(a) * .15, y - .36, .34 + math.sin(a) * .16, .075, .09, .07, rs.stone(random.choice((0, 2, 4))), (0, a - math.pi / 2, 0), jit=.006)
    chimney(x + .05, y + .3, .3, 1.35, .17); logs(cx - .5, cy - .5, 4, .4); box(cx - .02, cy - .62, 0, .34, .2, .2, rs.wood(1))
    for i in range(5): rs.prim('ico_sphere', rs.mat('bread', (150, 104, 56), noise=.3), (cx - .14 + i * .06, cy - .62 + rnd(-.04, .04), .22), (.036, .03, .024), smooth=False, subdivisions=1, radius=1)
    with moving('sale', (x, y, .37), (0, 1, 0), .3, rate=.9, pause=.3):      # la pala che inforna
        rod((x, y - .56, .37), (x, y - 1.0, .33), .012, rs.wood(1)); box(x, y - .5, .36, .13, .17, .014, rs.wood(2), jit=.003)
        for q in (-.03, .035): rod((x + q, y - .5, .374), (x + q, y - .5, .4), .036, rs.mat('bread', (150, 104, 56), noise=.3), .024, 8)
    sack(cx - .72, cy - .5); sack(cx - .62, cy - .6); TALL = keep

def sack(x, y, z=0, s=1):
    m = rs.mat('sack', (138, 118, 84), noise=.4, scale=60, bump=.8); k = 1 / TALL
    rod((x, y, z), (x + rnd(-.01, .01), y, z + .09 * k * s), .06 * s, m, .078 * s); rod((x, y, z + .09 * k * s), (x + rnd(-.015, .015), y, z + .19 * k * s), .078 * s, m, .03 * s); rod((x, y, z + .19 * k * s), (x, y, z + .225 * k * s), .02 * s, m, .034 * s)

def capsule(a, b, r, m, r2=None, verts=14): sack(a[0], a[1], 0, r / .075)

# ---------------------------------------------------------------- rovine
def ruin(size, tall, pieces):
    """Squarci irregolari nei triangoli già fatti, bordi anneriti, macerie sotto."""
    P, N, T, L, C = pieces; lo, hi = -.5, size - .5; top = P[:, 2].max(); mid = lo + size / 2
    if size == 1: holes = [((.06, -.06, tall * 1.12), .34), ((.22, -.22, tall * .45), .13)]
    else:
        q = hi - .12 * size
        holes = [((lo + size * .3, -q, tall * .62), .15 + .06 * size), ((q, -(lo + size * .62), tall * .68), .15 + .06 * size), ((mid + .16 * size, -(mid + .16 * size), top * .8), .2 + .08 * size)]
    M = P.reshape(-1, 3, 3).mean(1)
    if size > 1:                                     # lo squarcio nel tetto cade davvero sul tetto
        up = (N[::3, 2] > .3) & (M[:, 2] > .55 * top)
        if up.any(): want = np.array(holes[2][0]); k = np.flatnonzero(up); holes[2] = (tuple(M[k[np.linalg.norm(M[k] - want, axis=1).argmin()]]), holes[2][1])
    keep = np.ones(len(M), bool); soot = np.ones(len(M))
    for c, r in holes:
        d = np.linalg.norm((M - c) * (1, 1, .8), axis=1) + .06 * np.sin(M @ (23, 19, 31.)) + .04 * np.sin(M @ (-41, 37, 11.))
        keep &= d > r; soot = np.minimum(soot, np.clip(.18 + (d - r) / .28, .18, 1))
    C = C.copy(); C[:, :3] *= np.repeat(soot, 3)[:, None]; k = np.repeat(keep, 3)
    SOUP.append([a[k] for a in (P, N, T, L, C)])
    burnt = rs.mat('fuliggine', (26, 22, 19), rough=.95, noise=.5, scale=20)
    for (x, y, z), r in holes[-1:] if size > 1 else ():
        for i in range(4):                           # travetti rimasti, spezzati a lunghezze diverse
            q = (i - 1.5) * r * .5; l = r * rnd(.5, 1.5); beam((x + q, y - r, (z - r * .55) / TALL), (x + q + rnd(-.03, .03), y - r + l, (z - r * .55 + l * rnd(.3, .6)) / TALL), .04, burnt)
    if size == 1:                                    # il nucleo di pietrame, a vista nello squarcio
        for _ in range(26): rock(rnd(-.3, .32), rnd(-.32, .3) if tall < .9 or True else 0, rnd(.04, .09), rnd(tall * .55, tall * .82) / TALL if random.random() < .6 and tall > .7 else 0)
    for i in range(22 * size):
        t, o = random.gauss(.35 if i % 2 else .6, .2), abs(random.gauss(0, .13)); x, y = (lo + size * t, -hi - o + .06) if i % 2 else (hi + o - .06, -(lo + size * t)); rock(x, y, rnd(.015, .055))

def apply():
    """Riscrive le funzioni di render_sprites con queste."""
    for n in ('box', 'rod', 'shell', 'wall', 'crenels', 'hiproof', 'window', 'door', 'rubble', 'barrel', 'run', 'capsule', 'm_muro', 'm_scala', 'm_porta', 'm_torre', 'm_casa', 'm_rocca', 'm_mulino', 'm_forno'):
        setattr(rs, n, globals()[n])
    rs.place = place
    rs.pad = lambda x, y, half, m, soft=.13: None    # la terra battuta la disegna il terreno
