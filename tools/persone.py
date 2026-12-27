"""Guerrieri e popolani: corpo di umani.py, stoffa simulata sulla posa, armi e armature modellate.

Tutto è in metri e viene riportato alla scala del gioco da `person`.
"""
import math, os, random
import bpy, bmesh
import numpy as np
from mathutils import Vector
import umani as U
from umani import about, unit

rs = None                                  # render_sprites, che ci importa
UNIT = .4                                  # unità di gioco per metro

# --- materiali con immagine ---
def pictured(name, path, rough=.55, alpha=False, tint=None, sss=0.0):
    if name in rs.MATS:
        return rs.MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt, b = m.node_tree, m.node_tree.nodes['Principled BSDF']
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = rs.picture(path)
    out = n.outputs['Color']
    if tint:
        k = nt.nodes.new('ShaderNodeVectorMath')
        k.operation = 'MULTIPLY'
        k.inputs[1].default_value = tint
        nt.links.new(out, k.inputs[0])
        out = k.outputs['Vector']
    nt.links.new(out, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    if alpha:
        nt.links.new(n.outputs['Alpha'], b.inputs['Alpha'])
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (.012 * UNIT, .005 * UNIT, .003 * UNIT)
        b.inputs['Subsurface Scale'].default_value = 1
    rs.MATS[name] = m
    return m

def stuff(name, colour, source='rough_linen', repeat=1.6, contrast=.6, relief=.0025, rough=.9, metal=0.0, sheen=0.0, dirt=.35, folds=0.0):
    """Materiale alla scala di una persona: scansione tinta, rilievo fine, sporco verso l'orlo."""
    if name in rs.MATS:
        return rs.MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt, b = m.node_tree, m.node_tree.nodes['Principled BSDF']
    new, join = nt.nodes.new, nt.links.new
    where, mapping = new('ShaderNodeTexCoord'), new('ShaderNodeMapping')
    join(where.outputs['Object'], mapping.inputs['Vector'])
    mapping.inputs['Scale'].default_value = (repeat,) * 3
    diffuse, height = rs.assets.texture(source)
    def image(path, colour):
        n = new('ShaderNodeTexImage')
        n.image = rs.picture(path, colour)
        n.projection, n.projection_blend = 'BOX', .3
        join(mapping.outputs['Vector'], n.inputs['Vector'])
        return n.outputs['Color']
    def maths(op, a, x, y=0.0):
        n = new('ShaderNodeMath')
        n.operation = op
        join(a, n.inputs[0])
        n.inputs[1].default_value, n.inputs[2].default_value = x, y
        return n.outputs[0]
    grey = new('ShaderNodeRGBToBW')
    join(image(diffuse, True), grey.inputs['Color'])
    k = maths('MULTIPLY_ADD', grey.outputs['Val'], contrast / rs.srgb(rs.picture(diffuse)['mean'] * 255), 1 - contrast)
    stain = new('ShaderNodeTexNoise')
    stain.inputs['Scale'].default_value, stain.inputs['Detail'].default_value = 5, 6
    join(where.outputs['Object'], stain.inputs['Vector'])
    k2 = maths('MULTIPLY_ADD', stain.outputs['Fac'], dirt * 2.2, 1 - dirt * 1.1)
    mul = new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    join(k, mul.inputs[0])
    join(k2, mul.inputs[1])
    tint = new('ShaderNodeVectorMath')
    tint.operation = 'SCALE'
    tint.inputs[0].default_value = [rs.srgb(c) for c in colour]
    join(mul.outputs[0], tint.inputs['Scale'])
    join(tint.outputs['Vector'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = rough, metal
    if metal:
        join(maths('MULTIPLY_ADD', stain.outputs['Fac'], .5, rough - .25), b.inputs['Roughness'])
    if sheen:
        b.inputs['Sheen Weight'].default_value, b.inputs['Sheen Roughness'].default_value = sheen, .5
    bump = new('ShaderNodeBump')
    bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .7, relief * UNIT
    join(image(height or diffuse, False), bump.inputs['Height'])
    if folds:                                  # grinze sottili, sopra le pieghe simulate
        n, big = new('ShaderNodeTexNoise'), new('ShaderNodeBump')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = 16, 3
        join(where.outputs['Object'], n.inputs['Vector'])
        big.inputs['Strength'].default_value, big.inputs['Distance'].default_value = .6, folds * UNIT
        join(n.outputs['Fac'], big.inputs['Height'])
        join(big.outputs['Normal'], bump.inputs['Normal'])
    join(bump.outputs['Normal'], b.inputs['Normal'])
    rs.MATS[name] = m
    return m

def cloth(name, c):
    """Tinte vegetali: un po' spente."""
    g = sum(c) / 3
    return stuff('panno' + name, [min(255, (g + (v - g) * .68) * .92 + 6) for v in c], repeat=4.5, contrast=.6, relief=.002, sheen=.1, dirt=.5, folds=.009)

def leather(name, c, rough=.55): return stuff('cuoio' + name, c, 'brown_leather', 2.6, .8, .0015, rough, folds=.004)
def iron(): return stuff('ferro', (98, 96, 94), 'rust_coarse_01', 1.2, .6, .001, .5, 1.0)

# --- il guardaroba comune: il colore dice di chi è l'uomo, l'armatura dice che mestiere fa ---
FOLK = dict.fromkeys(('giannizzero', 'azap', 'deli', 'sipahi', 'pascia'), 'ottomani') | dict.fromkeys(('huscarlo', 'berserker', 'jarl'), 'nord') | dict.fromkeys(('keshik', 'nomade', 'khan'), 'steppa')
DYES = {'': (46, 64, 108), 'ottomani': (122, 34, 32), 'nord': (48, 78, 70), 'steppa': (128, 86, 36)}
HIRED = ('predone', 'fromboliere', 'bruto', 'incursore', 'arcierecavallo', 'sabotatore', 'berserker')       # chi serve a paga: lana grezza e una fusciacca del signore
def livery(own, dark=1.0):
    """La stoffa del signore: nel gioco prende il suo colore (export3d_men.livery)."""
    f = FOLK.get(own, '')
    return cloth(f'livrea {f}{dark}', [c * dark for c in DYES[f]])
def raw(): return cloth('grezzo', (150, 134, 106))
def wool(): return cloth('lana', (98, 78, 58))
def hose(): return cloth('brache', (74, 63, 50))
def edging(): return cloth('orlo', (178, 162, 128))
def planks(own):
    f = FOLK.get(own, '')
    return stuff('asse livrea ' + f, [c * .62 + 14 for c in DYES[f]], 'rough_wood', 1.0, .7, .002, .8)
def some(faces, keep):
    """Solo le facce scelte, coi punti rinumerati."""
    fs = [x for x, k in zip(faces, keep) if k]; used = sorted({i for x in fs for i in x}); at = {i: j for j, i in enumerate(used)}
    return used, [[at[i] for i in x] for x in fs]

def good(kind, name, end):
    d = os.path.join(U.GOODS, kind, name)
    return os.path.join(d, next(f for f in sorted(os.listdir(d)) if f.endswith(end)))

# --- corporature ---
_bodies = {}
def body(name):
    if name not in _bodies:
        m = 'macrodetails/'
        young, u = m + 'caucasian-male-young', m + 'universal-male-young-'
        mix, tall = {
            'uomo': ({young: 1, u + 'maxmuscle-averageweight': .55, u + 'averagemuscle-averageweight': .45}, 1.78),
            'bruto': ({young: 1, u + 'maxmuscle-maxweight': .75, u + 'maxmuscle-averageweight': .25}, 1.92),
            'donna': ({m + 'caucasian-female-young': 1, m + 'universal-female-young-averagemuscle-averageweight': 1}, 1.66),
        }[name]
        _bodies[name] = U.Body(mix, tall)
    return _bodies[name]

# --- abiti: modelli a riposo ---
_cuts = {}
def group(b, *names):
    o = U.base()['order']
    return b.W[:, [i for i, k in enumerate(o) if k.startswith(names)]].sum(1)

def garment(who, hem, sleeve, loose=.026, flare=1.35, rows=9, top=1.53, quilt=0.0):
    """Tunica: busto e maniche dalla calza del modello, gonna aggiunta sotto. `sleeve` 0..1 fino al polso."""
    key = (who, hem, sleeve, loose, flare, rows, top, quilt)
    if key in _cuts:
        return _cuts[key]
    b, g = body(who), U.base()['g']['helper-tights']
    k = max(b.v[:, 2]) / 1.8
    z = b.v[:, 2]
    along = np.zeros(len(z))                 # 0 alla spalla, 1 al polso
    for s in 'LR':
        a, w = b.head[f'upperarm01.{s}'], b.head[f'wrist.{s}']
        t = ((b.v - a) @ (w - a)) / np.dot(w - a, w - a)
        along = np.where(group(b, 'upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal') * (b.v[:, 1] * (1 if s == 'L' else -1) > 0) > .5, t, along)
    low = b.head['upperleg01.L'][2] - .02 * k
    keep = (z > low) & (z < top * k) & (along < max(.02, sleeve))
    used, faces, _ = U.part(g, keep)
    co, W = b.v[used].copy(), b.W[used].copy()
    co = U.relax(co, faces, 3, .5)           # via la muscolatura: è stoffa
    n = U.normals(co, faces)
    arm = np.clip(along[used] * 4, 0, 1)
    co += n * (loose * (1 + .35 * arm))[:, None]
    rim = [e for e, c in U.edges(faces).items() if c == 1 and max(co[e[0], 2], co[e[1], 2]) < low + .14 * k and abs(along[used][e[0]]) < .01]
    ring = sorted({i for e in rim for i in e})
    centre = co[ring].mean(0)
    o = U.base()['order']
    last, size = {i: i for i in ring}, len(co)
    co, W = list(co), list(W)
    first = {i: co[i].copy() for i in ring}
    for r in range(1, rows + 1):
        f, now = r / rows, {}
        for i in ring:
            p, a = first[i], math.atan2(first[i][1], first[i][0] - centre[0])
            wide = 1 + (flare - 1) * f ** .8 + .05 * f * math.sin(a * 9 + 1.7 * math.sin(2 * a))
            q = np.array([centre[0] + (p[0] - centre[0]) * wide, p[1] * wide, p[2] + (hem * k - p[2]) * f])
            w = np.zeros(len(o))
            left = .5 + .5 * math.tanh(q[1] / .05)
            leg = min(.8, f * 1.1)
            w[o.index('root')] = 1 - leg
            w[o.index('upperleg02.L')], w[o.index('upperleg02.R')] = leg * left, leg * (1 - left)
            now[i] = len(co)
            co.append(q)
            W.append(w * f ** .5 + W[i] * (1 - f ** .5) if f < 1 else w)
        faces += [[last[a], last[c], now[c], now[a]] for a, c in rim]
        last = now
    co, W = np.array(co), np.array(W)
    tag = [1. if i < len(used) and along[used][i] > .01 else 0. for i in range(len(co))]
    co, W, faces, tag = U.split(co, W, faces, tag)
    if quilt:                                # imbottitura trapuntata a strisce verticali
        a = np.arctan2(co[:, 1], co[:, 0] - centre[0])
        co += U.normals(co, faces) * (quilt * np.abs(np.sin(a * 13)) * (tag < .5))[:, None]
    W = np.maximum(W, 0)
    W /= W.sum(1, keepdims=True)
    waist = (b.head['spine05'][2] + b.head['spine04'][2]) / 2
    # quanto la stoffa segue il corpo: tutto a polsi e spalle, niente nella gonna
    shoulder = np.clip((co[:, 2] - 1.3 * k) / (.1 * k), 0, 1)
    cuff = np.zeros(len(co))
    for s in 'LR':
        a, w = b.head[f'upperarm01.{s}'], b.head[f'wrist.{s}']
        t = ((co - a) @ (w - a)) / np.dot(w - a, w - a)
        near = np.linalg.norm(co - a - np.clip(t, 0, 1)[:, None] * (w - a), axis=1) < .13
        cuff = np.maximum(cuff, np.where((tag > .5) & near, np.clip((t - sleeve + .2) / .12, 0, 1), 0))
    hold = np.maximum.reduce([.75 * shoulder, .22 * (tag > .5), .9 * cuff])
    _cuts[key] = {'hold': hold, 'co': co, 'W': W, 'faces': faces, 'waist': waist, 'body': b, 'arm': tag, 'key': key}
    return _cuts[key]

def mesh(name, co, faces, uv=None, vt=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in co], [], faces)
    if uv is not None:
        layer = me.uv_layers.new()
        layer.data.foreach_set('uv', np.concatenate([vt[t] for t in uv]).astype('f').ravel())
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    bm = bmesh.new()
    bm.from_mesh(me)
    if uv is None:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return me

def place(me, m, *mods):
    o = rs.link(me, m, (0, 0, 0))
    rs.LOOSE.append(me)
    for kind, kw in mods:
        x = o.modifiers.new(kind, kind)
        for k, v in kw.items():
            setattr(x, k, v)
    return o

def saved(*what):
    """Le otto direzioni di una posa usano le stesse pieghe: si simulano una volta sola."""
    import hashlib
    h = hashlib.sha1()
    for w in what:
        h.update(np.round(w, 4).tobytes() if isinstance(w, np.ndarray) else repr(w).encode())
    d = os.path.join(os.environ.get('SPRITE_DIR') or '/tmp', 'pieghe')
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, h.hexdigest()[:20] + '.npy')

def drape(cut, pose, belt=None, frames=26, stiff=.4, grow=.05, collider=None, gap=.006, pinned=None):
    """La stoffa parte sulla posa e cade: pieghe e tensioni vengono da sé."""
    b = cut['body']
    co = pose.skin(cut['co'], cut['W'])
    where = saved(4, cut['key'], co, belt, frames, stiff, grow, gap)
    if os.path.exists(where):
        return np.load(where)
    z = cut['co'][:, 2]
    pin = np.zeros(len(co)) if pinned is None else pinned
    if belt:                                     # cintura: stretta e ferma
        near = np.exp(-((z - cut['waist']) / .022) ** 2) * (cut['arm'] < .02)
        c = pose.at('spine04') * .5 + pose.at('spine05') * .5
        flat = (co - c) * [1, 1, 0]
        co = co - flat * (near * belt)[:, None]
        pin = np.where((near > .55), 1.0, 0)
    if 'hold' in cut:
        pin = np.maximum(pin, cut['hold'])
    me = mesh('stoffa', co, cut['faces'])
    o = bpy.data.objects.new('stoffa', me)
    bpy.context.collection.objects.link(o)
    vg = o.vertex_groups.new(name='pin')
    for i in np.nonzero(pin)[0]:
        vg.add([int(i)], float(pin[i]), 'REPLACE')
    body_me = mesh('corpo', *collider)
    c = bpy.data.objects.new('corpo', body_me)
    bpy.context.collection.objects.link(c)
    c.modifiers.new('c', 'COLLISION')
    c.collision.thickness_outer, c.collision.cloth_friction = gap, 12
    m = o.modifiers.new('cloth', 'CLOTH')
    s, k = m.settings, m.collision_settings
    s.quality, s.mass, s.air_damping, s.time_scale = 6, .25, 2.5, 1.0
    s.tension_stiffness = s.compression_stiffness = 18
    s.shear_stiffness, s.bending_stiffness = 6, stiff
    s.shrink_min = -grow
    s.vertex_group_mass, s.pin_stiffness = 'pin', 1.5
    k.distance_min, k.collision_quality, k.use_self_collision = .006, 3, False
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    sc = bpy.context.scene
    for f in range(1, frames + 1):
        sc.frame_set(f)
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = np.empty(len(ev.data.vertices) * 3, 'f')
    ev.data.vertices.foreach_get('co', out)
    for x, d in ((o, me), (c, body_me)):
        bpy.data.objects.remove(x)
        bpy.data.meshes.remove(d)
    out = out.reshape(-1, 3).astype(float)
    with open(where + str(os.getpid()), 'wb') as f:
        np.save(f, out)
    os.replace(where + str(os.getpid()), where)
    return out

# --- corpo visibile ---
def flesh(who, pose, tone='young_caucasian_male', bare=False, gloves=False):
    b, base = body(who), U.base()
    co, g = pose.skin(b.v, b.W), base['g']['body']
    head, hand = group(b, 'head', 'neck', 'jaw', 'eye', 'special', 'orbic', 'levator', 'oris', 'risorius', 'temporalis', 'oculi', 'tongue'), group(b, 'wrist', 'finger', 'metacarpal')
    z = b.v[:, 2]
    tex = pictured('pelle' + tone, good('skins', tone, '.png'), .5, tint=(.8, .66, .56) if who != 'donna' else (.9, .78, .7), sss=.12)
    show = (head > .5) | ((z > 1.42 * z.max() / 1.8) & (np.abs(b.v[:, 1]) < .1)) | (hand > .3 if not gloves else np.zeros(len(z), bool)) | ((group(b, 'lowerarm', 'upperarm02') > .5) if bare else (group(b, 'lowerarm') > .5) & (not gloves))     # l'avambraccio si intravede dentro la manica
    used, f, t = U.part(g, show)
    place(mesh('pelle', co[used], f, t, base['vt']), tex, ('SUBSURF', {'render_levels': 1, 'levels': 0}))
    e, vt, ef, W = b.fit(good('eyes', 'high-poly', '.mhclo'))
    place(mesh('occhi', pose.skin(e, W), [x[0] for x in ef], [x[1] for x in ef], vt),
          pictured('occhi', os.path.join(U.GOODS, 'eyes', 'materials', 'brown_eye.png'), .1, True))      # la cornea è trasparente: senza, copre l'iride di nero
    return co, hand, head

def attach(who, pose, kind, name, tint=None, push=0.0, under=0.0):
    b = body(who)
    co, vt, f, W = b.fit(good(kind, name, '.mhclo'))
    if under:                                    # sotto il berretto i capelli non servono, e lo bucherebbero
        f = [x for x in f if np.mean(co[list(x[0])][:, 2]) < b.v[:, 2].max() - under]
    d = os.path.join(U.GOODS, kind, name)
    pic = next(p for p in sorted(os.listdir(d)) if p.endswith('.png') and 'normal' not in p and 'spec' not in p)
    place(mesh(name, pose.skin(co, W), [x[0] for x in f], [x[1] for x in f], vt),
          pictured(name + str(tint), os.path.join(d, pic), .6, True, tint))

def shell(who, co, mask, m, out, smooth=0, thick=.004, wrinkle=0.0):
    """Un pezzo aderente (stivali, calze, guanti) ricavato dal corpo."""
    used, f, _ = U.part(U.base()['g']['body'], mask)
    p = co[used]
    if smooth:
        p = U.relax(p, f, smooth, .5)
    p = p + U.normals(p, f) * out
    mods = [('SOLIDIFY', {'thickness': thick, 'offset': 1}), ('SUBSURF', {'render_levels': 1, 'levels': 0})]
    if wrinkle:
        mods.append(('DISPLACE', {'texture': rs.creases(), 'strength': wrinkle, 'mid_level': .5}))
    return place(mesh('guscio', p, f), m, *mods)

# --- pezzi modellati ---
class On:
    """Quello che si crea dentro il blocco segue un osso, o una terna (punto, asse, davanti)."""
    def __init__(self, pose=None, bone=None, at=None, up=None, front=(1, 0, 0)):
        if pose is not None:
            self.R, self.T = pose.R[bone], pose.T[bone]
        else:
            b = U.basis(up, front)
            self.R, self.T = np.stack([b[:, 1], b[:, 2], b[:, 0]], 1), np.asarray(at, float)
            if np.linalg.det(self.R) < 0:
                self.R[:, 1] *= -1
    def __enter__(self):
        self.start = len(rs.OBJS)
        return self
    def __exit__(self, *_):
        bpy.context.view_layer.update()
        m = rs.Matrix([[*self.R[i], self.T[i]] for i in range(3)] + [[0, 0, 0, 1]])
        for o in rs.OBJS[self.start:]:
            o.matrix_world = m @ o.matrix_world

def lathe(profile, m, at=(0, 0, 0), squash=(1, 1), n=40, thick=.003, bumps=None):
    """Solido di rotazione: profilo (raggio, altezza)."""
    co, f = [], []
    for r, z in profile:
        for i in range(n):
            a = i / n * math.tau
            q = r * (1 + (bumps(a, z) if bumps else 0))
            co.append((at[0] + math.cos(a) * q * squash[0], at[1] + math.sin(a) * q * squash[1], at[2] + z))
    for j in range(len(profile) - 1):
        for i in range(n):
            k = (i + 1) % n
            f.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    return place(mesh('tornito', co, f), m, *([('SOLIDIFY', {'thickness': thick, 'offset': 0})] if thick else []))

def tube(pts, radii, m, n=10, flat=1.0):
    pts = [np.asarray(p, float) for p in pts]
    co, f, side = [], [], None
    for i, p in enumerate(pts):
        d = unit(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])
        side = np.array([0, 1., 0]) if side is None else side
        if abs(np.dot(side, d)) > .95:
            side = np.array([1., 0, 0])
        side = unit(side - d * np.dot(side, d))
        up = np.cross(d, side)
        r = radii[i] if hasattr(radii, '__len__') else radii
        co += [p + side * math.cos(a) * r + up * math.sin(a) * r * flat for a in (k / n * math.tau for k in range(n))]
    for i in range(len(pts) - 1):
        for k in range(n):
            q = (k + 1) % n
            f.append((i * n + k, i * n + q, (i + 1) * n + q, (i + 1) * n + k))
    f += [tuple(range(n)), tuple(range(len(co) - n, len(co)))]
    return place(mesh('tubo', co, f), m)

