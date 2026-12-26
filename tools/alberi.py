"""Alberi da vicino: dal tronco vero, sfoltito, spuntano una sessantina di fronde fotografate una per una dalla scansione.
Le fette di export3d_trees.py restano in coda al modello, per quando l'albero è lontano.

    PHOTO_DIR=… python tools/alberi.py [nome …]      riscrive public/3d/<nome>.rdb, la sua lastra e l'indice
    PHOTO_DIR=… python tools/alberi.py --indice      dopo più lavori insieme: lastre e versione nell'indice
"""
import gzip, hashlib, json, math, os, random, struct, sys, tempfile
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', '3d')
SIDE, PER = 1024, 8
TILE = SIDE // PER
VERT = np.dtype([('p', '<i2', 3), ('l', '<u2'), ('n', 'i1', 4), ('t', '<u2', 2), ('c', 'u1', 4)])
BARK = {'pino': ('jolcham_oak_bark_01', (.13, .085, .055)), 'quercia': ('jolcham_oak_bark_01', (.17, .125, .085)), 'palma': ('palm_tree_bark', (.27, .19, .12))}
NAMES = ['pino0', 'pino1', 'pino2', 'pino3', 'quercia0', 'quercia1', 'palma0', 'palma1', 'palma2']

def read(name):
    raw = gzip.decompress(open(os.path.join(OUT, name + '.rdb'), 'rb').read())
    points, count, big = struct.unpack_from('<III', raw, 4); scale, = struct.unpack_from('<f', raw, 16)
    v = np.frombuffer(raw, VERT, points, 20).copy(); w = 4 if big else 2; end = 20 + points * 20 + count * w
    few = struct.unpack_from('<I', raw, end)[0] if len(raw) > end else 0
    i = np.frombuffer(raw, f'<u{w}', few or count, end + 4 if few else end - count * w).astype('u4')
    used, back = np.unique(i, return_inverse=True)
    return v[used], back, scale

