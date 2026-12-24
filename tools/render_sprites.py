"""Modella in 3D e pre-renderizza tutti gli sprite (Blender come modulo Python).

    pip install bpy pillow        # Python 3.13
    python tools/render_sprites.py [--only nome,nome]

Scrive public/sprites*.webp, public/terra-*.webp e src/atlas.json. Materiali, cielo, alberi e
rocce sono scansioni CC0 di Poly Haven (vedi assets.py); il resto è modellato qui.
    --shard i/n   rende solo una parte, per lavorare in parallelo (SPRITE_DIR in comune)
    --pack        impacchetta soltanto
"""
import json, math, os, random, sys, tempfile
import bpy
from mathutils import Vector, Matrix
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
K = 1.0                           # una casella è larga 128*K px (2× a schermo)
PPU = 128 * K / math.sqrt(2)      # pixel per unità
ELEV = math.radians(30)
VIEW = Vector((math.cos(ELEV) / math.sqrt(2), -math.cos(ELEV) / math.sqrt(2), math.sin(ELEV)))
RIGHT = Vector((1, 1, 0)).normalized()
UP = VIEW.cross(RIGHT).normalized()
SAMPLES = 20
HERO = 1.5                        # più pixel per casella, contro la sfocatura da vicino

# ---------------------------------------------------------------- materiali
MATS = {}

# materiale -> (scansione, ripetizioni per unità, contrasto, rilievo)
PHOTO = {
    'stone': ('rock_08', 1.1, .85, 1.0), 'keep': ('worn_rock_natural_01', 1.0, .9, 1.0), 'rock': ('rock_boulder_dry', .8, .8, 1.0),
    'gravel': ('gravel_ground_01', 1.0, .9, 1.0), 'dirt': ('brown_mud_02', .9, .8, 1.0),
    'wood': ('rough_wood', 1.0, .8, .9), 'cut': ('rough_wood', 1.6, .4, .4), 'bark': ('bark_brown_02', 1.6, .8, 1.0),
    'plaster': ('white_rough_plaster', .7, .55, .6), 'thatch': ('reed_roof_03', 1.3, .9, 1.0),
    'tile': ('worn_rock_natural_01', 1.4, .9, .8), 'cloth': ('rough_linen', 2.6, .8, .7), 'hides': ('brown_leather', 1.2, .9, .8),
    'leather': ('brown_leather', 2.2, .8, .7), 'boot': ('brown_leather', 2.2, .8, .7), 'shield': ('rough_wood', 1.6, .5, .5),
    'steel': ('rust_coarse_01', 1.5, .7, .25), 'plate': ('rust_coarse_01', 1.5, .7, .25), 'iron': ('rust_coarse_01', 1.5, .9, .4),
}
WORN = ('stone', 'keep', 'wood', 'tile', 'plaster', 'dirt', 'thatch', 'cloth', 'boot', 'hose')
IMAGES = {}

def picture(path, colour=True):
    if path not in IMAGES:
        im = bpy.data.images.load(path)
        if not colour:
            im.colorspace_settings.name = 'Non-Color'
        im['mean'] = Image.open(path).convert('L').resize((1, 1), Image.BOX).getpixel((0, 0)) / 255
        IMAGES[path] = im
    return IMAGES[path]

def mat(name, color, rough=0.85, noise=0.25, scale=14.0, bump=0.3, metal=0.0, stretch=(1, 1, 1), emit=None, turn=None):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    new, join = nt.nodes.new, nt.links.new
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Metallic'].default_value = metal
    # coordinate dell'oggetto: la trama lo segue quando si muove; il colore dell'oggetto la sposta da un concio all'altro
    where, info, shift = new('ShaderNodeTexCoord'), new('ShaderNodeObjectInfo'), new('ShaderNodeVectorMath')
    join(where.outputs['Object'], shift.inputs[0])
    join(info.outputs['Color'], shift.inputs[1])
    mapping = new('ShaderNodeMapping')
    if turn:
        mapping.inputs['Rotation'].default_value = turn
    join(shift.outputs['Vector'], mapping.inputs['Vector'])
    photo = next((v for k, v in PHOTO.items() if name.startswith(k)), None)
    lin = [srgb(c) for c in color]
    if photo:
        source, repeat, contrast, relief = photo
        mapping.inputs['Scale'].default_value = (repeat,) * 3
        diffuse, height = assets.texture(source)
        def image(path, colour):
            n = new('ShaderNodeTexImage')
            n.image = picture(path, colour)
            n.projection, n.projection_blend = 'BOX', .25
            join(mapping.outputs['Vector'], n.inputs['Vector'])
            return n.outputs['Color']
        shot = image(diffuse, True)
        # la scansione dà le variazioni, `color` la tinta media
        grey = new('ShaderNodeRGBToBW')
        join(shot, grey.inputs['Color'])
        ratio = new('ShaderNodeMath')
        ratio.operation = 'MULTIPLY_ADD'
        join(grey.outputs['Val'], ratio.inputs[0])
        ratio.inputs[1].default_value = contrast / srgb(picture(diffuse)['mean'] * 255)
        ratio.inputs[2].default_value = 1 - contrast
        tint = new('ShaderNodeVectorMath')
        tint.operation = 'SCALE'
        tint.inputs[0].default_value = lin
        join(ratio.outputs['Value'], tint.inputs['Scale'])
        colour, fac, strength = tint.outputs['Vector'], image(height or diffuse, False), relief
    else:
        mapping.inputs['Scale'].default_value = stretch
        tex = new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = 8
        tex.inputs['Roughness'].default_value = 0.65
        join(mapping.outputs['Vector'], tex.inputs['Vector'])
        ramp = new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.3
        ramp.color_ramp.elements[0].color = (*[c * (1 - noise) for c in lin], 1)
        ramp.color_ramp.elements[1].position = 0.7
        ramp.color_ramp.elements[1].color = (*[min(1, c * (1 + noise)) for c in lin], 1)
        join(tex.outputs['Fac'], ramp.inputs['Fac'])
        colour, fac, strength = ramp.outputs['Color'], tex.outputs['Fac'], bump
    if name.startswith(WORN):
        colour = weather(nt, new('ShaderNodeNewGeometry'), colour, name.startswith(('cloth', 'boot', 'hose')))
    join(colour, bsdf.inputs['Base Color'])
    if metal:                                  # graffi e ossido: non riflette tutto allo stesso modo
        spread = new('ShaderNodeMapRange')
        join(fac, spread.inputs['Value'])
        spread.inputs['To Min'].default_value, spread.inputs['To Max'].default_value = rough - .12, min(1, rough + .3)
        join(spread.outputs['Result'], bsdf.inputs['Roughness'])
    else:
        bsdf.inputs['Roughness'].default_value = rough
    b = new('ShaderNodeBump')
    b.inputs['Strength'].default_value = strength
    b.inputs['Distance'].default_value = 0.03
    join(fac, b.inputs['Height'])
    if name.startswith('cloth'):               # pieghe verticali della stoffa
        folds, fold = new('ShaderNodeTexNoise'), new('ShaderNodeBump')
        squash = new('ShaderNodeMapping')
        squash.inputs['Scale'].default_value = (26, 26, 5)
        join(where.outputs['Object'], squash.inputs['Vector'])
        join(squash.outputs['Vector'], folds.inputs['Vector'])
        fold.inputs['Strength'].default_value, fold.inputs['Distance'].default_value = .8, .03
        join(folds.outputs['Fac'], fold.inputs['Height'])
        join(fold.outputs['Normal'], b.inputs['Normal'])
    join(b.outputs['Normal'], bsdf.inputs['Normal'])
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*[srgb(c) for c in emit], 1)
        bsdf.inputs['Emission Strength'].default_value = 1.2 if name == 'brace' else .45
    MATS[name] = m
    return m

def weather(nt, geo, colour, worn=False):
    """Sporco a chiazze, più scuro e umido vicino a terra."""
    def remap(source, lo, hi, a, b):
        r = nt.nodes.new('ShaderNodeMapRange')
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = lo, hi
        r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = a, b
        nt.links.new(source, r.inputs['Value'])
        return r.outputs['Result']
    def times(a, factor):
        m = nt.nodes.new('ShaderNodeVectorMath')
        m.operation = 'SCALE'
        nt.links.new(a, m.inputs[0])
        nt.links.new(factor, m.inputs['Scale'])
        return m.outputs['Vector']
    grime = nt.nodes.new('ShaderNodeTexNoise')
    grime.inputs['Scale'].default_value = 12 if worn else 2.6
    grime.inputs['Detail'].default_value = 6
    nt.links.new(geo.outputs['Position'], grime.inputs['Vector'])
    split = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], split.inputs['Vector'])
    colour = times(colour, remap(grime.outputs['Fac'], .35, .68, .62, 1.12))
    return times(colour, remap(split.outputs['Z'], 0.0, .2 if worn else .34, .55, 1.0))

def water():
    """Acqua scura e ferma, che riflette il cielo."""
    if 'water' not in MATS:
        m = MATS['water'] = bpy.data.materials.new('water')
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes['Principled BSDF']
        bsdf.inputs['Base Color'].default_value = (.012, .024, .022, 1)
        bsdf.inputs['Roughness'].default_value = .09
        where, tex, b = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeBump')
        tex.image = ripples()
        scale = nt.nodes.new('ShaderNodeMapping')
        scale.inputs['Scale'].default_value = (1 / 4,) * 3
        nt.links.new(where.outputs['Position'], scale.inputs['Vector'])
        nt.links.new(scale.outputs['Vector'], tex.inputs['Vector'])
        nt.links.new(tex.outputs['Color'], b.inputs['Height'])
        b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = .5, .05
        nt.links.new(b.outputs['Normal'], bsdf.inputs['Normal'])
    return MATS['water']

def ripples(n=512):
    """Onde che si ripetono senza giunture: somma di sinusoidi con periodo intero."""
    import numpy as np
    rng = np.random.default_rng(4)
    y, x = np.mgrid[0:n, 0:n] / n * math.tau
    h = np.zeros((n, n))
    for _ in range(70):
        kx, ky = rng.integers(-22, 23, 2)
        k = math.hypot(kx, ky)
        if k > 2:
            h += np.sin(kx * x + ky * y + rng.uniform(0, math.tau)) / k ** 1.1
    h = (h - h.min()) / (h.max() - h.min())
    im = bpy.data.images.new('ripples', n, n, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.stack([h, h, h, np.ones_like(h)], -1).astype('f').ravel())
    return im

def srgb(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def stone(i=None):
    i = random.randrange(5) if i is None else i
    cols = [(140, 132, 118), (120, 114, 103), (156, 147, 131), (108, 104, 96), (132, 122, 105)]
    return mat(f'stone{i}', cols[i], rough=.92)

def keepstone():
    i = random.randrange(4)
    cols = [(166, 150, 122), (150, 135, 109), (178, 162, 133), (138, 124, 100)]
    return mat(f'keep{i}', cols[i], rough=.92)

WOODS = [(100, 80, 60), (80, 63, 47), (116, 95, 72)]
def wood(i=None):
    i = random.randrange(3) if i is None else i
    cols = WOODS
    return mat(f'wood{i}', cols[i], rough=.82)

def along(m, axis):
    """Lo stesso legno con la venatura lungo x o y (di suo è lungo z)."""
    if not m.name.startswith('wood') or axis == 'z' or m.name.endswith(('x', 'y')):
        return m
    i = int(m.name[4])
    cols = WOODS
    return mat(m.name[:5] + axis, cols[i], rough=.82, turn=(0, math.pi / 2, 0) if axis == 'x' else (math.pi / 2, 0, 0))

def tile(base):
    i = random.randrange(5)
    k = [0.72, 1.0, 1.15, 0.88, 0.8][i]
    kind = 'thatch' if base == THATCH else 'tile'
    return mat(f'{kind}{base}{i}', tuple(min(255, c * k) for c in base), rough=0.9)

TERRACOTTA, SLATE, THATCH = (118, 78, 58), (82, 82, 88), (138, 118, 82)
def plaster(): return mat('plaster', (188, 176, 150), rough=.95)
def dark(): return mat('dark', (22, 18, 14), rough=1, noise=0.1)
def iron(): return mat('iron', (92, 90, 88), rough=0.5, metal=0.85)
def steel(): return mat('steel', (118, 119, 121), rough=0.42, metal=1.0)
def skin(i=0): return mat(f'skin{i}', [(160, 112, 84), (138, 92, 66), (172, 124, 96)][i], rough=0.6, noise=0.14, scale=45, bump=0.15)
def dirt(): return mat('dirt', (96, 78, 58), rough=1)
def cloth(name, c):
    """Tinte vegetali: spente e un po' scure."""
    grey = sum(c) / 3
    return mat('cloth' + name, tuple((grey + (v - grey) * .5) * .86 for v in c), rough=0.95)

# ---------------------------------------------------------------- forme
MESHES = {}
OBJS = []
LOOSE = []                         # mesh usate da un solo sprite
LIVE = False                       # sta rendendo un personaggio
STATIC = True

def link(mesh, m, loc, rot=(0, 0, 0), scale=(1, 1, 1)):
    """Le misure finiscono nella mesh, non nell'oggetto: così la trama non si stira."""
    if tuple(scale) != (1, 1, 1):
        key = (mesh.name, *(round(v, 4) for v in scale))
        if key not in MESHES:
            sized = mesh.copy()
            sized.transform(Matrix.Diagonal((*scale, 1)))
            MESHES[key] = sized
        mesh = MESHES[key]
    o = bpy.data.objects.new('o', mesh)
    bpy.context.collection.objects.link(o)
    o.location, o.rotation_euler = loc, rot
    if not mesh.materials:
        mesh.materials.append(m)
    o.material_slots[0].link = 'OBJECT'
    o.material_slots[0].material = m
    if STATIC:                                 # da fermo ogni pezzo mostra un punto diverso della scansione
        o.color = (random.random() * 5, random.random() * 5, random.random() * 5, 1)
    else:
        o.color = (0, 0, 0, 1)
    OBJS.append(o)
    return o

def mesh_from(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    return me

CUBE_V = [(x, y, z) for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)]
CUBE_F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]

def box(x, y, z, sx, sy, sz, m, rot=(0, 0, 0), bevel=0.012):
    """Parallelepipedo smussato, centrato in (x, y), con la base a z."""
    key = ('box', round(sx, 3), round(sy, 3), round(sz, 3), bevel)
    if key not in MESHES:
        me = mesh_from('box', [(a * sx, b * sy, c * sz) for a, b, c in CUBE_V], CUBE_F)
        if bevel:
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, sx / 3, sy / 3, sz / 3),
                            segments=2, affect='EDGES', profile=0.5)
            bm.to_mesh(me)
            bm.free()
        MESHES[key] = me
    longest = max((sx, 'x'), (sy, 'y'), (sz, 'z'))[1]
    return link(MESHES[key], along(m, longest), (x, y, z + sz / 2), rot)

def prim(kind, m, loc, scale=(1, 1, 1), rot=(0, 0, 0), smooth=True, **kw):
    key = (kind, tuple(sorted(kw.items())), smooth)
    if key not in MESHES:
        getattr(bpy.ops.mesh, f'primitive_{kind}_add')(**kw)
        o = bpy.context.object
        me = o.data
        bpy.data.objects.remove(o)
        if smooth:
            for p in me.polygons:
                p.use_smooth = True
        MESHES[key] = me
    return link(MESHES[key], m, loc, rot, scale)

def sphere(x, y, z, r, m, sz=1.0):
    return prim('uv_sphere', m, (x, y, z), (r, r, r * sz), segments=16, ring_count=10, radius=1)

def rod(a, b, r, m, r2=None, verts=10):
    a, b = Vector(a), Vector(b)
    d = b - a
    q = d.to_track_quat('Z', 'Y').to_euler()
    ratio = 1.0 if r2 is None else r2 / r
    return prim('cone', m, tuple((a + b) / 2), (r, r, d.length), tuple(q), smooth=False,
                vertices=verts, radius1=1, radius2=ratio, depth=1)

def poly3(pts, m, thick=0.0):
    me = mesh_from('poly', pts, [tuple(range(len(pts)))])
    return link(me, m, (0, 0, 0))

