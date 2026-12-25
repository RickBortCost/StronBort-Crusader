"""Porta guerrieri, macchine e popolani nel motore 3D: una maglia leggera, una sola immagine, e la posizione di ogni punto in ogni posa.

    PHOTO_DIR=… SPRITE_DIR=… python tools/export3d_men.py CARTELLA nome …
Il file .pose tiene intestazione, punti (uv), indici, e una riga per posa; il colore va in un .webp accanto.
"""
import math, os, struct, sys, time
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_sprites as rs

SKIN = ('pelle', 'skin', 'hide')
ATTACK = (0, .22, .35, .45, .7, .75, .85, 1)
FOOT = ('arciere', 'balestriere', 'lanciere', 'picchiere', 'spadaccino', 'predone', 'fromboliere', 'bruto', 'geniere', 'scalatore', 'signore', 'medico', 'sabotatore')
HORSE = ('cavaliere', 'incursore', 'arcierecavallo')
ENGINES = {'ariete': rs.m_ariete, 'balista': rs.m_balista, 'catapulta': rs.m_catapulta, 'mangano': rs.m_mangano, 'trabucco': rs.m_trabucco,
           'torreassedio': lambda p, a: rs.m_torreassedio(p), 'carovana': rs.m_carovana, 'pavese': rs.m_pavese}

def poses(name):
    """(posa, funzione che la costruisce) nell'ordine del file: fermo, sedici passi, otto momenti del colpo, tre cadute."""
    if name in FOOT:
        k = 1.18 if name == 'bruto' else 1.1 if name == 'signore' else 1.0
        make = lambda pose, ph: (lambda: rs.scaled(lambda: rs.person(name, pose, ph), k))
        out = [make('idle', 0)] + [make('walk', i / 16) for i in range(16)] + [make('attack' if name != 'medico' else 'idle', v if name != 'medico' else 0) for v in ATTACK]
        return out + [(lambda v=v, w=w: rs.lying(name, v, w)) for w in range(3) for v in (.3, .68, 1)]
    if name in HORSE:
        make = lambda pose, ph: (lambda: rs.mounted(name, pose, ph))
        return [make('idle', 0)] + [make('walk', i / 16) for i in range(16)] + [make('attack', v) for v in ATTACK] + [(lambda v=v: rs.lying_horse(name, v)) for v in (.3, .68, 1)]
    if name in ENGINES:
        f = ENGINES[name]
        return [(lambda: f(0, 0))] + [(lambda i=i: f(i / 8, 0)) for i in range(8)] + [(lambda v=v: f(0, v)) for v in (0, .25, .5, .75, 1)]
    carry = name.split('_')[1]                     # popolo_legno…
    who = 'donna' if carry == 'donna' else 'uomo'
    make = lambda pose, ph: (lambda: rs.person(who, pose, ph, carry=carry))
    return [make('idle', 0)] + [make('walk', i / 16) for i in range(16)] + ([(lambda: rs.lying(who))] if carry in ('uomo', 'donna') else [])

def grab():
    """Gli oggetti della posa: nome del materiale, punti nel mondo, triangoli."""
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