def store(name, P, N, T, L, C, sky):
    """Maglia da vicino, poi quella di fette. `L`: lastra e opzioni, già coi numeri dell'indice."""
    old, few, was = read(name)
    scale = max(float(np.abs(P).max()), was)
    v = np.zeros(len(P), VERT)
    v['p'] = np.round(P / scale * 32767); v['l'] = L; v['n'][:, :3] = np.round(N * 127); v['t'] = np.clip(np.round(T * 4096), 0, 65535)
    v['c'][:, :3] = np.round(np.clip(C, 0, 1) ** .5 * 255); v['c'][:, 3] = np.round(np.clip(sky, 0, 1) * 255)
    old['p'] = np.round(old['p'] * (was / scale))
    u, back = np.unique(v, return_inverse=True)
    both = np.concatenate([u, old]); assert len(both) < 65535
    raw = struct.pack('<4sIIIf', b'RDB3', len(both), len(back), 0, scale) + both.tobytes() + back.astype('<u2').tobytes() + struct.pack('<I', len(few)) + (few + len(u)).astype('<u2').tobytes()
    open(os.path.join(OUT, name + '.rdb'), 'wb').write(gzip.compress(raw, 9, mtime=0))
    print('ALBERO', name, len(back) // 3, 'facce da vicino,', len(few) // 3, 'da lontano', flush=True)

def numbers():
    """Le lastre nuove vanno in fondo all'elenco, sempre nello stesso ordine: così più lavori insieme non si pestano i piedi."""
    index = json.load(open(os.path.join(OUT, 'indice.json'))); files = [s['file'] for s in index['sheets']]
    for f, cut in [(b + '.webp', False) for b in ('jolcham_oak_bark_01', 'palm_tree_bark')] + [(f'fronde_{n}.webp', True) for n in NAMES]:
        if f not in files: files.append(f); index['sheets'].append({'file': f, 'cut': cut})
    assert len(files) <= 64
    return index, files

def keep(im, name, quality):
    im.save(os.path.join(OUT, name + '.webp'), quality=quality, alpha_quality=60, method=5, exact=True)
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(os.path.join(OUT, name + '-lo.webp'), quality=quality - 4, alpha_quality=60, method=5, exact=True)

def spread(sheet):
    """Il colore corre sotto i bordi trasparenti: da lontano niente aloni."""
    a = sheet[..., 3:] / 255.; c = sheet[..., :3].astype('f'); fill, w = c * a, a.copy()
    for k in (1, 2, 4, 8, 16, 32):
        for ax in (0, 1):
            fill = fill + np.roll(fill, k, ax) * .5 + np.roll(fill, -k, ax) * .5; w = w + np.roll(w, k, ax) * .5 + np.roll(w, -k, ax) * .5
    return Image.fromarray(np.concatenate([np.clip(np.where(a > .5, c, fill / np.maximum(w, 1e-6)), 0, 255).astype('u1'), sheet[..., 3:]], 2))

def tube(path, radii, around=8, tile=1.6):
    """Un tronco a sezioni, con le coordinate della corteccia."""
    path, P, N, T = np.array(path, float), [], [], []
    turn = np.linspace(0, math.tau, around + 1); ring = np.stack([np.cos(turn), np.sin(turn), turn * 0], 1)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    for i in range(len(path) - 1):
        for j in range(around):
            for a, b in ((0, 0), (0, 1), (1, 1), (0, 0), (1, 1), (1, 0)):
                P.append(path[i + a] + ring[j + b] * radii[i + a]); N.append(ring[j + b]); T.append(((j + b) / around * tile, run[i + a] * tile * 1.4))
    return np.array(P), np.array(N), np.array(T)

def timber(bpy, F, faces):
    """Tronco e rami veri, sfoltiti; la corteccia si stende da due lati."""
    import render_sprites as rs
    P, back = np.unique(np.round(F.reshape(-1, 3), 5), axis=0, return_inverse=True); tri = back.reshape(-1, 3); tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    me = rs.mesh_from('legno', [tuple(p) for p in P], [tuple(t) for t in tri]); o = bpy.data.objects.new('legno', me); bpy.context.scene.collection.objects.link(o)
    d = o.modifiers.new('meno', 'DECIMATE'); d.ratio = faces / len(tri); bpy.context.view_layer.update()
    m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); m.calc_loop_triangles()
    q = np.empty(len(m.vertices) * 3, 'f'); m.vertices.foreach_get('co', q); q = q.reshape(-1, 3); t = np.empty(len(m.loop_triangles) * 3, 'i'); m.loop_triangles.foreach_get('vertices', t); t = t.reshape(-1, 3)
    o.hide_render = True; bpy.context.scene.collection.objects.unlink(o)
    fn = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]); vn = np.zeros_like(q)
    for j in range(3): np.add.at(vn, t[:, j], fn)
    vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-9)
    a, side = q[t].reshape(-1, 3), np.repeat(np.abs(fn[:, 0]) > np.abs(fn[:, 1]), 3)
    return a, vn[t].reshape(-1, 3), np.stack([np.where(side, a[:, 1], a[:, 0]) * 3, a[:, 2] * 2], 1)

def quads(cards, heart, span):
    """Ogni fronda: due carte incrociate e un po' arcuate con la stessa fotografia."""
    P, T = [], []
    for slot, (o, U, V, D, su, sv, bend) in enumerate(cards):
        r, q = divmod(slot, PER)
        for turn in (0, 1.22):
            u = U * math.cos(turn) + D * math.sin(turn); d = D * math.cos(turn) - U * math.sin(turn)
            for a, b in ((0, .5), (.5, 1)):
                for x, y in ((a, 0), (b, 0), (b, 1), (a, 0), (b, 1), (a, 1)):
                    P.append(o + u * (x - .5) * su + V * (y - .5) * sv + d * bend * (.25 - (x - .5) ** 2) * 2)
                    T.append(((q * TILE + 2 + x * (TILE - 4)) / SIDE, 1 - ((r + 1) * TILE - 2 - y * (TILE - 4)) / SIDE))
    P, T = np.array(P), np.array(T); N = (P - heart) / span
    return P, N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6), T