# ---------------------------------------------------------------- elementi
def pad(x, y, half, m, soft=.13):
    """Piazzola di terra col bordo sfrangiato, che sfuma nel prato."""
    nt = m.node_tree
    if 'fade' not in nt.nodes:
        new, join = nt.nodes.new, nt.links.new
        fade, where, size, xyz, top = new('ShaderNodeMapRange'), new('ShaderNodeTexCoord'), new('ShaderNodeVectorMath'), new('ShaderNodeSeparateXYZ'), new('ShaderNodeMath')
        rag, add = new('ShaderNodeTexNoise'), new('ShaderNodeMath')
        fade.name = 'fade'
        size.operation, top.operation = 'ABSOLUTE', 'MAXIMUM'
        rag.inputs['Scale'].default_value, rag.inputs['Detail'].default_value = 4, 7
        join(where.outputs['Object'], size.inputs[0])
        join(where.outputs['Object'], rag.inputs['Vector'])
        join(size.outputs['Vector'], xyz.inputs['Vector'])
        join(xyz.outputs['X'], top.inputs[0])
        join(xyz.outputs['Y'], top.inputs[1])
        join(top.outputs['Value'], add.inputs[0])
        join(rag.outputs['Fac'], add.inputs[1])
        join(add.outputs['Value'], fade.inputs['Value'])
        fade.inputs['From Min'].default_value, fade.inputs['From Max'].default_value = half + .5 - soft * 1.6, half + .5 + soft * .6
        fade.inputs['To Min'].default_value, fade.inputs['To Max'].default_value = .95, 0
        join(fade.outputs['Result'], nt.nodes['Principled BSDF'].inputs['Alpha'])
    r = half + soft
    return link(mesh_from('pad', [(-r, -r, 0), (r, -r, 0), (r, r, 0), (-r, r, 0)], [(0, 1, 2, 3)]), m, (x, y, .004))

def wall(x0, y0, x1, y1, z0, z1, thick, stonef=None, course=0.11, length=0.22):
    """Muro di conci veri, con giunti sfalsati."""
    stonef = stonef or stone
    d = Vector((x1 - x0, y1 - y0, 0))
    total = d.length
    ang = math.atan2(d.y, d.x)
    u = d.normalized()
    n = max(1, round((z1 - z0) / course))
    h = (z1 - z0) / n
    for k in range(n):
        s = -random.uniform(0, length) if k % 2 else 0.0
        while s < total - 1e-3:
            w = length * random.uniform(0.75, 1.3)
            a, b = max(0.0, s), min(total, s + w)
            if total - b < length * 0.35:
                b = total
            if b - a > 0.02:
                c = Vector((x0, y0, 0)) + u * ((a + b) / 2)
                box(c.x, c.y, z0 + k * h, b - a - 0.006, thick + random.uniform(-0.008, 0.008), h - 0.006,
                    stonef(), (0, 0, ang), 0.012)
            s = b if b == total else s + w

def shell(x0, y0, x1, y1, z0, z1, stonef=None, t=0.08, course=0.11, length=0.22):
    wall(x0, y0 + t / 2, x1, y0 + t / 2, z0, z1, t, stonef, course, length)
    wall(x0, y1 - t / 2, x1, y1 - t / 2, z0, z1, t, stonef, course, length)
    wall(x0 + t / 2, y0 + t, x0 + t / 2, y1 - t, z0, z1, t, stonef, course, length)
    wall(x1 - t / 2, y0 + t, x1 - t / 2, y1 - t, z0, z1, t, stonef, course, length)
    box((x0 + x1) / 2, (y0 + y1) / 2, z0, x1 - x0 - 2 * t, y1 - y0 - 2 * t, z1 - z0 - 0.02, dark(), bevel=0)

def crenels(x0, y0, x1, y1, z, stonef=None, n=4, t=0.11, h=0.13):
    stonef = stonef or stone
    spots = set()          # gli angoli non vanno ripetuti: due cubi coincidenti escono neri
    for i in range(n):
        f = i / (n - 1)
        for x, y in ((x0 + t / 2 + (x1 - x0 - t) * f, y0 + t / 2), (x0 + t / 2 + (x1 - x0 - t) * f, y1 - t / 2),
                     (x0 + t / 2, y0 + t / 2 + (y1 - y0 - t) * f), (x1 - t / 2, y0 + t / 2 + (y1 - y0 - t) * f)):
            spots.add((round(x, 4), round(y, 4)))
    for x, y in sorted(spots):
        box(x, y, z, t, t, h, stonef(), bevel=0.02)

