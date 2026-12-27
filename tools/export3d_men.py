"""Porta guerrieri, macchine e popolani nel motore 3D: una maglia leggera, una sola immagine, e la posizione di ogni punto in ogni posa.

    PHOTO_DIR=… SPRITE_DIR=… python tools/export3d_men.py CARTELLA nome …
Il file .pose tiene intestazione, punti (uv), indici, e una riga per posa; il colore va in un .webp accanto.
"""
import math, os, struct, sys, time
import bpy
import numpy as np
from PIL import Image
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_sprites as rs

SKIN = ('pelle', 'skin', 'hide')
ATTACK = (0, .22, .35, .45, .7, .75, .85, 1)
FOOT = ('arciere', 'balestriere', 'lanciere', 'picchiere', 'spadaccino', 'predone', 'fromboliere', 'bruto', 'geniere', 'scalatore', 'signore', 'medico', 'sabotatore',
        'giannizzero', 'azap', 'deli', 'pascia', 'huscarlo', 'berserker', 'jarl', 'khan')
HORSE = ('cavaliere', 'incursore', 'arcierecavallo', 'sipahi', 'keshik', 'nomade')
ENGINES = {'ariete': rs.m_ariete, 'balista': rs.m_balista, 'balistatorre': rs.m_balistatorre, 'catapulta': rs.m_catapulta, 'mangano': rs.m_mangano, 'trabucco': rs.m_trabucco,
           'torreassedio': lambda p, a: rs.m_torreassedio(p), 'carovana': rs.m_carovana, 'pavese': rs.m_pavese}

def poses(name):
    """(posa, funzione che la costruisce) nell'ordine del file: fermo, sedici passi, otto momenti del colpo, le cadute, parata e barcollamento, un secondo colpo."""
    if name in FOOT:
        k = 1.18 if name in ('bruto', 'berserker') else 1.1 if name in ('signore', 'pascia', 'jarl', 'khan') else 1.0
        make = lambda pose, ph: (lambda: rs.scaled(lambda: rs.person(name, pose, ph), k))
        out = [make('idle', 0)] + [make('walk', i / 16) for i in range(16)] + [make('attack' if name != 'medico' else 'idle', v if name != 'medico' else 0) for v in ATTACK]
        fight = name not in ('medico', 'scalatore', 'arciere', 'balestriere', 'fromboliere', 'giannizzero')
        # in coda, così i numeri di prima non cambiano: parata, barcollamento, e i quattro momenti del secondo colpo
        more = [make('parry', 0), make('stagger', 0)] + ([make('attack2', v) for v in (0, .45, .7, 1)] if fight else [])
        more += [make('run', i / 8) for i in range(8)] + [make('idle2', 0), make('idle3', 0)]        # sempre le ultime dieci: corsa, e due pose d'attesa
        return out + [(lambda v=v, w=w: rs.lying(name, v, w)) for w in range(3) for v in (.3, .68, 1)] + more
    if name in HORSE:
        make = lambda pose, ph: (lambda: rs.mounted(name, pose, ph))
        return [make('idle', 0)] + [make('walk', i / 16) for i in range(16)] + [make('attack', v) for v in ATTACK] + [(lambda v=v: rs.lying_horse(name, v)) for v in (.3, .68, 1)] + [make('parry', 0), make('stagger', 0)]
    if name in ENGINES:
        f = ENGINES[name]
        # la balista si ricarica: sulla torre, che non cammina, al posto dei passi; da campo in coda
        tower, field = name == 'balistatorre', name == 'balista'
        steps = [(lambda i=i: f(0, 0, i / 15)) for i in range(16)] if tower else [(lambda i=i: f(i / 16 or 1e-9, 0)) for i in range(16)]
        return [(lambda: f(0, 0))] + steps + [(lambda v=v: f(0, v)) for v in (0, .25, .5, .75, 1)] + ([(lambda i=i: f(0, 0, i / 11)) for i in range(12)] if field else [])
    carry = name.split('_')[1]                     # popolo_legno…
    who = 'donna' if carry == 'donna' else 'uomo'
    make = lambda pose, ph: (lambda: rs.person(who, pose, ph, carry=carry))
    return [make('idle', 0)] + [make('walk', i / 16) for i in range(16)] + ([(lambda: rs.lying(who))] if carry in ('uomo', 'donna') else [])