def tree(name):
    import bpy
    from mathutils import Matrix
    import render_sprites as rs, export3d_trees as ex
    rng = np.random.default_rng(5)
    rs.setup(); ex.light(); rs.LIVE, rs.STATIC = False, True
    {j[0]: j[5] for j in rs.jobs()}[name]()
    for o in bpy.data.objects:
        if o.type == 'MESH' and o not in rs.OBJS: o.hide_render = True
    plants = [o for o in rs.OBJS if len(o.data.polygons) > 20000]
    for o in rs.OBJS:
        if o not in plants: o.hide_render = True          # l'erba al piede la fa già il prato
    bpy.context.view_layer.update()
    parts, wood = [], []
    for o in plants:                                      # triangoli, uv e materiale di ogni esemplare, a posto nel mondo
        me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
        co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); m = np.array(o.matrix_world); co = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        tri = np.empty(n * 3, 'i'); me.loop_triangles.foreach_get('vertices', tri); lo = np.empty(n * 3, 'i'); me.loop_triangles.foreach_get('loops', lo)
        uv = np.empty(len(me.loops) * 2, 'f'); me.uv_layers.active.data.foreach_get('uv', uv); mi = np.empty(n, 'i'); me.loop_triangles.foreach_get('material_index', mi)
        parts.append((co[tri].reshape(-1, 3, 3), uv.reshape(-1, 2)[lo].reshape(-1, 3, 2), mi, list(me.materials)))
        o.visible_camera = False                          # fa ombra alle altre fronde, ma non si vede
    F = np.concatenate([p[0] for p in parts]); UV = np.concatenate([p[1] for p in parts])
    mats, M = [], []
    for _, _, mi, own in parts:
        to = []
        for m in own:
            if m not in mats: mats.append(m)
            to.append(mats.index(m))
        M.append(np.array(to)[mi])
    M = np.concatenate(M); mid = F.mean(1)
    trunk = np.array([m.name.endswith(('medium_branches', 'tree_01', 'tree_02')) for m in mats])[M]
    top = float(F[..., 2].max())
    log = timber(bpy, F[trunk], 420 if name[0] == 'p' else 620)
    # le fronde: gruppi di foglie vicine
    leafy = np.flatnonzero(~trunk); K = PER * PER
    pick = mid[rng.choice(leafy, 24000)] * (1, 1, 1.25); seeds = pick[rng.choice(len(pick), 1)]
    while len(seeds) < K: seeds = np.vstack([seeds, pick[np.argmax(((pick[:, None] - seeds[None]) ** 2).sum(-1).min(1) * rng.uniform(.6, 1, len(pick)))]])
    for _ in range(12):
        own = ((pick[:, None] - seeds[None]) ** 2).sum(-1).argmin(1); seeds = np.array([pick[own == k].mean(0) if (own == k).any() else seeds[k] for k in range(K)])
    own = np.concatenate([((mid[c][:, None] * (1, 1, 1.25) - seeds[None]) ** 2).sum(-1).argmin(1) for c in np.array_split(leafy, max(1, len(leafy) // 60000))])
    cam = bpy.data.objects.new('fronda', bpy.data.cameras.new('fronda')); bpy.context.scene.collection.objects.link(cam); cam.data.type = 'ORTHO'
    sc = bpy.context.scene; sc.camera = cam; sc.cycles.samples = 12; sc.render.resolution_x = sc.render.resolution_y = TILE * 2
    sheet, cards, path_ = np.zeros((SIDE, SIDE, 4), 'u1'), [], os.path.join(tempfile.mkdtemp(), 'f.png')
    heart = np.array([*np.median(mid[leafy][:, :2], 0), top * .42]); span = np.ptp(mid[leafy], axis=0)
    for k in range(K):
        f = leafy[own == k]
        if len(f) < 30: continue
        q = F[f].reshape(-1, 3); c = q.mean(0); D = np.linalg.eigh(np.cov((q - c)[:: max(1, len(q) // 20000)].T))[1][:, 0]
        away = c - heart
        if D @ away < 0: D = -D
        D = D * .7 + away / np.linalg.norm(away) * .45; D /= np.linalg.norm(D)
        U = np.cross((0, 0, 1.), D); U /= np.linalg.norm(U); V = np.cross(D, U)
        x, y = (q - c) @ U, (q - c) @ V; (x0, x1), (y0, y1) = np.percentile(x, (.3, 99.7)), np.percentile(y, (.3, 99.7)); o = c + U * (x0 + x1) / 2 + V * (y0 + y1) / 2; su, sv = x1 - x0, y1 - y0
        me = bpy.data.meshes.new('fronda'); n = len(f)
        me.vertices.add(n * 3); me.vertices.foreach_set('co', q.astype('f').ravel()); me.loops.add(n * 3); me.loops.foreach_set('vertex_index', np.arange(n * 3)); me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(n) * 3)
        me.uv_layers.new().data.foreach_set('uv', UV[f].ravel())
        for m in mats: me.materials.append(m)
        me.polygons.foreach_set('material_index', M[f]); me.update()
        one = bpy.data.objects.new('fronda', me); sc.collection.objects.link(one); one.visible_shadow = False
        p = o + D * 3; cam.matrix_world = Matrix(((*[0] * 4,), (*[0] * 4,), (*[0] * 4,), (0, 0, 0, 1))); cam.matrix_world = Matrix([[U[i], V[i], D[i], p[i]] for i in range(3)] + [[0, 0, 0, 1]])
        big = max(su, sv); cam.data.ortho_scale = big; cam.data.clip_start, cam.data.clip_end = .1, 9
        sc.render.filepath = path_; bpy.ops.render.render(write_still=True)
        im = Image.open(path_).convert('RGBA').convert('RGBa'); W = TILE * 2; a, b = su / big * W / 2, sv / big * W / 2
        small = np.asarray(im.resize((TILE - 4, TILE - 4), Image.LANCZOS, (W / 2 - a, W / 2 - b, W / 2 + a, W / 2 + b)).convert('RGBA'))
        r, s = divmod(len(cards), PER); sheet[r * TILE + 2:(r + 1) * TILE - 2, s * TILE + 2:(s + 1) * TILE - 2] = small
        cards.append((o, U, V, D, su, sv, min(su, sv) * .25)); bpy.data.objects.remove(one); bpy.data.meshes.remove(me)
        if k % 16 == 15: print(name, k + 1, 'fronde', flush=True)
    return cards, sheet, heart, span, log

def palm(name):
    """Fronde disegnate foglia per foglia: la scansione di una palma non c'è."""
    from PIL import ImageDraw
    rnd = random.Random(name); big = 4; W = TILE * 4; im = Image.new('RGBA', (SIDE * big // 1, SIDE * big // 2), (0, 0, 0, 0)); pen = ImageDraw.Draw(im); row = im.height // 4
    for k in range(4):                                    # quattro fronde lunghe quanto la lastra
        y0 = row * (k + .5); L = im.width - 120
        rib = lambda t: (60 + L * t, y0 + math.sin(t * 2.6 + k) * row * .05)
        tone = [(74, 92, 44), (92, 104, 50), (62, 82, 42), (124, 112, 62)][k]
        for i in range(150):
            t = .1 + .9 * i / 149; reach = row * .47 * math.sin(math.pi * min(1, .16 + t * .86)) ** .6 * rnd.uniform(.82, 1.04)
            for s in (-1, 1):
                x, y = rib(t); a = s * (1.12 - .62 * t + rnd.uniform(-.09, .09)); ex, ey = x + math.cos(a) * reach * 1.05, y + math.sin(a) * reach; wide = 9 * (1.15 - t * .6)
                nx, ny = -math.sin(a) * wide, math.cos(a) * wide; g = rnd.uniform(.72, 1.2); c = tuple(int(v * g) for v in tone); mx, my = (x + ex) / 2, (y + ey) / 2
                pen.polygon([(x, y), (mx + nx, my + ny), (ex, ey), (mx, my)], fill=(*c, 255)); pen.polygon([(x, y), (mx - nx, my - ny), (ex, ey), (mx, my)], fill=(*(int(v * .74) for v in c), 255))
        pts = [rib(i / 40) for i in range(41)]
        for i in range(40): pen.line([pts[i], pts[i + 1]], fill=(134, 122, 74, 255), width=int(17 * (1 - i / 44)) + 3)
    small = np.asarray(im.convert('RGBa').resize((SIDE, SIDE // 2), Image.LANCZOS).convert('RGBA')); sheet = np.zeros((SIDE, SIDE, 4), 'u1'); sheet[:SIDE // 2] = small
    h, lean, way = rnd.uniform(1.25, 1.65), rnd.uniform(.08, .26), rnd.uniform(0, 6.28)
    path = [(math.cos(way) * lean * f * f, math.sin(way) * lean * f * f, h * f - .02) for f in np.linspace(0, 1, 9)]; radii = [.062 - .026 * f + (.02 if f == 0 else 0) for f in np.linspace(0, 1, 9)]
    crown = np.array(path[-1]); P, N, T, sky = [], [], [], []
    for k in range(26):
        tier = k / 26; a = k * 2.39996 + rnd.uniform(-.2, .2); rise = .95 - 1.55 * tier + rnd.uniform(-.1, .1); long = rnd.uniform(.72, .9); drop = .55 + .5 * tier; q = 3 if tier > .86 else rnd.randrange(3); wide = .16
        o = np.array([math.cos(a), math.sin(a), 0]); side = np.array([-math.sin(a), math.cos(a), 0]); spine, p, ang = [crown.copy()], crown.copy(), rise
        for i in range(6): p = p + (o * math.cos(ang) + np.array([0, 0, math.sin(ang)])) * long / 6; ang -= drop * .42 * (1 + i * .18); spine.append(p)
        for i in range(6):
            for s in (-1, 1):                             # le due metà si piegano a tetto lungo la nervatura
                for u, v in ((0, 0), (1, 0), (1, 1), (0, 0), (1, 1), (0, 1)):
                    b = spine[i + u] + (side * s * wide - np.array([0, 0, wide * .5])) * v; P.append(b); T.append(((i + u) / 6 * .97 + .015, 1 - (q + .5 + s * v * .48) / 8)); n = np.array([0, 0, 1.]) + side * s * .5 + o * .3; N.append(n / np.linalg.norm(n)); sky.append(.55 + .45 * min(1, (i + u) / 3) - .25 * tier)
    return (np.array(P), np.array(N), np.array(T), np.array(sky)), sheet, path, radii

def make(name):
    index, files = numbers(); kind = name.rstrip('0123456789')
    if kind == 'palma': (P, N, T, sky), sheet, path, radii = palm(name); a, b, c = tube(path, radii, 10)
    else:
        cards, sheet, heart, span, (a, b, c) = tree(name)
        P, N, T = quads(cards, heart, span); sky = np.clip(.72 + .4 * (np.linalg.norm((P - heart) / span, axis=1) - .25), .6, 1)
    keep(spread(sheet), f'fronde_{name}', 84)
    bark, tint = BARK[kind]
    L = np.concatenate([np.full(len(P), 32768 | files.index(f'fronde_{name}.webp')), np.full(len(a), 90 << 8 | files.index(bark + '.webp'))])
    # le uv di ogni triangolo si riportano vicino allo zero: nel file stanno in sedici bit
    c = c.reshape(-1, 3, 2); c = (c - np.floor(c.min(1, keepdims=True))).reshape(-1, 2)
    C = np.concatenate([np.ones((len(P), 3)), np.tile(tint, (len(a), 1))])
    store(name, np.concatenate([P, a]), np.concatenate([N, b]), np.concatenate([T, c]), L, C, np.concatenate([sky, np.clip(1 - a[:, 2] / max(a[:, 2].max(), .1) * .5, .5, 1)]))

def close():
    index, files = numbers(); photo = os.environ['PHOTO_DIR']
    for b in ('jolcham_oak_bark_01', 'palm_tree_bark'):
        d = os.path.join(photo, b); find = lambda *kinds: next((os.path.join(d, f) for k in kinds for f in sorted(os.listdir(d)) if k in f.lower() and f.lower().endswith(('.jpg', '.png'))), None)
        def grey(p): a = np.asarray(Image.open(p).convert('L').resize((SIDE, SIDE), Image.LANCZOS)).astype('f'); return np.clip(a / a.mean() * 127.5, 0, 255).astype('u1')
        g = grey(find('diff', 'col')); keep(Image.fromarray(np.stack([g, grey(find('disp', 'height') or find('diff', 'col')), g], 2)), b, 84)
    h = hashlib.sha1()
    for f in sorted(os.listdir(OUT)):
        if f != 'indice.json': h.update(open(os.path.join(OUT, f), 'rb').read())
    index['version'] = h.hexdigest()[:8]; json.dump(index, open(os.path.join(OUT, 'indice.json'), 'w'), separators=(',', ':'))

if __name__ == '__main__':
    if '--indice' in sys.argv: close()
    else:
        for n in sys.argv[1:] or NAMES: make(n)