def hiproof(x0, y0, x1, y1, z, h, base, rows=11):
    """Tetto a padiglione coperto di tegole (o paglia) una per una."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    apex = Vector((cx, cy, z + h))
    corners = [Vector((x0, y0, z)), Vector((x1, y0, z)), Vector((x1, y1, z)), Vector((x0, y1, z))]
    for i in range(4):
        a, b = corners[i], corners[(i + 1) % 4]
        poly3([tuple(a), tuple(b), tuple(apex)], tile(base))
        edge = (b - a).normalized()
        slope = (apex - (a + b) / 2)
        sl = slope.length
        sv = slope.normalized()
        normal = edge.cross(sv).normalized()
        if normal.z < 0:
            normal = -normal
        basis = Matrix((edge, sv, edge.cross(sv))).transposed()
        rot = basis.to_euler()
        for r in range(rows):
            f = r / rows
            p, q = a.lerp(apex, f), b.lerp(apex, f)
            width = (q - p).length
            cnt = max(1, int(width / 0.11))
            for j in range(cnt):
                c = p.lerp(q, (j + 0.5) / cnt) + sv * (sl / rows * 0.5) + normal * 0.016
                o = box(c.x, c.y, c.z, width / cnt - 0.008, sl / rows * 1.15, 0.022, tile(base), bevel=0.006)
                o.location = c
                o.rotation_euler = rot
                o.rotation_euler.rotate_axis('X', random.uniform(-.05, .05))
                o.rotation_euler.rotate_axis('Z', random.uniform(-.05, .05))
        rod(tuple(a), tuple(apex), 0.028, tile(base))
    sphere(cx, cy, z + h + 0.01, 0.05, iron())

def window(face, x, y, z, w=0.14, h=0.2, lit=False):
    m = mat('lit', (240, 190, 100), emit=(255, 190, 90)) if lit else dark()
    if face == 'y':            # facciata verso il basso a sinistra
        box(x, y, z, w, 0.02, h, m, bevel=0)
        box(x, y - 0.012, z - 0.03, w + 0.06, 0.05, 0.03, wood(1))
        box(x, y - 0.012, z + h, w + 0.06, 0.05, 0.035, wood(1))
        box(x, y - 0.012, z, 0.018, 0.02, h, wood(1))
    else:                      # facciata verso il basso a destra
        box(x, y, z, 0.02, w, h, m, bevel=0)
        box(x + 0.012, y, z - 0.03, 0.05, w + 0.06, 0.03, wood(1))
        box(x + 0.012, y, z + h, 0.05, w + 0.06, 0.035, wood(1))
        box(x + 0.012, y, z, 0.02, 0.018, h, wood(1))

def door(x, y, z, w=0.26, h=0.38):
    n = 5
    for i in range(n):
        box(x - w / 2 + (i + 0.5) * w / n, y, z, w / n - 0.004, 0.035, h, wood(i % 3))
    for k in (0.08, h - 0.09):
        box(x, y - 0.022, z + k, w, 0.012, 0.03, iron())

def tuft(x, y, h=0.12, col=None):
    plant('grass_medium_01', random.randrange(8), x, y, h * 5, random.random() * 6)

def rubble(x, y, r=0.05):
    o = prim('ico_sphere', stone(), (x, y, r * 0.5), (r, r * random.uniform(.7, 1.3), r * .7),
             (random.random(), random.random(), random.random() * 6), smooth=False, subdivisions=1, radius=1)
    return o

def barrel(x, y, z=0.0):
    rod((x, y, z), (x, y, z + .2), 0.085, wood(2), 0.085, 14)
    for k in (0.04, 0.155):
        rod((x, y, z + k), (x, y, z + k + .018), 0.089, iron(), 0.089, 14)

# ---------------------------------------------------------------- edifici
def m_taverna():
    cx, cy = .5, -.5
    shell(cx - .7, cy - .7, cx + .7, cy + .7, 0, .1, t=.08)
    box(cx, cy, .08, 1.34, 1.34, .52, plaster())
    for s in (-.67, 0, .67):
        box(cx + s, cy - .678, .08, .06, .04, .52, wood(0))
        box(cx + .678, cy + s, .08, .04, .06, .52, wood(0))
    door(cx - .22, cy - .71, .02, .3, .4)
    window('y', cx + .36, cy - .69, .36, lit=True)
    window('x', cx + .69, cy - .3, .34, lit=True)
    window('x', cx + .69, cy + .3, .34, lit=True)
    hiproof(cx - .84, cy - .84, cx + .84, cy + .84, .6, .6, THATCH)
    rod((cx + .2, cy - .72, .58), (cx + .2, cy - .98, .58), .018, iron())
    box(cx + .2, cy - .94, .36, .03, .2, .18, wood(2))
    for i, (bx, by) in enumerate(((.82, -.72), (.86, -.48), (.62, -.86))):
        barrel(cx + bx, cy + by)

def m_cappella():
    cx, cy = .5, -.5
    shell(cx - .5, cy - .68, cx + .5, cy + .68, 0, .78, t=.1)
    hiproof(cx - .6, cy - .8, cx + .6, cy + .8, .78, .62, SLATE)
    door(cx, cy - .7, .02, .3, .48)
    for s in (-.35, .1, .5):
        window('x', cx + .51, cy + s, .28, .12, .3, lit=True)
    shell(cx - .2, cy - .72, cx + .2, cy - .36, .78, 1.5, t=.08, course=.09, length=.13)
    hiproof(cx - .27, cy - .79, cx + .27, cy - .29, 1.5, .34, SLATE, rows=6)
    box(cx, cy - .54, 1.82, .03, .03, .26, iron())
    box(cx, cy - .54, 1.97, .14, .03, .03, iron())

def bottega(base):
    """Tettoia aperta sul davanti: la base delle officine dei mestieri."""
    cx, cy = .5, -.5
    pad(cx, cy, .92, mat('dirtpad', (96, 78, 58), rough=1))
    shell(cx - .66, cy + .1, cx + .46, cy + .66, 0, .6, t=.09)
    for x in (-.66, .46):
        box(cx + x, cy - .42, 0, .08, .08, .6, wood(0))
    box(cx - .1, cy - .42, .56, 1.22, .07, .07, wood(1))
    hiproof(cx - .82, cy - .56, cx + .62, cy + .8, .6, .46, base, rows=8)
    return cx, cy

def m_arcaio():
    cx, cy = bottega(THATCH)
    for i in range(3):
        x = cx + .56 + i * .1
        last = (x, cy - .72, .06)
        for j in range(1, 9):
            t = j / 8
            p = (x + .09 * math.sin(t * math.pi), cy - .72, .06 + t * .5)
            rod(last, p, .016, wood(2)); last = p
        rod((x, cy - .72, .06), (x, cy - .72, .56), .004, iron())
    box(cx - .2, cy - .2, 0, .5, .22, .2, wood(1))
    for i in range(5):
        rod((cx - .42 + i * .05, cy - .2, .22), (cx - .05 + i * .05, cy - .24, .23), .007, wood(2))

def m_lanciaio():
    cx, cy = bottega(TERRACOTTA)
    box(cx + .7, cy - .6, .3, .34, .05, .05, wood(1))
    for i in range(5):
        x = cx + .55 + i * .08
        rod((x, cy - .72, .02), (x, cy - .6, .78), .013, wood(2))
        rod((x, cy - .6, .78), (x, cy - .58, .9), .026, steel(), .001)
    for i in range(4):
        rod((cx - .6, cy - .3 - i * .07, .04), (cx + .1, cy - .3 - i * .07, .04), .022, wood(i % 3))

def m_fabbro():
    cx, cy = bottega(SLATE)
    shell(cx - .6, cy + .2, cx - .3, cy + .5, .6, 1.3, t=.08, course=.08, length=.12)
    box(cx - .2, cy + .06, 0, .34, .1, .26, stone(3))
    box(cx - .2, cy + .01, .08, .2, .04, .12, mat('brace', (255, 120, 30), emit=(255, 110, 20)))
    rod((cx + .2, cy - .2, 0), (cx + .2, cy - .2, .2), .09, wood(0))
    box(cx + .2, cy - .2, .2, .24, .11, .07, iron())
    box(cx + .34, cy - .2, .22, .08, .06, .04, iron())
    barrel(cx + .72, cy - .66)

def m_miniera():
    cx, cy = .5, -.5
    pad(cx, cy, .92, mat('dirtpad', (96, 78, 58), rough=1))
    for i in range(46):
        a, r = random.random() * math.tau, random.random() * .55
        rubble(cx - .15 + math.cos(a) * r, cy + .3 + math.sin(a) * r * .7, random.uniform(.12, .26) * (1.2 - r))
    box(cx - .15, cy - .1, 0, .36, .1, .44, dark())
    for x in (-.36, .06):
        box(cx + x, cy - .16, 0, .08, .08, .48, wood(0))
    box(cx - .15, cy - .16, .46, .54, .1, .08, wood(1))
    for x in (-.24, -.06):
        rod((cx + x, cy - .2, .02), (cx + x, cy - .82, .02), .01, iron())
    box(cx - .15, cy - .6, .07, .3, .26, .16, wood(2))
    for i in range(7):
        sphere(cx - .15 + random.uniform(-.1, .1), cy - .6 + random.uniform(-.08, .08), .25, .045, iron())

def m_fattoria():
    cx, cy = .5, -.5
    pad(cx, cy, .92, mat('dirtpad', (96, 78, 58), rough=1))
    gold = [mat(f'wheat{i}', c, noise=.3, scale=30) for i, c in enumerate(((214, 176, 72), (196, 156, 56), (228, 196, 98)))]
    for i in range(11):
        for j in range(9):
            x, y = cx - .78 + i * .155, cy - .8 + j * .12
            for _ in range(5):
                dx, dy = random.uniform(-.05, .05), random.uniform(-.04, .04)
                rod((x, y, 0), (x + dx, y + dy, random.uniform(.16, .24)), .006, random.choice(gold), .016, 4)
    shell(cx - .7, cy + .42, cx - .1, cy + .82, 0, .34, t=.07)
    hiproof(cx - .8, cy + .34, cx, cy + .9, .34, .34, THATCH, rows=6)

def m_granaio():
    """Granaio su pilastri di pietra, coi sacchi fuori."""
    cx, cy = .5, -.5
    pad(cx, cy, .9, mat('dirtpad', (96, 78, 58), rough=1))
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            rod((cx + i * .48, cy + j * .42, 0), (cx + i * .48, cy + j * .42, .17), .06, stone(1), .045, 10)
    box(cx, cy, .19, 1.24, 1.06, .05, wood(1), bevel=.01)
    for k in range(9):
        z = .24 + k * .055
        box(cx, cy, z, 1.12, .94, .052, wood(k % 3), bevel=.008)
    for i in (-1, 1):
        for j in (-1, 1):
            box(cx + i * .56, cy + j * .47, .22, .07, .07, .53, wood(2), bevel=.01)
    hiproof(cx - .72, cy - .62, cx + .72, cy + .62, .73, .46, THATCH, rows=10)
    box(cx + .12, cy - .485, .26, .3, .03, .36, dark(), bevel=0)
    for k in range(4):
        rod((cx - .06 + k * .0, cy - .5 - k * .06, .2 - k * .045), (cx + .3, cy - .5 - k * .06, .2 - k * .045), .018, wood(1))
    sack = mat('sack', (150, 124, 84), noise=.4, scale=60, bump=.8)
    for x, y in ((.62, .1), (.68, -.08), (.62, -.26)):
        capsule((cx + x, cy + y, .06), (cx + x, cy + y, .15), .075, sack, .045)

def m_villaggio():
    """Tre casupole attorno a un pozzo."""
    cx, cy = .5, -.5
    pad(cx, cy, .95, mat('dirtpad', (96, 78, 58), rough=1))
    for x0, y0, x1, y1, h in ((-.86, -.1, -.24, .42, .36), (.12, .2, .8, .72, .4), (.2, -.82, .82, -.3, .34)):
        shell(cx + x0, cy + y0, cx + x1, cy + y1, 0, h, t=.06)
        hiproof(cx + x0 - .09, cy + y0 - .09, cx + x1 + .09, cy + y1 + .09, h, .34, THATCH, rows=7)
        box(cx + (x0 + x1) / 2, cy + y0 - .012, 0, .13, .03, .24, dark(), bevel=0)
        box(cx + x1 + .008, cy + (y0 + y1) / 2, .16, .025, .1, .1, dark(), bevel=0)
    rod((cx - .28, cy - .5, 0), (cx - .28, cy - .5, .15), .13, stone(0), .13, 14)
    rod((cx - .28, cy - .5, .13), (cx - .28, cy - .5, .152), .1, dark(), .1, 14)
    for k in (-1, 1):
        rod((cx - .28 + k * .13, cy - .5, 0), (cx - .28 + k * .13, cy - .5, .42), .016, wood(1))
    rod((cx - .43, cy - .5, .42), (cx - .13, cy - .5, .42), .02, wood(2))

def m_dogana():
    """Casello in pietra con la sbarra e le casse del pedaggio."""
    cx, cy = .5, -.5
    pad(cx, cy, .92, mat('dirtpad', (96, 78, 58), rough=1))
    for k in range(9):
        box(cx - .25, cy + .28, k * .075, .84, .74, .073, stone(k % 2), bevel=.012)
    hiproof(cx - .77, cy - .19, cx + .27, cy + .75, .675, .4, SLATE, rows=9)
    box(cx - .25, cy - .1, 0, .2, .03, .36, dark(), bevel=0)
    for y in (.1, .42):
        box(cx + .175, cy + y, .3, .03, .11, .16, dark(), bevel=0)
    rod((cx - .62, cy - .52, 0), (cx - .62, cy - .52, .4), .035, wood(2))
    rod((cx - .72, cy - .52, .32), (cx + .74, cy - .52, .36), .024, wood(1), .018)
    rod((cx + .74, cy - .52, 0), (cx + .74, cy - .52, .33), .028, wood(2))
    for x, y, h in ((.52, .1, .16), (.7, .22, .13), (.54, .36, .2)):
        box(cx + x, cy + y, 0, .19, .17, h, wood(1), (0, 0, x), .012)
        box(cx + x, cy + y, h * .45, .2, .18, .02, iron(), (0, 0, x), .003)

def m_scavo():
    """Bocca di miniera nella roccia, col carrello sui binari."""
    cx, cy = .5, -.5
    pad(cx, cy, .95, mat('dirtpad', (96, 78, 58), rough=1))
    for _ in range(46):
        x, y = random.uniform(-.85, .5), random.uniform(.02, .85)
        rubble(cx + x, cy + y, random.uniform(.13, .27) * (1.25 - abs(x + .15) * .6))
    for x, y, r in ((-.2, .5, .42), (-.5, .42, .32), (.14, .5, .33)):
        rubble(cx + x, cy + y, r)
    box(cx - .16, cy - .03, 0, .42, .1, .46, dark(), bevel=0)
    for k in (-1, 1):
        rod((cx - .16 + k * .22, cy - .1, 0), (cx - .16 + k * .22, cy - .1, .5), .034, wood(1))
    rod((cx - .45, cy - .1, .5), (cx + .13, cy - .1, .5), .038, wood(2))
    for k in (-1, 1):
        box(cx - .16 + k * .09, cy - .5, 0, .02, .78, .025, iron(), bevel=0)
    for k in range(6):
        box(cx - .16, cy - .16 - k * .13, 0, .3, .05, .014, wood(0), bevel=0)
    box(cx - .16, cy - .6, .08, .24, .3, .15, wood(1), bevel=.012)
    for i in (-1, 1):
        for j in (-1, 1):
            rod((cx - .16 + i * .125, cy - .6 + j * .1, .06), (cx - .16 + i * .15, cy - .6 + j * .1, .06), .05, iron(), .05, 12)
    for _ in range(9):
        sphere(cx - .16 + random.uniform(-.08, .08), cy - .6 + random.uniform(-.11, .11), .24, .05, stone(1), .8)
    for _ in range(14):
        rubble(cx + random.uniform(.35, .75), cy - random.uniform(.2, .7), random.uniform(.03, .08))

def m_mulino():
    cx, cy = .5, -.5
    box(cx, cy, 0, 1.6, 1.6, .012, dirt(), bevel=0)
    for k in range(9):
        rod((cx, cy, k * .12), (cx, cy, k * .12 + .115), .46 - k * .018, stone(k % 3), .45 - k * .018, 18)
    rod((cx, cy, 1.08), (cx, cy, 1.55), .4, mat('cap', THATCH, noise=.4, scale=30), .02, 18)
    door(cx, cy - .47, .02, .24, .36)
    hub = (cx + .06, cy - .47, .98)
    rod((cx + .06, cy - .3, .98), hub, .04, wood(0))
    for k in range(4):
        a = k * math.pi / 2 + .5
        d = (math.cos(a), math.sin(a))
        tip = (hub[0] + d[0] * .72, hub[1], hub[2] + d[1] * .72)
        rod(hub, tip, .018, wood(1))
        for j in range(3, 8):
            f = j / 8
            px, pz = hub[0] + d[0] * .72 * f, hub[2] + d[1] * .72 * f
            rod((px, hub[1] - .01, pz), (px - d[1] * .17, hub[1] - .01, pz + d[0] * .17), .008, plaster())
        rod((hub[0] + d[0] * .27 - d[1] * .17, hub[1] - .01, hub[2] + d[1] * .27 + d[0] * .17),
            (tip[0] - d[1] * .17, hub[1] - .01, tip[2] + d[0] * .17), .01, wood(1))
    for i in range(3):
        sphere(cx + .55 + i * .12, cy - .62 + i * .05, .1, .1, plaster(), 1.3)

def m_forno():
    cx, cy = .5, -.5
    pad(cx, cy, .92, mat('dirtpad', (96, 78, 58), rough=1))
    shell(cx - .66, cy - .1, cx + .1, cy + .66, 0, .52, t=.09)
    hiproof(cx - .76, cy - .2, cx + .2, cy + .76, .52, .44, TERRACOTTA, rows=7)
    sphere(cx + .3, cy - .34, .06, .36, mat('brick', (164, 92, 62), noise=.5, scale=18, bump=1), .9)
    box(cx + .3, cy - .68, .04, .2, .08, .2, dark())
    box(cx + .3, cy - .7, .05, .12, .04, .08, mat('brace', (255, 120, 30), emit=(255, 110, 20)))
    shell(cx + .2, cy - .2, cx + .4, cy, .3, .9, t=.06, course=.08, length=.1)
    box(cx - .4, cy - .5, 0, .44, .26, .2, wood(1))
    for i in range(4):
        sphere(cx - .55 + i * .11, cy - .5, .23, .055, mat('bread', (196, 134, 66), noise=.3), .7)

def m_mercato():
    cx, cy = .5, -.5
    pad(cx, cy, .92, mat('dirtpad', (96, 78, 58), rough=1))
    stripes = [cloth('red', (172, 52, 44)), cloth('cream', (226, 208, 168)), cloth('blue', (52, 92, 144))]
    for n, (ox, oy) in enumerate(((-.42, .4), (.4, -.36))):
        x, y = cx + ox, cy + oy
        for dx in (-.34, .34):
            for dy in (-.22, .22):
                box(x + dx, y + dy, 0, .05, .05, .5 if dy < 0 else .62, wood(0))
        for i in range(6):
            box(x - .3 + i * .12, y, .55, .118, .56, .03, stripes[0 if (i + n) % 2 == 0 and n == 0 else 2 if (i % 2 == 0) else 1], rot=(.27, 0, 0))
        box(x, y - .12, 0, .66, .24, .24, wood(1))
        for i in range(9):
            sphere(x - .26 + i * .065, y - .12 + random.uniform(-.06, .06), .27, .034,
                   mat(f'goods{i % 3}', ((196, 60, 50), (214, 168, 60), (104, 140, 60))[i % 3]))
    barrel(cx - .6, cy - .6)
    barrel(cx - .4, cy - .7)

def m_giardino():
    box(0, 0, 0, .94, .94, .012, dirt(), bevel=0)
    for k in range(110):                       # siepe bassa, erba e fiori spontanei
        edge = k < 80
        a, b = random.uniform(-.43, .43), random.choice((-.4, .4))
        x, y = ((a, b) if k % 2 else (b, a)) if edge else (random.uniform(-.32, .32), random.uniform(-.32, .32))
        plant('grass_medium_02' if edge else 'grass_medium_01', random.randrange(5), x, y, random.uniform(.4, .5), random.random() * 6)
    cols = [(150, 62, 62), (186, 164, 84), (190, 188, 184), (112, 84, 136)]
    for i in range(60):
        x, y = random.uniform(-.3, .3), random.uniform(-.3, .3)
        c = cols[i % 4]
        sphere(x, y, random.uniform(.05, .09), .011, mat(f'fl{c[0]}', c, noise=.1), .6)
    plant('island_tree_02', 0, 0, 0, .15, 1)

def m_gogna():
    box(0, 0, 0, .8, .8, .03, dirt(), bevel=0)
    box(0, 0, .02, .56, .4, .08, wood(1))
    for s in (-.2, .2):
        box(s, 0, .08, .07, .07, .54, wood(0))
    box(0, 0, .42, .56, .07, .09, wood(2))
    box(0, 0, .52, .56, .07, .09, wood(2))
    for s in (-.11, 0, .11):
        sphere(s, -.04, .515, .028, dark())

def m_palma(seed):
    random.seed(300 + seed)
    bark = mat('palmbark', (122, 92, 60), noise=.5, scale=14, bump=1)
    h = random.uniform(.95, 1.25)
    lean = random.uniform(-.18, .18)
    prev = (0, 0, 0)
    for i in range(1, 9):
        f = i / 8
        p = (lean * f * f, lean * .4 * f * f, h * f)
        rod(prev, p, .062 - .022 * f, bark, .05 - .022 * f, 8)
        prev = p
    greens = [mat(f'palm{i}', c, noise=.35, scale=20) for i, c in enumerate(((86, 100, 54), (104, 114, 64), (70, 86, 46)))]
    for k in range(13):
        a = k / 13 * math.tau + random.uniform(-.2, .2)
        g = random.choice(greens)
        last = prev
        for j in range(1, 19):
            t = j / 18
            r = .5 * t
            q = (prev[0] + math.cos(a) * r, prev[1] + math.sin(a) * r, prev[2] + .2 * math.sin(t * 2.4) - .2 * t * t)
            rod(last, q, .009, g, .006, 5)
            for side in (-1, 1):
                b = a + side * 1.05
                tip = (q[0] + math.cos(b) * .15 * (1.1 - t), q[1] + math.sin(b) * .15 * (1.1 - t), q[2] - .06)
                rod(q, (tip[0], tip[1], tip[2] + random.uniform(-.03, .03)), .009, g, .001, 4)
            last = q
    for i in range(4):
        sphere(prev[0] + random.uniform(-.05, .05), prev[1] + random.uniform(-.05, .05), prev[2] - .06, .034, mat('dates', (168, 100, 40)))

# coordinate di gioco (gx, gy) -> Blender (gx, -gy). Origine: centro della
# casella (0, 0) dell'edificio. La facciata visibile guarda -y e +x.
def m_muro(mask):
    links = [bool(mask & (1 << i)) for i in range(4)]   # -gx, -gy, +gx, +gy
    dirs = [(-1, 0), (0, 1), (1, 0), (0, -1)]
    H = 0.56
    shell(-.24, -.24, .24, .24, 0, H + .05, t=.09)
    box(0, 0, H + .03, .46, .46, .05, stone(2))
    for dx, dy in ((-.17, -.17), (.17, .17), (-.17, .17), (.17, -.17)):
        box(dx, dy, H + .08, .13, .13, .12, stone(), bevel=.02)
    for on, (dx, dy) in zip(links, dirs):
        if not on:
            continue
        wall(dx * .22, dy * .22, dx * .5, dy * .5, 0, H - .04, .38)
        box(dx * .36, dy * .36, H - .05, .28 if dx else .42, .28 if dy else .42, .045, stone(2))
        for s in (-.155, .155):
            box(dx * .37 + abs(dy) * s, dy * .37 + abs(dx) * s, H - .01, .13, .13, .12, stone(), bevel=.02)

def m_porta(axis):
    ax = (1, 0) if axis == 0 else (0, 1)
    for s in (-.34, .34):
        cx, cy = ax[0] * s, ax[1] * s
        shell(cx - .17, cy - .17, cx + .17, cy + .17, 0, .78, t=.07)
        box(cx, cy, .76, .4, .4, .05, stone(2))
        crenels(cx - .2, cy - .2, cx + .2, cy + .2, .81, n=2, t=.12)
    for i in range(6):
        s = -.16 + (i + .5) * .32 / 6
        box(ax[0] * s, ax[1] * s, 0, .05 if ax[0] else .09, .05 if ax[1] else .09, .52, wood(i % 3))
    for z in (.1, .4):
        box(0, 0, z, .34 if ax[0] else .11, .34 if ax[1] else .11, .035, iron())
    wall(-ax[0] * .18, -ax[1] * .18, ax[0] * .18, ax[1] * .18, .54, .72, .24)

def banner_pole(x, y, z, h=0.55):
    rod((x, y, z), (x, y, z + h), 0.017, wood(1))
    sphere(x, y, z + h, 0.028, mat('gold', (112, 88, 48), rough=.5, metal=.85))

def m_torre():
    # impronta 2x2: più larga e più alta di una casa, con spazio per la balista
    cx, cy = .5, -.5
    shell(cx - .96, cy - .96, cx + .96, cy + .96, 0, .22, t=.1)
    shell(cx - .86, cy - .86, cx + .86, cy + .86, .22, 1.64, t=.1)
    for z in (.6, 1.12):
        for s in (-.45, .45):
            box(cx + s, cy - .863, z, .06, .012, .26, dark(), bevel=0)
            box(cx + .863, cy + s, z, .012, .06, .26, dark(), bevel=0)
    door(cx, cy - .97, .02, .32, .44)
    for i in range(8):
        s = -.77 + i * .22
        box(cx + s, cy - .91, 1.53, .09, .14, .12, stone(3))
        box(cx + .91, cy + s, 1.53, .14, .09, .12, stone(3))
    box(cx, cy, 1.64, 1.96, 1.96, .1, stone(1))
    box(cx, cy, 1.74, 1.68, 1.68, .012, wood(2))
    crenels(cx - .98, cy - .98, cx + .98, cy + .98, 1.75, n=6, t=.17, h=.17)
    banner_pole(cx - .78, cy + .78, 1.75, .6)

def m_casa():
    # impronta 2x2: centro in (.5, -.5)
    cx, cy = .5, -.5
    shell(cx - .72, cy - .72, cx + .72, cy + .72, 0, .12, t=.08)
    box(cx, cy, .1, 1.36, 1.36, .56, plaster())
    for s in (-.68, -.23, .23, .68):
        box(cx + s, cy - .685, .1, .065, .04, .56, wood(1))
        box(cx + .685, cy + s, .1, .04, .065, .56, wood(1))
    for z in (.1, .38, .63):
        box(cx, cy - .685, z, 1.42, .045, .055, wood(1))
        box(cx + .685, cy, z, .045, 1.42, .055, wood(1))
    for s in (-.45, .45):
        rod((cx + s - .2, cy - .69, .14), (cx + s + .2, cy - .69, .39), .022, wood(1))
    door(cx, cy - .72, .02, .3, .4)
    window('y', cx - .46, cy - .7, .43, lit=True)
    window('y', cx + .46, cy - .7, .43)
    window('x', cx + .7, cy - .4, .3, lit=True)
    window('x', cx + .7, cy + .4, .3, lit=True)
    hiproof(cx - .86, cy - .86, cx + .86, cy + .86, .66, .72, TERRACOTTA)
    shell(cx - .42, cy + .02, cx - .2, cy + .24, .7, 1.45, t=.07, course=.08, length=.12)
    box(cx - .31, cy + .13, 1.45, .28, .28, .06, stone(3))
    barrel(cx + .84, cy - .7)

def m_boscaiolo():
    cx, cy = .5, -.5
    pad(cx, cy, .92, mat('dirtpad', (96, 78, 58), rough=1))
    for k in range(6):                       # pareti di tronchi
        z = .06 + k * .095
        rod((cx - .76, cy - .25, z), (cx + .2, cy - .25, z), .05, wood(k % 3))
        rod((cx - .76, cy + .65, z), (cx + .2, cy + .65, z), .05, wood((k + 1) % 3))
        rod((cx - .72, cy - .3, z + .045), (cx - .72, cy + .7, z + .045), .05, wood((k + 2) % 3))
        rod((cx + .16, cy - .3, z + .045), (cx + .16, cy + .7, z + .045), .05, wood(k % 3))
    box(cx - .28, cy + .2, 0, .82, .82, .55, dark())
    door(cx - .3, cy - .3, .0, .26, .36)
    hiproof(cx - .86, cy - .38, cx + .3, cy + .78, .58, .55, THATCH, rows=12)
    for r, n in enumerate((4, 3, 2)):        # catasta
        for i in range(n):
            y = cy - .2 + i * .15 + r * .075
            z = .075 + r * .12
            rod((cx + .42, y, z), (cx + .84, y, z), .07, wood((i + r) % 3))
            sphere(cx + .84, y, z, .001, wood(2))
            rod((cx + .84, y, z), (cx + .848, y, z), .058, mat('cut', (196, 158, 104), scale=25), verts=12)
    rod((cx - .1, cy - .62, 0), (cx - .1, cy - .62, .14), .11, wood(2), verts=14)
    for _ in range(40):
        box(cx + random.uniform(-.6, .7), cy + random.uniform(-.8, -.45), .012,
            .04, .015, .008, mat('cut', (196, 158, 104), scale=25), (0, 0, random.random() * 6))

def m_cava():
    cx, cy = .5, -.5
    pad(cx, cy, .94, mat('gravel', (118, 110, 95), rough=1))
    for i in range(3):
        for j in range(3 - i):
            box(cx - .65 + j * .27 + i * .13, cy + .55, i * .19, .25, .34, .185, stone(), bevel=.02)
    box(cx - .55, cy - .05, 0, .3, .26, .2, stone(2), (0, 0, .3), .02)
    box(cx - .28, cy - .48, 0, .34, .24, .15, stone(0), (0, 0, -.4), .02)
    base = (cx + .3, cy + .2, 0)
    rod(base, (cx + .3, cy + .2, .95), .05, wood(1))
    rod((cx + .3, cy + .2, .9), (cx - .18, cy - .1, 1.12), .035, wood(2))
    rod((cx + .3, cy + .2, .45), (cx + .06, cy + .05, 1.0), .025, wood(0))
    rod((cx - .18, cy - .1, 1.12), (cx - .18, cy - .1, .5), .007, dark())
    box(cx - .18, cy - .1, .32, .22, .2, .18, stone(2), bevel=.02)
    for dx, dy in ((.2, .2), (-.2, .2), (0, -.25)):
        rod((cx + .3 + dx, cy + .2 + dy, 0), (cx + .3, cy + .2, .3), .025, wood(1))
    for _ in range(70):
        rubble(cx + random.uniform(-.85, .85), cy + random.uniform(-.85, .85), random.uniform(.015, .05))

def m_orto():
    cx, cy = .5, -.5
    pad(cx, cy, .92, mat('dirtpad', (96, 78, 58), rough=1))
    grain = mat('grain', (166, 136, 78), noise=.3, scale=30)
    stalk = mat('stalk', (138, 122, 74), noise=.3)
    for i in range(7):
        y = cy - .7 + i * .233
        box(cx, y, .015, 1.62, .1, .03, dirt())
        for j in range(17):
            x = cx - .78 + j * .097
            for _ in range(3):
                px, py = x + random.uniform(-.03, .03), y + random.uniform(-.035, .035)
                h = random.uniform(.2, .29)
                tx, ty = px + random.uniform(-.025, .025), py + random.uniform(-.025, .025)
                rod((px, py, 0), (tx, ty, h), .006, stalk, .004, 4)
                prim('ico_sphere', grain, (tx, ty, h + .025), (.014, .014, .038), smooth=False, subdivisions=1, radius=1)
    for s in (-.92, -.46, 0, .46, .92):
        for p in ((cx + s, cy - .93), (cx + .93, cy + s)):
            box(p[0], p[1], 0, .035, .035, .2, wood(1))
    for z in (.08, .15):
        box(cx, cy - .93, z, 1.86, .018, .025, wood(0))
        box(cx + .93, cy, z, .018, 1.86, .025, wood(0))

def m_caserma():
    cx, cy = .5, -.5
    shell(cx - .76, cy - .76, cx + .76, cy + .76, 0, .72, t=.1)
    box(cx, cy, .7, 1.6, 1.6, .06, stone(2))
    door(cx, cy - .775, 0, .38, .5)
    for i in range(7):                        # arco
        a = math.pi * i / 6
        box(cx - math.cos(a) * .24, cy - .77, .47 + math.sin(a) * .13, .09, .06, .08, stone(2), (0, a - math.pi / 2, 0))
    for s in (-.4, .4):
        window('x', cx + .77, cy + s, .34, .09, .22)
    red = cloth('purple', (84, 56, 92))
    for s in (-.5, .5):
        box(cx + s, cy - .775, .2, .2, .02, .38, red, bevel=0)
        rod((cx + s - .13, cy - .79, .59), (cx + s + .13, cy - .79, .59), .016, wood(1))
    hiproof(cx - .86, cy - .86, cx + .86, cy + .86, .76, .72, SLATE)
    banner_pole(cx, cy, 1.46, .45)
    for k in range(4):                        # rastrelliera di lance
        x = cx + .86
        y = cy - .7 + k * .1
        rod((x + .05, y, 0), (x - .08, y, .66), .012, wood(2))
        rod((x - .08, y, .66), (x - .1, y, .76), .022, steel(), .001)

def m_prigione():
    cx, cy = .5, -.5
    shell(cx - .72, cy - .72, cx + .72, cy + .72, 0, .56, t=.1)
    box(cx, cy, .55, 1.52, 1.52, .07, stone(0))
    crenels(cx - .74, cy - .74, cx + .74, cy + .74, .62, n=6, t=.09, h=.09)
    door(cx - .3, cy - .735, 0, .28, .4)
    for x in (-.4, -.3, -.2):                  # rinforzi di ferro
        rod((cx + x, cy - .77, .03), (cx + x, cy - .77, .37), .009, iron())
    holes = [((cx + d, cy - .725, .2), 'x') for d in (.12, .46)] + [((cx + .725, cy + d, .2), 'y') for d in (-.4, 0, .4)]
    for (x, y, z), along_ in holes:            # finestre con le sbarre
        w, d = (.2, .03) if along_ == 'x' else (.03, .2)
        box(x, y, z, w, d, .2, dark(), bevel=0)
        for k in (-.06, 0, .06):
            px, py = (x + k, y - .022) if along_ == 'x' else (x + .022, y + k)
            rod((px, py, z), (px, py, z + .2), .009, iron())
    for k in range(5):                         # catena appesa al muro
        sphere(cx + .3, cy - .745, .46 - k * .03, .014, iron(), .8)
    for x, y in ((.2, .2), (-.35, .25), (.3, -.3)):
        box(cx + x, cy + y, .62, .22, .16, .07, wood(1))

def m_macerie(seed):
    random.seed(900 + seed)
    for _ in range(46):
        r, a = abs(random.gauss(0, .26)), random.random() * math.tau
        x, y = max(-.5, min(.5, math.cos(a) * r)), max(-.5, min(.5, math.sin(a) * r))
        size = random.uniform(.05, .1) * (1.2 - r)
        box(x, y, max(0, .16 - r * .36) * random.random(), size * 1.8, size * 1.2, size, stone(),
            (random.uniform(-.7, .7), random.uniform(-.7, .7), random.random() * 3), size * .15)
    for _ in range(26):
        rubble(random.gauss(0, .28), random.gauss(0, .28), random.uniform(.015, .035))

def m_rocca():
    # impronta 3x3: centro in (1, -1)
    cx, cy = 1.0, -1.0
    k = keepstone
    shell(cx - 1.42, cy - 1.42, cx + 1.42, cy + 1.42, 0, .2, t=.12, course=.1, length=.26)
    box(cx, cy, .18, 2.8, 2.8, .012, stone(3), bevel=0)
    shell(cx - 1.15, cy - 1.15, cx + 1.15, cy + 1.15, .2, .95, k, t=.11, course=.107, length=.25)
    box(cx, cy, .93, 2.36, 2.36, .07, keepstone())
    box(cx, cy, .998, 2.1, 2.1, .006, wood(2), bevel=0)
    crenels(cx - 1.18, cy - 1.18, cx + 1.18, cy + 1.18, 1.0, k, n=8, t=.16, h=.17)
    for sx in (-1.1, 1.1):
        for sy in (-1.1, 1.1):
            x, y = cx + sx, cy + sy
            shell(x - .24, y - .24, x + .24, y + .24, .2, 1.28, k, t=.08)
            box(x, y, 1.27, .58, .58, .06, keepstone())
            crenels(x - .29, y - .29, x + .29, y + .29, 1.33, k, n=3, t=.12, h=.13)
    shell(cx - .6, cy - .6, cx + .6, cy + .6, 1.0, 1.72, k, t=.1)
    hiproof(cx - .74, cy - .74, cx + .74, cy + .74, 1.72, .7, TERRACOTTA)
    for s in (-.55, .55):
        window('y', cx + s, cy - 1.155, .5, .11, .24)
        window('x', cx + 1.155, cy + s, .5, .11, .24)
    window('y', cx, cy - .605, 1.28, .16, .24, lit=True)
    window('x', cx + .605, cy, 1.28, .16, .24, lit=True)
    door(cx, cy - 1.19, .2, .46, .52)
    for i in range(9):
        a = math.pi * i / 8
        box(cx - math.cos(a) * .29, cy - 1.19, .68 + math.sin(a) * .16, .1, .07, .09, stone(2), (0, a - math.pi / 2, 0))
    for i in range(3):
        box(cx, cy - 1.5 - i * .08 + .08, 0, .66, .09, .18 - i * .06, stone(2))
    red = cloth('orange', (124, 50, 36))
    for s in (-.34, .34):
        box(cx + s * 1.6, cy - 1.165, .36, .18, .015, .46, red, bevel=0)
    banner_pole(cx, cy, 2.42, .4)

# ---------------------------------------------------------------- natura
PLANTS = {}
# scansione -> (saturazione, luminosità)
GRADE = {'grass_medium_01': (.8, 2.8), 'grass_medium_02': (.8, 1.7), 'fir_sapling_medium': (.75, 1.5), 'island_tree_01': (.8, 1.35),
         'island_tree_02': (.8, 1.35), 'rock_moss_set_01': (.45, 1.15), 'rock_moss_set_02': (.6, 1.2)}

def grade(m, saturation, value):
    if m.get('graded'):
        return
    m['graded'] = True
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type == 'BSDF_PRINCIPLED' and n.inputs['Base Color'].links:
            source = n.inputs['Base Color'].links[0].from_socket
            fix = nt.nodes.new('ShaderNodeHueSaturation')
            fix.inputs['Saturation'].default_value, fix.inputs['Value'].default_value = saturation, value
            nt.links.new(source, fix.inputs['Color'])
            nt.links.new(fix.outputs['Color'], n.inputs['Base Color'])

def scan(name, part=0):
    """Mesh scansionata, coi suoi materiali, appoggiata a terra e centrata."""
    key = (name, part)
    if key not in PLANTS:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=assets.model(name))
        new = [o for o in bpy.data.objects if o not in before]
        meshes = sorted((o for o in new if o.type == 'MESH'), key=lambda o: o.name)
        for i, o in enumerate(meshes):
            me = o.data
            me.transform(Matrix.LocRotScale(None, o.rotation_quaternion if o.rotation_mode == 'QUATERNION' else o.rotation_euler, o.scale))
            PLANTS[name, i] = me
            for m in me.materials:
                grade(m, *(GRADE.get(name) or (1, 1)))
        for o in new:
            bpy.data.objects.remove(o)
    return PLANTS[key]

def plant(name, part, x, y, size, turn=0.0, z=0.0, squash=1.0):
    """`size`: unità per metro."""
    o = bpy.data.objects.new('o', scan(name, part))
    bpy.context.collection.objects.link(o)
    o.location, o.rotation_euler, o.scale = (x, y, z), (0, 0, turn), (size, size, size * squash)
    OBJS.append(o)
    return o

def m_pino(seed):
    random.seed(100 + seed)
    for k in range(3):                         # più esemplari sovrapposti: chioma fitta
        plant('fir_sapling_medium', (seed + k) % 3 if k else seed % 3, 0, 0, (.2, .22, .26, .175)[seed] * (1 - k * .06), seed * 1.7 + k * 2.1)
    undergrowth(6)

def m_quercia(seed):
    random.seed(200 + seed)
    plant(('island_tree_01', 'island_tree_02')[seed], 0, 0, 0, (.29, .37)[seed], seed * 2.1 + .6)
    undergrowth(6)

def undergrowth(n, r=.38):
    for _ in range(n):
        plant('grass_medium_01', random.randrange(6), random.uniform(-r, r), random.uniform(-r, r), random.uniform(.45, .7), random.random() * 6)

def m_roccia(seed):
    random.seed(300 + seed)
    for i in range(3):
        x, y = (0, 0) if i == 0 else (random.uniform(-.34, .34), random.uniform(-.34, .34))
        plant('rock_moss_set_02', (seed * 2 + i) % 7, x, y, random.uniform(.42, .5) if i == 0 else random.uniform(.2, .32),
              random.random() * 6, -.02, 1.2)
    for _ in range(16):
        rubble(random.uniform(-.46, .46), random.uniform(-.46, .46), random.uniform(.012, .04))
    undergrowth(4, .45)

def m_cespuglio(seed):
    random.seed(400 + seed)
    for _ in range(9 + seed * 3):
        plant('grass_medium_02', random.randrange(1, 5), random.gauss(0, .11), random.gauss(0, .11), random.uniform(.45, .75), random.random() * 6)

def m_canna(seed):
    random.seed(500 + seed)
    for _ in range(16):
        plant('grass_medium_02', random.randrange(2, 5), random.gauss(0, .1), random.gauss(0, .07), random.uniform(.7, 1.0), random.random() * 6, squash=1.5)

# ---------------------------------------------------------------- fossati e campo
def m_fossato(mask):
    """Canale d'acqua fra argini di terra e sassi; i bit di `mask` dicono dove prosegue."""
    random.seed(600 + mask)
    poly3([(-.5, -.5, .004), (.5, -.5, .004), (.5, .5, .004), (-.5, .5, .004)], water())
    sides = ((-1, 0), (0, 1), (1, 0), (0, -1))
    for i, (dx, dy) in enumerate(sides):
        if mask & (1 << i):
            continue
        for k in range(26):
            along_, off = random.uniform(-.5, .5), random.uniform(.36, .5)
            r = random.uniform(.03, .06)
            x, y = (dx * off, along_) if dx else (along_, dy * off)
            prim('ico_sphere', dirt() if k % 4 else stone(), (x, y, .0), (r * 1.3, r * 1.3, r * .75),
                 (0, 0, random.random() * 6), subdivisions=2, radius=1)
        for _ in range(3):
            along_ = random.uniform(-.45, .45)
            plant('grass_medium_01', random.randrange(6), dx * .46 if dx else along_, dy * .46 if dy else along_, random.uniform(.3, .5), random.random() * 6, .02)