def plate(outline, thick, m, edge=.0, axis='y'):
    """Lama o ferro: contorno nel piano xz, sottile lungo y; `edge` affila verso il bordo."""
    n = len(outline)
    c = np.mean(outline, 0)
    ring = [(x, 0, z) for x, z in outline] if edge else None
    inner = [(c[0] + (x - c[0]) * (1 - edge), z if edge else z) for x, z in outline]
    co = [(x, thick / 2, z) for x, z in inner] + [(x, -thick / 2, z) for x, z in inner]
    f = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))]
    if ring:
        co += ring
        for i in range(n):
            k = (i + 1) % n
            f += [(i, k, 2 * n + k, 2 * n + i), (n + k, n + i, 2 * n + i, 2 * n + k)]
    else:
        f += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return place(mesh('lama', co, f, smooth=False), m)

def tufts(points, dirs, length, m, width=.0016, fall=.5, spread=.35, seed=1):
    """Peli: barba, pelliccia, pennacchi. Ogni pelo è una lamina piegata che si assottiglia."""
    rnd = np.random.default_rng(seed)
    p, d = np.asarray(points, float), np.asarray(dirs, float)
    n = len(p)
    d = d + rnd.normal(0, spread, (n, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    L = length * rnd.uniform(.6, 1.15, n)[:, None]
    side = np.cross(d, rnd.normal(0, 1, (n, 3)))
    side *= width / np.linalg.norm(side, axis=1, keepdims=True)
    rows = []
    for u, w in ((0, 1), (.4, .9), (.75, .6), (1, .1)):
        c = p + d * L * u + np.array([0, 0, -1.]) * L * fall * u * u
        rows += [c - side * w, c + side * w]
    co, f = np.concatenate(rows), []
    for j in range(3):
        a, b, c, e = (2 * j * n, (2 * j + 1) * n, (2 * j + 2) * n, (2 * j + 3) * n)
        f += [(a + i, b + i, e + i, c + i) for i in range(n)]
    return place(mesh('peli', co, f), m)

HAIRS = {'br': (74, 48, 28), 'bk': (50, 39, 31), 'bl': (148, 108, 58), 'gr': (128, 124, 116), 'rd': (120, 58, 26)}
# lunghezza, taglio, peli: ognuno la sua, i soldati di leva la portano corta
BEARDS = {'predone': (.042, 'piena', 2600), 'deli': (.05, 'baffi', 1200), 'bruto': (.034, 'piena', 2600), 'signore': (.026, 'piena', 2400), 'geniere': (.026, 'piena', 2000), 'operaio': (.02, 'piena', 1800),
          'pascia': (.075, 'lunga', 2800), 'jarl': (.085, 'forcuta', 2800), 'khan': (.06, 'baffi', 1400), 'huscarlo': (.06, 'forcuta', 2600), 'berserker': (.07, 'lunga', 2800), 'giannizzero': (.045, 'baffi', 1000),
          'azap': (.03, 'baffi', 900), 'keshik': (.045, 'baffi', 1000), 'nomade': (.035, 'baffi', 900), 'sipahi': (.028, 'piena', 1800), 'picchiere': (.022, 'piena', 1800), 'spadaccino': (.018, 'piena', 1600)}
def strands(c): return rs.mat('pelo' + c, HAIRS[c], rough=.45, noise=.5, scale=60, bump=.1)
def fur(): return rs.mat('pelliccia', (92, 70, 48), rough=.8, noise=.6, scale=30, bump=.1)

FINE = False
def whiskers_at(q, lips, jaw):
    """Dove cresce la barba, da 0 a 1, sul volto a riposo: basette, guance, baffi e mento, non le labbra."""
    f = np.clip((q[:, 0] - jaw[0]) / (lips[0] - jaw[0]), 0, 1.2); y = np.abs(q[:, 1]); dz = q[:, 2] - lips[2]
    high = np.interp(f, [0, .25, .55, .8, 1], [.04, .016, -.007, -.002, .0135]); low = np.interp(f, [0, .4, 1], [-.055, -.075, -.075])
    w = 1 / (1 + np.exp(np.clip((dz - high) / .003, -50, 50))) / (1 + np.exp(np.clip((low - dz) / .006, -50, 50))) * (q[:, 0] > jaw[0] - .004)
    mouth = np.exp(-(((y / .027) ** 2 + ((dz + .001) / .0115) ** 2) ** 2)); return w * (1 - np.clip(mouth * 1.6, 0, 1))

def mat_beard(c):
    """Fascio di peli: righe sottili per il lungo, chiare sul colmo delle ciocche e scure nei solchi."""
    name = 'barba' + c
    if name in rs.MATS: return rs.MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; new, join = nt.nodes.new, nt.links.new
    uv, k = new('ShaderNodeVertexColor'), []; uv.layer_name = 'verso'
    for fine, lengthy in ((190, 5), (55, 3)):
        g, n = new('ShaderNodeMapping'), new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value = (fine, lengthy, fine); join(uv.outputs['Color'], g.inputs['Vector']); join(g.outputs['Vector'], n.inputs['Vector']); n.inputs['Detail'].default_value = 3; n.inputs['Scale'].default_value = 1; k.append(n.outputs['Fac'])
    add = new('ShaderNodeMath'); add.operation = 'ADD'; join(k[0], add.inputs[0]); join(k[1], add.inputs[1])
    r = new('ShaderNodeValToRGB'); join(add.outputs[0], r.inputs['Fac']); add.use_clamp = False
    half = new('ShaderNodeMath'); half.operation = 'MULTIPLY'; half.inputs[1].default_value = .5; join(add.outputs[0], half.inputs[0]); join(half.outputs[0], r.inputs['Fac'])
    base = np.array(HAIRS[c]) / 255
    for e, (at, d) in zip([r.color_ramp.elements[0], r.color_ramp.elements[1], r.color_ramp.elements.new(.5)], ((.32, .34), (.68, 1.5), (.5, .85))): e.position, e.color = at, (*np.minimum(1, (base * d)) ** 2.2, 1)
    join(r.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .48
    u = new('ShaderNodeBump'); u.inputs['Strength'].default_value, u.inputs['Distance'].default_value = .8, .003 * UNIT; join(half.outputs[0], u.inputs['Height']); join(u.outputs['Normal'], b.inputs['Normal'])
    rs.MATS[name] = m
    return m

def beard(who, pose, colour, length=.035, count=2600, style='piena'):
    """Barba con un corpo suo: il volume segue il volto e scende dal mento, sopra ci sono ciocche staccate e peli sottili.

    style: piena, lunga, forcuta (due punte), baffi (coi lati che scendono e un ciuffo sul mento), corta (rasata da giorni)."""
    b = body(who); v = b.v; lips = v[[i for f, _ in U.base()['g']['helper-lower-teeth'] for i in f]].mean(0); jaw = b.head['jaw']
    grown = whiskers_at(v, lips, jaw) * (group(b, 'head', 'jaw', 'oris', 'levator', 'risorius', 'neck') > .4); y, dz = v[:, 1], v[:, 2] - lips[2]
    if style == 'baffi': grown = grown * np.where((np.abs(y) < .036) & (dz > .001), 1, np.where((np.abs(y) < .015) & (dz < -.012), .9, .0))
    used, f, _ = U.part(U.base()['g']['body'], grown > .06); q, W, w = v[used], b.W[used], grown[used]
    n = U.relax(U.normals(q, f), f, 3, .5); n /= np.linalg.norm(n, axis=1, keepdims=True); yy, zz = q[:, 1], q[:, 2] - lips[2]; rnd = np.random.default_rng(5); lip = zz > .002
    hide_ = np.clip(w * 1.6 - .1, 0, 1)
    side = np.clip((q[:, 0] - jaw[0]) / (lips[0] - jaw[0]), 0, 1)                    # 0 alle basette, 1 al mento
    if style != 'corta':
        chin = np.clip(1 - np.abs(yy) / .058, 0, 1) ** .7 * np.clip((-.008 - zz) / .03, 0, 1) * side
        reach = length * (.18 * side + chin * (1 + .25 * np.cos(yy * 210)))
        if style == 'forcuta': reach = reach * (.62 + .55 * np.exp(-((np.abs(yy) - .017) / .009) ** 2))
        if style == 'baffi': reach = reach * .6
        fat = np.where(lip, .0075, .006 + .009 * side) * hide_ * (1 + .22 * np.sin(yy * 520 + zz * 60) + .12 * np.sin(yy * 1130 + 2))
        core = q + n * fat[:, None] + np.stack([.22 * reach, -yy * reach * 5, -reach], 1) * hide_[:, None] - n * ((1 - hide_) * .0015)[:, None]
    else:
        core = q + n * (.0022 * hide_ - .0006)[:, None]
    co, fs, WW, way = [core], list(f), [W], [np.stack([yy, -zz, q[:, 0]], 1)]; at = len(core); base = len(fs)
    def lock(i, d, L, wide):
        """Una ciocca: lamina spessa, curva, che finisce a punta."""
        nonlocal at
        d = unit(d); o = unit(np.cross(d, n[i])); up = np.cross(o, d); r = []; ph = rnd.uniform(0, 9)
        for t, k in ((-.15, .8), (.3, 1), (.68, .72), (1, .06)):
            c = core[i] - n[i] * .003 + d * L * t + np.array([0, 0, -1.]) * L * .3 * t * t + o * .12 * L * math.sin(ph + 2.4 * t)
            r += [c - o * wide * k, c + up * wide * .75 * k, c + o * wide * k, c - up * wide * .3 * k]
        co.append(np.array(r)); WW.append(np.repeat(W[i:i + 1], 16, 0)); way.append(np.array([[yy[i] + (.0 if s % 2 else .006 * (s - 1)) + ph, j * .3 * L * 3, ph] for j in range(4) for s in range(4)]))
        fs.extend([at + j * 4 + s, at + j * 4 + (s + 1) % 4, at + j * 4 + 4 + (s + 1) % 4, at + j * 4 + 4 + s] for j in range(3) for s in range(4)); at += 16
    if style != 'corta':
        def spread(mask, k):                          # punti ben distanziati
            i = np.flatnonzero(mask); got = [i[np.abs(yy[i]).argmin()]] if len(i) else []
            while len(i) and len(got) < k: got.append(i[np.min([np.linalg.norm(core[i] - core[g], axis=1) for g in got], 0).argmax()])
            return got
        for i in spread(lip & (np.abs(yy) > .003) & (np.abs(yy) < .034) & (hide_ > .7), 8): lock(i, np.array([.35, np.sign(yy[i]) * (.5 + abs(yy[i]) * 18), -.62]), .02 if style != 'baffi' else length * (.35 + abs(yy[i]) * 20), .0042)
        if style != 'baffi':
            for i in spread(~lip & (hide_ > .6) & (side > .25), 26 if length > .03 else 18):
                c = np.clip(1 - abs(yy[i]) / .055, 0, 1); lock(i, np.array([.3, (yy[i] * 7 if style != 'forcuta' else (yy[i] - np.sign(yy[i]) * .017) * -14), -1.]) + n[i] * .35, length * (.3 + .55 * c) * rnd.uniform(.75, 1.2), rnd.uniform(.0045, .0075))
        else:
            for i in spread(~lip & (hide_ > .5), 5): lock(i, np.array([.25, -yy[i] * 10, -1.]), length * .75, .005)
    co, WW, way = np.concatenate(co), np.concatenate(WW), np.concatenate(way)
    me = mesh('barba', pose.skin(co, WW), fs); a = me.color_attributes.new('verso', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([way, np.ones((len(way), 1))], 1).astype('f').ravel())
    place(me, mat_beard(colour), ('SUBSURF', {'render_levels': 1, 'levels': 0}))
    # peli sottili: sfumano il bordo sulla pelle e rompono il profilo
    fa = np.array([x if len(x) == 4 else [*x, x[-1]] for x in f]); weight = np.clip(w[fa].mean(1) - .12, 0, 1); pick = fa[rnd.choice(len(fa), count, p=weight / weight.sum())]; u = rnd.dirichlet((1, 1, 1, 1), count)[..., None]
    posed = pose.skin(core, W); nn = U.normals(posed, f); pts, out = (posed[pick] * u).sum(1), (nn[pick] * u).sum(1); edge = (w[pick] * u[..., 0]).sum(1)
    tufts(pts - out * .001, out * .28 + np.stack([0 * edge, np.sign(pts[:, 1]) * 0, -1 + 0 * edge], 1), np.where(edge < .5, .006, min(.02, max(.007, length * .5)))[:, None], strands(colour), .0005, .3, .13)

def fur_collar(pose, r=(.13, .2), z=.0, count=2600, length=.06, at=None):
    if FINE: count *= 7
    c = pose.at('spine01', 'tail') + np.array([-.02, 0, -.045 + z]) if at is None else np.asarray(at)
    rnd = np.random.default_rng(3)
    a, t = rnd.uniform(0, math.tau, count), rnd.uniform(0, math.tau, count)
    ring = np.stack([np.cos(a) * r[0], np.sin(a) * r[1], -.05 * np.abs(np.sin(a)) ** 1.5], 1)
    out = np.stack([np.cos(a) * np.cos(t), np.sin(a) * np.cos(t), np.sin(t)], 1)
    tufts(c + ring + out * .022, out + [0, 0, -.2], length, fur(), .0008 if FINE else .0028, .5, .3 if FINE else .4)

def cape(who, pose, m, length=.95, width=.46, sway=.0, collider=None):
    """Mantello simulato, appeso alle spalle."""
    s = [pose.at(f'upperarm01.{k}') for k in 'RL']
    neck = pose.at('spine01', 'tail')
    back = unit(np.cross(s[1] - s[0], (0, 0, 1)))        # avanti
    nx, nz = 26, 34
    co, f, fixed = [], [], []
    for j in range(nz):
        v = j / (nz - 1)
        for i in range(nx):
            u = i / (nx - 1) * 2 - 1
            side = s[0] + (s[1] - s[0]) * (.5 + .5 * u * .86)
            p = side + (neck - (s[0] + s[1]) / 2) * max(0, 1 - abs(u) * 1.1) * .6 + [0, 0, .045]
            p = p - back * (.085 + .12 * v + sway * v) + unit(s[1] - s[0]) * u * v * (width - .19) + back * .06 * abs(u) ** 3 * (1 - v)
            co.append(p - np.array([0, 0, length * v]))
    f = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(nz - 1) for i in range(nx - 1)]
    co = np.array(co)
    cut = {'co': co * [1, 1.12, 1], 'faces': f, 'body': None, 'key': ('mantello', who, length, width, sway), 'waist': 0, 'arm': np.zeros(len(co)), 'W': None}
    class Still:
        skin = staticmethod(lambda c, w: co)
    pinned = np.zeros(len(co))
    pinned[:nx] = 1
    out = drape(cut, Still, collider=collider, gap=.03, pinned=pinned, frames=30, stiff=.25)
    place(mesh('mantello', out, f), m, ('SOLIDIFY', {'thickness': .006}), ('SUBSURF', {'render_levels': 1, 'levels': 0}))
    for k in 'RL':
        rs.sphere(*(pose.at(f'upperarm01.{k}') * .55 + pose.at('spine01', 'tail') * .45 + back * .06), .018, brass())

def brass(): return stuff('ottone', (156, 120, 62), 'rust_coarse_01', 1.2, .4, .0006, .42, 1.0)
def polished(): return stuff('acciaio', (168, 170, 174), 'rust_coarse_01', .9, .35, .0006, .36, 1.0, dirt=.2)
def mailed():
    """Maglia di ferro: file di anelli, alternate."""
    if 'maglia' in rs.MATS:
        return rs.MATS['maglia']
    m = stuff('maglia', (128, 130, 136), 'rust_coarse_01', 1.2, .5, .001, .42, 1.0)
    nt, b = m.node_tree, m.node_tree.nodes['Principled BSDF']
    v, c, bump = nt.nodes.new('ShaderNodeTexVoronoi'), nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeBump')
    v.inputs['Scale'].default_value, v.inputs['Randomness'].default_value = 62, .25
    nt.links.new(c.outputs['Object'], v.inputs['Vector'])
    bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 1, .006 * UNIT
    bump.invert = True
    nt.links.new(v.outputs['Distance'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    old = b.inputs['Base Color'].links[0].from_socket
    ramp, mix = nt.nodes.new('ShaderNodeMapRange'), nt.nodes.new('ShaderNodeVectorMath')
    ramp.inputs['From Min'].default_value, ramp.inputs['From Max'].default_value = .15, .75
    ramp.inputs['To Min'].default_value, ramp.inputs['To Max'].default_value = 1.1, .25
    nt.links.new(v.outputs['Distance'], ramp.inputs['Value'])
    mix.operation = 'SCALE'
    nt.links.new(old, mix.inputs[0])
    nt.links.new(ramp.outputs['Result'], mix.inputs['Scale'])
    nt.links.new(mix.outputs['Vector'], b.inputs['Base Color'])
    return m
def hide(): return leather('', (98, 64, 38))
def ash(): return stuff('frassino', (112, 84, 56), 'rough_wood', 1.5, .5, .001, .65)

def band(co, z0, m, wide=.05, out=.006, tilt=0.0, n=48):
    """Cintura che segue la stoffa all'altezza z0."""
    near = co[np.abs(co[:, 2] - z0) < .05]
    c = near.mean(0)
    a = np.arctan2(near[:, 1] - c[1], near[:, 0] - c[0])
    r = np.hypot(near[:, 0] - c[0], near[:, 1] - c[1])
    rad = []
    for i in range(n):
        d = np.abs((a - i / n * math.tau + math.pi) % math.tau - math.pi)
        rad.append(np.percentile(r[d < .22], 85) if (d < .22).any() else np.median(r))
    rad = np.array(rad)
    rad = sum(np.roll(rad, k) for k in (-2, -1, 0, 1, 2)) / 5 + out
    v, f = [], []
    for j, (h, e) in enumerate(((-1, 0), (-.8, .004), (.8, .004), (1, 0))):
        for i in range(n):
            t = i / n * math.tau
            v.append((c[0] + math.cos(t) * (rad[i] + e), c[1] + math.sin(t) * (rad[i] + e), z0 + h * wide / 2 + tilt * math.sin(t)))
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(3) for i in range(n)]
    place(mesh('cinta', v, f), m)
    def on(t, more=0):
        i = int(t / math.tau * n) % n
        return np.array([c[0] + math.cos(t) * (rad[i] + more), c[1] + math.sin(t) * (rad[i] + more), z0 + tilt * math.sin(t)])
    return on

def skull(who):
    b = body(who)
    v = b.v[group(b, 'head') > .8]
    top = v[:, 2].max()
    crown = v[v[:, 2] > top - .1]
    return np.array([(crown[:, 0].min() + crown[:, 0].max()) / 2, 0, top]), (crown[:, 0].max() - crown[:, 0].min()) / 2, crown[:, 1].max()

def helmet(who, pose, kind, m=None):
    (x, _, top), rx, ry = skull(who)
    m = m or polished()
    R = ry + .012
    sq = ((rx + .012) / R, 1)
    with On(pose, 'head'):
        at = (x, 0, top - .1)
        if kind == 'cappello':                    # cappello d'arme a tesa larga
            lathe([(.001, .122), (.03, .12), (R * .62, .1), (R * .92, .055), (R * 1.0, .012), (R * 1.03, .004), (R * 1.35, -.012), (R * 1.72, -.036), (R * 1.74, -.041)], m, at, sq)
            lathe([(R * 1.05, .02), (R * 1.055, .006)], iron(), at, sq, thick=.005)
            for i in range(14):
                a = i / 14 * math.tau
                rs.sphere(at[0] + math.cos(a) * R * 1.06 * sq[0], math.sin(a) * R * 1.06, at[2] + .013, .0045, iron())
        elif kind == 'nasale':
            lathe([(.001, .15), (.012, .145), (R * .42, .112), (R * .75, .07), (R * .96, .02), (R * 1.02, -.02)], m, at, sq)
            lathe([(R * 1.03, .0), (R * 1.04, -.026)], iron(), at, sq, thick=.006)
            rs.box(at[0] + (rx + .017), 0, at[2] - .085, .006, .02, .075, m, (0, .1, 0), .002)
        elif kind == 'staio':                     # elmo chiuso da cavaliere
            lathe([(.001, .125), (R * .8, .118), (R * .95, .1), (R * 1.1, .02), (R * 1.14, -.02), (R * 1.13, -.1), (R * 1.06, -.17), (R * 1.0, -.185)], m, at, (sq[0] * 1.06, 1))
            f = at[0] + (rx + .012) * 1.2
            for k in (-1, 1):
                rs.box(f - .012, k * .037, at[2] - .022, .02, .052, .009, rs.dark(), (0, 0, k * -.33), 0)
                for i in range(9):
                    rs.sphere(f - .012 - .004 * (i % 3), k * (.022 + .014 * (i % 3)), at[2] - .075 - .02 * (i // 3), .0035, rs.dark())
            rs.box(f - .001, 0, at[2] - .17, .006, .014, .27, brass(), bevel=.002)
            lathe([(R * 1.155, -.002), (R * 1.16, -.013)], brass(), at, (sq[0] * 1.06, 1), thick=.004)
        elif kind == 'cuoio':
            lathe([(.001, .118), (R * .5, .105), (R * .85, .062), (R * 1.0, .01), (R * 1.03, -.03)], m, at, sq, thick=.005)
            for t in range(4):
                tube([(at[0] + math.cos(a) * math.cos(t * math.pi / 4) * (R + .006) * sq[0], math.cos(a) * math.sin(t * math.pi / 4) * (R + .006), at[2] + .002 + math.sin(a) * .122) for a in np.linspace(0, math.pi, 15)], .005, iron(), 6)
            lathe([(R * 1.05, .0), (R * 1.06, -.026)], iron(), at, sq, thick=.006)
        elif kind == 'corona':
            g = rs.mat('gold corona', (176, 132, 52), rough=.3, metal=1.0)
            n = 72
            co = []
            for z in (0, 1):
                for i in range(n):
                    a = i / n * math.tau
                    h = .02 + .03 * max(0, math.cos(a * 8)) ** 2 if z else -.018
                    co.append((at[0] + math.cos(a) * (R + .008 + .006 * z) * sq[0], math.sin(a) * (R + .008 + .006 * z), at[2] + .03 + h))
            place(mesh('corona', co, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]), g, ('SOLIDIFY', {'thickness': .005}))
            for i in range(8):
                a = i / 8 * math.tau
                rs.sphere(at[0] + math.cos(a) * (R + .017) * sq[0], math.sin(a) * (R + .017), at[2] + .034, .008, rs.mat('gemma' + str(i % 2), ((120, 14, 18), (18, 40, 110))[i % 2], rough=.1, noise=.05))

def coif(who, pose, co, m, out=.012, low=1.40, open_=.056, smooth=3):
    """Cuffia di maglia o cappuccio: avvolge testa e collo, lascia libero il viso."""
    b = body(who)
    (x, _, top), rx, ry = skull(who)
    k = b.v[:, 2].max() / 1.8
    head = group(b, 'head', 'neck', 'jaw', 'eye', 'special', 'orbic', 'levator', 'oris', 'risorius', 'temporalis', 'oculi')
    v = b.v
    face = (v[:, 0] > x + .012) & (v[:, 2] < top - .062) & (v[:, 2] > top - .215) & (np.abs(v[:, 1]) < open_ + .3 * np.maximum(0, .03 - np.abs(v[:, 2] - top + .13)))
    ear = np.abs(v[:, 1]) > ry + .004
    p = co.copy()
    keep = ((head > .4) | (v[:, 2] > low * k + .03 * np.abs(v[:, 1]) / .2) & (group(b, 'upperarm', 'lowerarm', 'wrist', 'finger') < .6)) & ~face
    used, f, _ = U.part(U.base()['g']['body'], keep)
    q = U.relax(p[used], f, 14, .5)
    q += U.normals(q, f) * (out + .006)
    place(mesh('cuffia', q, f), m, ('SOLIDIFY', {'thickness': .006, 'offset': 1}), ('SUBSURF', {'render_levels': 1, 'levels': 0}))

# --- armi: z lungo il manico, x verso il taglio ---
def sword(long=.86, m=None):
    m = m or polished()
    w = .026
    plate([(-w, .06), (-w * .95, .06 + long * .5), (-w * .62, .06 + long * .9), (0, .06 + long), (w * .62, .06 + long * .9), (w * .95, .06 + long * .5), (w, .06)], .007, m, .75)
    tube([(-.105, 0, .046), (-.05, 0, .055), (0, 0, .057), (.05, 0, .055), (.105, 0, .046)], [.007, .009, .011, .009, .007], brass(), 8)
    tube([(0, 0, -.075), (0, 0, 0), (0, 0, .05)], [.012, .015, .013], hide(), 10)
    rs.sphere(0, 0, -.095, .024, brass(), .9)

def scimitar():
    pts = [(0, .05), (.012, .25), (.05, .5), (.13, .74), (.2, .86)]
    outer = [(.045, .05), (.055, .25), (.1, .5), (.17, .7), (.2, .86)]
    plate(pts + outer[-2::-1], .007, polished(), .35)
    tube([(-.07, 0, .06), (0, 0, .05), (.09, 0, .04)], [.007, .01, .007], brass(), 8)
    tube([(0, 0, -.07), (0, 0, .05)], .014, hide(), 10)

def axe(long=.72, big=1.0):
    tube([(0, 0, -.2), (.006, 0, .1), (0, 0, long - .16)], [.017, .015, .017], ash(), 10)
    z = long - .24
    plate([(-.03, z - .03), (.03, z - .025), (.1 * big, z - .085 * big), (.155 * big, z - .1 * big), (.175 * big, z), (.15 * big, z + .1 * big), (.09 * big, z + .06 * big), (.03, z + .03), (-.03, z + .03)], .026, iron(), .25)

def spear(back, front, head=.24):
    tube([(0, 0, -back), (0, 0, front)], [.0155, .0145], ash(), 10)
    plate([(-.012, front), (-.036, front + head * .32), (0, front + head), (.036, front + head * .32), (.012, front)], .014, polished(), .8)
    tube([(0, 0, front - .1), (0, 0, front + .03)], [.021, .015], iron(), 10)

def pick():
    tube([(0, 0, -.3), (0, 0, .42)], [.017, .02], ash(), 10)
    tube([(-.27, 0, .33), (-.12, 0, .385), (0, 0, .4), (.12, 0, .385), (.27, 0, .33)], [.004, .017, .026, .017, .004], iron(), 8)

def maul():
    tube([(0, 0, -.35), (0, 0, .75)], [.02, .022], ash(), 10)
    rs.box(0, 0, .68, .27, .15, .16, iron(), bevel=.02)
    for x in (-.09, .09):
        rs.box(x, 0, .67, .022, .165, .18, rs.dark(), bevel=.004)

def heater(paint, sign, emblem='scaglione', w=.56, h=.72):
    """Scudo da cavaliere, incurvato; x verso il nemico."""
    nx, nz = 30, 38
    def half(v):                               # v da 0 (alto) a 1 (punta)
        return 1 if v < .35 else math.cos((v - .35) / .65 * math.pi / 2) ** .72
    co = []
    for j in range(nz + 1):
        v = j / nz
        for i in range(nx + 1):
            u = i / nx * 2 - 1
            y = u * w / 2 * max(.01, half(v))
            co.append((.05 - y * y * 1.5 - .03 * v * v, y, h * (.48 - v)))
    face = []
    for j in range(nz):
        for i in range(nx):
            q = (j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i)
            face.append(q)
    place(mesh('scudo', co, face), paint, ('SOLIDIFY', {'thickness': .014, 'offset': -1}))
    on = lambda y, z: (.05 - y * y * 1.5 - .03 * (.48 - z / h) ** 2 + .003, y, z)       # l'insegna: contorni netti, stesi sulla curva
    if emblem == 'scaglione':
        n = 24; sign_ = [on(y, h * (.2 - abs(y / w) * .9 + k)) for y in np.linspace(-.41 * w, .41 * w, n + 1) for k in (.07, 0, -.07)]
        spots = [(a * 3 + k, a * 3 + 3 + k, a * 3 + 4 + k, a * 3 + 1 + k) for a in range(n) for k in (0, 1)]
    else:
        n = 36; sign_ = [on(q * .125 * math.cos(a * math.tau / n), h * .1 + q * .125 * math.sin(a * math.tau / n)) for q in (.02, .5, 1) for a in range(n)]
        spots = [(k * n + a, k * n + (a + 1) % n, k * n + n + (a + 1) % n, k * n + n + a) for k in (0, 1) for a in range(n)]
    place(mesh('stemma', sign_, [q[::-1] for q in spots]), sign)
    rim = [co[i] for i in range(nx + 1)] + [co[j * (nx + 1) + nx] for j in range(1, nz + 1)] + [co[j * (nx + 1)] for j in range(nz - 1, -1, -1)]
    tube(rim, .009, iron(), 8)

def buckler(m, r=.33, planks=True):
    """Scudo tondo di assi, umbone e bordo di ferro; x verso il nemico."""
    n = 7
    for i in range(n):
        y0, y1 = (-1 + 2 * i / n) * r, (-1 + 2 * (i + 1) / n) * r - .003
        a, b = math.sqrt(max(0, r * r - y0 * y0)), math.sqrt(max(0, r * r - y1 * y1))
        q = [(y0, -a), (y1, -b), (y1, b), (y0, a)]
        co = [(d - .25 * (y * y + z * z), y, z) for d in (0, .016) for y, z in q]
        place(mesh('asse', co, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], smooth=False), m)
    ring = [(.008 - .25 * r * r, math.cos(a) * r, math.sin(a) * r) for a in np.linspace(0, math.tau, 41)]
    tube(ring, .011, iron(), 8)
    with On(at=(.012, 0, 0), up=(1, 0, 0), front=(0, 0, 1)):
        lathe([(.001, .06), (.03, .054), (.055, .032), (.068, .006), (.095, .003)], iron(), thick=.004, n=24)
    for i in range(10):
        a = i / 10 * math.tau
        rs.sphere(.02 - .25 * (r * .88) ** 2, math.cos(a) * r * .88, math.sin(a) * r * .88, .008, iron())

def longbow(pull=None, m=None):
    """Arco nel piano xz: impugnatura nell'origine, corda verso -x; `pull` = punto della cocca."""
    bend = .2 if pull is None else .3
    tall = .88 if pull is None else .82
    pts = [(-bend * (abs(t) ** 2.0), 0, t * tall) for t in np.linspace(-1, 1, 25)]
    tube(pts, [.006 + .011 * (1 - abs(t) ** 1.5) for t in np.linspace(-1, 1, 25)], stuff('tasso', (124, 78, 42), 'rough_wood', 1.5, .4, .001, .45), 10)
    tube([(0, 0, -.055), (0, 0, .055)], .0195, hide(), 10)
    cord = rs.mat('string', (206, 198, 176))
    mid = pull if pull is not None else ((pts[0][0] + pts[-1][0]) / 2, 0, 0)
    tube([pts[0], mid], .0024, cord, 5)
    tube([mid, pts[-1]], .0024, cord, 5)

def arrow(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    tube([a, b], .0045, ash(), 6)
    u = unit(b - a)
    tube([b, b + u * .05], [.009, .001], iron(), 6)
    with On(at=a, up=u, front=(0, 0, 1)):
        for k in range(3):
            c, s = math.cos(k * math.tau / 3), math.sin(k * math.tau / 3)
            place(mesh('penna', [(c * .004, s * .004, .02), (c * .022, s * .022, .015), (c * .02, s * .02, .1), (c * .004, s * .004, .13)], [(0, 1, 2, 3)]), cloth('penna', (190, 184, 168)))

def crossbow(cocked=True):
    """x avanti; impugnatura nell'origine."""
    tube([(-.36, 0, -.045), (-.2, 0, -.01), (0, 0, .0), (.34, 0, .012)], [.03, .026, .023, .02], stuff('teniere', (104, 66, 38), 'rough_wood', 1.5, .4, .001, .45), 10, 1.15)
    back = .1 if cocked else .02
    pts = [(.32 - back - .1 * 0 - (.12 if cocked else .07) * t * t + back, t * (.33 if cocked else .36), .02) for t in np.linspace(-1, 1, 17)]
    tube(pts, [.008 + .009 * (1 - abs(t)) for t in np.linspace(-1, 1, 17)], iron(), 8)
    nut = (.04 if cocked else .24, 0, .032)
    cord = rs.mat('string', (206, 198, 176))
    for p in (pts[0], pts[-1]):
        tube([p, nut], .0035, cord, 5)
    if cocked:
        arrow((.05, 0, .037), (.38, 0, .037))
    tube([(.34, -.045, -.0), (.42, -.04, -.02), (.435, 0, -.025), (.42, .04, -.02), (.34, .045, .0)], .006, iron(), 6)
    tube([(-.02, 0, -.02), (-.1, 0, -.065), (-.17, 0, -.06)], .006, iron(), 6)

# --- pose ---
def dropped(kind):
    """L'arma caduta accanto al corpo, sdraiata a terra."""
    own, kind = kind, LIKE.get(kind, kind)
    make = {'arciere': longbow, 'arcierecavallo': longbow, 'balestriere': crossbow, 'lanciere': lambda: spear(.75, 1.15), 'picchiere': lambda: spear(.85, 1.75, .28), 'spadaccino': sword,
            'cavaliere': sword, 'signore': sword, 'predone': axe, 'incursore': scimitar, 'bruto': maul, 'geniere': pick, 'sabotatore': dagger}.get(kind)
    start = len(rs.OBJS)
    make = ARMS.get(own) or (composite if own in ('giannizzero', 'nomade') else make)
    if make:
        with On(at=(.1, -.62, .03), up=(.8, -.45, 0), front=(.2, .3, .8)):
            make()
    if kind in ('lanciere', 'predone', 'incursore'):
        with On(at=(.35, .62, .06), up=(1, .2, 0), front=(.1, .05, 1)):
            buckler(planks(own), .32)
    bpy.context.view_layer.update()
    m = rs.Matrix.Scale(UNIT, 4)
    for o in rs.OBJS[start:]:
        o.matrix_world = m @ o.matrix_world

def yaw(d): return about((0, 0, 1), d)
def pitch(d): return about((0, 1, 0), d)
def roll(d): return about((1, 0, 0), d)

def lerp(a, b, f): return np.asarray(a, float) * (1 - f) + np.asarray(b, float) * f

def key(f, *frames):
    """Interpola tra pose chiave [(istante, valore)]."""
    for (t0, a), (t1, b) in zip(frames, frames[1:]):
        if f <= t1:
            return lerp(a, b, (f - t0) / (t1 - t0))
    return np.asarray(frames[-1][1], float)

PUSH = ('spinge', 'traina')

def stance(who, pose, phase, mounted=False, chest=(0, 0, 0), look=(0, 0), lunge=True, wide=1.0, carry=False):
    """Gambe e busto; `chest` = (torsione, inclinazione avanti, inclinazione di lato)."""
    b = body(who)
    k = b.v[:, 2].max() / 1.8
    C = lambda base: base @ yaw(chest[0]) @ pitch(chest[1]) @ roll(chest[2])
    L = yaw(look[0]) @ pitch(look[1])
    if mounted:
        p = U.Pose(b, (0, 0, 0), pitch(-6), C(pitch(2)), L)
        for s, y in (('L', 1), ('R', -1)):
            p.leg(s, (.14 * k, y * (.36 + .13 * wide), .42 * k), -14, 12, (1, y * (.75 + .5 * wide), .1))
        return p, 0
    if pose.startswith('dead'):                    # a terra: la rotazione la dà chi chiama
        back = pose == 'dead1'
        p = U.Pose(b, (0, 0, 0), yaw(0), yaw(14 if back else -10) @ pitch(-4 if back else 16), yaw(38 if back else 10) @ pitch(-10 if back else 14))
        for s, x, y, z in (('L', .16, .2, .3), ('R', .02, -.2, .09)) if back else (('L', .42, .06, .42), ('R', .2, -.05, .22)):
            p.leg(s, (x * k, y, z * k), 24, 18)
        return p, 0
    if pose == 'walk':
        t = phase * math.tau
        turn = 7 * math.cos(t)
        drop = -.035 - .022 * abs(math.sin(t))
        p = U.Pose(b, (0, .018 * math.sin(t), drop * k), yaw(-turn), C(yaw(turn * (.4 if carry in PUSH else 1.2)) @ pitch(15 if carry in PUSH else 5 if carry else 3)), L)
        for s, y, f in (('L', .095, phase % 1), ('R', -.095, (phase + .5) % 1)):
            if f < .5:                             # appoggio: dal tallone alla punta
                g = f / .5
                x, z, a = .33 - .66 * g, 0, -16 + 16 * min(1, g * 5) if g < .2 else max(0, (g - .62) / .38) * 34
                z = .055 * max(0, (g - .62) / .38)
            else:                                  # volo
                g = (f - .5) / .5
                x, z, a = -.33 + .66 * (g * g * (3 - 2 * g)), .055 + .1 * math.sin(math.pi * g) - .055 * g, 34 - 50 * g
            p.leg(s, (x * k, y, (.075 + z) * k), a, 7)
        return p, .33 * math.cos(t)
    if pose == 'run':                              # corsa: busto avanti, ginocchia alte, un attimo con tutt'e due i piedi in aria
        t = phase * math.tau
        turn, drop = 11 * math.cos(t), -.055 + .045 * abs(math.sin(t + .5))
        p = U.Pose(b, (0, .012 * math.sin(t), drop * k), yaw(-turn), C(yaw(turn * 1.3) @ pitch(21)), L @ pitch(-13))
        for s, y, f in (('L', .075, phase % 1), ('R', -.075, (phase + .5) % 1)):
            if f < .38:
                g = f / .38
                x, z, a = .36 - .84 * g, .07 * max(0, (g - .5) / .5), -8 + 46 * max(0, (g - .35) / .65)
            else:
                g = (f - .38) / .62
                x, z, a = -.48 + .84 * (g * g * (3 - 2 * g)), .07 + .3 * math.sin(math.pi * min(1, g * 1.15)) * (1 - .45 * g) - .07 * g, 58 * (1 - g) ** .7 - 10 * g
            p.leg(s, (x * k, y, (.075 + max(0, z)) * k), a, 6)
        return p, .52 * math.cos(t)
    if pose in ('idle2', 'idle3'):                 # si guarda attorno e cambia gamba
        q = 1 if pose == 'idle2' else -1
        p = U.Pose(b, (-.005, .03 * q, -.03 * k), yaw(5 * q) @ roll(2.2 * q), C(yaw(9 * q) @ pitch(-2 if q > 0 else 4) @ roll(-1.5 * q)), L @ yaw(34 * q) @ pitch(-3 if q > 0 else 7))
        p.leg('L', ((.05 if q > 0 else .15) * wide * k, .13 * wide, .075 * k), 0, 16)
        p.leg('R', ((.04 if q > 0 else -.12) * k, -.13 * wide, .075 * k), 0, 24)
        return p, .1 * q
    if pose == 'parry':                            # raccolto dietro la guardia, il peso sulla gamba dietro
        p = U.Pose(b, (-.05 * k, 0, -.075 * k), yaw(-14), C(pitch(4)), L)
        p.leg('L', (.2 * k, .13, .075 * k), 0, 10)
        p.leg('R', (-.26 * k, -.15, .085 * k), 12, 34)
        return p, 0
    if pose == 'stagger':                          # l'urto lo sbilancia: un passo indietro a braccia larghe
        p = U.Pose(b, (-.1 * k, 0, -.06 * k), yaw(10), C(pitch(-10)), L)
        p.leg('L', (.16 * k, .15, .1 * k), -14, 12)
        p.leg('R', (-.44 * k, -.18, .11 * k), 30, 30)
        return p, 0
    if pose in ('attack', 'attack2') and lunge:
        f = phase
        fore, back = key(f, (0, .12), (.45, .2), (1, .34)), key(f, (0, -.24), (1, -.34))
        lean = key(f, (0, -5), (.45, 4), (1, 13))
        p = U.Pose(b, (float(key(f, (0, -.05), (1, .08))) * k, 0, float(key(f, (0, -.06), (1, -.13))) * k), yaw(-10), C(pitch(float(lean))), L)
        p.leg('L', (float(fore) * k, .13, .075 * k), 0, 8)
        p.leg('R', (float(back) * k, -.15, (.075 + .04) * k), 26, 34)
        return p, 0
    # in guardia: peso su una gamba, l'altra avanzata
    p = U.Pose(b, (-.01, -.02, -.028 * k), yaw(-6) @ roll(-1.5), C(yaw(-2)), L)
    p.leg('L', (.13 * wide * k, .13 * wide, .075 * k), 0, 14)
    p.leg('R', (-.1 * k, -.13 * wide, .075 * k), 0, 26)
    return p, 0

OUTFIT = {  # tunica, corporatura, pelle, capelli, barba
    'arciere': ((52, 78, 44), 'uomo', 'young_caucasian_male', None, 'br'),
    'balestriere': ((112, 100, 58), 'uomo', 'middleage_caucasian_male', None, None),
    'lanciere': ((46, 66, 112), 'uomo', 'young_caucasian_male2', None, 'bl'),
    'picchiere': ((36, 88, 98), 'uomo', 'middleage_caucasian_male', None, 'bk'),
    'spadaccino': ((172, 162, 140), 'uomo', 'young_caucasian_male', None, 'br'),
    'cavaliere': ((42, 54, 104), 'uomo', 'young_caucasian_male', None, None),
    'predone': ((122, 40, 28), 'uomo', 'middleage_caucasian_male', ('long01', 'rd'), 'rd'),
    'fromboliere': ((140, 92, 50), 'uomo', 'young_asian_male', ('short01', 'bk'), None),
    'incursore': ((118, 34, 36), 'uomo', 'middleage_asian_male', None, 'bk'),
    'bruto': ((82, 48, 36), 'bruto', 'middleage_caucasian_male', ('short01', 'bk'), 'bk'),
    'geniere': ((96, 86, 70), 'uomo', 'middleage_caucasian_male', None, 'gr'),
    'scalatore': ((66, 92, 84), 'uomo', 'young_caucasian_male2', None, 'br'),
    'signore': ((66, 30, 84), 'uomo', 'middleage_caucasian_male', ('short04', 'gr'), 'gr'),
    'arcierecavallo': ((142, 104, 48), 'uomo', 'middleage_asian_male', None, 'bk'),
    'medico': ((150, 142, 122), 'uomo', 'middleage_caucasian_male', None, 'gr'),
    'sabotatore': ((40, 42, 46), 'uomo', 'young_caucasian_male', None, 'bk'),
    'operaio': ((130, 104, 74), 'uomo', 'middleage_caucasian_male', None, 'br'),
    'uomo': ((138, 108, 70), 'uomo', 'young_caucasian_male', ('short02', 'br'), None),
    'donna': ((128, 66, 58), 'donna', 'young_caucasian_female', None, None),
}
# popoli lontani: si muovono come un guerriero già fatto, ma con abiti, elmi e armi loro
LIKE = {'giannizzero': 'arciere', 'azap': 'lanciere', 'deli': 'predone', 'sipahi': 'cavaliere', 'pascia': 'signore',
        'huscarlo': 'predone', 'berserker': 'bruto', 'jarl': 'signore', 'keshik': 'incursore', 'nomade': 'arcierecavallo', 'khan': 'signore'}
OUTFIT.update({
    'giannizzero': ((128, 30, 30), 'uomo', 'middleage_caucasian_male', None, 'bk'),
    'azap': ((58, 84, 104), 'uomo', 'young_caucasian_male2', None, 'bk'),
    'deli': ((104, 74, 44), 'uomo', 'middleage_caucasian_male', None, 'bk'),
    'sipahi': ((24, 84, 74), 'uomo', 'middleage_caucasian_male', None, 'bk'),
    'pascia': ((104, 22, 34), 'uomo', 'middleage_caucasian_male', None, 'gr'),
    'huscarlo': ((60, 72, 84), 'uomo', 'young_caucasian_male2', ('long01', 'bl'), 'bl'),
    'berserker': ((74, 58, 44), 'bruto', 'middleage_caucasian_male', ('long01', 'rd'), 'rd'),
    'jarl': ((38, 54, 78), 'uomo', 'middleage_caucasian_male', ('long01', 'gr'), 'gr'),
    'keshik': ((52, 66, 98), 'uomo', 'middleage_asian_male', None, 'bk'),
    'nomade': ((124, 88, 50), 'uomo', 'young_asian_male', None, 'bk'),
    'khan': ((130, 88, 30), 'uomo', 'middleage_asian_male', None, 'bk'),
})
SLASH = ('spadaccino', 'cavaliere', 'signore', 'predone', 'incursore', 'sabotatore', 'bruto', 'geniere')
ARMOURED = ('spadaccino', 'cavaliere', 'signore')
PADDED = ('lanciere', 'balestriere', 'picchiere')
TINT = {'br': (.5, .36, .25), 'bk': (.42, .36, .32), 'bl': (.95, .72, .42), 'gr': (.8, .8, .8), 'rd': (.8, .38, .18)}

def person(kind, pose, phase=0.0, mounted=False, carry=None):
    start = len(rs.OBJS)
    build(kind, pose, phase, mounted, carry)
    bpy.context.view_layer.update()
    m = rs.Matrix.Scale(UNIT, 4)
    for o in rs.OBJS[start:]:
        o.matrix_world = m @ o.matrix_world

def SWEEP(f, sR):
    """Mazza e piccone di traverso, a due mani, da destra a sinistra."""
    return key(f, (0, (-.3, -.9, .35)), (.45, (.6, -.6, .3)), (.7, (1, .1, .15)), (1, (.5, .9, .05))), key(f, (0, sR + [.05, -.05, 0]), (.45, sR + [.32, .05, .02]), (.7, sR + [.42, .16, 0]), (1, sR + [.3, .34, -.02]))

def swing_arm(p, s, sw, bend=.25):
    """Braccio libero lungo il fianco, che oscilla col passo."""
    sh = p.at(f'upperarm01.{s}')
    k = 1 if s == 'L' else -1
    p.arm(s, sh + [.1 + sw * .75, k * .1, -.5 + abs(sw) * .12], curl=.32)

def build(kind, pose, phase, mounted, carry):
    dye, who, tone, hair, whiskers = OUTFIT[kind]
    own, kind = kind, LIKE.get(kind, kind)
    robed = own in ('giannizzero', 'sipahi', 'pascia', 'khan')      # vesti lunghe, aperte sul davanti
    second = pose == 'attack2'                   # il colpo di ritorno, di traverso; gli arcieri ne hanno uno solo
    f = phase if pose in ('attack', 'attack2') else 0.0
    hit, walk = pose in ('attack', 'attack2'), pose in ('walk', 'run')
    civil = kind in ('uomo', 'donna', 'operaio')
    chest, look, lunge, wide = (0, 0, 0), (-8, 2), True, 1.0
    if pose == 'parry':
        chest, look = (-18, 6, 0), (6, 6)
    elif pose == 'stagger':
        chest, look = (20, -8, 7), (-14, -12)
    elif hit and second and kind in SLASH:
        chest, look = (float(key(f, (0, 36), (.45, 8), (1, -30))) * (-1 if kind in ('bruto', 'geniere') else 1), 4, 0), (0, 5)
    elif hit and kind in ('spadaccino', 'cavaliere', 'signore', 'predone', 'incursore', 'geniere', 'sabotatore'):
        chest, look = (float(key(f, (0, -34), (.45, -6), (1, 30))), 0, 0), (0, 5)
    elif hit and kind == 'bruto':
        chest, look = (float(key(f, (0, -26), (1, 18))), float(key(f, (0, -8), (1, 16))), 0), (0, 6)
    elif hit and kind in ('lanciere', 'picchiere'):
        chest, look = (float(key(f, (0, -38), (1, 6))), 0, 0), (0, 4)
    elif hit and kind in ('arciere', 'arcierecavallo'):
        chest, look, lunge, wide = (-72, 0, 0), (-4, -2), False, 1.5
    elif hit and kind == 'balestriere':
        chest, look, lunge, wide = (-34, 3, 0), (-3, 4), False, 1.3
    elif hit and kind == 'fromboliere':
        chest = (float(key(f, (0, -40), (.45, -25), (1, 34))), 0, 0)
    elif kind == 'operaio' and pose == 'work':
        f = phase / 2
        chest = (float(key(f, (0, -20), (1, 12))), float(key(f, (0, -6), (1, 26))), 0)
    if mounted:
        wide = float(kind == 'cavaliere')        # la gualdrappa è larga
    p, sw = stance(who, pose, phase, mounted, chest, look, lunge, wide, carry)
    b = p.b
    C = p.R['spine01']
    sR, sL = p.at('upperarm01.R'), p.at('upperarm01.L')
    after = []                                   # le armi, quando il corpo è a posto

    def wield(goal, up, front=(1, 0, 0), make=None, pole=None, s='R'):
        p.arm(s, goal, pole, grip=up)
        after.append(lambda: held(p, s, up, front, make))

    def guard(goal, make, front, up=(0, 0, 1)):
        """Scudo al braccio sinistro."""
        p.arm('L', goal, (-.2, .8, -.6), grip=np.cross(front, (0, 0, 1)) * -1)
        def do():
            c = p.grip('L') + unit(front) * .075 + [0, 0, .02]
            with On(at=c, up=up, front=front):
                make()
        after.append(do)

    shield_at = sL + ([.34, .02, -.2] if hit else [.3 + sw * .12, .05, -.27])
    facing = (1, .34, 0) if not hit else (1, .15, 0)
    if pose == 'parry': shield_at, facing = sL + [.32, -.08, .02], (1, .06, .12)
    if pose == 'stagger': shield_at, facing = sL + [.14, .3, -.12], (.7, .7, .1)

    # --- cosa fanno le mani ---
    if pose.startswith('dead'):
        back = pose == 'dead1'
        p.arm('R', sR + ([.05, -.42, .3] if back else [.3, .16, -.34]), curl=.45, palm=(1, 0, .2))
        p.arm('L', sL + ([.1, .5, -.16] if back else [.4, -.02, .22]), curl=.4, palm=(1, 0, .2))
    elif kind in ('spadaccino', 'signore', 'cavaliere', 'incursore', 'predone', 'sabotatore'):
        if pose == 'parry':
            goal, up, front = (sR + [.36, .16, .2], (.1, 1, .15), (1, 0, .2)) if kind == 'sabotatore' else (sR + [-.02, -.14, .02], (.25, -.1, 1), (1, 0, -.2))
        elif pose == 'stagger':
            goal, up, front = sR + [.06, -.36, -.04], (.2, -.7, .7), (1, 0, 0)
        elif second:
            goal = key(f, (0, sR + [.2, .36, .1]), (.45, sR + [.42, .16, .12]), (.7, sR + [.46, -.08, .06]), (1, sR + [.3, -.34, -.04]))
            up = key(f, (0, (-.1, .95, .5)), (.45, (.75, .6, .35)), (.7, (1, -.1, .2)), (1, (.5, -.9, .05)))
            front = (.3, -1, 0)
            if mounted: goal, up = goal + [0, -.2, .1], up + [0, -.3, 0]
        elif hit:
            goal = key(f, (0, sR + [-.12, -.1, .36]), (.45, sR + [.3, .02, .27]), (.7, sR + [.45, .1, 0.]), (1, sR + [.4, .2, -.24]))
            up = key(f, (0, (-.75, -.1, .75)), (.45, (.35, .1, 1)), (.7, (1, .15, .25)), (1, (.9, .3, -.5)))
            front = key(f, (0, (.7, 0, .75)), (.45, (1, 0, -.3)), (.7, (.2, 0, -1)), (1, (-.4, 0, -1)))
            if mounted:                           # il colpo scende di fianco al collo del cavallo
                goal, up = goal + [0, -.34 * f, .1 * f], up + [0, -1.0 * f, 0]
        else:
            goal, up, front = sR + [.27 - sw * .5, -.07, -.33], (.42, .1, 1), (1, 0, -.4)
        wield(goal, up, front, ARMS.get(own) or {'incursore': scimitar, 'predone': axe, 'sabotatore': dagger}.get(kind, sword))
        if kind == 'sabotatore':
            swing_arm(p, 'L', sw)
        elif kind == 'incursore':
            guard(shield_at, lambda: buckler(planks(own), .24 if own != 'keshik' else .3, own != 'keshik'), facing)
        elif kind == 'predone':
            guard(shield_at, lambda: roundel(own, .3) if own == 'deli' else buckler(planks(own), .4 if own == 'huscarlo' else .33), facing)
        else:
            e = 'tondo' if kind == 'signore' else 'scaglione'
            if own != kind: guard(shield_at, lambda: roundel(own), facing)
            else: guard(shield_at, lambda: heater(stuff('scudo livrea', [c * .75 + 10 for c in DYES['']], 'rough_wood', 1.0, .45, .001, .6), stuff('scudosegno', (186, 168, 128), 'rough_wood', 1.0, .45, .001, .6), e), facing)
    elif kind == 'lanciere':
        if pose == 'stagger':
            wield(sR + [.08, -.34, -.1], (.3, -.5, 1), (1, 0, 0), lambda: spear(1.1, .85))
        elif second:                              # dall'alto, sopra lo scudo dell'altro
            goal = key(f, (0, sR + [-.2, -.12, .16]), (1, sR + [.42, .02, .16]))
            wield(goal, (1, .04, -.1 - .08 * f), (0, 0, 1), lambda: spear(.75, 1.15), (-.4, -.9, -.1))
        elif hit:
            goal = key(f, (0, sR + [-.28, -.08, -.26]), (1, sR + [.42, .06, -.12]))
            wield(goal, (1, .03, .02 - .06 * f), (0, 0, 1), lambda: spear(.75, 1.15), (-.5, -.6, -.2))
        else:
            wield(sR + [.24 - sw * .3, -.12, -.2], (.1, -.04, 1), (1, 0, 0), lambda: spear(1.1, .85))
        guard(shield_at, (lambda: buckler(planks(own), .34)) if own == kind else (lambda: roundel(own, .28)), facing)
    elif kind == 'picchiere':
        if pose == 'parry':
            goal, up = sR + [.34, .06, -.16], unit((.3, .45, 1))
            wield(goal, up, (1, 0, 0), lambda: spear(.85, 1.75, .28))
        elif hit:
            goal = key(f, (0, sR + [-.18, -.02, -.04]), (1, sR + [.22, .06, .04])) if second else key(f, (0, sR + [-.18, -.02, -.32]), (1, sR + [.2, .06, -.24]))
            up = unit((1, .06, -.14 if second else .02))
            wield(goal, up, (0, 0, 1), lambda: spear(.8, 1.75, .28), (-.5, -.6, -.2))
        else:
            goal, up = sR + [.26 - sw * .2, .02, -.3], unit((.16, .05, 1))
            wield(goal, up, (1, 0, 0), lambda: spear(.85, 1.75, .28))
        p.arm('L', p.at('wrist.R') + up * (.52 if hit else .36) + [0, .05, 0], (-.3, .8, -.5), grip=up)
    elif kind in ('arciere', 'arcierecavallo'):
        if hit:
            aim = unit((1, 0, .06))
            hand = p.at('upperarm01.L') + aim * .5 + [0, .02, .05]
            full = 1 if .3 <= f < .5 else 0
            cheek = p.at('jaw') + [.03, -.07, .0]
            p.arm('L', hand, (0, .3, -1), grip=(0, .12, 1))
            if f < .5:
                goal = lerp(p.grip('L') + [-.22, 0, 0], cheek, full)
                p.arm('R', goal - aim * .08 + [0, -.03, 0], (-.8, -.5, .25), curl=.75)
            else:
                p.arm('R', sR + ([-.24, -.18, .06] if f == 1 else [-.12, -.2, -.3]), (-.8, -.5, .1), curl=.4)
            def do():
                g = p.grip('L')
                with On(at=g, up=(0, .12, 1), front=aim):
                    pull = None
                    if f < .5:
                        q = p.grip('R') + aim * .03 - g
                        pull = (float(np.dot(q, aim)), -.04, .05)
                    (composite if own in ('giannizzero', 'nomade') else longbow)(pull)
                    if pull:
                        arrow((pull[0], -.04, .05), (max(.1, pull[0] + .74), -.028, .05))
            after.append(do)
        else:
            wield(sL + [.22 + sw * .3, .06, -.36], (.35, .1, 1), (1, .2, 0), composite if own in ('giannizzero', 'nomade') else lambda: longbow(), s='L')
            swing_arm(p, 'R', -sw)
    elif kind == 'balestriere':
        if hit:
            aim = unit((1, 0, -.02 if f != 1 else .1))
            goal = sR + [.2, .1, -.05 - (.2 if f in (0, .7) else 0)]
            p.arm('R', goal, (-.3, -.8, -.4), grip=(-.3, .1, 1))
            p.arm('L', p.grip('R') + aim * .27 + [-.04, .04, -.05], (0, .5, -1), curl=.8, palm=(0, .2, 1))
            after.append(lambda: held(p, 'R', (0, 0, 1), aim, lambda: crossbow(f < .5)))
        else:
            aim = unit((.75, .62, -.28))
            p.arm('R', sR + [.24 - sw * .2, .08, -.32], (-.5, -.7, -.5), grip=(-.2, .1, 1))
            p.arm('L', p.grip('R') + aim * .25 + [-.03, .03, -.06], (-.2, .8, -.6), curl=.8, palm=(0, .2, 1))
            after.append(lambda: held(p, 'R', (.25, .2, 1), aim, crossbow))
    elif kind == 'bruto':
        if pose == 'parry':
            up, goal = (.05, -1, .15), sR + [.34, .02, .16]
        elif second:
            up, goal = SWEEP(f, sR)
        elif hit:
            up = key(f, (0, (-.8, -.1, .6)), (.45, (.2, 0, 1)), (.7, (.95, .1, .3)), (1, (.85, .15, -.6)))
            goal = key(f, (0, sR + [.08, .08, .22]), (.45, sR + [.3, .14, .24]), (.7, sR + [.42, .16, -.06]), (1, sR + [.4, .2, -.36]))
        else:
            up, goal = unit((-.45, -.12, 1)), sR + [.25, .02 - .02, -.22 + sw * .04]
        up = unit(up)
        wield(goal, up, np.cross((0, 1, .1), up), maul if own == kind else lambda: axe(.95, 1.5))
        p.arm('L', p.at('wrist.R') - up * .24 + [.02, .1, 0], (-.1, .8, -.6), grip=up)
    elif kind == 'geniere':
        if second or pose == 'parry':
            up, goal = ((.05, -1, .15), sR + [.34, .02, .16]) if pose == 'parry' else SWEEP(f, sR)
            up = unit(up)
            wield(goal, up, np.cross((0, 1, .1), up), pick)
            p.arm('L', p.at('wrist.R') - up * .22 + [.02, .02, 0], (-.1, .8, -.6), grip=up)
        elif hit:
            up = key(f, (0, (-.75, 0, .7)), (.45, (.3, 0, 1)), (.7, (1, 0, .3)), (1, (.85, 0, -.6)))
            goal = key(f, (0, sR + [.02, .1, .28]), (.45, sR + [.3, .12, .26]), (.7, sR + [.42, .14, -.02]), (1, sR + [.38, .16, -.34]))
            up = unit(up)
            wield(goal, up, np.cross((0, 1, 0), up), pick)
            p.arm('L', p.at('wrist.R') - up * .22 + [.02, .1, 0], (-.1, .8, -.6), grip=up)
        else:
            up = unit((-.5, -.2, 1))
            wield(sR + [.2, .02, -.2], up, (.3, 1, 0), pick)
            swing_arm(p, 'L', sw)
    elif kind == 'scalatore':
        lift = f
        d = unit(key(lift, (0, (1, 0, .16)), (1, (.18, 0, 1))))
        c = (sR + sL) / 2 + key(lift, (0, (-.02, 0, .3)), (1, (.36, 0, .1)))
        p.arm('R', c + d * .18 + [0, -.2, -.05], (-.3, -.9, -.2), grip=(1, 0, .2))
        p.arm('L', c + d * .18 + [0, .2, -.05], (-.3, .9, -.2), grip=(1, 0, .2))
        def ladder():
            q = (p.grip('R') + p.grip('L')) / 2
            side = np.array([0, .19, 0])
            for k in (-1, 1):
                tube([q - d * 1.05 + side * k, q + d * 1.05 + side * k], .026, ash(), 10)
            for j in range(9):
                r_ = q + d * (-.92 + j * .23)
                tube([r_ - side, r_ + side], .017, ash(), 8)
        after.append(ladder)
    elif kind == 'fromboliere':
        goal = sR + (key(f, (0, (-.2, -.1, .4)), (.45, (.05, -.05, .5)), (1, (.5, .1, .02))) if hit else np.array([.2 - sw * .6, -.1, -.42]))
        p.arm('R', goal, (-.5, -.8, 0), curl=1)
        swing_arm(p, 'L', sw)
        def sling():
            g = p.grip('R')
            to = g + (key(f, (0, (-.5, .1, .1)), (.45, (.05, .1, .6)), (1, (.55, 0, .1))) if hit else np.array([.02, 0, -.42]))
            tube([g, (g + to) / 2 + [0, .012, 0], to], .004, hide(), 5)
            tube([g, (g + to) / 2 - [0, .012, 0], to], .004, hide(), 5)
            tube([to - [.05, 0, 0], to, to + [.05, 0, 0]], [.004, .03, .004], hide(), 8, .5)
            if f < .5:
                rs.sphere(*(to + [0, 0, .02]), .035, rs.stone(1))
        after.append(sling)
    elif kind == 'operaio' and pose == 'work':
        up = unit(key(f, (0, (-.75, 0, .7)), (.5, (.6, 0, .8)), (1, (.95, 0, -.45))))
        goal = key(f, (0, sR + [.0, .1, .26]), (.5, sR + [.36, .1, .05]), (1, sR + [.38, .14, -.36]))
        wield(goal, up, np.cross((0, 1, 0), up), axe)
        p.arm('L', p.at('wrist.R') - up * .2 + [.02, .1, 0], (-.1, .8, -.6), grip=up)
    elif kind == 'medico':
        burden(p, 'cesto', sw, after)
    else:
        burden(p, carry, sw, after)

    # --- corpo e abiti ---
    armoured, padded = kind in ARMOURED or own in ('huscarlo', 'keshik'), kind in PADDED and own not in ('giannizzero', 'azap')
    co, hand, head = flesh(who, p, tone, kind in ('bruto', 'operaio'), gloves=armoured or kind == 'bruto')
    height = b.v[:, 2].max()
    z = b.v[:, 2]
    legs = (group(b, 'upperleg', 'lowerleg', 'foot', 'toe', 'pelvis', 'root') > .5) & (z < .56 * height) & (z > .1 * height) & (group(b, 'foot', 'toe') < .3)
    skirted = kind == 'donna'
    if not skirted:
        shell(who, co, legs, mailed() if armoured else hose(), .007, 5, wrinkle=.014)
    footwear(who, co, z / height * 1.8, steel=kind in ('cavaliere', 'signore'))
    if armoured or kind == 'bruto':
        shell(who, co, hand > .3, hide(), .006, 1, .003)
    if armoured or padded or kind in ('bruto', 'predone', 'arciere'):           # bracciali
        fore = group(b, 'lowerarm') > .7
        shell(who, co, fore, hide() if not armoured else mailed(), .012, 3, .004)
    faces = [x for x, _ in U.base()['g']['body']]
    solid = (co[:max(max(x) for x in faces) + 1], faces)
    if armoured:                                                               # usbergo e sopravveste
        m = garment(who, .66, .97, .012, 1.2)
        c = p.skin(m['co'], m['W'])
        # il busto è coperto dalla sopravveste: restano le maniche
        used, fm, _ = U.part([(x, x) for x in m['faces']], m['arm'] > .02)
        place(mesh('usbergo', c[used], fm), mailed(), ('SOLIDIFY', {'thickness': .004}), ('SUBSURF', {'render_levels': 1, 'levels': 0}), ('DISPLACE', {'texture': rs.creases(), 'strength': .02, 'mid_level': .5}))
        torso = group(b, 'spine', 'clavicle', 'shoulder', 'upperarm', 'breast') > .5
        shell(who, co, torso[:len(co)] if len(torso) != len(co) else torso, mailed(), .007, 2, .003)     # maglia anche sotto le aperture
        cut = garment(who, .3 if robed and not mounted else .46, 0, .036, 1.5)
        top = drape(cut, p, belt=.16, collider=solid, gap=.022)
    else:
        long = {'donna': .1, 'uomo': .62, 'operaio': .62, 'bruto': .66, 'medico': .3}.get(kind, .26 if own == 'giannizzero' else .56)
        cut = garment(who, long, .62 if kind in ('bruto', 'operaio') else .98, .024 if padded else .022, 1.7 if skirted else 1.3 if padded else 1.36, quilt=.009 if padded else 0)
        top = drape(cut, p, belt=.13, collider=solid, stiff=2 if padded else .35)
    done = ('SOLIDIFY', {'thickness': .005}), ('SUBSURF', {'render_levels': 1, 'levels': 0})
    if civil: place(mesh('tunica', top, cut['faces']), cloth(own, dye), *done)
    else:                                                                      # sopravveste del signore, maniche grezze, orlo chiaro: uguali per tutti
        out, rest = U.normals(top, cut['faces']), cut['co'][:, 2]; foot = rest[cut['arm'] < .5].min()
        sleeve = [max(cut['arm'][i] for i in x) > .5 for x in cut['faces']]; body_ = [min(cut['arm'][i] for i in x) < .5 for x in cut['faces']]
        hem = [b_ and np.mean([rest[i] for i in x]) < foot + .042 for x, b_ in zip(cut['faces'], body_)]
        plain = own in HIRED or own == 'medico'; main = raw() if own == 'medico' else wool() if plain else livery(own)
        for name, keep, m, up in (('maniche', sleeve, wool() if own in HIRED else raw(), 0), ('tunica', [b_ and not h for b_, h in zip(body_, hem)], main, 0 if plain else .006), ('orlo', hem, edging() if not plain else main, 0 if plain else .006)):
            used, fs = some(cut['faces'], keep)
            if fs: place(mesh(name, (top + out * up)[used], fs), m, *done)

    # cintura, borsa, fodero
    waist = p.at('spine05') * .5 + p.at('spine04') * .5
    on = band(top[cut['arm'] < .02], waist[2], hide(), .042, .004)
    q = on(0, .012)
    rs.box(q[0], q[1], q[2] - .024, .008, .045, .048, brass(), bevel=.003)
    t = math.radians(118)
    q = on(t, .035)
    with On(at=q - [0, 0, .075], up=(0, 0, 1), front=(math.cos(t), math.sin(t), 0)):
        rs.box(0, 0, -.055, .05, .11, .12, hide(), bevel=.018)
        rs.box(.028, 0, .0, .01, .1, .06, hide(), bevel=.006)
        rs.sphere(.036, 0, .004, .008, brass())
    if FOLK.get(own) == 'ottomani' or own in HIRED or own == 'medico':             # fusciacca a più giri
        sash = livery(own) if own in HIRED or own == 'medico' else cloth('fusciacca', (176, 150, 92))
        for k in range(3): band(top[cut['arm'] < .02], waist[2] + .035 - k * .032, sash, .038, .012 + .004 * (k % 2), .12 * (k - 1))
    if armoured or kind == 'incursore' or own == 'giannizzero':
        q = on(math.radians(100), .03)
        tube([q + [.06, 0, .03], q + [-.16, .03, -.36], q + [-.36, .05, -.74]], [.026, .024, .012], leather('fodero', (44, 28, 20), .45), 8, .5)
    if kind in ('arciere', 'balestriere', 'predone', 'scalatore', 'geniere', 'fromboliere', 'lanciere', 'picchiere', 'medico', 'sabotatore'):
        strap(p, C, top, cut['faces'])
    for x in after:
        x()

    # --- testa ---
    if kind != 'cavaliere' or own != kind:
        attach(who, p, 'eyebrows', 'eyebrow001' if who != 'donna' else 'eyebrow005', TINT[whiskers or (hair[1] if hair else 'br')])
        if whiskers and not civil or kind == 'operaio':
            long, cut_, hairs_ = BEARDS.get(own) or BEARDS.get(kind) or (.012, 'corta', 1500)
            beard(who, p, whiskers, long, hairs_, cut_)
    if hair:
        attach(who, p, 'hair', hair[0], TINT[hair[1]], under=.08 if kind in ('uomo', 'operaio') else 0)
    if kind in ARMOURED[:2] or own in ('huscarlo', 'keshik'):
        coif(who, p, co, mailed())
    if kind == 'picchiere':
        coif(who, p, co, mailed())
    helm = {'lanciere': 'nasale', 'balestriere': 'cappello', 'picchiere': 'cappello', 'spadaccino': 'nasale', 'cavaliere': 'staio', 'geniere': 'cuoio', 'signore': 'corona'}.get(kind)
    if own != kind:
        exotic(who, p, own)
    elif helm:
        helmet(who, p, helm, leather('elmo', (78, 52, 34), .5) if helm == 'cuoio' else None)
    if own == 'arciere':
        coif(who, p, co, livery(own, .8), .014, 1.36)
    if kind == 'scalatore':
        coif(who, p, co, livery(own, .8), .014, 1.38)
    if kind in ('uomo', 'operaio'):
        (x, _, tip), rx, ry = skull(who)
        with On(p, 'head'):
            if kind == 'operaio':
                R = ry + .022
                lathe([(.001, .115), (R * .5, .108), (R * .85, .075), (R, .01), (R * 1.35, -.006), (R * 1.9, -.03)], rs.mat('straw', (150, 126, 80), noise=.4, scale=50), (x, 0, tip - .085), (.95, 1), thick=.006, bumps=lambda a, z: .02 * math.sin(a * 5 + z * 40))
            else:
                R = ry + .016
                lathe([(.001, .1), (R * .55, .1), (R * .95, .06), (R * 1.08, .015), (R * 1.0, -.012)], cloth('berretto', (92, 70, 50)), (x - .01, 0, tip - .085), (1.02, 1), thick=.006, bumps=lambda a, z: .04 * math.sin(a * 3 + 1))
    if kind == 'donna':
        coif(who, p, co, cloth('velo', (176, 160, 130)), .02, 1.36, .062)
        apron(top, cut, cloth('grembiule', (182, 172, 150)))
    if kind == 'medico':
        coif(who, p, co, edging(), .014, 1.4)
    if kind == 'sabotatore':
        coif(who, p, co, cloth('scuro', (52, 46, 42)), .018, 1.36)
    if own in ('incursore', 'arcierecavallo', 'pascia'):
        turban(who, p, *((1.5, (190, 184, 170)) if own == 'pascia' else ()))
    if (kind in ('predone', 'bruto', 'signore') and own != 'pascia') or own == 'nomade':
        fur_collar(p, (.15, .24) if kind == 'bruto' else (.125, .19), -.02, 3600 if kind != 'signore' else 2600)
    if kind == 'bruto':
        for s in 'LR':
            c = p.at(f'upperarm01.{s}')
            with On(at=c + [0, 0, .045], up=unit(c - p.at('spine01') + [0, 0, .12]), front=(1, 0, 0)):
                lathe([(.004, .052), (.03, .05), (.06, .04), (.1, .0), (.115, -.05)], iron(), n=24)
                for a in range(3):
                    tube([(.05 * math.cos(a * 2.1), .05 * math.sin(a * 2.1), .035), (.09 * math.cos(a * 2.1), .09 * math.sin(a * 2.1), .12)], [.014, .001], iron(), 8)
    if kind in ('cavaliere', 'signore'):
        for s in 'LR':
            c = p.at(f'upperarm01.{s}')
            with On(at=c + [0, 0, .03], up=unit(c - p.at('spine01') + [0, 0, .1]), front=(1, 0, 0)):
                lathe([(.004, .05), (.025, .048), (.05, .04), (.082, .008), (.095, -.04)], polished(), n=28)
    if kind in ('signore', 'sabotatore') or own == 'huscarlo':                # il mantello è un segno di rango (o serve a nascondersi)
        cape(who, p, cloth('scuro', (52, 46, 42)) if kind == 'sabotatore' else livery(own, .7), 1.12 if kind == 'signore' else .92, .56 if kind == 'signore' else .48, .22 if walk or mounted else .12 if hit else 0, solid)
    if kind in ('arciere', 'arcierecavallo'):
        quiver(p, C)
    if own == 'berserker':                                # la pelle sulle spalle
        cape(who, p, fur(), .7, .5, .05, solid)

def composite(pull=None):
    """Arco composito corto: corno e tendine, punte rovesciate in avanti. `pull` è dove la mano tiene la corda."""
    m, n = stuff('corno', (84, 52, 30), 'rough_wood', 1.4, .5, .001, .4), hide()
    b = 0 if pull is None else min(.12, -pull[0] * .2)
    side = lambda k: [(0, 0, 0), (.035, 0, .1 * k), (.03 - b * .4, 0, .24 * k), (-.05 - b, 0, .4 * k), (-.075 - b * 1.2, 0, (.49 - b * .5) * k), (-.03 - b, 0, (.57 - b * .5) * k)]
    for k in (-1, 1):
        tube(side(k), [.015, .019, .018, .013, .01, .008], m, 8, .7)
        tube([(.036, 0, .11 * k), (.036, 0, .16 * k)], .021, n, 8, .7)
    tube([(0, 0, -.07), (0, 0, .07)], .019, hide(), 10)
    ends = [side(-1)[-2], side(1)[-2]]
    tube([ends[0], pull or (-.085, 0, 0), ends[1]], .0028, cloth('corda arco', (190, 180, 150)), 5)

def kilij():
    """Sciabola larga in punta."""
    tube([(0, 0, -.08), (0, 0, .05)], [.015, .013], hide(), 10)
    rs.sphere(-.012, 0, -.09, .02, brass()); rs.box(0, 0, .05, .15, .016, .014, brass(), bevel=.003)
    tube([(0, 0, .06), (-.01, 0, .25), (.02, 0, .45), (.09, 0, .62), (.16, 0, .74)], [.02, .02, .021, .028, .002], polished(), 6, .22)

def mace():
    """Mazza a coste, da comandante."""
    tube([(0, 0, -.1), (0, 0, .5)], [.014, .012], brass(), 10)
    for k in range(6):
        a = k * math.tau / 6; d = np.array([math.cos(a), math.sin(a), 0])
        tube([d * .012 + [0, 0, .46], d * .055 + [0, 0, .53], d * .05 + [0, 0, .58], d * .008 + [0, 0, .64]], [.008, .009, .009, .004], polished(), 6, .5)

def roundel(own, r=.31):
    """Scudo tondo: di giunco intrecciato con l'umbone per gli ottomani, di tavole per gli altri."""
    if own in ('sipahi', 'pascia', 'azap', 'deli'):
        with On(at=(-.03, 0, 0), up=(1, 0, 0), front=(0, 0, 1)):
            m, n = livery(own), cloth('fusciacca', (176, 150, 92))
            lathe([(.001, .07), (r * .3, .062), (r * .62, .044), (r * .9, .01), (r, -.012)], m, n=36, thick=.01, bumps=lambda g, z: .012 * math.sin(z * 300))
            for q, h in ((.42, .058), (.74, .034)): tube([(math.cos(g) * r * q, math.sin(g) * r * q, h) for g in np.linspace(0, math.tau, 33)], .011, n, 6, .6)
            lathe([(.001, .11), (.03, .102), (.06, .08), (.085, .06)], brass(), n=20)
            tube([(math.cos(g) * r, math.sin(g) * r, -.01) for g in np.linspace(0, math.tau, 37)], .012, brass(), 6)
    else: buckler(planks(own), r + .05)

ARMS = {'deli': kilij, 'sipahi': kilij, 'pascia': mace, 'huscarlo': lambda: axe(.8, 1.2), 'jarl': lambda: axe(.8, 1.25), 'keshik': scimitar, 'khan': mace}

def exotic(who, p, own):
    """Copricapi dei popoli lontani."""
    (x, _, top), rx, ry = skull(who); top += .03; R = ry + .014; sq = ((rx + .014) / R, 1)
    with On(p, 'head'):
        at = (x, 0, top - .085)
        if own == 'giannizzero':                          # il berretto di feltro bianco, che ricade dietro
            felt = edging()
            lathe([(R * .93, .19), (R * 1.0, .1), (R * 1.03, .02), (R * 1.02, -.02)], felt, at, sq, thick=.008)
            tube([(x + .01, 0, top + .1), (x - .05, 0, top + .16), (x - .13, 0, top + .12), (x - .19, 0, top - .02), (x - .2, 0, top - .2), (x - .19, 0, top - .3)], [.095, .098, .088, .08, .085, .06], felt, 16, .62)
            tube([(x + math.cos(a) * R * 1.05 * sq[0], math.sin(a) * R * 1.05, top - .09) for a in np.linspace(0, math.tau, 33)], .016, stuff('oro', (170, 130, 60), 'rust_coarse_01', 1.2, .4, .0006, .4, 1.0), 8)
            tube([(x + R, 0, top - .1), (x + R + .015, 0, top - .02), (x + R - .005, 0, top + .07)], [.012, .016, .01], brass(), 8)
        elif own == 'azap':                               # berretto rosso con la fascia
            lathe([(.001, .13), (R * .55, .125), (R * .85, .09), (R * 1.03, .01)], livery(own), at, sq, thick=.006, bumps=lambda a, z: .02 * math.sin(a * 5))
            for j in range(2): tube([(x + math.cos(a) * (R + .014) * sq[0], math.sin(a) * (R + .014), top - .092 + j * .026 + .008 * math.sin(a * 2 + j)) for a in np.linspace(0, math.tau, 33)], .018, edging(), 8)
        elif own == 'deli':                               # colbacco di pelo e un ciuffo di penne
            m = stuff('lana bruna', (58, 42, 30), 'rough_linen', 1.4, .95, .004, .9)
            lathe([(.001, .15), (R * .7, .145), (R * 1.05, .1), (R * 1.12, .02), (R * 1.06, -.02)], m, at, sq, thick=.01, bumps=lambda a, z: .035 * math.sin(a * 11 + z * 60))
            feather = cloth('penna', (150, 140, 120))
            for k in range(3): tube([(x + .01, R * .95 + k * .006, top - .1), (x - .01 - k * .015, R * .98 + k * .012, top + .02), (x - .04 - k * .03, R + .02 + k * .016, top + .15), (x - .11 - k * .05, R + .035 + k * .018, top + .26 - k * .03)], [.014, .02, .026, .004], feather, 6, .4)
        elif own in ('sipahi', 'keshik', 'khan'):         # elmo a punta, nasale, guance e frangia di maglia
            m = polished() if own != 'khan' else brass()
            lathe([(.002, .3), (.006, .22), (R * .3, .165), (R * .68, .12), (R * .96, .05), (R * 1.03, -.01), (R * 1.03, -.03)], m, at, sq, n=32, thick=.004, bumps=lambda a, z: .012 * math.sin(a * 12) * (z < .13))
            tube([(x + math.cos(a) * R * 1.05 * sq[0], math.sin(a) * R * 1.05, top - .108) for a in np.linspace(0, math.tau, 33)], .011, brass(), 8)
            tube([(x + R * sq[0] + .002, 0, top - .098), (x + R * sq[0] + .014, 0, top - .165)], [.007, .011], brass(), 6, .5)
            for k in (-1, 1): plateau([(x + .055, k * (R + .004), top - .11), (x + .05, k * (R + .002), top - .2), (x + .02, k * (R - .012), top - .25), (x - .02, k * (R + .002), top - .2), (x - .03, k * (R + .006), top - .11)], m)
            if own == 'sipahi': tube([(x, 0, top + .2), (x - .02, 0, top + .3), (x - .09, 0, top + .34), (x - .15, 0, top + .24)], [.006, .02, .026, .004], livery(own), 8, .5)
            else: tufts([np.array([x - .004, 0, top + .2 - i % 5 * .004]) for i in range(260)], [np.array([-.5 + .4 * math.cos(i * 2.4), .5 * math.sin(i * 2.4), .5]) for i in range(260)], .2, strands('bk' if own == 'keshik' else 'rd'), .002, .9)
        elif own in ('huscarlo', 'jarl'):                 # elmo a calotta con costole, sopracciglia di ottone e paraguance
            m = iron() if own == 'huscarlo' else polished()
            lathe([(.002, .13), (R * .45, .118), (R * .8, .075), (R * 1.01, .0), (R * 1.02, -.025)], m, at, sq, n=32, thick=.005)
            for t in (0, math.pi / 2): tube([(x + math.cos(t) * math.cos(a) * R * 1.02 * sq[0], math.sin(t) * math.cos(a) * R * 1.02, top - .1 + math.sin(a) * .148) for a in np.linspace(0, math.pi, 17)], .01, brass(), 6, .6)
            tube([(x + math.cos(a) * R * 1.05 * sq[0], math.sin(a) * R * 1.05, top - .105) for a in np.linspace(0, math.tau, 33)], .012, brass(), 8)
            for k in (-1, 1): tube([(x + R * sq[0] + .004 - .5 * t * t * .03, k * .068 * t, top - .118 - .014 * (2 * t - 1) ** 2) for t in np.linspace(0, 1, 9)], .008, brass(), 6, .7)      # sopracciglia di ottone
            tube([(x + R * sq[0] + .012, 0, top - .1), (x + R * sq[0] + .03, 0, top - .185)], [.008, .011], brass(), 6, .6)
            for k in (-1, 1): plateau([(x + .06, k * (R + .004), top - .11), (x + .055, k * (R + .002), top - .19), (x + .03, k * (R - .014), top - .24), (x - .01, k * (R + .002), top - .19), (x - .02, k * (R + .006), top - .11)], m)
        elif own == 'berserker':                          # la testa dell'orso sopra la sua
            m = fur()
            lathe([(.001, .13), (R * .6, .118), (R * 1.02, .06), (R * 1.12, .0), (R * 1.1, -.06)], m, (x - .012, 0, top - .07), sq, thick=.012, bumps=lambda a, z: .03 * math.sin(a * 9 + z * 50))
            tube([(x + .05, 0, top + .035), (x + .14, 0, top + .02), (x + .2, 0, top + .0), (x + .215, 0, top - .005)], [.07, .05, .034, .02], m, 12, .8)
            rs.sphere(x + .212, 0, top + .008, .016, rs.dark())
            for k in (-1, 1): rs.sphere(x - .02, k * .085, top + .07, .034, m, .8); rs.sphere(x + .1, k * .04, top + .048, .009, rs.dark())
            for k in range(4): tube([(x + .16 - k * .02, (-1) ** k * .028, top - .02), (x + .165 - k * .02, (-1) ** k * .03, top - .055)], [.007, .001], rs.mat('zanna', (206, 196, 170)), 6)
        elif own == 'nomade':                             # cappello di feltro con l'orlo di pelo
            lathe([(.001, .2), (.02, .185), (R * .55, .12), (R * .95, .04)], livery(own), at, sq, thick=.006)
            tube([(x + math.cos(a) * (R + .01) * sq[0], math.sin(a) * (R + .01), top - .075) for a in np.linspace(0, math.tau, 33)], .032, fur(), 10)

def plateau(outline, m):
    """Piastra sottile da un contorno."""
    o = np.array(outline, float); c = o.mean(0)
    place(mesh('piastra', np.vstack([o, c]), [(i, (i + 1) % len(o), len(o)) for i in range(len(o))]), m, ('SOLIDIFY', {'thickness': .005}))

def dagger():
    """Lama corta, per chi lavora al buio."""
    tube([(0, 0, -.06), (0, 0, .05)], [.013, .012], hide(), 10)
    rs.box(0, 0, .05, .1, .018, .014, iron(), bevel=.003)
    tube([(0, 0, .06), (0, 0, .2), (0, 0, .31)], [.019, .016, .001], polished(), 6, .3)

def held(p, s, up, front, make):
    with On(at=p.grip(s), up=up, front=front):
        make()

def footwear(who, co, z, steel=False):
    """Gambale aderente, scarpa costruita sulla forma del piede, suola e risvolto."""
    b = body(who)
    m = polished() if steel else leather('stivale', (52, 34, 21), .5)
    used, f, _ = U.part(U.base()['g']['body'], (z < .37) & (z > .075))
    q = U.relax(co[used], f, 5, .5)
    n = U.normals(q, f)
    place(mesh('gambale', q + n * .011, f), m, ('SOLIDIFY', {'thickness': .005, 'offset': 1}), ('SUBSURF', {'render_levels': 1, 'levels': 0}))
    if not steel:                                          # risvolto
        used, f, _ = U.part(U.base()['g']['body'], (z < .385) & (z > .325))
        q = U.relax(co[used], f, 8, .5)
        place(mesh('risvolto', q + U.normals(q, f) * .021, f), leather('risvolto', (112, 76, 46), .7), ('SOLIDIFY', {'thickness': .006, 'offset': 1}))
    foot = group(b, 'foot', 'toe') > .5
    n = len(co)
    for side in (1, -1):
        pick = np.flatnonzero(foot[:n] & (b.v[:n, 1] * side > 0))
        rest, now = b.v[pick], co[pick]
        # dalla posa di riposo a quella attuale, come corpo rigido
        c0, c1 = rest.mean(0), now.mean(0)
        u, _, vt = np.linalg.svd((rest - c0).T @ (now - c1))
        R = (u @ np.diag([1, 1, np.sign(np.linalg.det(u @ vt))]) @ vt).T
        to = lambda p: (np.asarray(p) - c0) @ R.T + c1
        flat = rest[:, :2] - rest[:, :2].mean(0)
        ax = np.linalg.eigh(flat.T @ flat)[1][:, 1]
        ax = ax * np.sign(ax[0])
        across = np.array([-ax[1], ax[0]])
        t, w = flat @ ax, flat @ across
        lo, L, wide, mid = t.min() - .012, np.ptp(t) + .034, np.ptp(w) / 2 + .006, (w.max() + w.min()) / 2
        base = rest[:, 2].min() - .012
        at = lambda a, y, h: to([*(rest[:, :2].mean(0) + ax * (lo + L * a) + across * (mid + y)), base + h])
        rows = ((0, .3, .05), (.03, .58, .085), (.12, .74, .115), (.26, .74, .125), (.4, .76, .105), (.54, .9, .078), (.68, 1, .062), (.82, .92, .052), (.93, .64, .044), (1, .2, .032))
        k, pts, faces = 18, [], []
        for a, h, top in rows:
            for i in range(k):
                g = i / k * math.tau
                y, e = math.copysign(abs(math.cos(g)) ** .8, math.cos(g)) * wide * h, math.sin(g)
                pts.append(at(a, y, .014 + (top - .014) * (e if e > 0 else 0)))
        for r in range(len(rows) - 1):
            faces += [(r * k + i, r * k + (i + 1) % k, (r + 1) * k + (i + 1) % k, (r + 1) * k + i) for i in range(k)]
        faces += [tuple(range(k)), tuple(reversed(range((len(rows) - 1) * k, len(rows) * k)))]
        place(mesh('scarpa', np.array(pts), faces), m, ('SUBSURF', {'render_levels': 1, 'levels': 0}))
        rim = [(a, s_ * h * wide * 1.07) for s_ in (1, -1) for a, h, _ in (rows if s_ == 1 else rows[::-1])]
        e = len(rim)
        sole = np.array([at(a, y, 0) for a, y in rim] + [at(a, y, .016) for a, y in rim])
        place(mesh('suola', sole, [tuple(range(e)), tuple(reversed(range(e, 2 * e)))] + [(i, (i + 1) % e, e + (i + 1) % e, e + i) for i in range(e)], smooth=False), leather('suola', (22, 16, 12), .8))

def strap(p, C, top, faces):
    """Bandoliera dalla spalla sinistra al fianco destro, appoggiata sul busto."""
    a, c = p.at('upperarm01.L') * .55 + p.at('spine01', 'tail') * .45 + [0, 0, .05], p.at('spine05') + C @ np.array([0, -.17, .02])
    m = (a + c) / 2
    front, back = C @ np.array([.155, 0, .03]), C @ np.array([-.15, 0, .03])
    ring = [a, lerp(a, m, .5) + front * .82, m + front, lerp(m, c, .5) + front * .85, c, lerp(m, c, .5) + back * .8, m + back, lerp(a, m, .5) + back * .85, a]
    pts = [np.asarray(rs.Vector(ring[i]).lerp(rs.Vector(ring[i + 1]), t)) for i in range(8) for t in (0, .5)] + [ring[-1]]
    # sta sopra la tunica, dovunque la stoffa l'abbia gonfiata
    out = U.normals(top, faces)
    for _ in range(3):
        for k, q in enumerate(pts):
            v = np.argmin(((top - q) ** 2).sum(1)); d = (q - top[v]) @ out[v]
            if d < .014: pts[k] = q + out[v] * (.014 - d)
    tube(pts, .017, hide(), 8, .35)

def quiver(p, C):
    c = p.at('spine02') + C @ np.array([-.2, -.06, .02])
    up = unit(C @ np.array([-.12, -.38, 1]))
    with On(at=c, up=up, front=C @ np.array([-1, 0, 0])):
        tube([(0, 0, -.28), (0, 0, .24), (0, 0, .27)], [.04, .056, .058], hide(), 14)
        for i in range(9):
            a = i * 2.4
            r = .014 * math.sqrt(i)
            q = (math.cos(a) * r, math.sin(a) * r, .1)
            arrow((q[0] * 1.3, q[1] * 1.3, .42 + .02 * (i % 3)), q)

def turban(who, p, big=1.0, colour=None):
    """Una lunga fascia avvolta: i giri salgono verso la fronte e lì s'incrociano; in cima spunta il berretto."""
    (x, _, top), rx, ry = skull(who)
    m = cloth('turbante' + ('' if colour is None else ' chiaro'), colour or (150, 136, 112))
    with On(p, 'head'):
        R = ry + .012
        sq = ((rx + .012) / R, 1)
        def rolls(a, z):
            a = (a + math.pi) % math.tau - math.pi                   # 0 davanti
            t = (z - .016 * abs(a)) / .021 + (.5 if a > 0 else 0)
            return .085 * abs(math.sin(math.pi * t)) ** .55 + .012 * math.sin(a * 13 + z * 90)
        rows = [i / 44 for i in range(45)]
        h, fat = .125 + .02 * big, .2 + .1 * big
        lathe([(R * (1.0 + fat * math.sin(math.pi * min(1, t * .8 + .1)) ** .8 - .62 * max(0, t - .62) ** 1.2 / .32), h * t) for t in rows], m, (x - .004, 0, top - .088), sq, n=120, thick=.006, bumps=rolls)
        # l'orlo gira sotto, così non si vede il vuoto
        tube([(x - .004 + math.cos(a) * R * 1.04 * sq[0], math.sin(a) * R * 1.04, top - .086) for a in np.linspace(0, math.tau, 49)], .013, m, 8)
        lathe([(.001, .05), (R * .4, .046), (R * .7, .03), (R * .86, .0)], livery('incursore'), (x - .004, 0, top - .088 + h * .9), sq)
        tube([(x - ry, .03, top - .08), (x - ry - .05, .04, top - .2), (x - ry - .04, .05, top - .34)], [.02, .024, .012], m, 8, .5)

def apron(top, cut, m):
    keep = (top[:, 0] - top[:, 0].mean() > .04) & (np.abs(top[:, 1]) < .13) & (cut['co'][:, 2] < cut['waist'] + .005) & (cut['co'][:, 2] > .3)
    used, f, _ = U.part([(x, x) for x in cut['faces']], keep)
    q = U.relax(top[used], f, 8, .5)
    place(mesh('grembiule', q + U.normals(q, f) * .02, f), m, ('SOLIDIFY', {'thickness': .004}), ('SUBSURF', {'render_levels': 1, 'levels': 0}))

def burden(p, carry, sw, after):
    """Popolani: braccia libere o cariche."""
    sR, sL = p.at('upperarm01.R'), p.at('upperarm01.L')
    if carry == 'legno':
        c = sR + [-.02, .02, .13]
        p.arm('R', c + [.2, -.02, .02], (-.1, -.8, -.5), curl=.8, palm=(0, 0, 1))
        swing_arm(p, 'L', sw)
        def logs():
            for y, z, r in ((0, 0, .062), (.1, -.015, .05), (.05, .09, .055)):
                q = c + [0, y - .03, z]
                tube([q - [.55, 0, 0], q + [.55, .02, .02]], [r, r * .92], rs.wood(1), 12)
                for x in (-.552, .552):
                    tube([q + [x, .02 if x > 0 else 0, .02 if x > 0 else 0], q + [x * 1.004, .02 if x > 0 else 0, .02 if x > 0 else 0]], r * .88, rs.mat('cut', (176, 136, 88)), 12)
        after.append(logs)
    elif carry == 'sacco':
        c = (sR + p.at('spine01')) / 2 + [-.2, -.02, .03]
        p.arm('R', sR + [.12, .06, .1], (.2, -.8, -.5), curl=.9, palm=(0, 0, 1))
        swing_arm(p, 'L', sw)
        after.append(lambda: lathe([(.001, -.3), (.1, -.29), (.17, -.2), (.185, -.05), (.15, .1), (.07, .2), (.04, .24), (.07, .3)], cloth('sacco', (176, 154, 112)), c, n=28, thick=.006, bumps=lambda a, z: .05 * math.sin(a * 4 + z * 9) + .03 * math.sin(a * 9 - z * 20)))
    elif carry in ('pietra', 'cesto', 'armi'):
        c = (sR + sL) / 2 + [.36, 0, -.34]
        for s, k in (('R', -1), ('L', 1)):
            p.arm(s, c + [-.08, k * .17, -.05], (-.4, k * .8, -.5), curl=.55, palm=(.3, -k * .2, 1))
        def load():
            if carry == 'pietra':
                rs.box(*(c + [.02, 0, -.09]), .26, .34, .22, rs.stone(1), (.1, .05, .2), .04)
            elif carry == 'cesto':
                m = rs.mat('wicker', (136, 98, 54), noise=.6, scale=70, bump=1)
                lathe([(.001, -.09), (.13, -.09), (.17, .0), (.19, .09)], m, c, n=30, thick=.012, bumps=lambda a, z: .02 * math.sin(a * 15) * math.cos(z * 60))
                for i in range(9):
                    a = i * 2.4
                    rs.sphere(*(c + [math.cos(a) * .04 * math.sqrt(i), math.sin(a) * .04 * math.sqrt(i), .08]), .055, rs.mat('bread', (134, 88, 46), noise=.3), .7)
            else:
                for i in range(5):
                    with On(at=c + [.02 * i - .04, -.45, .02 * (i % 2)], up=(.05 * (i - 2), 1, 0), front=(1, 0, 0)):
                        spear(.2, .75, .2)
        after.append(load)
    elif carry in PUSH:        # le mani sulla macchina, o sulla fune davanti al petto
        for s, k, h in (('R', -1, sR), ('L', 1, sL)):
            if carry == 'spinge': p.arm(s, h + [.42, k * -.03, -.3], (-.3, k * .7, -.7), curl=.25, palm=(1, 0, -.1))
            else: p.arm(s, h + [.2 - k * .06, k * -.12, -.26], (-.5, k * .8, -.5), curl=.95, palm=(0, -k, 0))
    elif carry and carry[0] == 'gira':          # al verricello: le mani girano con le stanghe, una su e una giù
        for s, k, h, a in (('R', -1, sR, 0), ('L', 1, sL, math.pi)):
            p.arm(s, h + [.38 + .17 * math.cos(carry[1] + a), k * -.02, -.12 - .17 * math.sin(carry[1] + a)], (-.4, k * .8, -.5), curl=.95, palm=(0, 0, -1))
    elif carry and carry[0] == 'posa':          # il dardo dalla rastrelliera, alla sua destra, alla canna
        v = carry[1]
        for s, k, h in (('R', -1, sR), ('L', 1, sL)):
            p.arm(s, h + [.4 + .08 * v, -.12 * (1 - v) + (-.11 if k > 0 else .13), .12 - .1 * v], (-.3, k * .7, -.7), curl=.9, palm=(0, 0, -1))
    else:
        swing_arm(p, 'R', -sw)
        swing_arm(p, 'L', sw)