def export(name, out, budget=2600, side=1024):
    t0 = time.time()
    rs.LIVE, rs.STATIC = True, False
    build = poses(name)
    build[0](); ref = grab()
    # le ciocche di barba e capelli restano solo nell'immagine
    solid = [i for i, r in enumerate(ref) if not r[0].startswith(('pelo', 'pelliccia', 'mane', 'eyebrow', 'occhi')) or len(r[2]) < 400]
    area = [np.linalg.norm(np.cross(r[1][r[2][:, 1]] - r[1][r[2][:, 0]], r[1][r[2][:, 2]] - r[1][r[2][:, 0]]), axis=1).sum() for r in ref]
    P, T, SRC, W, own, kept, at = [], [], [], [], [], [], 0
    whole = sum(math.sqrt(area[i]) for i in solid)
    for i in solid:
        share = max(12, int(budget * 1.7 * math.sqrt(area[i]) / whole))
        p, t, s, w = simplify(ref[i][1], ref[i][2], share)
        if not len(t): continue
        P.append(p); T.append(t + at); SRC.append(s); W.append(w); own.append((i, len(p))); kept.append(t); at += len(p)
    P, T = np.concatenate(P), np.concatenate(T)
    part = np.repeat(np.arange(len(own)), [len(t) for t in kept])
    vis = shown(P, T); T, part = T[vis], part[vis]
    # --- l'immagine: la maglia fitta si proietta su quella leggera ---
    used, T = np.unique(T, return_inverse=True); T = T.reshape(-1, 3)
    low = bpy.data.objects.new('leggero', rs.mesh_from('leggero', [tuple(p) for p in P[used]], [tuple(t) for t in T]))
    bpy.context.scene.collection.objects.link(low)
    bpy.context.view_layer.objects.active = low
    for o in bpy.context.scene.objects: o.select_set(o is low)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT')
    im = bpy.data.images.new('cotto', side, side, float_buffer=False); im.generated_color = (0, 0, 0, 0)
    m = bpy.data.materials.new('cotto'); m.use_nodes = True
    n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; m.node_tree.nodes.active = n
    for mt in {s.material for r in ref for s in r[3].material_slots if s.material}:
        glow(mt)
    sc = bpy.context.scene
    sc.cycles.samples = 6; sc.cycles.use_denoising = False
    size = float(np.ptp(P, 0).max())
    uv = np.empty(len(low.data.loops) * 2, 'f'); low.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    corner = np.empty(len(low.data.loops), 'i'); low.data.loops.foreach_get('vertex_index', corner)
    # pezzo per pezzo, ciascuno dal suo originale: la maglia di ferro non affiora dalla stoffa; peli e occhi vanno sulla pelle
    detail = [r[3] for i, r in enumerate(ref) if i not in solid]
    for r in ref: r[3].hide_render = True
    for k, (i, _) in enumerate(own):
        at = np.flatnonzero(part == k)
        if not len(at): continue
        me = rs.mesh_from('pezzo', [tuple(p) for p in P[used]], [tuple(t) for t in T[at]])
        me.uv_layers.new().data.foreach_set('uv', uv.reshape(-1, 3, 2)[at].ravel())
        me.materials.append(m)
        piece = bpy.data.objects.new('pezzo', me); bpy.context.scene.collection.objects.link(piece)
        source = [ref[i][3]] + (detail if ref[i][0].startswith(SKIN) else [])
        for o in bpy.context.scene.objects: o.select_set(o is piece or o in source)
        for o in source: o.hide_render = False
        bpy.context.view_layer.objects.active = piece
        bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=size * .014, max_ray_distance=size * .04, margin=5, use_clear=False)
        for o in source: o.hide_render = True
        bpy.data.objects.remove(piece); bpy.data.meshes.remove(me)
    im.filepath_raw = os.path.join(out, name + '.png'); im.file_format = 'PNG'; im.save()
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
    fn = np.cross(R[:, T[:, 1]] - R[:, T[:, 0]], R[:, T[:, 2]] - R[:, T[:, 0]])
    N = np.zeros_like(R)
    for j in range(3): np.add.at(N, (slice(None), T[:, j]), fn)
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-12)
    R, N = R[:, split[:, 0]], N[:, split[:, 0]]
    scale = float(np.abs(R).max())
    a = np.abs(N).sum(2, keepdims=True); o = N[..., :2] / np.maximum(a, 1e-9)
    fold = (1 - np.abs(o[..., ::-1])) * np.where(o >= 0, 1, -1); o = np.where(N[..., 2:] < 0, fold, o)
    e = np.round((o * .5 + .5) * 255).astype(int)
    data = np.zeros((*R.shape[:2], 4), '<i2')
    data[..., :3] = np.round(R / scale * 32767); data[..., 3] = (e[..., 0] * 256 + e[..., 1] - 32768)
    path = os.path.join(out, name + '.pose')
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIIIf', b'RDBP', R.shape[1], len(index), R.shape[0], scale))
        f.write(split[:, 1:].astype('<u2').tobytes()); f.write(index.astype('<u2').tobytes())
        # si scrive la differenza dalla posa ferma: si comprime molto meglio
        d = data.copy(); d[1:, :, :3] -= data[:1, :, :3]
        f.write(b'\0' * ((-f.tell()) % 4)); f.write(np.moveaxis(d, 2, 0).copy().tobytes())
    print('FIGURA', name, 'punti', R.shape[1], 'tri', len(index) // 3, 'pose', R.shape[0], os.path.getsize(path), round(time.time() - t0), 's', flush=True)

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
    ao.inputs['Distance'].default_value = .06; ao.samples = 8
    deep = nt.nodes.new('ShaderNodeMapRange'); nt.links.new(ao.outputs['AO'], deep.inputs['Value']); deep.inputs['To Min'].default_value = .3
    mul.operation = 'SCALE'; nt.links.new(deep.outputs['Result'], mul.inputs['Scale'])
    if colour: nt.links.new(colour, mul.inputs[0])
    else: mul.inputs[0].default_value = base.default_value[:3]
    nt.links.new(mul.outputs['Vector'], e.inputs['Color'])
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