def m_ponte(mask):
    """Tavolato sul canale; con il bit 16 è alzato. L'asse segue il canale."""
    m_fossato(mask & 15)
    across = bool(mask & 5)                    # il canale corre lungo x: si attraversa lungo y
    def lay(o, p, z, l, w, h, m):              # o: lungo il passaggio, p: di traverso
        return box(*((p, o) if across else (o, p)), z, *((w, l) if across else (l, w)), h, m, bevel=.006)
    if mask & 16:
        edge = .42 if across else -.42
        for i in range(6):
            lay(edge, -.35 + i * .14, .02, .05, .13, .72, wood(i % 3))
        for z in (.12, .4, .66):
            lay(edge - (.03 if across else -.03), 0, z, .02, .86, .04, iron())
        for p in (-.46, .46):
            lay(edge, p, 0, .1, .08, .9, wood(1))
    else:
        for p in (-.3, .3):
            lay(0, p, .02, 1.02, .08, .05, wood(1))
        for i in range(9):
            lay(-.45 + i * .1125, 0, .07, .105, .86, .03, wood(i % 3))
        for p in (-.38, .38):
            lay(0, p, .1, 1.0, .02, .012, iron())

def m_campo():
    """Terra battuta e steccato intorno alle cinque caselle."""
    pad(2, -2, 2.75, mat('dirtcampo', (118, 98, 72), rough=1), .2)
    for i in range(11):
        for x, y in ((-.5 + i * .5, .5), (-.5 + i * .5, -4.5), (-.5, .5 - i * .5), (4.5, .5 - i * .5)):
            rod((x, y, 0), (x + random.uniform(-.02, .02), y, random.uniform(.2, .26)), .026, wood(i % 3))
            if i < 10 and i not in (4, 5):
                horizontal = y in (.5, -4.5)
                rod((x, y, .15), (x + (.5 if horizontal else 0), y - (0 if horizontal else .5), .16), .014, wood((i + 1) % 3))
    for _ in range(60):
        rubble(random.uniform(-.3, 4.3), random.uniform(-4.3, .3), random.uniform(.008, .02))