def grab():
    """Gli oggetti della posa: nome del materiale, punti nel mondo, triangoli."""
    for o in rs.OBJS:                               # i panni restano un foglio solo: alleggeriti, il rovescio affiorerebbe
        for m in list(o.modifiers):
            if m.type == 'SOLIDIFY' and abs(m.thickness) < .0065 and 'corona' not in o.name: o.modifiers.remove(m)
            elif m.type == 'SUBSURF' and o.data.name.startswith('barba'): o.modifiers.remove(m)      # le ciocche passano intere: sfoltite diventano grumi
    bpy.context.view_layer.update()
    dg, out = bpy.context.evaluated_depsgraph_get(), []
    for o in rs.OBJS:
        if o.type != 'MESH': continue
        e = o.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles()
        co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co)
        tv = np.empty(len(me.loop_triangles) * 3, 'i'); me.loop_triangles.foreach_get('vertices', tv)
        M = np.array(o.matrix_world)
        out.append((o.material_slots[0].material.name if o.material_slots and o.material_slots[0].material else '-', co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3], tv.reshape(-1, 3), o))
        e.to_mesh_clear()
    return out

def match(ref, now):
    """A ogni oggetto della posa di riferimento il suo in questa: stesso materiale, stessi punti, stesso ordine."""
    left, out = list(range(len(now))), []
    for name, co, *_ in ref:
        i = next((j for j in left if now[j][0] == name and len(now[j][1]) == len(co)), None)
        if i is not None: left.remove(i)
        out.append(None if i is None else now[i][1])
    return out