# ---------------------------------------------------------------- terreno
GROUND = 12        # caselle prima che la lastra si ripeta
# nome -> (scansione, tinta, contrasto, ciuffi per casella, modello dei ciuffi, sassi per casella)
SOILS = {
    'erba': ('grass_ground', (74, 78, 44), 1.0, 150, 'grass_medium_01', .4),
    'secca': ('withered_grass', (134, 118, 82), .9, 34, 'grass_medium_02', .8),
    'bosco': ('mud_forest', (76, 62, 44), .8, 12, 'grass_medium_01', .6),
    'sabbia': ('sand_01', (166, 142, 106), .9, 0, None, .5),
    'roccia': ('rocks_ground_02', (100, 94, 82), .9, 3, 'grass_medium_02', 7),
    'acqua': None,
}
SHADE = {'secca': .78, 'bosco': .74, 'sabbia': .9}      # correzione della luce, in fase di impacchettamento
def soil(name):
    """Lastra di terreno ripetibile: tutto ciò che esce da un lato rientra dall'altro."""
    random.seed(sum(map(ord, name)))
    big = [(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)]
    if SOILS[name] is None:
        poly3(big, water())
        return
    source, tint, contrast, tufts, blades, stones = SOILS[name]
    PHOTO['soil' + name] = (source, 1 / 4, contrast, 1.0)
    o = poly3(big, mat('soil' + name, tint, rough=1))
    o.color = (0, 0, 0, 1)
    def everywhere(make):
        x, y, state = random.uniform(0, GROUND), random.uniform(0, GROUND), random.getstate()
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                px, py = x + i * GROUND - GROUND / 2, y + j * GROUND - GROUND / 2
                # solo ciò che la camera può vedere
                if abs((px + py) / 2) < GROUND * .54 and abs((px - py) / 2) < GROUND * .54:
                    random.setstate(state)
                    make(px, py)
        random.seed(hash((state[1][0], x, y)))
    for _ in range(int(tufts * GROUND ** 2)):
        everywhere(lambda x, y: plant(blades, random.randrange(4 if blades.endswith('2') else 8), x, y, random.uniform(.3, .55), random.random() * 6))
    for _ in range(int(stones * GROUND ** 2)):
        everywhere(lambda x, y: rubble(x, y, random.uniform(.008, .03 if stones < 2 else .06)))

def ground(name, path):
    """Un periodo esatto della lastra vista dalla camera del gioco: due rombi in un rettangolo."""
    global STATIC
    STATIC = False
    clear()
    bpy.data.objects['ground'].hide_render = True
    soil(name)
    w, h = round(128 * GROUND), round(64 * GROUND)
    render(path, w, h, w / 2, h / 2, 1.0)
    bpy.data.objects['ground'].hide_render = False
    clear()
    STATIC = True

# ---------------------------------------------------------------- persone
def capsule(a, b, r, m, r2=None, verts=14):
    """Arto rastremato e liscio, con le giunture arrotondate."""
    r2 = r if r2 is None else r2
    a, b = Vector(a), Vector(b)
    d = b - a
    q = d.to_track_quat('Z', 'Y').to_euler()
    prim('cone', m, tuple((a + b) / 2), (r, r, d.length), tuple(q), smooth=True,
         vertices=verts, radius1=1, radius2=r2 / r, depth=1, end_fill_type='NOTHING')
    sphere(*a, r, m)
    sphere(*b, r2, m)

def skirt_mesh(top, low, r1, r2, m, drift=0.0, folds=8):
    """Tessuto che cade dalla vita, con pieghe che si aprono verso l'orlo."""
    n, rows = 48, 7
    verts, faces = [], []
    for j in range(rows):
        f = j / (rows - 1)
        for i in range(n):
            a = i / n * math.tau
            r = r1 + (r2 - r1) * f ** .8 + math.sin(a * folds + 1.3 * math.sin(a * 2)) * .017 * f
            verts.append((math.cos(a) * r * .92 + drift * f, math.sin(a) * r, top + (low - top) * f + math.sin(a * 3) * .006 * f))
    for j in range(rows - 1):
        for i in range(n):
            k = (i + 1) % n
            faces.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    faces += [tuple(range(n)), tuple(reversed(range((rows - 1) * n, rows * n)))]
    return link(mesh_from('skirt', verts, faces), m, (0, 0, 0))

def cloak(x, z, m, sway):
    """Mantello che scende dalle spalle, a pieghe."""
    top = [(x - .085, y, z + .52) for y in (-.09, -.045, 0, .045, .09)]
    low = [(x - .15 - sway - (.022 if i % 2 else 0), y * 1.45, z + .17) for i, (_, y, _) in enumerate(top)]
    for i in range(4):
        poly3([top[i], top[i + 1], low[i + 1], low[i]], m)

def face(head, tone, beard=None, hair=None):
    x, y, z = head
    capsule((x - .004, y, z - .085), (x, y, z - .045), .026, skin(tone))          # collo
    sphere(x, y, z, .06, skin(tone), 1.12)
    capsule((x + .05, y, z + .012), (x + .063, y, z - .01), .006, skin(tone), .0095)  # naso
    for s in (-.022, .022):
        sphere(x + .0535, y + s, z + .009, .0055, dark())
        rod((x + .056, y + s - .014, z + .026), (x + .056, y + s + .014, z + .028), .003, mat('brow', (70, 46, 30)))
        sphere(x - .004, y + s * 2.75, z, .013, skin(tone), 1.4)                  # orecchie
    rod((x + .055, y - .016, z - .032), (x + .055, y + .016, z - .032), .0035, mat('lips', (140, 80, 68)))
    if hair:
        sphere(x - .016, y, z + .014, .062, mat('hair' + hair[0], hair[1], noise=.6, scale=90, bump=1), 1.05)
    if beard:
        m = mat('beard' + beard[0], beard[1], noise=.6, scale=90, bump=1)
        sphere(x + .028, y, z - .047, .034, m, 1.15)
        rod((x + .058, y - .022, z - .022), (x + .058, y + .022, z - .022), .007, m)

SOFT = ('cloth', 'hose', 'skin', 'mail', 'leather', 'boot', 'hide', 'mane', 'fur', 'beard', 'hair')

def creases():
    if 'creases' not in bpy.data.textures:
        t = bpy.data.textures.new('creases', 'CLOUDS')
        t.noise_scale, t.noise_depth = .045, 2
    return bpy.data.textures['creases']

def sculpt(start, bend=None, voxel=.0075):
    """Fonde i pezzi morbidi dello stesso materiale in una superficie continua, come scolpita.

    `bend` sposta ogni vertice: serve a dare al corpo proporzioni vere."""
    import numpy as np
    parts, soft = OBJS[start:], {}
    del OBJS[start:]
    for o in parts:
        m, me = o.material_slots[0].material, o.data.copy()
        me.transform(o.matrix_basis)
        if bend:
            co = np.empty(len(me.vertices) * 3, 'f')
            me.vertices.foreach_get('co', co)
            me.vertices.foreach_set('co', bend(co.reshape(-1, 3), o).astype('f').ravel())
        bpy.data.objects.remove(o)
        n = bpy.data.objects.new('o', me)
        n.color = (0, 0, 0, 1)
        n.material_slots[0].link = 'OBJECT'
        n.material_slots[0].material = m
        bpy.context.collection.objects.link(n)
        if m.name.startswith(SOFT) and len(me.polygons) > 8:
            soft.setdefault(m.name, []).append(n)
        else:
            OBJS.append(n)
            LOOSE.append(me)
    import bmesh
    for name, group in soft.items():
        bm = bmesh.new()
        for o in group:
            bm.from_mesh(o.data)
            LOOSE.append(o.data)
            bpy.data.objects.remove(o)
        # i tubi degli arti sono aperti: il volume ha bisogno di pezzi chiusi
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary])
        me = bpy.data.meshes.new('soft')
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new('o', me)
        o.color = (0, 0, 0, 1)
        me.materials.append(MATS[name])
        bpy.context.collection.objects.link(o)
        r = o.modifiers.new('r', 'REMESH')
        r.mode, r.voxel_size, r.use_smooth_shade = 'VOXEL', voxel, True
        k = o.modifiers.new('s', 'SMOOTH')
        k.factor, k.iterations = .5, 3 if name.startswith(('skin', 'beard', 'hair')) else 5
        if name.startswith(('cloth', 'hose', 'fur', 'beard', 'hair', 'mane')):
            wrinkle = o.modifiers.new('d', 'DISPLACE')
            wrinkle.texture, wrinkle.strength, wrinkle.mid_level = creases(), .022, .5
        OBJS.append(o)
        LOOSE.append(me)

def anatomy(head, z):
    """Da figurina a uomo: testa più piccola, gambe più lunghe, spalle più strette."""
    import numpy as np
    neck = .545 + z
    def bend(co, o):
        x, y, h = co[:, 0].copy(), co[:, 1].copy(), co[:, 2].copy()
        near = np.clip((.17 - np.hypot(x - head[0], y)) / .05, 0, 1) * np.clip((h - neck + .03) / .03, 0, 1)
        k = 1 - .27 * near
        x, y, h2 = head[0] + (x - head[0]) * k, y * k, neck + (h - neck) * k
        h = np.where(near > 0, h2, h)
        h = np.where(h < .32, h * 1.34, h + .1088 + np.clip(h - .32, 0, .2) * .1)
        return np.stack([x * .95, y * .87, h], -1) * .93
    return bend

def person(kind, pose, phase=0.0, mounted=False, carry=None):
    start = len(OBJS)
    head = figure(kind, pose, phase, mounted, carry)
    sculpt(start, anatomy(head, head[2] - .605))

def figure(kind, pose, phase=0.0, mounted=False, carry=None):
    """Figura rivolta verso +x. pose: idle | walk | attack | work."""
    tunic = {'arciere': (58, 98, 60), 'lanciere': (52, 76, 132), 'predone': (142, 44, 32), 'operaio': (130, 100, 70),
             'balestriere': (104, 112, 54), 'picchiere': (40, 108, 124), 'spadaccino': (168, 158, 136), 'cavaliere': (46, 58, 112),
             'fromboliere': (150, 92, 44), 'incursore': (128, 36, 40), 'bruto': (92, 48, 36),
             'signore': (58, 34, 78), 'uomo': (142, 108, 66), 'donna': (132, 66, 58), 'geniere': (96, 88, 74), 'scalatore': (70, 104, 96)}[kind]
    civil = kind in ('uomo', 'donna', 'operaio')
    armoured = kind in ('spadaccino', 'cavaliere', 'signore')
    t = cloth(kind, tunic)
    trim = cloth(kind + 'trim', tuple(min(255, int(c * 1.45)) for c in tunic))
    hose = cloth('hose', (74, 58, 44))
    leather = mat('leather', (86, 56, 34), rough=.6, noise=.4, scale=40, bump=.7)
    boot = mat('boot', (52, 36, 24), rough=.55, noise=.35, scale=30, bump=.6)
    mail = mat('mail', (84, 85, 88), rough=.45, metal=.8, noise=.85, scale=95, bump=1, stretch=(1, 1, 1.6))
    tone = random.randrange(3) if civil else 0
    swing = math.sin(phase * math.tau) * .13 if pose == 'walk' else 0.0
    lift = abs(math.cos(phase * math.tau)) * .018 if pose == 'walk' else 0.0
    lean = -.02 + .08 * phase if pose == 'attack' else .025 if carry in ('legno', 'pietra', 'sacco') else 0.0
    for side, s in () if mounted else ((.048, swing), (-.048, -swing)):
        hip, knee, foot = (0, side, .26 + lift), (s * .55 + .016, side, .145 + lift), (s, side, .035 + max(0, -s) * .2)
        capsule(hip, knee, .044, mail if armoured else hose, .031)
        capsule(knee, foot, .032, mail if armoured else hose, .021)
        capsule((foot[0] - .002, side, foot[2] + .045), foot, .029, boot, .027)    # stivale
        capsule(foot, (foot[0] + .06, side, foot[2] - .008), .024, boot, .019)
        if armoured:
            sphere(knee[0] + .012, side, knee[2], .03, steel())
    z = lift
    skirt = .16 if kind == 'donna' else .105
    skirt_mesh(.335 + z, (.06 if kind == 'donna' else .2) + z, .068, skirt * 1.02, t, lean * .2 - swing * .12)
    capsule((lean * .5, 0, .33 + z), (lean, 0, .45 + z), .068, t, .083)           # vita e torace
    capsule((lean, -.062, .485 + z), (lean, .062, .485 + z), .05, t)
    rod((lean * .5, 0, .322 + z), (lean * .5, 0, .352 + z), .077, leather, .079, 18)
    box(lean * .5 + .076, 0, .324 + z, .012, .03, .028, mat('gold', (112, 88, 48), rough=.5, metal=.85))
    sphere(lean * .5 + .02, .085, .3 + z, .027, leather, 1.2)                     # scarsella
    if not civil and not armoured and kind not in ('bruto', 'predone'):
        box(lean * .7 + .082, 0, .27 + z, .008, .062, .215, trim, bevel=.004)     # tabarro
    if kind in ('arciere', 'cavaliere', 'incursore', 'signore'):
        cloak(lean, z, cloth(kind + 'cloak', {'arciere': (46, 70, 42), 'cavaliere': (150, 36, 36), 'incursore': (50, 30, 34), 'signore': (138, 26, 30)}[kind]),
              .03 if pose == 'walk' else 0)
    head = (lean + .01, 0, .605 + z)
    hair = random.choice((('br', (92, 58, 30)), ('bk', (38, 28, 22)), ('bl', (172, 128, 66)), ('gr', (150, 144, 132))))
    face(head, tone,
         beard=hair if kind in ('predone', 'bruto', 'lanciere', 'fromboliere') or (kind in ('uomo', 'operaio') and random.random() < .5) else None,
         hair=None if armoured or kind == 'arciere' else hair)
    sh_r, sh_l = (lean, -.108, .488 + z), (lean, .108, .488 + z)

    def arm(sh, elbow, hand):
        capsule(sh, elbow, .038, mail if armoured else t, .027)
        capsule(elbow, hand, .027, mail if armoured else (t if civil else leather), .018)
        sphere(*hand, .022, skin(tone) if not armoured else leather, 1.1)
        sphere(hand[0] + .016, hand[1], hand[2] + .006, .011, skin(tone))
        if armoured:
            sphere(*elbow, .029, steel())

    if kind in ('uomo', 'donna'):
        if kind == 'donna':
            sphere(head[0] - .016, 0, head[2] + .016, .07, cloth('scarf', (150, 128, 92)), 1.05)
            capsule((head[0] - .05, 0, head[2] - .02), (head[0] - .07, 0, head[2] - .09), .04, cloth('scarf', (150, 128, 92)), .012)
            box(.085, 0, .14 + z, .01, .09, .18, cloth('apron', (170, 158, 132)))
        elif hair[0] != 'gr':
            sphere(head[0] - .008, 0, head[2] + .042, .056, cloth('cap', (96, 74, 52)), .65)
        if carry == 'legno':
            for dz, dx in ((0, 0), (.055, .015), (.02, -.06)):
                capsule((dx - .02, -.2, .53 + dz + z), (dx - .02, .17, .53 + dz + z), .031, wood(1))
                sphere(dx - .02, -.205, .53 + dz + z, .027, wood(2), .9)
            arm(sh_r, (.04, -.16, .43 + z), (.01, -.13, .52 + z))
            arm(sh_l, (.03, .16, .38 + z), (.07 - swing * .5, .13, .32 + z))
        elif carry == 'sacco':
            sphere(-.1, -.01, .52 + z, .1, cloth('sack', (196, 176, 130)), 1.25)
            capsule((-.07, -.01, .62 + z), (-.04, -.01, .66 + z), .025, cloth('sack', (196, 176, 130)), .012)
            arm(sh_r, (.05, -.15, .48 + z), (-.03, -.07, .61 + z))
            arm(sh_l, (.03, .16, .38 + z), (.07 - swing * .5, .13, .32 + z))
        elif carry in ('pietra', 'cesto', 'armi'):
            hy = .34
            arm(sh_r, (.05, -.16, .36 + z), (.17, -.08, hy + z))
            arm(sh_l, (.05, .16, .36 + z), (.17, .08, hy + z))
            if carry == 'pietra':
                box(.19, 0, hy - .01 + z, .11, .16, .09, stone(1), bevel=.025)
            elif carry == 'armi':
                for k in (-.05, 0, .05):
                    rod((.18, k - .2, hy + .02 + z + k * .2), (.18, k + .2, hy + .02 + z - k * .2), .009, wood(2))
                    rod((.18, k + .2, hy + .02 + z - k * .2), (.18, k + .28, hy + .02 + z - k * .24), .02, steel(), .001, 6)
            else:
                capsule((.19, 0, hy - .03 + z), (.19, 0, hy + .02 + z), .07, mat('wicker', (150, 108, 56), noise=.6, scale=70, bump=1), .095)
                for k in range(5):
                    sphere(.19 + random.uniform(-.04, .04), random.uniform(-.05, .05), hy + .06 + z, .032,
                           mat('bread', (196, 134, 66), noise=.3), .75)
        else:
            arm(sh_r, (-.02 - swing * .4, -.15, .38 + z), (.01 - swing * .7, -.14, .28 + z))
            arm(sh_l, (-.02 + swing * .4, .15, .38 + z), (.01 + swing * .7, .14, .28 + z))
        return head

    strike = phase if pose == 'attack' else 0.0
    gold = mat('gold', (112, 88, 48), rough=.5, metal=.85)
    bright = mat('plate', (116, 118, 121), rough=.4, metal=1.0)
    if armoured:
        for k in (-1, 1):                                                                  # spallacci piccoli, sotto la sopravveste
            sphere(lean, k * .112, .5 + z, .04, bright, .7)
            sphere(lean, k * .125, .482 + z, .034, bright, .7)
        cross = cloth('emblem' + kind, (170, 138, 66) if kind == 'cavaliere' else (120, 36, 32))
        box(lean + .083, 0, .385 + z, .012, .022, .12, cross, (0, .06, 0), .003)
        box(lean + .085, 0, .45 + z, .012, .075, .022, cross, (0, .06, 0), .003)
        capsule((lean, 0, .52 + z), (lean, 0, .56 + z), .05, mail, .044)                    # camaglio
    else:
        rod((lean * .5 + .07, -.075, .34 + z), (lean + .06, .07, .52 + z), .011, leather)    # bandoliera
        sphere(lean * .7 + .085, 0, .43 + z, .013, gold)
        for k in (-1, 1):
            sphere(lean, k * .112, .505 + z, .046, leather, .62)                             # spalline di cuoio
            sphere(lean + .03, k * .12, .515 + z, .007, iron())
        rod((lean, 0, .53 + z), (lean, 0, .552 + z), .045, leather, .038, 16)                # colletto
    if kind == 'bruto':
        for k in (-1, 1):
            for j in range(3):
                rod((lean + .03 - j * .035, k * .13, .53 + z), (lean + .03 - j * .05, k * .185, .6 + z), .016, iron(), .001, 6)
    if kind == 'predone':
        for a in range(14):
            ang = a * math.tau / 14
            sphere(lean + math.cos(ang) * .06, math.sin(ang) * .085, .525 + z, .024,
                   mat('fur', (104, 82, 58), noise=.6, scale=55, bump=1), .8)
    if kind == 'arciere':
        sphere(head[0] - .012, 0, head[2] + .022, .075, cloth('hood', (48, 74, 46)), .85)
        hand = (.21, .03, .48 + z) if pose == 'attack' else (.1 - swing * .4, .15, .33 + z)
        arm(sh_l, (hand[0] * .5, .14, hand[2] - .01), hand)
        pull = pose == 'attack' and strike < .5
        draw = ((.1, -.02, .49 + z) if strike < .3 else (.02, -.05, .5 + z)) if pull else ((-.05, -.13, .53 + z) if strike == 1 else (.06, -.15, .4 + z)) if pose == 'attack' else (.11 + swing * .5, -.13, .32 + z)
        arm(sh_r, (draw[0] - .07, -.17, draw[2] + .03), draw)
        pts = []
        for i in range(9):
            a = -1.25 + i * 2.5 / 8
            pts.append((hand[0] + math.cos(a) * .09 - .06, hand[1], hand[2] + math.sin(a) * .24))
        for a, b in zip(pts, pts[1:]):
            rod(a, b, .011, wood(2))
        mid = draw if pull else (pts[0][0], hand[1], hand[2])
        if pull:
            rod(draw, (hand[0] + .06, hand[1], hand[2]), .005, wood(0))                  # freccia incoccata
        for end in (pts[0], pts[-1]):
            rod(end, mid, .0025, mat('string', (220, 215, 200)))
        rod((-.1, -.04, .33 + z), (-.12, .05, .55 + z), .035, leather)
        for k in range(3):
            rod((-.115, .02 + k * .018, .5 + z), (-.14, .05 + k * .02, .66 + z), .005, wood(0))
    elif kind == 'geniere':
        sphere(head[0] - .006, 0, head[2] + .026, .072, leather, .82)
        rod((head[0], 0, head[2] + .014), (head[0], 0, head[2] + .028), .086, iron(), .082, 16)
        sphere(head[0] + .07, 0, head[2] + .035, .014, mat('lit', (240, 190, 100), emit=(255, 190, 90)))
        hit = pose == 'attack'
        hand = blow((-.03, -.15, .64 + z), (.2, -.1, .3 + z), strike) if hit else (.08 + swing * .5, -.16, .34 + z)
        tipv = arc((-.2, 0, .14), (.2, 0, -.16), strike) if hit else Vector((.1, 0, .24))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .04, -.17, (hand[2] + sh_r[2]) / 2 - .03), hand)
        h = Vector(hand)
        tip = h + tipv
        rod(h - tipv * .3, tip, .012, wood(1))                                   # piccone
        side = Vector((tipv.z, 0, -tipv.x)).normalized() * .11
        rod(tip, tip + side, .02, iron(), .003, 8)
        rod(tip, tip - side, .02, iron(), .006, 8)
        arm(sh_l, (.02, .17, .38 + z), (.08, .13, .32 + z))
        box(lean - .09, 0, .36 + z, .07, .14, .15, leather, bevel=.02)            # zaino
    elif kind == 'scalatore':
        sphere(head[0] - .006, 0, head[2] + .024, .07, leather, .8)
        foot_ = Vector((-.38, 0, .5 + z)).lerp(Vector((.3, 0, .02)), strike)
        top = Vector((.42, 0, .74 + z)).lerp(Vector((.12, 0, 1.0)), strike)
        side = Vector((0, .085, 0))
        for k in (-1, 1):
            rod(foot_ + side * k, top + side * k, .016, wood(1))
        for j in range(1, 8):
            c = foot_.lerp(top, j / 8)
            rod(c - side, c + side, .01, wood(2))
        mid = foot_.lerp(top, .55)
        arm(sh_r, (mid.x * .4, -.18, (mid.z + sh_r[2]) / 2), (mid.x, -.09, mid.z))
        arm(sh_l, (mid.x * .4, .18, (mid.z + sh_l[2]) / 2), (mid.x, .09, mid.z))
    elif kind == 'lanciere':
        sphere(head[0] - .004, 0, head[2] + .024, .073, steel(), .85)
        rod((head[0], 0, head[2] + .018), (head[0], 0, head[2] + .03), .095, steel(), .09, 16)
        sphere(lean + .02, 0, .45 + z, .082, mail, 1.1)
        thrust = strike * .22
        hand = (.06 + thrust, -.14, .38 + z)
        arm(sh_r, (-.02 + thrust * .5, -.17, .37 + z), hand)
        tilt = .9 * strike
        a = Vector((hand[0] - .12 * tilt, hand[1], hand[2] - .34 + .28 * tilt))
        b = Vector((hand[0] + .08 + .4 * tilt, hand[1], hand[2] + .55 - .42 * tilt))
        rod(a, b, .013, wood(0))
        rod(b, b + (b - a).normalized() * .11, .03, steel(), .001, 6)
        arm(sh_l, (.04, .17, .39 + z), (.12, .13, .37 + z))
        rod((.14, .14, .37 + z), (.165, .15, .37 + z), .14, mat('shieldb', (62, 66, 78)), .14, 20)
        sphere(.17, .153, .37 + z, .035, steel())
    elif kind == 'predone':
        sphere(head[0] - .006, 0, head[2] + .028, .07, leather, .8)
        for s in (-1, 1):
            rod((head[0], s * .06, head[2] + .04), (head[0], s * .12, head[2] + .1), .018, mat('horn', (206, 196, 170)), .001)
        if pose == 'attack':
            hand = blow((-.04, -.15, .68 + z), (.22, -.11, .4 + z), strike)
            tipv = arc((-.2, 0, .1), (.18, 0, -.14), strike)
        else:
            hand = (.06 + swing * .5, -.16, .33 + z)
            tipv = Vector((.14, 0, .2))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .05, -.17, (hand[2] + sh_r[2]) / 2 - .03), hand)
        h, tip = Vector(hand), Vector(hand) + tipv
        rod(h, tip, .012, wood(1))
        box(tip.x, tip.y, tip.z - .05, .075, .018, .1, iron(), (0, math.atan2(tipv.x, tipv.z), 0))
        arm(sh_l, (.03, .17, .39 + z), (.1, .14, .36 + z))
        rod((.12, .15, .36 + z), (.145, .16, .36 + z), .12, wood(0), .12, 18)
        sphere(.15, .163, .36 + z, .03, iron())
    elif kind == 'balestriere':
        sphere(head[0] - .004, 0, head[2] + .03, .07, steel(), .8)
        rod((head[0], 0, head[2] + .022), (head[0], 0, head[2] + .034), .11, steel(), .1, 16)
        up = pose == 'attack'
        hand = ((.17, -.02, .47 + z) if .3 < strike < .5 else (.13, -.02, .49 + z) if strike == 1 else (.15, -.03, .42 + z)) if up else (.1, -.05, .34 + z)
        arm(sh_r, (.04, -.17, hand[2] - .03), (hand[0] - .08, hand[1], hand[2]))
        arm(sh_l, (.1, .12, hand[2] - .03), hand)
        h = Vector(hand)
        rod(h + Vector((-.14, 0, 0)), h + Vector((.14, 0, 0)), .02, wood(1))
        for s in (-1, 1):
            rod(h + Vector((.13, 0, .01)), h + Vector((.07, s * .15, .01)), .012, iron(), .006)
            rod(h + Vector((.07, s * .15, .01)), h + Vector((.02 if up and phase < .5 else .12, 0, .01)), .0025, mat('string', (220, 215, 200)))
    elif kind == 'picchiere':
        sphere(head[0] - .004, 0, head[2] + .028, .072, steel(), .8)
        rod((head[0], 0, head[2] + .05), (head[0], 0, head[2] + .11), .014, steel(), .002)
        sphere(lean + .025, 0, .46 + z, .08, leather, 1.15)
        thrust = strike * .18
        lower = min(1.0, .55 + strike) if pose == 'attack' else 0.0
        hand = (.06 + thrust, -.13, .4 + z)
        direction = Vector((.25 + .75 * lower, 0, 1 - .85 * lower)).normalized()
        a = Vector(hand) - direction * .35
        b = Vector(hand) + direction * .85
        rod(a, b, .012, wood(2))
        rod(b, b + direction * .12, .028, steel(), .001, 6)
        arm(sh_r, (-.02, -.17, .36 + z), hand)
        arm(sh_l, (.1, .08, .36 + z), tuple(Vector(hand) + direction * .16))
    elif kind in ('spadaccino', 'cavaliere', 'signore'):
        rod((head[0], 0, head[2] - .075), (head[0], 0, head[2] + .045), .07, bright, .074, 20)   # elmo a staio
        rod((head[0], 0, head[2] + .045), (head[0], 0, head[2] + .08), .074, bright, .046, 20)
        box(head[0] + .068, 0, head[2] + .008, .014, .1, .011, dark(), bevel=0)
        box(head[0] + .073, 0, head[2] - .07, .008, .013, .13, iron(), bevel=.002)
        rod((head[0], 0, head[2] + .04), (head[0], 0, head[2] + .05), .0755, iron(), .0755, 20)
        for j in range(3):
            for k in (-1, 1):
                sphere(head[0] + .069, k * .026, head[2] - .02 - j * .015, .004, dark())
        if pose == 'attack':
            hand = blow((-.03, -.16, .67 + z), (.23, -.12, .4 + z), strike)
            blade = arc((-.22, 0, .16), (.24, 0, -.1), strike)
        else:
            hand = (.09 + swing * .4, -.16, .34 + z)
            blade = Vector((.13, 0, .24))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .04, -.18, (hand[2] + sh_r[2]) / 2 - .03), hand)
        h = Vector(hand)
        rod(h, h + blade, .017, steel(), .003, 6)
        rod(h + Vector((0, -.045, .005)), h + Vector((0, .045, .005)), .012, mat('gold', (112, 88, 48), rough=.5, metal=.85))
        arm(sh_l, (.03, .17, .39 + z), (.11, .14, .38 + z))
        shield = mat('shieldk' + kind, (52, 58, 78) if kind == 'cavaliere' else (150, 142, 124))
        box(.14, .165, .26 + z, .03, .17, .22, shield, (0, 0, .15), .012)
        prim('cone', shield, (.14, .165, .215 + z), (.085, .016, .09), (math.pi, 0, math.pi / 2), smooth=False, vertices=3, radius1=1, depth=1)
        emblem = cloth('emblem' + kind, (170, 138, 66) if kind == 'cavaliere' else (150, 38, 34))
        box(.158, .1655, .28 + z, .008, .03, .18, emblem, (0, 0, .15), .003)
        box(.158, .1655, .385 + z, .008, .14, .03, emblem, (0, 0, .15), .003)
        sphere(.162, .168, .37 + z, .028, steel())
        if kind == 'signore':
            # corona sull'elmo e collo di pelliccia
            rod((head[0], 0, head[2] + .028), (head[0], 0, head[2] + .06), .082, gold, .084, 20)
            for a in range(8):
                ang = a * math.tau / 8
                x, y = head[0] + math.cos(ang) * .083, math.sin(ang) * .083
                rod((x, y, head[2] + .055), (x, y, head[2] + .105), .014, gold, .004, 6)
            for a in range(14):
                ang = a * math.tau / 14
                sphere(lean + math.cos(ang) * .075, math.sin(ang) * .115, .535 + z, .03, mat('fur', (104, 82, 58), noise=.6, scale=55, bump=1), .8)
        if kind == 'cavaliere':
            rod((head[0] - .02, 0, head[2] + .08), (head[0] - .09, 0, head[2] + .15), .03, cloth('plume', (200, 60, 50)), .004)
    elif kind == 'fromboliere':
        sphere(head[0] - .012, 0, head[2] + .022, .068, mat('hair', (92, 58, 30), noise=.5, scale=60), .85)
        if pose == 'attack' and strike < .5:
            hand = (-.06, -.14, .72 + z)
            pouch = Vector((-.24, -.06, .72 + z)) if strike < .3 else Vector((.08, -.02, .84 + z))
        elif pose == 'attack':
            hand = (.2, -.1, .55 + z) if strike == 1 else (.17, -.12, .42 + z)
            pouch = Vector((.34, -.08, .66 + z)) if strike == 1 else Vector((.22, -.13, .24 + z))
        else:
            hand = (.05 + swing * .5, -.16, .33 + z)
            pouch = Vector((.07 + swing * .5, -.17, .14 + z))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .04, -.18, (hand[2] + sh_r[2]) / 2), hand)
        arm(sh_l, (.02, .17, .38 + z), (.08 - swing * .4, .15, .33 + z))
        rod(hand, pouch, .004, leather)
        if strike < .5:
            sphere(*pouch, .026, stone(1))
        sphere(-.04, .11, .33 + z, .055, leather)
    elif kind == 'incursore':
        sphere(head[0] - .01, 0, head[2] + .022, .074, cloth('turban', (60, 40, 40)), .9)
        hand = blow((-.04, -.16, .68 + z), (.22, -.13, .38 + z), strike) if pose == 'attack' else (.08, -.16, .36 + z)
        blade = arc((-.2, 0, .12), (.2, 0, -.12), strike) if pose == 'attack' else Vector((.16, 0, .18))
        arm(sh_r, ((hand[0] + sh_r[0]) / 2 - .04, -.18, (hand[2] + sh_r[2]) / 2 - .02), hand)
        h = Vector(hand)
        rod(h, h + blade * .6, .013, steel(), .02, 6)
        rod(h + blade * .6, h + blade + Vector((.02, 0, .03)), .02, steel(), .002, 6)
        arm(sh_l, (.04, .17, .39 + z), (.12, .1, .36 + z))
    elif kind == 'bruto':
        for a in range(12):
            ang = a * math.tau / 12
            sphere(lean - .01 + math.cos(ang) * .055, math.sin(ang) * .1, .5 + z, .042, mat('fur', (104, 82, 58), noise=.6, scale=55, bump=1), .9)
        if pose == 'attack':
            a = Vector(blow((.04, -.04, .55 + z), (.06, 0, .42 + z), strike))
            b = a + arc((-.24, 0, .31), (.3, 0, -.22), strike)
        else:
            a, b = Vector((.11 + swing * .4, -.08, .3 + z)), Vector((-.06, -.16, .7 + z))
        rod(a + (a - b) * .1, b, .018, wood(1))
        box(b.x, b.y, b.z - .06, .11, .16, .11, iron(), bevel=.02)
        arm(sh_r, (a.x * .4, -.19, (a.z + sh_r[2]) / 2 - .03), tuple(a))
        arm(sh_l, (a.x * .5 + .04, .16, (a.z + sh_l[2]) / 2 - .05), tuple(a.lerp(b, .25)))
    else:   # operaio
        sphere(head[0] - .008, 0, head[2] + .025, .068, mat('straw', (136, 114, 74), noise=.4, scale=50), .7)
        rod((head[0], 0, head[2] + .025), (head[0], 0, head[2] + .037), .1, mat('straw', (136, 114, 74)), .095, 16)
        hand = [(-.03, -.1, .72), (.16, -.08, .56), (.23, -.06, .25)][int(phase)]
        arm(sh_r, ((hand[0]) * .4, -.16, hand[2] - .08), hand)
        arm(sh_l, (hand[0] * .4, .14, hand[2] - .08), (hand[0], -.02, hand[2]))
        d = [Vector((-.14, 0, .12)), Vector((.12, 0, .14)), Vector((.16, 0, -.08))][int(phase)]
        h = Vector(hand)
        rod(h, h + d, .012, wood(2))
        box((h + d).x, (h + d).y, (h + d).z - .035, .09, .025, .07, iron(), (0, math.atan2(d.x, d.z), 0))
    return head