def simplify(co, tri, faces):
    """Meno facce; ogni punto nuovo si ricorda su quale faccia vecchia poggia."""
    me = rs.mesh_from('basso', [tuple(p) for p in co], [tuple(t) for t in tri])
    o = bpy.data.objects.new('basso', me); bpy.context.scene.collection.objects.link(o)
    w = o.modifiers.new('salda', 'WELD'); w.merge_threshold = 1e-5
    if len(tri) > faces:
        d = o.modifiers.new('meno', 'DECIMATE'); d.ratio = faces / len(tri)
    bpy.context.view_layer.update()
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh(); m.calc_loop_triangles()
    p = np.empty(len(m.vertices) * 3, 'f'); m.vertices.foreach_get('co', p); p = p.reshape(-1, 3)
    t = np.empty(len(m.loop_triangles) * 3, 'i'); m.loop_triangles.foreach_get('vertices', t); t = t.reshape(-1, 3)
    e.to_mesh_clear(); bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    tree = BVHTree.FromPolygons([tuple(v) for v in co], [tuple(v) for v in tri])
    face, bary = np.zeros(len(p), 'i'), np.zeros((len(p), 3))
    for i, v in enumerate(p):
        at, _, f, _ = tree.find_nearest(tuple(v))
        a, b, c = co[tri[f]]; ab, ac, ap = b - a, c - a, np.array(at) - a
        d00, d01, d11, d20, d21 = ab @ ab, ab @ ac, ac @ ac, ap @ ab, ap @ ac
        den = d00 * d11 - d01 * d01
        vv, ww = ((d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den) if abs(den) > 1e-18 else (0, 0)
        face[i], bary[i] = f, (1 - vv - ww, vv, ww)
    return p, t, tri[face], bary

def shown(P, T):
    """Quali facce si vedono da fuori, provando da molti lati con una mappa di profondità."""
    seen, n = np.zeros(len(T), bool), 220
    c = P[T].mean(1); lo, size = P.min(0), np.linalg.norm(np.ptp(P, 0)) * 1.02
    for k in range(40):
        z = 1 - (k + .5) / 40 * 1.25; r = math.sqrt(max(0, 1 - z * z)); a = k * 2.39996
        d = np.array([r * math.cos(a), r * math.sin(a), z])
        u = np.cross(d, (0, 0, 1) if abs(z) < .95 else (1, 0, 0)); u /= np.linalg.norm(u); v = np.cross(d, u)
        q = P[T]; w = np.stack([q, (q + q[:, [1, 2, 0]]) / 2], 1).reshape(len(T), -1, 3); w = np.concatenate([w, c[:, None]], 1)
        x = ((w @ u - (P @ u).min()) / size * (n - 1)).astype(int); y = ((w @ v - (P @ v).min()) / size * (n - 1)).astype(int); h = w @ d
        depth = np.full((n + 2, n + 2), -9.0); np.maximum.at(depth, (x, y), h)
        seen |= (h > depth[x, y] - size * .004).any(1)
    return seen

def export(name, out, budget=0, side=1024):
    t0 = time.time()
    rs.LIVE, rs.STATIC = True, False
    budget = budget or (6400 if name.startswith('balista') else 4200 if name in ENGINES else 8200 if name in HORSE else 5200)
    build = poses(name)
    build[0](); ref = grab()
    # le ciocche di barba e capelli restano solo nell'immagine
    solid = [i for i, r in enumerate(ref) if not r[0].startswith(('pelo', 'pelliccia', 'mane', 'eyebrow', 'occhi')) or len(r[2]) < 400]
    area = [np.linalg.norm(np.cross(r[1][r[2][:, 1]] - r[1][r[2][:, 0]], r[1][r[2][:, 2]] - r[1][r[2][:, 0]]), axis=1).sum() for r in ref]
    P, T, SRC, W, own, kept, at = [], [], [], [], [], [], 0
    whole = sum(math.sqrt(area[i]) for i in solid)
    for i in solid:
        share = 950 if ref[i][0].startswith('barba') else max(12, int(budget * 1.7 * math.sqrt(area[i]) / whole))      # le ciocche fanno il profilo del volto
        p, t, s, w = simplify(ref[i][1], ref[i][2], share)
        if not len(t): continue
        P.append(p); T.append(t + at); SRC.append(s); W.append(w); own.append((i, len(p))); kept.append(t); at += len(p)
    P, T = np.concatenate(P), np.concatenate(T)
    part = np.repeat(np.arange(len(own)), [len(t) for t in kept])
    # si tiene ogni faccia che si vede in almeno una posa: il braccio dietro lo scudo da fermi compare camminando
    vis = shown(P, T)
    for k in (len(build) // 6, len(build) // 3, len(build) * 2 // 3, -1):
        rs.clear(); build[k](); now, q = match(ref, grab()), []
        for (i, n), p, s, w in zip(own, np.split(P, np.cumsum([n for _, n in own])[:-1]), SRC, W): q.append((now[i][s] * w[..., None]).sum(1) if now[i] is not None else p)
        vis |= shown(np.concatenate(q), T)
    rs.clear(); build[0](); ref = grab()
    T, part = T[vis], part[vis]
    # --- l'immagine: la maglia fitta si proietta su quella leggera ---
    used, T = np.unique(T, return_inverse=True); T = T.reshape(-1, 3)
    low = bpy.data.objects.new('leggero', rs.mesh_from('leggero', [tuple(p) for p in P[used]], [tuple(t) for t in T]))
    bpy.context.scene.collection.objects.link(low)
    bpy.context.view_layer.objects.active = low
    for o in bpy.context.scene.objects: o.select_set(o is low)
    # la pelle si stende più larga: i volti hanno più punti d'immagine
    flat, wide = P[used].copy(), P[used].copy()
    for k, (i, _) in enumerate(own):
        if ref[i][0].startswith(SKIN):
            v = np.unique(T[part == k])
            v = v[flat[v][:, 2] > flat[v][:, 2].max() - .16] if len(v) else v      # solo la testa
            if len(v): wide[v] = flat[v].mean(0) + (flat[v] - flat[v].mean(0)) * 1.8
    low.data.vertices.foreach_set('co', wide.ravel())
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT')
    low.data.vertices.foreach_set('co', flat.ravel()); low.data.update()
    # tre immagini: colore, verso della superficie, e materiale (metallo, ruvidezza, pelle)
    ims = [bpy.data.images.new('cotto', side, side, float_buffer=k == 1, is_data=k > 0) for k in range(3)]
    for im in ims: im.generated_color = (0, 0, 0, 0)
    m = bpy.data.materials.new('cotto'); m.use_nodes = True
    n = m.node_tree.nodes.new('ShaderNodeTexImage'); m.node_tree.nodes.active = n
    for mt in {s.material for r in ref for s in r[3].material_slots if s.material}:
        glow(mt)
    sc = bpy.context.scene
    sc.cycles.samples = 6; sc.cycles.use_denoising = False
    size = float(np.ptp(P, 0).max())
    uv = np.empty(len(low.data.loops) * 2, 'f'); low.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    corner = np.empty(len(low.data.loops), 'i'); low.data.loops.foreach_get('vertex_index', corner)
    # pezzo per pezzo, ciascuno dal suo originale: la maglia di ferro non affiora dalla stoffa; peli e occhi vanno sulla pelle
    # gli originali si fissano una volta sola e stanno fuori dalla scena finché non servono: ogni cottura la rilegge tutta
    dg, cast, stage = bpy.context.evaluated_depsgraph_get(), [], bpy.context.scene.collection
    for r in ref:
        o = bpy.data.objects.new('originale', bpy.data.meshes.new_from_object(r[3].evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)); o.matrix_world = r[3].matrix_world.copy()
        for j, s in enumerate(r[3].material_slots):
            if s.link == 'OBJECT' and j < len(o.material_slots): o.material_slots[j].link = 'OBJECT'; o.material_slots[j].material = s.material
        cast.append(o)
    detail = [cast[i] for i in range(len(ref)) if i not in solid and ref[i][0] != 'occhi']
    eyes = [cast[i] for i in range(len(ref)) if i not in solid and ref[i][0] == 'occhi']
    hairs = []
    away = [(o, list(o.users_collection)) for o in list(bpy.context.scene.objects)]
    for o, homes in away:
        for h in homes: h.objects.unlink(o)
    kin = {}                                        # i pezzi dello stesso materiale si cuociono insieme
    for k, (i, _) in enumerate(own): kin.setdefault(ref[i][0], []).append(k)
    for what, ks in kin.items():
        at = np.flatnonzero(np.isin(part, ks))
        if not len(at): continue
        me = rs.mesh_from('pezzo', [tuple(p) for p in P[used]], [tuple(t) for t in T[at]])
        me.uv_layers.new().data.foreach_set('uv', uv.reshape(-1, 3, 2)[at].ravel())
        me.materials.append(m)
        piece = bpy.data.objects.new('pezzo', me); bpy.context.scene.collection.objects.link(piece)
        source = [cast[own[k][0]] for k in ks]
        if len(source) > 1:                         # uniti in uno: Blender cuoce un originale alla volta
            for o in source: stage.objects.link(o)
            for o in bpy.context.scene.objects: o.select_set(o in source)
            bpy.context.view_layer.objects.active = source[0]; bpy.ops.object.join()
            for k in ks: cast[own[k][0]] = source[0]
            source = source[:1]; stage.objects.unlink(source[0])
        if what.startswith(SKIN): source = source + eyes      # gli occhi stanno dentro le palpebre: vince ciò che è più in fuori
        def cook(source, im, q, samples):
            n.image = im
            for change in SWITCH: change(q)
            sc.cycles.samples = samples
            for o in source: stage.objects.link(o)
            for o in bpy.context.scene.objects: o.select_set(True)
            bpy.context.view_layer.objects.active = piece
            bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=size * .014, max_ray_distance=size * .04, margin=5, use_clear=False)
            for o in source: stage.objects.unlink(o)
        for q in range(3): cook(source, ims[q], q, (6, 4, 1)[q])
        if what.startswith((*SKIN, 'barba')):       # ciglia, barba e occhi a parte: dove sono vuoti deve restare la pelle
            for d in detail: cook([d], over := bpy.data.images.new('sopra', side, side), 0, 6); cook([d], mask := bpy.data.images.new('velo', side, side, is_data=True), 3, 6); hairs.append((over, mask))
        bpy.data.objects.remove(piece); bpy.data.meshes.remove(me)
    for o in set(cast):
        d = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(d)
    for o, homes in away:
        for h in homes: h.objects.link(o)
    def pixels(im):
        a = np.empty(side * side * 4, 'f'); im.pixels.foreach_get(a); return a.reshape(side, side, 4)
    N3, M3 = pixels(ims[1])[..., :3] * 2 - 1, pixels(ims[2])[..., :3].copy()
    tilt = tangent(P[used], T, uv.reshape(-1, 3, 2), N3, side)
    save = lambda a, end: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')[::-1]).save(os.path.join(out, name + end))
    C3 = pixels(ims[0])[..., :3]
    for over, mask in hairs:
        a = pixels(mask); a = a[..., :1] * (a[..., 3:] > 0); c = pixels(over)[..., :3]
        C3 = C3 * (1 - a) + np.where(a > .02, np.minimum(c / np.maximum(a, .02), 1), 0) * a; M3[..., 1] = np.where(a[..., 0] > .5, .75, M3[..., 1])      # il resto rimane pelle: un salto pelle-altro, sfumato, passerebbe per panno del signore
        bpy.data.images.remove(over); bpy.data.images.remove(mask)
    save(C3, '.png')
    save(np.concatenate([tilt * .5 + .5, M3[..., 1:2]], 2), '_n.png')           # inclinazione x, y e ruvidezza
    save(np.where(M3[..., 0] > .5, 1, np.where(M3[..., 2] > .75, 0, np.where(M3[..., 2] > .25, .333, .667))), '_k.png')   # pelle, panno del signore, resto, metallo
    bpy.data.objects.remove(low)
    key = np.concatenate([corner[:, None], np.round(uv * 4095).astype(int)], 1)
    split, index = np.unique(key, axis=0, return_inverse=True); index = index.ravel()
    # --- le pose ---
    rows, still = [], None
    for k, f in enumerate(build):
        rs.clear(); f(); now = match(ref, grab())
        q, at = np.zeros((sum(n for _, n in own), 3)), 0
        for (i, n), s, w in zip(own, SRC, W):
            q[at:at + n] = (now[i][s] * w[..., None]).sum(1) if now[i] is not None else still[at:at + n]
            at += n
        if still is None: still = q
        rows.append(q[used])
    rs.clear()
    R = np.stack(rows)                             # pose × punti × 3
    # punti doppi solo per l'immagine: il gioco ricava le normali dalla maglia saldata
    first, weld = np.unique(split[:, 0], return_inverse=True); weld = weld.ravel()
    keep = np.zeros(len(first), 'i'); keep[weld] = split[:, 0]
    R = R[:, keep]
    order = near(R[0]); back = np.empty_like(order); back[order] = np.arange(len(order)); R, weld = R[:, order], back[weld]
    scale = float(np.abs(R).max()); STEPS = min(16000, int(scale * 5000))      # un quinto di millesimo di casella: mezzo millimetro
    q = np.round(R / scale * STEPS).astype(int)
    d = q.copy(); d[1:] -= q[:-1]; d[..., 1:, :] -= d[..., :-1, :].copy()     # differenze fra pose e fra punti vicini: si comprimono bene
    d = np.moveaxis(d, 2, 0).astype('<i2')
    path = os.path.join(out, name + '.pose')
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIIIfII', b'RDBQ', len(split), len(index), R.shape[0], scale, R.shape[1], STEPS))
        f.write(split[:, 1:].astype('<u2').tobytes()); f.write(weld.astype('<u2').tobytes()); f.write(index.astype('<u2').tobytes())
        z = ((d.astype('i4') << 1) ^ (d.astype('i4') >> 31)).astype('<u2')
        f.write((z & 255).astype('u1').tobytes()); f.write((z >> 8).astype('u1').tobytes())   # byte bassi e alti separati
    print('FIGURA', name, 'punti', len(split), R.shape[1], 'tri', len(index) // 3, 'pose', R.shape[0], os.path.getsize(path), round(time.time() - t0), 's', flush=True)

def near(p):
    """Ordine che tiene accanto i punti vicini."""
    q = ((p - p.min(0)) / np.ptp(p, 0).max() * 255).astype(int); code = np.zeros(len(p), 'i8')
    for b in range(8):
        for k in range(3): code |= ((q[:, k] >> b) & 1).astype('i8') << (3 * b + k)
    return np.argsort(code, kind='stable')

def tangent(P, T, uv, N3, side):
    """Porta il verso cotto nel mondo in quello relativo alla faccia, com'è letto poi dal gioco (tangente dalle coordinate)."""
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); VN = np.zeros_like(P)
    for j in range(3): np.add.at(VN, T[:, j], fn)
    VN /= np.maximum(np.linalg.norm(VN, axis=1, keepdims=True), 1e-12)
    out = np.zeros((side, side, 2)); have = np.zeros((side, side), bool)
    for t, q in zip(T, uv * side - .5):
        lo, hi = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0), np.minimum(np.ceil(q.max(0)).astype(int) + 2, side)
        e1, e2 = q[1] - q[0], q[2] - q[0]; det = e1[0] * e2[1] - e1[1] * e2[0]
        if abs(det) < 1e-9: continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); dx, dy = x - q[0, 0], y - q[0, 1]
        b = (dx * e2[1] - dy * e2[0]) / det; c = (dy * e1[0] - dx * e1[1]) / det; a = 1 - b - c
        m = np.minimum(np.minimum(a, b), c); edge = 1.6 / max(1, math.sqrt(abs(det)))
        inside = (m > -edge) & ((m >= 0) | ~have[y, x])
        if not inside.any(): continue
        X, Y = x[inside], y[inside]; w = np.stack([a[inside], b[inside], c[inside]], 1)
        n = w @ VN[t]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        d1, d2 = P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]; du = (d1 * e2[1] - d2 * e1[1]) / det
        tx = du - n * (n @ du)[:, None]; tx /= np.maximum(np.linalg.norm(tx, axis=1, keepdims=True), 1e-9); ty = np.cross(n, tx)
        v = N3[Y, X]; L = np.linalg.norm(v, axis=1); ok = (L > .5) & ((v * n).sum(1) > .05)
        v = np.where(ok[:, None], v / np.maximum(L, 1e-9)[:, None], n)
        out[Y, X, 0], out[Y, X, 1] = (v * tx).sum(1), (v * ty).sum(1); have[Y, X] |= m[inside] >= 0
    return out