def m_ariete(phase, attack):
    for x in (-.3, .3):
        for y in (-.24, .24):
            rod((x, y - .035, .13), (x, y + .035, .13), .13, wood(1), verts=16)
            rod((x, y - .045, .13), (x, y + .045, .13), .04, iron())
            for k in range(3):
                a = phase * math.tau / 3 + k * math.tau / 6
                d = Vector((math.cos(a), 0, math.sin(a))) * .115
                c = Vector((x, y + (.04 if y > 0 else -.04), .13))
                rod(c - d, c + d, .012, wood(2))
    for y in (-.17, .17):
        box(0, y, .13, .85, .07, .08, wood(0))
        for x in (-.34, .34):
            rod((x, y * 1.15, .18), (x * .7, y, .62), .032, wood(1))
    sw = attack * .2
    rod((-.42 + sw, 0, .34), (.45 + sw, 0, .34), .085, wood(2), verts=14)
    rod((.45 + sw, 0, .34), (.58 + sw, 0, .34), .105, iron(), .06, 14)
    for x in (-.2, .2):
        rod((x, 0, .66), (x + sw, 0, .36), .008, dark())
    for side in (-1, 1):
        for i in range(12):
            x = -.42 + i * .076
            rod((x, 0, .76), (x, side * .3, .54), .04, wood(i % 3), verts=7)
    rod((-.46, 0, .77), (.46, 0, .77), .035, wood(1))

# ---------------------------------------------------------------- cavalleria e macchine
def scaled(f, k, offset=(0, 0, 0)):
    """Applica scala e traslazione a ciò che f crea."""
    start = len(OBJS)
    f()
    bpy.context.view_layer.update()
    t = Matrix.Translation(offset) @ Matrix.Scale(k, 4)
    for o in OBJS[start:]:
        o.matrix_world = t @ o.matrix_world

def horse(coat, barding, pose, phase):
    start = len(OBJS)
    mare(coat, barding, pose, phase)
    sculpt(start, voxel=.009)

def mare(coat, barding, pose, phase):
    hide = mat('hide' + coat[0], coat[1], rough=.55, noise=.35, scale=9)
    mane = mat('mane', (34, 26, 20), noise=.5, scale=60)
    nod = math.sin(phase * math.tau) * .015 if pose == 'walk' else 0
    prim('uv_sphere', hide, (0, 0, .43), (.25, .108, .125), segments=20, ring_count=12, radius=1)
    sphere(.17, 0, .435, .115, hide, 1.1)                                          # petto
    sphere(-.19, 0, .45, .12, hide, 1.02)                                          # groppa
    for i, (x, y) in enumerate(((.18, .062), (.18, -.062), (-.2, .066), (-.2, -.066))):
        off = (0, .5, .5, 0)[i]
        a = math.sin((phase + off) * math.tau) * .11 if pose == 'walk' else 0
        up = max(0, math.cos((phase + off) * math.tau)) * .07 if pose == 'walk' else 0
        back = 0 if i < 2 else .03                                                 # il garretto piega all'indietro
        knee = (x + a * .5 - back, y, .215 + up * .5)
        fetlock, foot = (x + a - back * .4, y, .055 + up), (x + a + .012, y, .02 + up)
        capsule((x, y * .9, .4), knee, .068 if i > 1 else .055, hide, .028)
        sphere(*knee, .031, hide, 1.15)
        capsule(knee, fetlock, .023, hide, .019)
        sphere(*fetlock, .025, hide)
        rod((foot[0] + .006, y, foot[2] - .02), (foot[0], y, foot[2] + .018), .032, dark(), .024, 12)
    capsule((.2, 0, .47), (.3, 0, .6), .09, hide, .068)                            # collo arcuato
    capsule((.3, 0, .6), (.35, 0, .7 + nod), .068, hide, .05)
    capsule((.36, 0, .705 + nod), (.43, 0, .645 + nod), .05, hide, .038)           # testa
    capsule((.43, 0, .645 + nod), (.5, 0, .575 + nod), .037, hide, .029)
    sphere(.385, 0, .665 + nod, .044, hide)
    for s in (-.026, .026):
        rod((.35, s, .735 + nod), (.348, s * 1.15, .795 + nod), .016, hide, .003, 8)
        sphere(.415, s * 1.45, .685 + nod, .0075, dark())
        sphere(.515, s * .5, .572 + nod, .005, dark())
    for i in range(7):                                                             # criniera
        f = i / 6
        x, h = .17 + f * .17, .56 + f * .2 + nod * f
        capsule((x, 0, h), (x - .02, .045, h - .075), .02, mane, .01)
    capsule((-.29, 0, .5), (-.34, 0, .38), .03, mane, .036)
    capsule((-.34, 0, .38), (-.36, 0, .16), .036, mane, .012)
    strap = mat('leather', (86, 56, 34))
    rod((.45, -.036, .625 + nod), (.45, .036, .625 + nod), .012, strap)
    for s in (-1, 1):
        rod((.45, s * .036, .625 + nod), (.36, s * .05, .74 + nod), .006, strap)
        rod((.46, s * .036, .61 + nod), (.1, s * .07, .6), .005, strap)            # redini
    if barding:
        blue = cloth('barding', barding)
        n, rows = 60, 6
        verts, faces = [], []
        for j in range(rows):                                                      # gualdrappa
            f = j / (rows - 1)
            for i in range(n):
                a = i / n * math.tau
                ripple = 1 + math.sin(a * 13) * .05 * f
                swell = min(1, .72 + f * 1.4)
                verts.append((-.01 + math.cos(a) * (.335 + .02 * f) * ripple * swell, math.sin(a) * (.148 + .02 * f) * ripple * swell, .59 - f * .36 - abs(math.cos(a)) * .02))
        for j in range(rows - 1):
            for i in range(n):
                k = (i + 1) % n
                faces.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
        faces += [tuple(range(n)), tuple(reversed(range((rows - 1) * n, rows * n)))]
        link(mesh_from('barding', verts, faces), blue, (0, 0, 0))
        capsule((.2, 0, .5), (.31, 0, .63), .12, blue, .088)
    box(-.02, 0, .55, .19, .17, .04, strap, bevel=.015)
    for s in (-.14, .14):
        rod((0, s * .7, .55), (.05, s, .4), .042, cloth('hose', (74, 58, 44)), .034)
        rod((.05, s, .4), (.02, s, .28), .034, mat('boot', (52, 36, 24)), .024)
        capsule((.02, s, .275), (.075, s, .265), .02, mat('boot', (52, 36, 24)), .016)

def mounted(kind, pose, phase):
    k = .92
    if kind == 'cavaliere':
        horse(('w', (122, 114, 104)), (46, 58, 112), pose, phase)
    else:
        horse(('b', (82, 56, 38)), None, pose, phase)
    bob = abs(math.cos(phase * math.tau)) * .025 if pose == 'walk' else 0
    scaled(lambda: person(kind, 'attack' if pose == 'attack' else 'idle', phase if pose == 'attack' else 0, mounted=True),
           k, (-.02, 0, .3 + bob))

def wheels(phase, xs, y, r):
    for x in xs:
        for s in (-y, y):
            rod((x, s - .035, r), (x, s + .035, r), r, wood(1), verts=16)
            rod((x, s - .048, r), (x, s + .048, r), r * .3, iron())
            for k in range(3):
                a = phase * math.tau / 3 + k * math.tau / 6
                d = Vector((math.cos(a), 0, math.sin(a))) * r * .85
                c = Vector((x, s + (.04 if s > 0 else -.04), r))
                rod(c - d, c + d, .012, wood(2))

def crewman(x, y, kind='operaio'):
    scaled(lambda: person(kind, 'idle'), .85, (x, y, 0))

def m_balista(phase, attack):
    wheels(phase, (-.18,), .2, .12)
    rod((.2, 0, 0), (.12, 0, .2), .03, wood(0))
    box(-.04, 0, .2, .56, .09, .06, wood(1))
    box(.2, 0, .2, .07, .42, .12, wood(0))
    for s in (-.18, .18):
        rod((.2, s, .14), (.2, s, .38), .035, iron())
        tip = (.1 + attack * .16, s * 1.9, .27)
        rod((.2, s, .28), tip, .022, wood(2), .012)
        rod(tip, (-.2 + .38 * attack, 0, .28), .004, mat('string', (220, 215, 200)))
    if not attack:
        rod((-.2, 0, .285), (.34, 0, .285), .012, wood(2))
        rod((.34, 0, .285), (.44, 0, .285), .03, steel(), .001, 6)
    crewman(-.4, .1)

def m_carovana(phase, attack):
    wheels(phase, (-.3,), .22, .15)
    box(-.3, 0, .2, .56, .34, .06, wood(1))
    for s in (-.16, .16):
        box(-.3, s, .25, .58, .035, .13, wood(0))
        rod((-.05, s * .7, .2), (.36, s * .55, .3), .016, wood(2))                # stanghe
    canvas = cloth('telone', (196, 180, 142))
    for x, y, r in ((-.43, .06, .11), (-.3, -.07, .12), (-.17, .05, .1)):
        sphere(x, y, .36, r, canvas, .85)
    barrel(-.47, -.08)
    scaled(lambda: horse(('b', (104, 68, 42)), None, 'walk' if phase else 'idle', phase), .78, (.34, 0, 0))
    crewman(-.05, .36, 'uomo')

def m_catapulta(phase, attack, colour=(124, 50, 36)):
    wheels(phase, (-.27, .27), .23, .11)
    for s in (-.17, .17):
        box(0, s, .11, .78, .07, .08, wood(0))
        rod((.1, s, .18), (.02, s, .52), .035, wood(1))
        rod((.3, s, .18), (.02, s, .5), .028, wood(1))
    rod((.02, -.2, .46), (.02, .2, .46), .035, wood(2))
    rod((0, -.16, .2), (0, .16, .2), .055, mat('rope', (168, 140, 90), scale=60, noise=.4))
    end = Vector((0, 0, .2)) + arc((-.46, 0, .04), (.3, 0, .6), attack)
    rod((0, 0, .2), end, .035, wood(2), .028)
    sphere(end.x, end.y, end.z, .075, wood(0), .6)
    if not attack:
        sphere(end.x, end.y, end.z + .06, .065, stone(0))
    box(-.36, .0, .11, .07, .36, .07, wood(1))
    rod((.36, .17, .19), (.36, .17, .55), .01, wood(1))
    box(.42, .17, .44, .13, .012, .09, cloth('flag' + str(colour[0]), colour), bevel=0)
    crewman(-.5, -.2)

def m_trabucco(phase, attack):
    wheels(phase, (-.3, .3), .28, .09)
    for s in (-.22, .22):
        box(0, s, .09, .95, .08, .09, wood(0))
        rod((-.3, s, .17), (0, s * .6, 1.05), .04, wood(1))
        rod((.3, s, .17), (0, s * .6, 1.05), .04, wood(1))
    rod((0, -.18, 1.0), (0, .18, 1.0), .04, iron())
    pivot = Vector((0, 0, 1.0))
    arm = arc((-.78, 0, -.62 + 1e-6), (.75, 0, .6), attack) if attack else Vector((-.78, 0, -.62))
    tip = pivot + arm
    short = pivot - arm * .32
    rod(short, tip, .045, wood(2), .025)
    box(short.x, 0, short.z - .26, .24, .26, .22, wood(0), bevel=.02)
    for z in (.21, .05):
        box(short.x, 0, short.z - z, .26, .28, .025, iron())
    rod(short, (short.x, 0, short.z - .08), .012, iron())
    pouch = tip + (Vector((.1, 0, .16)) if attack else Vector((.3, 0, -.06)))
    rod(tip, pouch, .006, mat('rope', (168, 140, 90)))
    if not attack:
        sphere(pouch.x, pouch.y, pouch.z, .075, stone(1))
    crewman(-.45, .38)
    crewman(.45, -.38)

def m_torreassedio(phase):
    wheels(phase, (-.25, .25), .33, .13)
    for x in (-.28, .28):
        for y in (-.26, .26):
            rod((x, y, .13), (x * .72, y * .72, 1.55), .04, wood(1))
    hide = mat('hides', (128, 96, 66), noise=.5, scale=18, bump=.8)
    for k, z in enumerate((.16, .62, 1.08)):
        w = .58 - k * .06
        box(0, 0, z, w, w - .03, .05, wood(0))
        for i in range(6):
            y = -w / 2 + .06 + i * (w - .12) / 5
            box(w / 2 - .02, y, z + .05, .035, (w - .08) / 6, .4, wood(i % 3))
            box(y, -w / 2 + .03, z + .05, (w - .08) / 6, .035, .4, wood((i + 1) % 3) if k != 1 else hide)
    box(0, 0, 1.52, .5, .48, .05, wood(2))
    for x in (-.21, -.07, .07, .21):
        for y in (-.21, .21):
            box(x, y, 1.57, .09, .05, .12, wood(1))
    box(.3, 0, 1.57, .04, .34, .2, wood(2), (0, .5, 0))
    rod((-.18, 0, 1.55), (-.18, 0, 2.0), .012, wood(1))
    box(-.09, 0, 1.86, .17, .012, .11, cloth('flag150', (150, 40, 34)), bevel=0)

def m_rampa():
    for side in (0, 1, 2, 3):
        a = side * math.pi / 2
        r = Matrix.Rotation(a, 3, 'Z')
        for s in (-.13, .13):
            rod(r @ Vector((.6, s, 0)), r @ Vector((.22, s, .68)), .022, wood(0))
        for i in range(1, 7):
            f = i / 7
            rod(r @ Vector((.6 - .38 * f, -.13, .68 * f)), r @ Vector((.6 - .38 * f, .13, .68 * f)), .015, wood(2))

def m_officina():
    cx, cy = .5, -.5
    pad(cx, cy, .92, mat('dirtpad', (96, 78, 58), rough=1))
    for x in (-.75, .15):
        for y in (-.2, .72):
            rod((cx + x, cy + y, 0), (cx + x, cy + y, .72), .05, wood(1))
    shell(cx - .8, cy + .66, cx + .2, cy + .8, 0, .66, t=.09)
    hiproof(cx - .9, cy - .34, cx + .3, cy + .88, .72, .42, THATCH, rows=10)
    box(cx - .3, cy + .2, 0, .55, .28, .26, wood(0))
    for k in range(3):                       # travi
        rod((cx - .55, cy - .55 - k * .12, .05), (cx + .5, cy - .5 - k * .12, .05), .045, wood(k))
    wx = cx + .55
    rod((wx, cy + .25, .26), (wx + .07, cy + .25, .26), .26, wood(1), verts=20)
    rod((wx - .01, cy + .25, .26), (wx + .08, cy + .25, .26), .06, iron())
    for k in range(4):
        d = Vector((0, math.cos(k * math.pi / 4), math.sin(k * math.pi / 4))) * .23
        rod(Vector((wx + .08, cy + .25, .26)) - d, Vector((wx + .08, cy + .25, .26)) + d, .016, wood(2))
    box(cx + .55, cy - .25, 0, .16, .1, .14, iron(), bevel=.02)
    box(cx + .55, cy - .25, .14, .26, .12, .06, iron(), bevel=.02)
    barrel(cx - .72, cy - .66)
    barrel(cx - .52, cy - .72)
    banner_pole(cx + .66, cy + .7, 0, .9)
    box(cx + .76, cy + .7, .68, .18, .012, .14, cloth('flag196', (124, 50, 36)), bevel=0)

# ---------------------------------------------------------------- scena e render
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.denoising_prefilter, sc.cycles.denoising_quality = 'FAST', 'BALANCED'
    sc.cycles.max_bounces = 5
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = .55
    sc.render.use_persistent_data = True
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    # cielo vero, senza il disco del sole: quello lo fa la luce qui sotto, sempre dalla stessa parte
    nt = w.node_tree
    sky, cap = nt.nodes.new('ShaderNodeTexEnvironment'), nt.nodes.new('ShaderNodeVectorMath')
    sky.image = bpy.data.images.load(assets.hdri('kloofendal_48d_partly_cloudy_puresky'))
    cap.operation = 'MINIMUM'
    cap.inputs[1].default_value = (1.6, 1.6, 1.6)
    nt.links.new(sky.outputs['Color'], cap.inputs[0])
    nt.links.new(cap.outputs['Vector'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = .75
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 4.2
    sun.color = (1.0, 0.92, 0.8)
    sun.angle = math.radians(1.5)
    o = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(o)
    # luce da sinistra in alto: ombre verso destra
    o.rotation_euler = Vector((-.45, -.62, 1.0)).to_track_quat('Z', 'Y').to_euler()
    back = bpy.data.lights.new('rim', 'SUN')
    back.energy = 0
    back.color = (.72, .84, 1.0)
    back.use_shadow = False
    r = bpy.data.objects.new('rim', back)
    sc.collection.objects.link(r)
    r.rotation_euler = Vector((-.55, .75, .5)).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    plane = mesh_from('ground', [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('ground', plane)
    sc.collection.objects.link(g)
    g.is_shadow_catcher = True

def clear():
    for o in OBJS:
        bpy.data.objects.remove(o)
    OBJS.clear()
    for me in LOOSE:
        bpy.data.meshes.remove(me)
    LOOSE.clear()

def render(path, w, h, ox, oy, res=1.0):
    """Immagine w×h in cui l'origine del mondo cade nel pixel (ox, oy)."""
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    cam = sc.camera
    cam.data.ortho_scale = max(w, h) / (PPU * res)
    centre = RIGHT * ((w / 2 - ox) / (PPU * res)) + UP * ((oy - h / 2) / (PPU * res))
    # i soldati hanno un controluce che ne stacca il profilo dal terreno
    bpy.data.objects['rim'].data.energy = .7 if LIVE else 0.0
    cam.location = centre + VIEW * 12
    cam.rotation_euler = VIEW.to_track_quat('Z', 'Y').to_euler()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

def jobs():
    """(nome, larghezza, altezza, ox, oy, funzione)"""
    out = []
    def add(n, w, h, ox, oy, f, margin=90, res=HERO):      # margine per le ombre
        k = K * res
        out.append((n, round((w + 2 * margin) * k), round((h + 2 * margin) * k),
                    round((ox + margin) * k), round((oy + margin) * k), f, res))
    add('rocca', 700, 500, 220, 260, m_rocca, margin=140)
    add('casa', 480, 320, 116, 180, m_casa)
    add('boscaiolo', 480, 300, 116, 160, m_boscaiolo)
    add('cava', 480, 300, 116, 160, m_cava)
    add('orto', 440, 240, 116, 100, m_orto)
    add('caserma', 480, 340, 116, 200, m_caserma)
    add('torre', 480, 420, 116, 290, m_torre)
    add('officina', 480, 320, 116, 180, m_officina)
    add('rampa', 290, 176, 90, 112, m_rampa)
    add('taverna', 480, 320, 116, 180, m_taverna)
    add('cappella', 480, 380, 116, 260, m_cappella)
    for n, f in (('arcaio', m_arcaio), ('lanciaio', m_lanciaio), ('fabbro', m_fabbro), ('miniera', m_miniera),
                 ('fattoria', m_fattoria), ('forno', m_forno), ('mercato', m_mercato)):
        add(n, 480, 340, 116, 200, f)
    add('campo', 780, 480, 330, 110, m_campo, margin=60, res=1.0)
    for k in range(16):
        add(f'fossato{k}', 150, 100, 75, 60, lambda k=k: m_fossato(k), margin=20)
    for k in (5, 10, 15, 0):
        add(f'ponte{k}', 150, 100, 75, 60, lambda k=k: m_ponte(k), margin=20)
        add(f'ponte{k}su', 170, 200, 85, 160, lambda k=k: m_ponte(k | 16), margin=90)
    for i in range(3):
        add(f'cespuglio{i}', 110, 90, 45, 62, lambda i=i: m_cespuglio(i), margin=25)
        add(f'canna{i}', 110, 120, 45, 92, lambda i=i: m_canna(i), margin=25)
    add('prigione', 480, 320, 116, 180, m_prigione)
    for n, f in (('granaio', m_granaio), ('villaggio', m_villaggio), ('dogana', m_dogana), ('scavo', m_scavo)):
        add(n, 480, 340, 116, 200, f)
    for i in range(3):
        add(f'macerie{i}', 150, 110, 75, 64, lambda i=i: m_macerie(i), margin=25)
    add('mulino', 480, 430, 116, 290, m_mulino)
    add('giardino', 290, 176, 90, 100, m_giardino)
    add('gogna', 290, 190, 90, 130, m_gogna)
    for i in range(3):
        add(f'palma{i}', 320, 340, 130, 295, lambda i=i: m_palma(i))
    for k in range(16):
        add(f'muro{k}', 290, 176, 90, 112, lambda k=k: m_muro(k))
    for a in (0, 1):
        add(f'porta{a}', 330, 200, 100, 130, lambda a=a: m_porta(a))
    for i in range(4):
        add(f'pino{i}', 280, 250, 86, 200, lambda i=i: m_pino(i))
    for i in range(2):
        add(f'quercia{i}', 320, 230, 106, 170, lambda i=i: m_quercia(i))
    for i in range(3):
        add(f'roccia{i}', 240, 150, 82, 88, lambda i=i: m_roccia(i))
    # unità: 8 direzioni. d = angolo nel piano di gioco, 0 = +gx, 2 = +gy
    frames = [('i', 'idle', 0)] + [(f'w{i}', 'walk', i / 8) for i in range(8)] + [(f'a{i}', 'attack', v) for i, v in enumerate((0, .45, 1, .7))]
    for kind in ('arciere', 'balestriere', 'lanciere', 'picchiere', 'spadaccino', 'predone', 'fromboliere', 'bruto', 'geniere', 'scalatore', 'signore'):
        k = 1.18 if kind == 'bruto' else 1.1 if kind == 'signore' else 1.0
        for d in range(8):
            for code, pose, ph in frames:
                add(f'{kind}_{d}_{code}', 230, 190, 100, 140,
                    lambda kind=kind, pose=pose, ph=ph, d=d, k=k: turned(d, lambda: scaled(lambda: person(kind, pose, ph), k)), margin=25, res=HERO)
        add(f'{kind}_dead', 200, 140, 100, 80, lambda kind=kind: lying(kind), margin=25, res=HERO)
        for i, v in enumerate((.3, .68)):
            add(f'{kind}_f{i}', 280, 220, 130, 150, lambda kind=kind, v=v: lying(kind, v), margin=25, res=HERO)
    for kind in ('cavaliere', 'incursore'):
        for d in range(8):
            for code, pose, ph in frames:
                add(f'{kind}_{d}_{code}', 280, 260, 130, 170,
                    lambda kind=kind, pose=pose, ph=ph, d=d: turned(d, lambda: mounted(kind, pose, ph)), margin=25, res=HERO)
        add(f'{kind}_dead', 200, 140, 100, 80, lambda kind=kind: lying(kind), margin=25, res=HERO)
        for i, v in enumerate((.3, .68)):
            add(f'{kind}_f{i}', 280, 220, 130, 150, lambda kind=kind, v=v: lying(kind, v), margin=25, res=HERO)
    engines = {
        'ariete': (m_ariete, 300, 220, 130, 150),
        'balista': (m_balista, 300, 220, 130, 150),
        'catapulta': (m_catapulta, 340, 500, 150, 420),
        'mangano': (lambda p, a: m_catapulta(p, a, (150, 40, 34)), 340, 500, 150, 420),
        'trabucco': (m_trabucco, 440, 400, 200, 290),
        'torreassedio': (lambda p, a: m_torreassedio(p), 380, 390, 160, 300),
        'carovana': (m_carovana, 380, 300, 170, 200),
    }
    for kind, (model, w, h, ox, oy) in engines.items():
        for d in range(8):
            for i in range(3):
                add(f'{kind}_{d}_w{i}', w, h, ox, oy, lambda model=model, d=d, i=i: turned(d, lambda: model(i / 3, 0)), margin=30)
            if kind not in ('torreassedio', 'carovana'):
                for i, v in enumerate((.5, 1)):
                    add(f'{kind}_{d}_a{i}', w, h, ox, oy, lambda model=model, d=d, v=v: turned(d, lambda: model(0, v)), margin=30)
    for carry in ('uomo', 'donna', 'legno', 'pietra', 'sacco', 'cesto', 'armi'):
        who = 'donna' if carry == 'donna' else 'uomo'
        for d in range(8):
            for code, pose, ph in frames[:9]:
                add(f'popolo_{carry}_{d}_{code}', 180, 160, 90, 118,
                    lambda who=who, pose=pose, ph=ph, d=d, carry=carry: turned(d, lambda: person(who, pose, ph, carry=carry)), margin=25)
    for who in ('uomo', 'donna'):
        add(f'popolo_{who}_dead', 200, 140, 100, 80, lambda who=who: lying(who), margin=25)
    for i in range(3):
        add(f'operaio_{i}', 200, 140, 70, 104, lambda i=i: turned(1, lambda: person('operaio', 'work', i)))
    return out

def turned(d, f):
    f()
    r = Matrix.Rotation(-d * math.pi / 4, 4, 'Z')
    bpy.context.view_layer.update()
    for o in OBJS:
        o.matrix_world = r @ o.matrix_world

def mix(a, b, f):
    return tuple(p + (q - p) * f for p, q in zip(a, b))

def arc(a, b, f):
    """Ruota da a verso b passando dall'alto: la traiettoria di un fendente."""
    a, b = Vector(a), Vector(b)
    p, q = math.atan2(a.z, a.x), math.atan2(b.z, b.x)
    if q > p:
        q -= math.tau
    t, n = p + (q - p) * f, a.length + (b.length - a.length) * f
    return Vector((math.cos(t) * n, a.y + (b.y - a.y) * f, math.sin(t) * n))

def blow(a, b, f):
    """La mano: come mix, ma alta e avanti a metà colpo."""
    x, y, z = mix(a, b, f)
    k = math.sin(f * math.pi) * .07
    return (x + k * .6, y, z + k)

def raise_walls():
    """Mura e porte in proporzione con soldati, case e torri."""
    bpy.context.view_layer.update()
    tall = Matrix.Scale(1.35, 4, (0, 0, 1))
    for o in OBJS:
        o.matrix_world = tall @ o.matrix_world

def lying(kind, f=1):
    person(kind, 'idle')
    bpy.context.view_layer.update()
    r = Matrix.Translation((-.25 * f, 0, .09 * f)) @ Matrix.Rotation(math.radians(88 * f), 4, 'Y')
    for o in OBJS:
        o.matrix_world = r @ o.matrix_world

# edificio -> caselle per lato
GROUNDED = {n: 2 for n in ('torre', 'casa', 'boscaiolo', 'cava', 'caserma', 'officina', 'taverna', 'arcaio', 'lanciaio',
                           'fabbro', 'miniera', 'fattoria', 'forno', 'mercato', 'mulino', 'cappella', 'prigione', 'granaio', 'villaggio', 'dogana', 'scavo')}

def clutter(size):
    """Erba e sassolini lungo il bordo: l'edificio non sembra appoggiato sul prato."""
    lo, hi = -.45, size - .55
    for _ in range(22 * size):
        along, out = random.uniform(lo, hi), random.uniform(-.04, .05)
        side = random.randrange(4)
        x, y = ((along, -(lo - out)), (along, -(hi + out)), (lo - out, -along), (hi + out, -along))[side]
        if random.random() < .7:
            tuft(x, y, random.uniform(.05, .11))
        else:
            rubble(x, y, random.uniform(.015, .035))

def main():
    global STATIC, LIVE
    def option(name):
        return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else None
    only = option('--only') and option('--only').split(',')
    part, parts = map(int, (option('--shard') or '0/1').split('/'))
    tmp = os.environ.get('SPRITE_DIR') or tempfile.mkdtemp()
    os.makedirs(tmp, exist_ok=True)
    todo = jobs()
    if '--pack' in sys.argv:
        return pack(tmp, todo)
    setup()
    if parts > 1:
        bpy.context.scene.render.threads_mode, bpy.context.scene.render.threads = 'FIXED', max(1, os.cpu_count() // parts)
    for n, name in enumerate(SOILS):
        path = os.path.join(tmp, f'terra-{name}.png')
        if (f'terra-{name}' in only if only else n % parts == part and not os.path.exists(path)):
            bpy.context.scene.cycles.samples = 32
            ground(name, path)
    for n, (name, w, h, ox, oy, make, res) in enumerate(todo):
        path = os.path.join(tmp, name + '.png')
        if (name not in only) if only else (n % parts != part or os.path.exists(path)):
            continue
        LIVE = '_' in name
        STATIC = not LIVE
        bpy.context.scene.cycles.samples = 14 if LIVE else SAMPLES
        random.seed(sum(map(ord, name.split('_')[0])))
        make()
        if name.startswith(('muro', 'porta', 'rampa')):
            raise_walls()
        if name in GROUNDED:
            clutter(GROUNDED[name])
        render(path, w, h, ox, oy, res)
        clear()
        print(f'SPRITE {n + 1}/{len(todo)} {name}', flush=True)
    if not only and parts == 1:
        pack(tmp, todo)

def pack(tmp, todo):
    for name in SOILS:
        im = Image.open(os.path.join(tmp, f'terra-{name}.png')).convert('RGB')
        im = im.point(lambda v, k=SHADE.get(name, 1): int(v * k))
        im.save(os.path.join(ROOT, 'public', f'terra-{name}.webp'), quality=80, method=6)
        im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(os.path.join(ROOT, 'public', f'terra-{name}-lo.webp'), quality=76, method=6)
    items = []
    for name, w, h, ox, oy, _, res in todo:
        im = Image.open(os.path.join(tmp, name + '.png')).convert('RGBA')
        # via il rumore quasi invisibile dell'ombra, poi ritaglio
        a = im.getchannel('A').point(lambda v: max(0, v - 14) * 255 // 241)
        for edge in ((0, 0, w, 2), (0, h - 2, w, h), (0, 0, 2, h), (w - 2, 0, w, h)):   # pixel spuri sul bordo
            a.paste(0, edge)
        im.putalpha(a)
        bb = a.getbbox()
        if bb[0] <= 2 or bb[1] <= 2 or bb[2] >= w - 2 or bb[3] >= h - 2:
            print('TAGLIATO', name, bb, (w, h))
        items.append((name, im.crop(bb), ox - bb[0], oy - bb[1], res))
    # un foglio (o più) per famiglia: si caricano solo le truppe in campo. Le famiglie piccole stanno insieme.
    family = lambda n: n.split('_')[0] if '_' in n else ''
    size = {}
    for i in items:
        size[family(i[0])] = size.get(family(i[0]), 0) + i[1].width * i[1].height
    group = lambda n: family(n) if not family(n) or size[family(n)] > 900_000 else '~'
    items.sort(key=lambda i: (group(i[0]), -i[1].height))
    W, x, y, row, page, atlas, pages, now = 2048, 0, 0, 0, 0, {}, [], ''
    for name, im, ox, oy, res in items:
        if group(name) != now:
            pages.append(y + row)
            x, y, row, page, now = 0, 0, 0, page + 1, group(name)
        if x + im.width > W:
            x, y, row = 0, y + row + 2, 0
        if y + im.height > 2048:            # foglio nuovo: limite sicuro per i telefoni
            pages.append(y)
            x, y, row, page = 0, 0, 0, page + 1
        atlas[name] = [x, y, im.width, im.height, ox, oy, page, res]
        x += im.width + 2
        row = max(row, im.height)
    pages.append(y + row)
    for old in os.listdir(os.path.join(ROOT, 'public')):        # fogli di prima, se erano di più
        if old.startswith('sprites'):
            os.remove(os.path.join(ROOT, 'public', old))
    def save(i):
        sheet = Image.new('RGBA', (W, pages[i]), (0, 0, 0, 0))
        for name, im, _, _, _ in items:
            if atlas[name][6] == i:
                sheet.paste(im, tuple(atlas[name][:2]))
        sheet.save(os.path.join(ROOT, 'public', f'sprites{i}.webp'), quality=86, method=6)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as pool:         # la compressione lavora fuori dal lucchetto di Python
        list(pool.map(save, range(len(pages))))
    with open(os.path.join(ROOT, 'src', 'atlas.json'), 'w') as f:
        json.dump(dict(sorted(atlas.items())), f, separators=(',', ':'))
    print('ATLAS', len(pages), 'fogli', len(atlas), 'sprite')
    from shrink_sprites import shrink
    shrink()

if __name__ == '__main__':
    main()