def livery(n):
    """Le stoffe che nel gioco prendono il colore del signore."""
    return n.startswith(('pannolivrea', 'asse livrea')) or n == 'pannogualdrappa' or n.startswith('scudo') and not n.startswith('scudosegno') or n in LIVERY

LIVERY = ('clothpurple', 'clothorange', 'clothtelo mangano', 'clothred')
SWITCH = []       # per ogni materiale: che cosa mostrare (colore, verso, materiale)
DONE = set()
def glow(m):
    """Il colore del materiale come luce propria: si cuoce così com'è, metalli compresi."""
    if m.name in DONE or not m.use_nodes: return
    DONE.add(m.name)
    nt = m.node_tree; b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None); out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
    if not b or not out: return
    e = nt.nodes.new('ShaderNodeEmission'); base = b.inputs['Base Color']
    colour = base.links[0].from_socket if base.links else None
    ao, mul = nt.nodes.new('ShaderNodeAmbientOcclusion'), nt.nodes.new('ShaderNodeVectorMath')
    ao.only_local = True      # se no la maglia leggera, che gli sta addosso, lo macchia
    ao.inputs['Distance'].default_value = .06; ao.samples = 8
    deep = nt.nodes.new('ShaderNodeMapRange'); nt.links.new(ao.outputs['AO'], deep.inputs['Value']); deep.inputs['To Min'].default_value = .3
    mul.operation = 'SCALE'; nt.links.new(deep.outputs['Result'], mul.inputs['Scale'])
    if colour: nt.links.new(colour, mul.inputs[0])
    else: mul.inputs[0].default_value = base.default_value[:3]
    nt.links.new(mul.outputs['Vector'], e.inputs['Color'])
    geo, half = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeVectorMath')
    half.operation = 'MULTIPLY_ADD'; half.inputs[1].default_value = half.inputs[2].default_value = (.5, .5, .5)
    nt.links.new(b.inputs['Normal'].links[0].from_socket if b.inputs['Normal'].links else geo.outputs['Normal'], half.inputs[0])
    kind = nt.nodes.new('ShaderNodeCombineColor')
    kind.inputs[0].default_value = float(b.inputs['Metallic'].default_value > .4 or 'ferro' in m.name); kind.inputs[2].default_value = 1 if m.name.startswith(('pelle', 'skin', 'occhi')) else .5 if livery(m.name) else 0
    rough = b.inputs['Roughness']
    if rough.links: nt.links.new(rough.links[0].from_socket, kind.inputs[1])
    else: kind.inputs[1].default_value = rough.default_value
    full = nt.nodes.new('ShaderNodeValue'); full.outputs[0].default_value = 1
    show = (mul.outputs['Vector'], half.outputs['Vector'], kind.outputs['Color'], full.outputs[0])
    SWITCH.append(lambda q: nt.links.new(show[q], e.inputs['Color']))
    alpha = b.inputs['Alpha']
    if alpha.links:                                # sopracciglia, foglie: dove è vuoto si vede sotto
        mix, clear = nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeBsdfTransparent')
        nt.links.new(alpha.links[0].from_socket, mix.inputs['Fac']); nt.links.new(clear.outputs[0], mix.inputs[1]); nt.links.new(e.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
    else: nt.links.new(e.outputs[0], out.inputs['Surface'])

if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    rs.setup()
    for n in sys.argv[2:]:
        export(n, sys.argv[1])
