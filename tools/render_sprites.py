"""Modella in 3D e pre-renderizza tutti gli sprite (Blender come modulo Python).

    pip install bpy pillow        # Python 3.13
    python tools/render_sprites.py [--only nome,nome]

Scrive public/sprites*.webp, public/terra-*.webp e src/atlas.json. Materiali, cielo, alberi e
rocce sono scansioni CC0 di Poly Haven (vedi assets.py); il resto è modellato qui.
    --shard i/n   rende solo una parte, per lavorare in parallelo (SPRITE_DIR in comune)
    --pack        impacchetta soltanto
"""
import json, math, os, random, re, sys, tempfile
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
MAN = 2.0                         # le persone sono piccole: ancora di più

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

def ice():
    """Ghiaccio torbido, con crepe e neve soffiata; la trama si ripete a ogni casella senza giunture."""
    if 'ice' not in MATS:
        import numpy as np
        n = 512
        rng = np.random.default_rng(9)
        y, x = np.mgrid[0:n, 0:n] / n
        cloud = np.zeros((n, n))
        for _ in range(60):
            kx, ky = rng.integers(-9, 10, 2)
            k = math.hypot(kx, ky)
            if k:
                cloud += np.sin((kx * x + ky * y) * math.tau + rng.uniform(0, math.tau)) / k ** 1.3
        cloud = (cloud - cloud.min()) / (cloud.max() - cloud.min())
        near = np.full((2, n, n), 9.0)          # le crepe sono i confini fra celle, piegati dalle nuvole
        wx, wy = x + (cloud - .5) * .12, y + (np.roll(cloud, 170, 0) - .5) * .12
        for px, py in rng.random((7, 2)):
            dx, dy = (wx - px + .5) % 1 - .5, (wy - py + .5) % 1 - .5
            d = np.hypot(dx, dy)
            near[1] = np.minimum(near[1], np.maximum(near[0], d)); near[0] = np.minimum(near[0], d)
        crack = np.clip(1 - (near[1] - near[0]) / .012, 0, 1)
        snow = np.clip((cloud - .66) / .18, 0, 1)
        deep, pale, white = np.array([.05, .1, .13]), np.array([.17, .26, .31]), np.array([.55, .6, .65])
        col = deep + (pale - deep) * np.clip(cloud * 1.5 - .1, 0, 1)[..., None]
        col = col + (np.array([.5, .6, .65]) - col) * (crack * .7)[..., None]
        col = col + (white - col) * (snow * .85)[..., None]
        im = bpy.data.images.new('ice', n, n, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        im.pixels.foreach_set(np.dstack([col, np.ones((n, n))]).astype('f').ravel())
        m = MATS['ice'] = bpy.data.materials.new('ice')
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes['Principled BSDF']
        where, tex = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeTexImage')
        tex.image = im
        nt.links.new(where.outputs['Position'], tex.inputs['Vector'])
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = .28
    return MATS['ice']

def snow():
    return mat('neve', (188, 196, 206), rough=.9, noise=.06, scale=30)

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
# Mura, porte e torri hanno tre gradi: parapetto liscio, merli, beccatelli con merli a coda di rondine.
WALK, GATE, KEEPTOP = 1.2, 1.62, 2.12          # altezza dei camminamenti
GRADES = ('', 'm', 'b')

def place(ax, s, d, z, ls, ld, h, m, bevel=.012):
    """Blocco in coordinate del muro: `s` lungo il tratto, `d` di traverso."""
    return box(s, d, z, ls, ld, h, m, bevel=bevel) if ax == 0 else box(d, s, z, ld, ls, h, m, bevel=bevel)

def run(ax, s0, s1, z0, z1, thick, low=False, high=False, d=0, course=.1, length=.2, stonef=None):
    """Corsi di pietra; dove il muro prosegue i corsi dispari sconfinano, così non si vede la giuntura."""
    n = max(1, round((z1 - z0) / course))
    h = (z1 - z0) / n
    for k in range(n):
        a = s0 + (.08 if k % 2 and low else 0)
        end = s1 + (.08 if k % 2 and high else 0)
        while a < end - 1e-3:
            b = a + length * random.uniform(.75, 1.4)
            if end - b < length * .45:
                b = end
            place(ax, (a + b) / 2, d, z0 + k * h, b - a - .006, thick + random.uniform(-.014, .014), h - .006, (stonef or stone)(), .014)
            a = b

def swallow(ax, s, d, z, w, t, h, m):
    """Merlo a coda di rondine."""
    pts = [(-w / 2, 0), (w / 2, 0), (w / 2 + .012, h), (w * .24, h * .86), (0, h * .56), (-w * .24, h * .86), (-w / 2 - .012, h)]
    n = len(pts)
    v = [(p, q, k) for q in (-t / 2, t / 2) for p, k in pts]
    if ax:
        v = [(q, p, k) for p, q, k in v]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    me = mesh_from('coda', v, faces)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    return link(me, m, (s, d, z) if ax == 0 else (d, s, z))

def parapet(ax, s0, s1, z, grade, half, sides=(-1, 1), merlons=None, step=.25, scale=1.0):
    """Coronamento sui bordi del camminamento, secondo il grado."""
    out = half + (.07 if grade == 2 else 0)
    spots = merlons if merlons is not None else [s0 + step / 2 + i * step for i in range(round((s1 - s0) / step))][::2]
    for e in sides:
        if grade == 2:                         # mensole che reggono il parapetto sporgente
            n = max(1, round((s1 - s0) / .125))
            for i in range(n):
                s = s0 + (i + .5) * (s1 - s0) / n
                if i % 2 == 0:
                    place(ax, s, e * (half + .02), z - .2, .055, .08, .08, stone(1), .01)
                    place(ax, s, e * (half + .045), z - .125, .055, .12, .1, stone(4), .01)
            place(ax, (s0 + s1) / 2, e * (half + .035), z - .035, s1 - s0, .15, .05, stone(2), .008)
        run(ax, s0, s1, z, z + .09 * scale, .085, d=e * (out - .045), course=.09, length=.17)
        if grade == 0:
            place(ax, (s0 + s1) / 2, e * (out - .045), z + .09 * scale, s1 - s0, .105, .025, stone(2), .006)
        for s in spots if grade else ():
            if grade == 1:
                place(ax, s, e * (out - .045), z + .08 * scale, .2 * scale, .1, .19 * scale, stone(), .016)
                place(ax, s, e * (out - .045), z + .27 * scale, .225 * scale, .125, .03, stone(2), .01)
            else:
                swallow(ax, s, e * (out - .045), z + .08 * scale, .2 * scale, .095, .3 * scale, stone(2))
                place(ax, s, e * (out + .004), z + .12 * scale, .022, .006, .09 * scale, dark(), 0)

def footing(ax, s0, s1, grade, half, low=False, high=False):
    """Zoccolo; con i beccatelli il muro si allarga al piede in una scarpa."""
    if grade == 2:
        for i in range(4):
            run(ax, s0, s1, i * .085, (i + 1) * .085, half * 2 + .17 - i * .04, low, high, course=.085, length=.24)
    else:
        run(ax, s0, s1, 0, .1, half * 2 + .06, low, high, length=.26)

def m_muro(mask, grade=0):
    links = [bool(mask & (1 << i)) for i in range(4)]   # -gx, -gy, +gx, +gy
    H, W = WALK, .2
    if mask in (5, 10):                        # tratto dritto: nessun pilastro, il muro corre liscio
        ax, flip = (0, 1) if mask == 5 else (1, -1)
        low, high = (True, True)
        footing(ax, -.5, .5, grade, W)
        z0 = .34 if grade == 2 else .1
        run(ax, -.5, .5, z0, H - .05, W * 2, low, high) if flip == 1 else run(ax, -.5, .5, z0, H - .05, W * 2, low, high)
        place(ax, 0, 0, H - .05, 1.0, .46, .05, stone(2), .006)
        parapet(ax, -.5, .5, H, grade, .23)
        if grade == 2:
            place(ax, 0, 0, .74, 1.0, .425, .035, stone(2), .006)
        return
    # spigoli, incroci e capi: un pilastro un poco più alto
    P = .27
    for ax in (0, 1):
        footing(ax, -P, P, grade, P)
    shell(-P, -P, P, P, .1, H + .1, t=.09, course=.1, length=.2)
    box(0, 0, H + .08, P * 2 + .05, P * 2 + .05, .05, stone(2))
    top = H + .13
    for ax in (0, 1):
        parapet(ax, -P, P, top + .004 * ax, grade, P + .02 + .003 * ax, merlons=(-P + .07, P - .07) if grade else (), scale=.9 + .02 * ax)
    for i, on in enumerate(links):
        if not on:
            continue
        ax = 0 if i in (0, 2) else 1
        far = {0: -1, 1: 1, 2: 1, 3: -1}[i]     # -gy guarda +y in Blender
        s0, s1 = (P, .5) if far > 0 else (-.5, -P)
        footing(ax, s0, s1, grade, W)
        run(ax, s0, s1, .34 if grade == 2 else .1, H - .05, W * 2, far < 0, far > 0)
        place(ax, (s0 + s1) / 2, 0, H - .05, s1 - s0, .46, .05, stone(2), .006)
        parapet(ax, s0, s1, H, grade, .23, merlons=(far * .375,))

def m_scala(way, tower=False):
    """Scala in pietra che sale verso il muro: 0 = +gx, 1 = -gx, 2 = +gy, 3 = -gy. Ogni corso è un gradino."""
    ax, far = ((0, 1), (0, -1), (1, -1), (1, 1))[way]    # +gy guarda -y in Blender
    n, S0, S1 = 9, -.44, .5 if tower else .76
    h, tread = WALK / n, (.36 - S0) / (9 - 1)
    span = lambda a, b: (min(a * far, b * far), max(a * far, b * far))
    for k in range(n):
        a, b = span(S0 + tread * k, S1)
        run(ax, a, b, k * h, (k + 1) * h - .012, .6, course=h, length=.19)
        t0, t1 = span(S0 + tread * k - .015, S0 + tread * (k + 1) + .02 if k < n - 1 else S1)
        place(ax, (t0 + t1) / 2, 0, (k + 1) * h - .03, t1 - t0, .64, .034, stone(2), .008)
    a, b = span(S0 - .06, S0)
    place(ax, (a + b) / 2, 0, 0, b - a, .68, .03, stone(1), .008)
    if tower:                                  # la porta della torre, in cima
        place(ax, .497 * far, 0, WALK, .02, .34, .5, stone(2), .01)
        place(ax, .482 * far, 0, WALK, .02, .24, .43, dark(), .004)
    else:                                      # il varco nel parapetto
        a, b = span(.6, .97)
        place(ax, (a + b) / 2, 0, WALK - .012, b - a, .42, .03, stone(2), .006)
        for e in (-1, 1):
            place(ax, .77 * far, e * .235, WALK - .02, .13, .09, .24, stone(2), .012)

def m_porta(axis, grade=0, opened=False):
    ax, H, D = axis, GATE, .31                  # il passaggio è largo .56: ci entra una macchina
    A, SPRING = .29, .74
    for e in (-1, 1):
        s = e * .395
        footing(ax, s - .105, s + .105, grade, D)
        run(ax, s - .105, s + .105, .1, H - .05, D * 2, length=.16)
        for d in (-1, 1):                      # contrafforti d'angolo in pietra chiara
            place(ax, e * .44, d * (D - .02), .1, .115, .12, H - .16, stone(2), .02)
    run(ax, .3, .5, .34 if grade == 2 else .1, WALK - .05, .4, high=True)   # morso per il muro accanto
    n = 14                                     # riempimento sopra l'arco, a fette
    for i in range(n):
        s = -A + (i + .5) * 2 * A / n
        z = SPRING + math.sqrt(max(0, A * A - s * s))
        place(ax, s, 0, z, 2 * A / n + .004, D * 2 - .05, H - .05 - z, stone(3), 0)
    run(ax, -A, A, SPRING + A + .11, H - .05, D * 2, length=.18)
    for i in range(11):                        # conci dell'arco
        a = math.pi * (i + .5) / 11
        for d in (-1, 1):
            r = A + .055
            loc = (math.cos(a) * r, d * (D - .03), SPRING + math.sin(a) * r)
            o = box(0, 0, 0, .085, .1, .12 if i != 5 else .16, stone(2 if i % 2 else 0), bevel=.012)
            o.location = loc if ax == 0 else (loc[1], loc[0], loc[2])
            o.rotation_euler = (0, math.pi / 2 - a, 0) if ax == 0 else (a - math.pi / 2, 0, 0)
            if ax:
                o.data = o.data.copy(); o.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Z')); LOOSE.append(o.data)
    place(ax, 0, 0, H - .05, 1.0, D * 2 + .06, .05, stone(2), .006)
    parapet(ax, -.5, .5, H, grade, D + .03, merlons=(-.4, -.133, .133, .4))
    for e in (-1, 1):                          # chiude i lati corti
        place(ax, e * .465, 0, H, .07, D * 2, .09, stone(), .01)
    rows = 6
    if opened:
        for e in (-1, 1):                      # battenti ripiegati lungo il passaggio
            for i in range(4):
                place(ax, e * (A - .025), -D + .1 + i * .11, .02, .035, .105, .78, wood(i % 3), .006)
            for z in (.14, .56):
                place(ax, e * (A - .048), -.04, z, .016, .44, .045, iron(), .004)
        for i in range(5):                     # punte della saracinesca alzata
            s = -.2 + i * .1
            place(ax, s, .1, SPRING + .06, .022, .022, math.sqrt(A * A - s * s), iron(), .004)
        place(ax, 0, .1, SPRING + .13, .46, .02, .022, iron(), .004)
    else:
        for d in (-.05,) if ax == 0 else (.05,):
            for i in range(rows):
                s = -A + (i + .5) * 2 * A / rows
                place(ax, s, d, .02, 2 * A / rows - .008, .05, SPRING - .03 + math.sqrt(max(0, A * A - s * s)), wood(i % 3), .006)
            for z in (.14, .44, .74):
                place(ax, 0, d, z, 2 * A - .02, .07, .045, iron(), .004)
                for i in range(rows):
                    s = -A + (i + .5) * 2 * A / rows
                    for q in (-1, 1):
                        x, y = (s, d + q * .037) if ax == 0 else (d + q * .037, s)
                        sphere(x, y, z + .022, .014, steel())
    if grade == 2:                             # stemma sopra l'arco, sulle due facciate
        for d in (-1, 1):
            place(ax, 0, d * (D + .012), 1.2, .17, .03, .17, mat('stemma', (120, 44, 34), rough=.7), .02)
            place(ax, 0, d * (D + .03), 1.2, .03, .012, .17, mat('gold', (112, 88, 48), rough=.5, metal=.85), .004)
            place(ax, 0, d * (D + .03), 1.28, .17, .012, .03, mat('gold', (112, 88, 48), rough=.5, metal=.85), .004)

def banner_pole(x, y, z, h=0.55):
    rod((x, y, z), (x, y, z + h), 0.017, wood(1))
    sphere(x, y, z + h, 0.028, mat('gold', (112, 88, 48), rough=.5, metal=.85))

def m_torre(grade=0):
    # impronta 2x2: più larga e più alta di una casa, con spazio per la balista
    cx, cy, H = .5, -.5, KEEPTOP
    lift = Matrix.Translation((cx, cy, 0))
    first = len(OBJS)
    for ax in (0, 1):
        footing(ax, -.96, .96, grade, .94)
    if grade < 2:
        shell(-.98, -.98, .98, .98, 0, .22, t=.1)
    shell(-.94, -.94, .94, .94, .1, H - .08, t=.1)
    for x in (-.88, .88):                        # cantonali chiari
        for y in (-.88, .88):
            for i in range(round((H - .2) / .14)):
                k = i % 2
                box(x * (1.0 if k else .985), y * (.985 if k else 1.0), .1 + i * .14, .2 if k else .14, .14 if k else .2, .132, stone(2), bevel=.012)
    for z in (.62, 1.12, 1.6):
        for s in (-.42, .42) if z != 1.12 else (0,):
            for x, y, w, d in ((s, -.943, .055, .012), (.943, s, .012, .055)):
                box(x, y, z, w, d, .24, dark(), bevel=0)
                box(x + (0 if w > d else .006), y - (.006 if w > d else 0), z - .035, w + .08 if w > d else .03, .03 if w > d else d + .08, .035, stone(2))
    door(0, -.985 if grade < 2 else -1.0, .02, .32, .46)
    box(0, 0, H - .08, 1.94 + .06 * (grade == 2), 1.94 + .06 * (grade == 2), .08, stone(1))
    box(0, 0, H, 1.76, 1.76, .012, wood(2))
    if grade:
        for z in (.88, 1.38):
            box(0, 0, z, 1.91, 1.91, .035, stone(2), bevel=.006)
    for ax in (0, 1):
        parapet(ax, -.96, .96, H + .004 * ax, grade, .95 + .003 * ax, merlons=(-.87, -.52, -.17, .17, .52, .87) if ax == 0 else (-.52, -.17, .17, .52), scale=1.1 + .02 * ax)
    banner_pole(-.8, .8, H, .6)
    bpy.context.view_layer.update()
    for o in OBJS[first:]:
        o.matrix_world = lift @ o.matrix_world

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
def m_fossato(mask, frozen=False):
    """Canale d'acqua fra argini di terra e sassi; i bit di `mask` dicono dove prosegue. D'inverno è gelato."""
    random.seed(600 + mask)
    poly3([(-.5, -.5, .004), (.5, -.5, .004), (.5, .5, .004), (-.5, .5, .004)], ice() if frozen else water())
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
        if frozen:                             # neve sull'argine, che sfuma sul ghiaccio
            for k in range(34):
                along_, off = -.5 + (k + random.random()) / 34, random.uniform(.36, .5)
                r = random.uniform(.02, .055)
                x, y = (dx * off, along_) if dx else (along_, dy * off)
                prim('ico_sphere', snow(), (x, y, .01 if off < .42 else .03), (r * 1.7, r * 1.2, r * .32), (0, 0, random.random() * 6), subdivisions=2, radius=1)

def m_ponte(*_): pass                            # ponti levatoi: li fa botteghe.py
def m_pontile(*_): pass
def m_sponda(*_): pass
def m_argine(*_): pass
def m_sterro(): pass
def m_fascina(*_): pass
def m_colmata(): pass
def m_passerella(*_): pass
def m_fondo(*_): pass
def m_pozzo(*_): pass
def m_faro(): pass
def m_ospedale(): pass
def m_carretta(*_): pass
def m_bazar(): pass
def m_locanda(): pass
def m_covo(): pass
def m_casello(): pass
def m_canile(): pass
def m_cacciatore(): pass
def m_cane(pose='passo'): pass
def m_gara(ringed=False): pass
def m_chiusa(*_): pass
def m_catino(): pass
def m_porto(*_): pass
def m_rudere(*_): pass                         # case bruciate
def m_arcata(*_): pass                          # ponti di pietra, barche, moli e ruote ad acqua
def m_barca(*_): pass
def m_nave(*_): pass
def m_cantiere(): pass
def m_galeaF(*_): pass
def m_galea(*_): pass
def m_brulotto(*_): pass
def m_catena(*_): pass
def m_barchino(*_): pass
def m_molo(*_): pass
def m_ruota(*_): pass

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

def stake(x, y, h, r=.04, lean=(0, 0)):
    """Palo col capo appuntito."""
    top = (x + lean[0], y + lean[1], h)
    m = wood(random.randrange(3))
    rod((x, y, 0), top, r, m, r * .93, 9)
    d = Vector(top) - Vector((x, y, 0))
    rod(top, tuple(Vector(top) + d.normalized() * r * 2.6), r * .93, wood(0), .003, 9)

def m_palizzata(mask):
    dirs = [(-1, 0), (0, 1), (1, 0), (0, -1)]
    stake(0, 0, .62, .055)
    on = [d for i, d in enumerate(dirs) if mask & (1 << i)] or [(1, 0), (-1, 0)]
    for dx, dy in on:
        for i in range(1, 6):
            f = i * .098 + .005
            stake(dx * f + random.uniform(-.008, .008), dy * f + random.uniform(-.008, .008), random.uniform(.53, .63), random.uniform(.042, .05))
        for z in (.18, .42):                       # traverse legate con corda
            side = (.052 if dy else 0, -.052 if dx else 0)
            rod((side[0], side[1], z), (dx * .5 + side[0], dy * .5 + side[1], z + .01), .02, wood(2))
            for f in (.13, .33):
                rod((dx * f + side[0] * 1.1 - .001, dy * f + side[1] * 1.1, z - .03), (dx * f + side[0] * 1.1, dy * f + side[1] * 1.1, z + .035), .03, mat('corda', (150, 124, 82), noise=.5, scale=60))
    for _ in range(9):
        rubble(random.uniform(-.2, .2), random.uniform(-.2, .2), random.uniform(.01, .03))

def m_pali():
    for i in range(5):
        for s in (-1, 1):                          # incrociati, punte verso fuori
            x = -.4 + i * .2 + s * .03
            a, b = (x, -s * .24, 0), (x + random.uniform(-.02, .02), s * .2, .4)
            m = wood(random.randrange(3))
            rod(a, b, .026, m, .024, 8)
            d = (Vector(b) - Vector(a)).normalized()
            rod(b, tuple(Vector(b) + d * .09), .024, wood(0), .002, 8)
    rod((-.47, 0, .215), (.47, 0, .215), .026, wood(1))
    for _ in range(6):
        rubble(random.uniform(-.4, .4), random.uniform(-.3, .3), random.uniform(.01, .025))

def m_trappola():
    box(0, 0, -.006, .74, .74, .012, dark(), bevel=0)
    for x, y in ((-.2, -.2), (.2, -.2), (0, 0), (-.2, .2), (.2, .2)):
        stake(x, y, .07, .02)
    for i in range(9):                             # rami e zolle che la nascondono in parte
        a = random.uniform(-.4, .4)
        p, q = ((a, -.42), (a + random.uniform(-.1, .1), .42)) if i % 2 else ((-.42, a), (.42, a + random.uniform(-.1, .1)))
        rod((*p, .03), (*q, .035), .011, wood(i % 3))
    for _ in range(26):
        a, r = random.uniform(0, math.tau), random.uniform(.3, .46)
        tuft(math.cos(a) * r, math.sin(a) * r, random.uniform(.05, .09))
    for _ in range(12):
        a = random.uniform(0, math.tau)
        rubble(math.cos(a) * .42, math.sin(a) * .42, random.uniform(.015, .04))

def m_braciere():
    for k in range(3):
        a = k * math.tau / 3 + .4
        rod((math.cos(a) * .2, math.sin(a) * .2, 0), (math.cos(a) * .1, math.sin(a) * .1, .36), .016, iron())
    for r, z in ((.1, .3), (.15, .35), (.18, .41)):
        prim('torus', iron(), (0, 0, z), (r, r, r), major_radius=1, minor_radius=.11, major_segments=26, minor_segments=8)
    rod((0, 0, .29), (0, 0, .4), .1, iron(), .17, 22)
    coal = mat('brace viva', (255, 110, 30), emit=(255, 96, 24), noise=.6, scale=30)
    for i in range(16):
        a, r = random.uniform(0, math.tau), random.uniform(0, .13)
        sphere(math.cos(a) * r, math.sin(a) * r, .41, random.uniform(.025, .042), coal if i % 3 else dark(), .8)
    for i in range(5):                             # frecce pronte nel secchio, e legna
        rod((.3 + random.uniform(-.02, .02), -.2, 0), (.3 + random.uniform(-.05, .05), -.2 + random.uniform(-.05, .05), .34), .006, wood(2))
    rod((.3, -.2, 0), (.3, -.2, .14), .06, wood(1), .07, 12)
    for i in range(4):
        rod((-.36 + i * .05, -.3, .03 + (i % 2) * .04), (-.34 + i * .05, -.06, .03 + (i % 2) * .04), .024, wood(i % 3))

def m_stendardo():
    rod((0, 0, 0), (0, 0, 1.02), .02, wood(1))
    sphere(0, 0, 1.03, .032, mat('gold', (112, 88, 48), rough=.5, metal=.85))
    for i in range(8):
        a = i * math.tau / 8
        rubble(math.cos(a) * .11, math.sin(a) * .11, random.uniform(.045, .065))
    for a in (.6, 2.7, 4.8):
        rod((math.cos(a) * .3, math.sin(a) * .3, 0), (0, 0, .55), .005, mat('corda', (150, 124, 82), noise=.5, scale=60))
        rod((math.cos(a) * .3, math.sin(a) * .3, -.02), (math.cos(a) * .32, math.sin(a) * .32, .07), .012, wood(0))

def m_tenda():
    """Padiglione di tela su due caselle, col fuoco e le casse."""
    import numpy as np
    canvas, trim = cloth('tela', (178, 164, 130)), cloth('tela bordo', (122, 48, 38))
    n, rings = 96, [(.02, .98), (.2, .82), (.46, .62), (.68, .47), (.7, .44), (.72, .2), (.75, .01)]
    pts, faces = [], []
    for r, z in rings:
        for i in range(n):
            a = i / n * math.tau
            fold = 1 + (.035 * math.cos(a * 12) + .012 * math.sin(a * 31)) * min(1, r * 1.6)
            sag = -.03 * (1 - math.cos(a * 12)) * (.2 < r < .7)
            pts.append((.5 + math.cos(a) * r * fold, -.5 + math.sin(a) * r * fold, z + sag))
    for j in range(len(rings) - 1):
        for i in range(n):
            a = (i + .5) / n * math.tau
            if j >= 4 and abs(math.atan2(math.sin(a + .72), math.cos(a + .72))) < .2:
                continue                           # l'ingresso
            k = (i + 1) % n
            faces.append((j * n + i, (j + 1) * n + i, (j + 1) * n + k, j * n + k))
    me = mesh_from('tenda', pts, faces)
    for p in me.polygons:
        p.use_smooth = True
    link(me, canvas, (0, 0, 0))
    for i in range(24):                            # frangia
        a = i / 24 * math.tau
        box(.5 + math.cos(a) * .715, -.5 + math.sin(a) * .715, .37, .012, .16, .085, trim if i % 2 else canvas, (0, 0, a), .004)
    rod((.5, -.5, .9), (.5, -.5, 1.12), .014, wood(1))
    for i in range(12):
        a = i / 12 * math.tau + .13
        rod((.5 + math.cos(a) * .72, -.5 + math.sin(a) * .72, .42), (.5 + math.cos(a) * .96, -.5 + math.sin(a) * .96, 0), .005, mat('corda', (150, 124, 82), noise=.5, scale=60))
    barrel(1.34, -.3)
    barrel(1.36, -.06)
    box(.12, -1.36, 0, .2, .16, .13, wood(1))
    sphere(-.2, -1.34, .06, .1, mat('sacco', (150, 130, 96), noise=.4, scale=40), .8)
    sphere(-.05, -1.4, .055, .09, mat('sacco', (150, 130, 96), noise=.4, scale=40), .8)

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

SOFT = ('cloth', 'panno', 'hose', 'skin', 'mail', 'leather', 'boot', 'hide', 'mane', 'fur', 'beard', 'hair')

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
        k.factor, k.iterations = .5, 3 if name.startswith(('skin', 'beard', 'hair')) else 16 if name.startswith('hide') else 5
        if name.startswith(('cloth', 'hose', 'fur', 'beard', 'hair', 'mane')):
            wrinkle = o.modifiers.new('d', 'DISPLACE')
            wrinkle.texture, wrinkle.strength, wrinkle.mid_level = creases(), .022, .5
        OBJS.append(o)
        LOOSE.append(me)

def people():
    import persone
    persone.rs = sys.modules[__name__]
    return persone

def person(kind, pose, phase=0.0, mounted=False, carry=None):
    """Figura rivolta verso +x. pose: idle | walk | attack | work. Il modello è in persone.py."""
    people().person(kind, pose, phase, mounted, carry)

def m_ariete(phase, attack):
    for x in (-.3, .3):
        for y in (-.24, .24):
            rod((x, y - .035, .13), (x, y + .035, .13), .13, wood(1), verts=16)
            rod((x, y - .045, .13), (x, y + .045, .13), .04, iron())
            for k in range(3):
                a = phase * math.tau + k * math.tau / 6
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

COATS = {'cavaliere': ('grigio', (132, 126, 118), (70, 66, 62)), 'incursore': ('baio', (92, 52, 32), (26, 19, 15)), 'arcierecavallo': ('sauro', (130, 76, 42), (104, 60, 34)),
         'sipahi': ('morello', (44, 36, 32), (18, 15, 14)), 'keshik': ('falbo', (138, 108, 70), (36, 28, 22)), 'nomade': ('baio', (100, 58, 34), (28, 20, 15))}
BARDING = {'cavaliere': (46, 64, 108), 'sipahi': (122, 34, 32)}       # come persone.DYES

def horse(coat, barding, pose, phase):
    import cavallo
    cavallo.rs = sys.modules[__name__]
    cavallo.horse(coat, barding, pose, phase)

def mounted(kind, pose, phase):
    import cavallo
    horse(COATS[kind], BARDING.get(kind), pose, phase)
    scaled(lambda: person(kind, pose if pose in ('attack', 'parry', 'stagger') else 'idle', phase if pose == 'attack' else 0, mounted=True),
           .92, (-.03, 0, .222 + cavallo.lift(pose, phase)))

def wheels(phase, xs, y, r):
    for x in xs:
        for s in (-y, y):
            rod((x, s - .035, r), (x, s + .035, r), r, wood(1), verts=16)
            rod((x, s - .048, r), (x, s + .048, r), r * .3, iron())
            for k in range(3):
                a = phase * math.tau + k * math.tau / 6
                d = Vector((math.cos(a), 0, math.sin(a))) * r * .85
                c = Vector((x, s + (.04 if s > 0 else -.04), r))
                rod(c - d, c + d, .012, wood(2))

def crewman(x, y, phase, job='spinge', kind='operaio', beat=0):
    """Uomo di una macchina: se questa si muove cammina, spingendo o tirando. `beat` sfasa il passo dal compagno."""
    scaled(lambda: person(kind, 'walk' if phase else 'idle', (phase + beat) % 1 if phase else 0, carry=job), .85, (x, y, 0))

def chain(pts, r, m, verts=8):
    """Asta curva fatta di tratti: `r` un raggio per punto."""
    for a, b, ra, rb in zip(pts, pts[1:], r, r[1:]): rod(a, b, ra, m, rb, verts)

def reloading(load):
    """Il caricamento, da 0 (ha appena tirato) a 1 (pronta): quanto è lenta la corda, quanto ha girato il verricello, dov'è il dardo, che fa l'uomo."""
    ease = lambda a, b: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (load - a) / (b - a))))
    slack, turned, bring = 1 - ease(.08, .66), ease(.08, .66) * math.tau, ease(.7, .9)
    job = ('gira', turned * 1.0) if load < .67 else ('posa', bring) if load < .97 else 'spinge'
    return slack, turned, bring, job

def engine_head(z, attack, load=None):
    """La parte che tira: telaio ferrato, due matasse di tendini ritorti, bracci, corda, canna col verricello. Verso +x."""
    wound, bring = attack * -2.6, 1 if attack < .3 else 0
    if load is not None:
        attack, wound, bring, _ = reloading(load); wound = -2.6 + wound + 2.6 * (1 - attack)
    P = people()
    ferro = P.stuff('ferro bruno', (62, 58, 55), 'rust_coarse_01', 1.6, .7, .001, .55, 1.0)
    ottone = P.stuff('bronzo', (126, 92, 48), 'rust_coarse_01', 1.4, .5, .0008, .42, 1.0)
    legno, scuro = wood(1), wood(0)
    corda = mat('rope', (168, 140, 90), scale=60, noise=.4)
    # telaio: due traverse, quattro montanti, fasce di ferro coi chiodi
    for h in (z - .075, z + .115): box(.17, 0, h, .1, .5, .042, legno, bevel=.007)
    for y in (-.225, -.085, .085, .225): box(.17, y, z - .035, .062, .034, .152, scuro, bevel=.005)
    for h in (z - .077, z + .113):
        for y in (-.226, 0, .226):
            box(.17, y, h, .106, .03, .046, ferro, bevel=.003)
            for x in (.115, .225): sphere(x, y, h + .023, .0055, ferro)
    for s in (-1, 1):
        y = s * .155
        # la matassa: trefoli ritorti, stretti a metà dove passa il braccio, tra due ghiere di bronzo
        for k in range(9):
            a = k * math.tau / 9
            chain([(.17 + math.cos(a + t * 2.2) * (.034 - .013 * (1 - abs(t * 2 - 1))), y + math.sin(a + t * 2.2) * (.034 - .013 * (1 - abs(t * 2 - 1))), z - .1 + .28 * t) for t in (0, .25, .5, .75, 1)], [.012] * 5, corda, 5)
        for h in (z - .098, z + .165):
            rod((.17, y, h - .012), (.17, y, h + .012), .052, ottone, .047, 16)
            rod((.17 - .05, y, h + (.012 if h > z else -.012)), (.17 + .05, y, h + (.012 if h > z else -.012)), .007, ferro)
        # braccio: grosso alla matassa, sottile e ricurvo in punta, legato di tendine
        root, tip = Vector((.17, y, z + .04)), Vector((-.03 + .3 * attack, s * (.4 + .035 * math.sin(attack * math.pi)), z + .045))
        mid = (root + tip) / 2 + Vector((.035 * (1 - attack * .5), 0, 0))
        chain([root, root.lerp(mid, .5) + Vector((.01, 0, 0)), mid, mid.lerp(tip, .55) + Vector((.004, 0, 0)), tip], [.021, .0205, .018, .015, .011], legno, 10)
        for f in (.45, .62, .78):
            q = mid.lerp(tip, f - .3) if f > .5 else mid; d = (tip - mid).normalized() * .008
            rod(q - d, q + d, .0195 - f * .004, corda, None, 10)
        rod(tip - Vector((0, 0, .014)), tip + Vector((0, 0, .014)), .0095, ferro)
        hold = Vector((-.24 + .44 * attack, 0, z + .058))
        chain([tip, tip.lerp(hold, .5), hold], [.0048, .0042, .0052], corda, 6)
    # canna, slitta e guide ferrate
    box(-.06, 0, z - .012, .62, .062, .046, legno, bevel=.006)
    for y in (-.026, .026): box(-.06, y, z + .034, .6, .013, .016, scuro, bevel=.003)
    slide = -.03 + .2 * attack
    box(slide, 0, z + .034, .46, .034, .015, wood(2), bevel=.003)
    for x in (-.32, -.14, .06, .235): box(x, 0, z - .015, .02, .069, .068, ferro, bevel=.002)
    for y in (-.037, .037):                           # cremagliere
        box(-.14, y, z + .004, .3, .008, .012, ferro, bevel=0)
        for k in range(12): box(-.28 + k * .026, y, z + .014, .01, .008, .008, ferro, (0, .5, 0), bevel=0)
    box(-.25 + .2 * attack, 0, z + .05, .04, .026, .03, ferro, bevel=.004)   # noce e grilletto
    rod((-.26 + .2 * attack, 0, z + .075), (-.31 + .2 * attack, 0, z + .1), .005, ferro)
    # verricello con le stanghe
    for y in (-.05, .05): box(-.35, y, z - .02, .06, .018, .08, scuro, bevel=.004)
    rod((-.35, -.1, z + .03), (-.35, .1, z + .03), .017, wood(2), None, 12)
    for t in (-.03, -.015, 0, .015, .03): rod((-.35, t - .006, z + .03), (-.35, t + .006, z + .03), .023, corda, None, 10)
    for y in (-.088, .088):
        rod((-.35, y - .01, z + .03), (-.35, y + .01, z + .03), .024, ferro, None, 12)
        for k in range(2):
            a = .5 + k * math.pi / 2 - wound
            d = Vector((math.cos(a), 0, math.sin(a))) * .072
            rod(Vector((-.35, y, z + .03)) - d, Vector((-.35, y, z + .03)) + d, .0065, wood(2), None, 6)
    def bolt():                                       # dardo: asta, cuspide a quattro facce, alette di cuoio
        rod((-.23, 0, 0), (.3, 0, 0), .0085, wood(2), None, 8)
        rod((.29, 0, 0), (.33, 0, 0), .0115, ferro, None, 8); rod((.33, 0, 0), (.41, 0, 0), .017, steel(), .001, 4)
        for a in (.5, 2.6, 4.7):
            v = Vector((0, math.cos(a), math.sin(a)))
            poly3([Vector((-.21, 0, 0)) + v * .007, Vector((-.2, 0, 0)) + v * .03, Vector((-.13, 0, 0)) + v * .024, Vector((-.1, 0, 0)) + v * .007], P.leather('alette', (120, 44, 34)), .002)
    # portato dalle mani alla canna; quando non c'è resta un punto dentro la canna, così le maglie combaciano
    scaled(bolt, max(.004, min(1, bring * 5)), (-.13 * (1 - bring), -.05 * (1 - bring), z + .062 + .06 * (1 - bring) * (bring > 0)))

def m_balista(phase, attack, load=None):
    """Da campo: sul suo carretto a due ruote, spinta da un servente."""
    wheels(phase, (.03,), .2, .125)
    ferro = people().stuff('ferro bruno', (62, 58, 55), 'rust_coarse_01', 1.6, .7, .001, .55, 1.0)
    rod((.03, -.2, .125), (.03, .2, .125), .02, wood(0), None, 10)
    for y in (-.09, .09):
        box(-.08, y, .125, .5, .04, .05, wood(1), (0, .06, 0), bevel=.007)
        rod((.1, y, .16), (.06, y * .35, .3), .021, wood(0), None, 8); rod((-.16, y, .17), (-.02, y * .35, .3), .018, wood(0), None, 8)
        box(.1, y, .13, .03, .046, .056, ferro, bevel=.003)
    for x in (-.28, .12): box(x, 0, .135, .045, .22, .035, wood(2), bevel=.005)
    rod((-.3, 0, .13), (-.36, 0, .01), .016, wood(0), .012, 8)      # puntello di coda
    box(.02, 0, .27, .13, .1, .06, wood(0), bevel=.008); rod((.02, 0, .24), (.02, 0, .335), .034, ferro, None, 14)
    engine_head(.335, attack, load)
    crewman(-.52, .05, phase, 'spinge' if load is None else reloading(load)[3])

def m_balistatorre(phase, attack, load=None):
    """Da torre: più grande, su un cavalletto fisso che gira, coi dardi di scorta e il servente al verricello."""
    ferro = people().stuff('ferro bruno', (62, 58, 55), 'rust_coarse_01', 1.6, .7, .001, .55, 1.0)
    for a in (0, math.pi / 2): box(0, 0, 0, .62, .07, .05, wood(0), (0, 0, a + math.pi / 4), bevel=.008)
    rod((0, 0, .04), (0, 0, .36), .045, wood(1), .038, 12)
    for h in (.07, .2, .32): rod((0, 0, h - .012), (0, 0, h + .012), .049, ferro, None, 14)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2; d = Vector((math.cos(a), math.sin(a), 0))
        rod(d * .27 + Vector((0, 0, .04)), d * .035 + Vector((0, 0, .27)), .02, wood(2), None, 8)
        p = d * .27; box(p.x, p.y, .0, .05, .078, .056, ferro, (0, 0, a), bevel=.003)
    rod((0, 0, .35), (0, 0, .375), .075, ferro, None, 18); box(0, 0, .37, .17, .11, .05, wood(0), bevel=.008)
    def head(): engine_head(0, attack, load)
    scaled(head, 1.22, (0, 0, .42))
    # rastrelliera dei dardi, accanto
    for x in (-.2, .12): box(x, -.42, 0, .035, .15, .13, wood(1), bevel=.005)
    for i in range(6):
        y, h = -.465 + (i % 3) * .045, .135 + (i // 3) * .03
        rod((-.3, y, h), (.22, y, h), .009, wood(2), None, 6); rod((.22, y, h), (.3, y, h), .016, steel(), .001, 4)
    crewman(-.56, .06, phase, 'spinge' if load is None else reloading(load)[3])

def m_pavese(phase, attack):
    """Riparo di assi su ruote, spinto da un uomo."""
    wheels(phase, (.08,), .3, .11)
    for i in range(9):
        y = -.4 + i * .1
        box(.2 + .012 * (i % 2), y, .06, .04, .096, .74 + .03 * math.sin(i * 1.7), wood(i % 3), (0, -.12, 0))
    for z in (.16, .42, .68):
        box(.17 - (z - .4) * .12, 0, z, .03, .9, .05, wood(1), (0, -.12, 0))
    for z in (.2, .46, .72):                       # borchie
        for i in range(5):
            sphere(.235 - (z - .4) * .12, -.36 + i * .18, z, .014, iron())
    box(.222, 0, .42, .02, .2, .02, dark(), bevel=0)
    for s in (-.26, .26):
        rod((.17, s, .62), (-.24, s, .08), .02, wood(2))
        rod((.14, s, .3), (-.42, s * .8, .34), .016, wood(0))
    rod((-.4, -.24, .34), (-.4, .24, .34), .015, wood(0))
    crewman(-.5, 0, phase)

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
    scaled(lambda: horse(('tiro', (104, 68, 42), (38, 28, 22)), None, 'walk' if phase else 'idle', phase), .78, (.34, 0, 0))
    crewman(-.05, .36, phase, None, 'uomo')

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
    crewman(-.5, -.2, phase)

def m_mangano(phase, attack):
    """Petriera a trazione: niente contrappeso, la trave la tirano gli uomini con le funi."""
    rope, red = mat('rope', (168, 140, 90), scale=60, noise=.4), cloth('telo mangano', (124, 44, 36))
    for x in (-.24, .24):                          # ruote piene
        for s in (-.27, .27):
            rod((x, s - .03, .1), (x, s + .03, .1), .1, wood(1), verts=20)
            for r in (.1, .045):
                prim('torus', iron(), (x, s + math.copysign(.031, s), .1), (r, r, r), (math.pi / 2, 0, 0), major_radius=1, minor_radius=.07, major_segments=24, minor_segments=6)
    for s in (-.19, .19):
        box(0, s, .1, .74, .075, .085, wood(0))
        for x in (-.26, .26):
            rod((x, s, .17), (0, s * .62, .8), .032, wood(1))
        rod((-.15, s * .86, .45), (.15, s * .86, .45), .02, wood(2))
        for i in range(4):
            rod((-.02 + i * .012, s * .62 - .035, .76), (-.02 + i * .012, s * .62 + .035, .84), .008, rope)
    for x in (-.32, .32):
        box(x, 0, .11, .08, .4, .06, wood(2))
    rod((0, -.2, .8), (0, .2, .8), .034, iron())
    for s in (-1, 1):                              # teli di pelle contro le frecce
        poly3([(.21, s * .2, .2), (.05, s * .15, .66), (.05, s * .12, .66), (.21, s * .16, .2)], red)
        poly3([(.255, -.17, .19), (.255, .17, .19), (.07, .12, .64), (.07, -.12, .64)], red)
    pivot = Vector((0, 0, .8))
    arm = arc((-.56, 0, -.46), (.52, 0, .5), attack) if attack else Vector((-.56, 0, -.46))
    tip, short = pivot + arm, pivot - arm * .62
    for y in (-.022, .022):
        rod(short + Vector((0, y, 0)), tip, .021, wood(1), .013)
    for f in (.15, .35, .6, .8):
        p = pivot + arm * f
        rod(p - arm.normalized() * .015, p + arm.normalized() * .015, .036, rope)
    box(short.x, 0, short.z - .02, .05, .34, .045, wood(0), (0, -math.atan2(arm.z, arm.x), 0))
    pouch = tip + (Vector((.12, 0, .12)) if attack else Vector((.24, 0, -.12)))
    for y in (-.02, .02):
        rod(tip, pouch + Vector((0, y, 0)), .005, rope)
    if not attack:
        sphere(pouch.x, pouch.y, pouch.z, .062, stone(1))
    pull = .5 - attack * .2
    for y in (-.15, -.05, .05, .15):               # funi agli uomini
        end = Vector((.42 + abs(y) * .4, y * 1.7, pull))
        rod(short + Vector((0, y, 0)), end, .006, rope)
        rod(end, (end.x + .02, end.y, end.z - .16), .006, rope)
    crewman(.52, .2, phase, 'traina')
    crewman(.55, -.2, phase, 'traina', 'uomo', .4)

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
    crewman(-.45, .38, phase)
    crewman(.45, -.38, phase, 'traina', beat=.4)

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
            rod(r @ Vector((.6, s, 0)), r @ Vector((.22, s, 1.24)), .022, wood(0))
        for i in range(1, 10):
            f = i / 10
            rod(r @ Vector((.6 - .38 * f, -.13, 1.24 * f)), r @ Vector((.6 - .38 * f, .13, 1.24 * f)), .015, wood(2))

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

def frame(w, h, ox, oy, k, pad=16):
    """Calcola solo il riquadro occupato dalla figura e dalla sua ombra."""
    import numpy as np
    bpy.context.view_layer.update()
    pts = []
    for o in OBJS:
        co = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.vertices.foreach_get('co', co)
        m = np.array(o.matrix_world)
        pts.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
    p = np.concatenate(pts)
    z = np.maximum(p[:, 2:], 0)
    shade = p - z * np.array([-.45, -.62, 1.0])
    p = np.concatenate([p, shade])
    x, y = ox + p @ np.array(RIGHT) * k, h - oy + p @ np.array(UP) * k
    r = bpy.context.scene.render
    r.border_min_x, r.border_max_x = max(0, (x.min() - pad) / w), min(1, (x.max() + pad) / w)
    r.border_min_y, r.border_max_y = max(0, (y.min() - pad) / h), min(1, (y.max() + pad) / h)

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
    sc.render.use_border = LIVE
    if LIVE:
        frame(w, h, ox, oy, PPU * res)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    if LIVE:                                   # il riduttore di rumore lascia puntini sul bordo del riquadro
        r, im = sc.render, Image.open(path)
        inner = [round(r.border_min_x * w) + 3, round((1 - r.border_max_y) * h) + 3, round(r.border_max_x * w) - 3, round((1 - r.border_min_y) * h) - 3]
        clean = Image.new('RGBA', im.size)
        clean.paste(im.crop(inner), inner[:2])
        clean.save(path)

def jobs():
    """(nome, larghezza, altezza, ox, oy, funzione)"""
    out = []
    def add(n, w, h, ox, oy, f, margin=90, res=HERO):      # margine per le ombre
        k = K * res
        out.append((n, round((w + 2 * margin) * k), round((h + 2 * margin) * k),
                    round((ox + margin) * k), round((oy + margin) * k), f, res))
    add('rocca', 700, 500, 220, 260, m_rocca, margin=140)
    for n in ('casa', 'casa1', 'casa2', 'casaT', 'casaT1', 'casaT2'):
        add(n, 480, 320, 116, 180, m_casa)
    add('boscaiolo', 480, 300, 116, 160, m_boscaiolo)
    add('cava', 480, 300, 116, 160, m_cava)
    add('orto', 440, 240, 116, 100, m_orto)
    add('caserma', 480, 340, 116, 200, m_caserma)
    for g, q in enumerate(GRADES):
        add('torre' + q, 520, 500, 116, 350, lambda g=g: m_torre(g))
    add('officina', 480, 320, 116, 180, m_officina)
    add('rampa', 290, 260, 100, 190, m_rampa)
    add('taverna', 480, 320, 116, 180, m_taverna)
    add('cappella', 480, 380, 116, 260, m_cappella)
    for n, f in (('arcaio', m_arcaio), ('lanciaio', m_lanciaio), ('fabbro', m_fabbro), ('miniera', m_miniera),
                 ('fattoria', m_fattoria), ('forno', m_forno), ('mercato', m_mercato)):
        add(n, 480, 340, 116, 200, f)
    add('campo', 780, 480, 330, 110, m_campo, margin=60, res=1.0)
    for k in range(16):
        add(f'fossato{k}', 150, 100, 75, 60, lambda k=k: m_fossato(k), margin=20)
        add(f'gelo{k}', 150, 100, 75, 60, lambda k=k: m_fossato(k, True), margin=20)
    for k in (5, 10):                           # solo il tavolato: l'acqua sotto è quella del fossato
        add(f'ponte{k}', 150, 100, 75, 60, lambda k=k: m_ponte(k), margin=20)
        add(f'ponte{k}su', 170, 200, 85, 160, lambda k=k: m_ponte(k | 16), margin=90)
    for k in range(4):                          # rive del fossato, una per lato: di terra (solo vista 3D) o murate
        add(f'sponda{k}', 150, 100, 75, 60, lambda k=k: m_sponda(k), margin=20)
        add(f'argine{k}', 150, 100, 75, 60, lambda k=k: m_argine(k), margin=20)
    add('sterro', 150, 110, 75, 75, m_sterro, margin=20)
    for n, f in (('fascina', m_fascina), ('passerella', m_passerella), ('fondo', m_fondo), ('fondoY', lambda: m_fondo(.56)), ('fascinaY', lambda: m_fascina(1)), ('passerellaY', lambda: m_passerella(1))): add(n, 150, 110, 75, 75, f, margin=20)    # le `Y`, di traverso, solo per la vista piatta
    add('colmata', 150, 110, 75, 65, m_colmata, margin=20)
    add('pozzo', 220, 190, 90, 130, m_pozzo, margin=60); add('pozzoP', 240, 230, 100, 160, lambda: m_pozzo(True), margin=60)
    add('faro', 500, 480, 130, 330, m_faro, margin=140); add('ospedale', 480, 400, 116, 250, m_ospedale, margin=140); add('portoP', 480, 380, 120, 240, lambda: m_porto(True), margin=140)
    add('bazar', 420, 320, 210, 200, m_bazar, margin=80)
    add('casello', 500, 420, 120, 270, m_casello, margin=140); add('canile', 480, 340, 116, 200, m_canile, margin=140)
    add('cacciatore', 500, 400, 120, 250, m_cacciatore, margin=140)
    for n, pose in (('cane', 'passo'), ('canes', 'seduto'), ('canem', 'mangia')): add(n, 120, 100, 60, 70, lambda pose=pose: m_cane(pose), margin=40)
    for d in range(8):                      # solo da tools/studio.cjs: il verso e il passo li dà il modello
        for code in ('cane_%d_w0', 'cane_%d_w1', 'cane_%d_w2', 'cane_%d_w3', 'canes_%d_i', 'canem_%d_i'): add(code % d, 120, 100, 60, 70, m_cane, margin=40)
    for n in ('cervo', 'cerva', 'cinghiale', 'lupo'):          # gli animali (fauna.py): fermi, in quattro passi, a terra
        still = {'cinghiale': 'cinghialef', 'lupo': 'lupos'}.get(n, n + 'p')
        for d in range(8):
            for code in (*(f'{n}_{d}_w{i}' for i in range(4)), f'{still}_{d}_i'): add(code, 200, 180, 100, 130, m_cane, margin=40)
        if n != 'lupo': add(n + 't', 200, 140, 100, 80, m_cane, margin=40)
    for n in ('fiori0', 'fiori1', 'fiori2', 'tronco0', 'tronco1'): add(n, 160, 110, 80, 70, m_cane, margin=30)
    add('locanda', 500, 420, 120, 270, m_locanda, margin=140); add('covo', 480, 380, 116, 230, m_covo, margin=140); add('gara', 640, 460, 320, 290, m_gara, margin=100); add('garaL', 460, 400, 230, 240, lambda: m_gara(True), margin=100)
    for k, y in enumerate(('', 'Y')): add('carretta' + y, 130, 110, 65, 70, lambda k=k: m_carretta(k), margin=20)
    for n, a in (('chiusa', (0, 0)), ('chiusaA', (0, 1)), ('chiusaY', (1, 0)), ('chiusaYA', (1, 1))): add(n, 220, 200, 90, 135, lambda a=a: m_chiusa(*a), margin=60)
    add('catino', 180, 150, 85, 85, m_catino, margin=40)
    add('porto', 250, 230, 125, 150, m_porto, margin=60)
    add('cantiere', 700, 460, 220, 220, m_cantiere, margin=140)
    for i in range(3): add(f'rudere{i}', 250, 210, 125, 130, lambda i=i: m_rudere(i), margin=60)
    for n, f, w, h in (('arcata', lambda a: m_arcata(a), 620, 380), ('barca', lambda a: m_barca(a), 240, 170), ('nave', lambda a: m_nave(a), 270, 200), ('galea', lambda a: m_galea(a), 330, 270), ('galeaF', lambda a: m_galeaF(a), 330, 270), ('brulotto', lambda a: m_brulotto(a), 240, 190), ('catena', lambda a: m_catena(a), 130, 90), ('barchino', lambda a: m_barchino(a), 150, 110), ('molo', lambda a: m_molo(a), 150, 130), ('ruota', lambda a: m_ruota(a), 190, 190)):
        for k, y in enumerate(('', 'Y')): add(n + y, w, h, w // 2, h * 6 // 10, lambda f=f, k=k: f(k), margin=60)
    for k in range(4):                          # montato sulla porta; `pontile` è la forma mobile della vista 3D
        add(f'pontile{k}', 190, 130, 95, 80, lambda k=k: m_pontile(k), margin=40)
        add(f'montato{k}', 190, 220, 95, 170, lambda k=k: m_pontile(k, False, True), margin=90)     # per i fogli della vista piatta, con le catene
        add(f'montato{k}su', 190, 220, 95, 170, lambda k=k: m_pontile(k, True, True), margin=90)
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
    for k in range(16):
        add(f'palizzata{k}', 220, 170, 90, 112, lambda k=k: m_palizzata(k), margin=60)
    add('pali', 220, 150, 90, 90, m_pali, margin=60)
    for d in range(4):
        for tower in (False, True):
            add(f"scala{d}{'t' if tower else ''}", 360, 290, 130, 200, lambda d=d, tower=tower: m_scala(d, tower))
    add('trappola', 170, 110, 80, 60, m_trappola, margin=30)
    add('braciere', 220, 170, 90, 110, m_braciere, margin=60)
    add('stendardo', 240, 230, 90, 176, m_stendardo, margin=60)
    add('tenda', 480, 340, 116, 200, m_tenda)
    for i in range(3):
        add(f'palma{i}', 320, 340, 130, 295, lambda i=i: m_palma(i))
    for k in range(16):
        for g, q in enumerate(GRADES):
            for v in ('', 'v1', 'v2') if k in (5, 10) else ('',):          # tratti diritti diversi, per non ripetersi
                add(f'muro{k}{q}{v}', 330, 270, 100, 200, lambda k=k, g=g: m_muro(k, g))
    for a in (0, 1):
        for g, q in enumerate(GRADES):
            add(f'porta{a}{q}', 390, 310, 110, 230, lambda a=a, g=g: m_porta(a, g))
            add(f'porta{a}{q}A', 390, 310, 110, 230, lambda a=a, g=g: m_porta(a, g, True))
    for i in range(4):
        add(f'pino{i}', 280, 250, 86, 200, lambda i=i: m_pino(i))
    for i in range(2):
        add(f'quercia{i}', 320, 230, 106, 170, lambda i=i: m_quercia(i))
    for n in ('palco', 'tavolata', 'sacello'):          # l'arredo delle feste
        add(n, 420, 380, 140, 250, lambda n=n: globals()['m_' + n]())
    for i in range(3):
        add(f'roccia{i}', 240, 150, 82, 88, lambda i=i: m_roccia(i))
    import popoli                                       # le rocche, le case e le caserme dei popoli lontani
    for n, f in popoli.jobs().items():
        add(n, *((700, 500, 220, 260) if n.startswith('rocca') else (480, 360, 116, 220)), f, margin=140)
        RUINED[n] = RUINED[re.match('rocca|caserma|casa', n)[0]]
    import mura                                         # e le loro mura, con le misure di quelle comuni
    size = {j[0]: j[1:5] for j in out}
    for n, (common, f) in mura.jobs().items():
        add(n, *size[common], f, margin=90)
        if common in ('muro5', 'muro10', 'muro5m', 'muro10m', 'muro5b', 'muro10b') or common[:5] in ('torre', 'porta') and common[-1] != 'A': RUINED[n] = RUINED[common]
    for j in [j for j in out if j[0] in RUINED]:
        out.append((j[0] + 'Rotto', *j[1:]))
    # unità: 8 direzioni. d = angolo nel piano di gioco, 0 = +gx, 2 = +gy
    frames = [('i', 'idle', 0)] + [(f'w{i}', 'walk', i / 8) for i in range(8)] + [(f'a{i}', 'attack', v) for i, v in enumerate((0, .45, 1, .7))]
    # le pose di mezzo: il passo ne ha sedici, il colpo otto
    frames += [(f'w{8 + i}', 'walk', (i + .5) / 8) for i in range(8)] + [(f'a{4 + i}', 'attack', v) for i, v in enumerate((.22, .75, .85, .35))]
    for kind in ('arciere', 'balestriere', 'lanciere', 'picchiere', 'spadaccino', 'predone', 'fromboliere', 'bruto', 'geniere', 'scalatore', 'signore', 'medico', 'sabotatore',
                 'giannizzero', 'azap', 'deli', 'huscarlo', 'berserker'):
        k = 1.18 if kind in ('bruto', 'berserker') else 1.1 if kind == 'signore' else 1.0
        for d in range(8):
            for code, pose, ph in [f for f in frames if f[1] != 'attack'] if kind == 'medico' else frames:
                add(f'{kind}_{d}_{code}', 230, 190, 100, 140,
                    lambda kind=kind, pose=pose, ph=ph, d=d, k=k: turned(d, lambda: scaled(lambda: person(kind, pose, ph), k)), margin=25, res=MAN)
        add(f'{kind}_dead', 200, 140, 100, 80, lambda kind=kind: lying(kind), margin=25, res=MAN)
        for i, v in enumerate((.3, .68)):
            add(f'{kind}_f{i}', 280, 220, 130, 150, lambda kind=kind, v=v: lying(kind, v), margin=25, res=MAN)
        for way in (1, 2):
            for code, v in ((f'f{way * 2}', .3), (f'f{way * 2 + 1}', .68), (f'dead{way}', 1)):
                add(f'{kind}_{code}', 280, 240, 130, 150, lambda kind=kind, v=v, way=way: lying(kind, v, way), margin=25, res=MAN)
    for kind in ('cavaliere', 'incursore', 'arcierecavallo', 'sipahi', 'keshik', 'nomade'):
        for d in range(8):
            for code, pose, ph in frames:
                add(f'{kind}_{d}_{code}', 280, 260, 130, 170,
                    lambda kind=kind, pose=pose, ph=ph, d=d: turned(d, lambda: mounted(kind, pose, ph)), margin=25, res=MAN)
        for code, v in (('f0', .3), ('f1', .68), ('dead', 1)):
            add(f'{kind}_{code}', 340, 290, 165, 180, lambda kind=kind, v=v: lying_horse(kind, v), margin=30, res=MAN)
    engines = {
        'ariete': (m_ariete, 300, 220, 130, 150),
        'balista': (m_balista, 300, 220, 130, 150),
        'catapulta': (m_catapulta, 340, 500, 150, 420),
        'mangano': (m_mangano, 420, 420, 190, 310),
        'trabucco': (m_trabucco, 440, 400, 200, 290),
        'torreassedio': (lambda p, a: m_torreassedio(p), 380, 390, 160, 300),
        'carovana': (m_carovana, 380, 300, 170, 200),
        'pavese': (m_pavese, 300, 220, 130, 150),
    }
    for kind, (model, w, h, ox, oy) in engines.items():
        for d in range(8):
            for i in range(3):
                add(f'{kind}_{d}_w{i}', w, h, ox, oy, lambda model=model, d=d, i=i: turned(d, lambda: model(i / 3, 0)), margin=30)
            if kind not in ('torreassedio', 'carovana', 'pavese'):
                for i, v in enumerate((.5, 1)):
                    add(f'{kind}_{d}_a{i}', w, h, ox, oy, lambda model=model, d=d, v=v: turned(d, lambda: model(0, v)), margin=30)
    for carry in ('uomo', 'donna', 'legno', 'pietra', 'sacco', 'cesto', 'armi'):
        who = 'donna' if carry == 'donna' else 'uomo'
        for d in range(8):
            for code, pose, ph in frames[:9]:
                add(f'popolo_{carry}_{d}_{code}', 180, 160, 90, 118,
                    lambda who=who, pose=pose, ph=ph, d=d, carry=carry: turned(d, lambda: person(who, pose, ph, carry=carry)), margin=25, res=MAN)
    for who in ('uomo', 'donna'):
        add(f'popolo_{who}_dead', 200, 140, 100, 80, lambda who=who: lying(who), margin=25, res=MAN)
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

def settle(objs):
    """Appoggia a terra ciò che è stato ruotato."""
    import numpy as np
    bpy.context.view_layer.update()
    low = 9.0
    for o in objs:
        co = np.empty(len(o.data.vertices) * 3, 'f')
        o.data.vertices.foreach_get('co', co)
        w = np.array(o.matrix_world)
        low = min(low, float((co.reshape(-1, 3) @ w[2, :3] + w[2, 3]).min()))
    t = Matrix.Translation((0, 0, .004 - low))
    for o in objs:
        o.matrix_world = t @ o.matrix_world

def lying(kind, f=1, way=0):
    """Caduta: in avanti, sulla schiena o sul fianco. f = quanto è già a terra."""
    start = len(OBJS)
    person(kind, 'idle' if way == 0 or f < .5 else f'dead{way}')
    bpy.context.view_layer.update()
    a = math.radians(88 * f)
    r = Matrix.Rotation(a, 4, 'Y') if way == 0 else Matrix.Rotation(-a, 4, 'Y') if way == 1 else Matrix.Rotation(a, 4, 'X') @ Matrix.Rotation(a * .15, 4, 'Y')
    shift = ((-.25 * f, 0, 0), (.3 * f, 0, 0), (0, .25 * f, 0))[way]
    r = Matrix.Rotation((0, 2.2, 4.4)[way], 4, 'Z') @ Matrix.Translation(shift) @ r
    for o in OBJS[start:]:
        o.matrix_world = r @ o.matrix_world
    settle(OBJS[start:])
    if way and f == 1:
        people().dropped(kind)

def lying_horse(kind, f=1):
    """Il cavallo si abbatte sul fianco e il cavaliere resta accanto."""
    horse(COATS[kind], BARDING.get(kind), 'idle', 0)
    bpy.context.view_layer.update()
    r = Matrix.Translation((0, .2 * f, 0)) @ Matrix.Rotation(math.radians(84 * f), 4, 'X')
    for o in OBJS:
        o.matrix_world = r @ o.matrix_world
    settle(OBJS)
    start = len(OBJS)
    lying(kind, f, 1)
    bpy.context.view_layer.update()
    for o in OBJS[start:]:
        o.matrix_world = Matrix.Translation((.1, -.34 - .1 * f, .3 * (1 - f))) @ o.matrix_world

# ---------------------------------------------------------------- edifici in rovina
def ruin(size, tall):
    """Squarcia il modello: conci e tegole mancanti, travi annerite, macerie ai piedi."""
    bpy.context.view_layer.update()
    lo, hi = -.5, size - .5
    at = lambda o: o.matrix_world @ (sum((Vector(v) for v in o.bound_box), Vector()) / 8)
    # punti colpiti: sulle due facciate in vista e sulla falda del tetto rivolta a chi guarda
    if size == 1:
        holes = [(Vector((.06, -.06, tall * 1.1)), .23), (Vector((.2, -.2, tall * .35)), .1)]
    else:
        mid = lo + size / 2
        tiles = [at(o) for o in OBJS if o.material_slots[0].material.name.startswith(('tile', 'roof', 'straw'))]
        tiles = [c for c in tiles if c.x > mid + .1 * size or c.y < -mid - .1 * size]
        peak = max((c.z for c in tiles), default=0)
        slope = [c for c in tiles if .3 * tall + .35 * peak < c.z < .82 * peak and c.y < -mid - .08 * size]
        roof = random.choice(slope) if slope else Vector((mid + .2 * size, -(mid + .2 * size), tall * 1.02))
        holes = [(Vector((lo + size * .3, -hi + .08, tall * .5)), .14 + .05 * size), (Vector((hi - .08, -(lo + size * .62), tall * .55)), .14 + .05 * size), (roof, .14 + .06 * size)]
    soot = mat('fuliggine', (26, 22, 19), rough=.95, noise=.5, scale=20)
    gone = 0
    for o in list(OBJS):
        c = at(o)
        big = max(o.dimensions)
        if big > .75 * size and big > .5:
            if len(o.data.vertices) <= 4 and c.z > .2:
                o.material_slots[0].material = soot            # il sottotetto si vede attraverso i buchi
            continue
        for h, r in holes:
            d = (c - h).length + random.uniform(-.05, .05)
            if size == 1 and c.z > h.z - .1 and (c - h).xy.length < r + (.07 if c.z > tall else 0):
                d = 0                                          # niente conci sospesi sopra lo squarcio
            if d < r:
                OBJS.remove(o)
                bpy.data.objects.remove(o)
                gone += 1
                break
            if d < r + .13 and c.z > .05:
                if random.random() < .55:
                    o.material_slots[0].material = soot
                if big < .4:
                    o.matrix_world = Matrix.Translation((random.uniform(-.015, .015), random.uniform(-.015, .015), -random.uniform(0, .035))) @ o.matrix_world
                break
    top, r = holes[-1]
    for i in range(5 if size > 1 else 0):                                         # travi rimaste
        a = i * 1.26 + .4
        p = top + Vector((math.cos(a) * r, math.sin(a) * r, -.1))
        rod(tuple(p), tuple(p + Vector((-math.cos(a) * r * random.uniform(.3, .9), -math.sin(a) * r * random.uniform(.3, .9), random.uniform(-.02, .16)))), .022, soot)
    for _ in range(26 * size):                                 # macerie ai piedi delle due facciate
        t, out = random.gauss(.35 if _ % 2 else .6, .2), abs(random.gauss(0, .11))
        x, y = (lo + size * t, -hi - out + .06) if _ % 2 else (hi + out - .06, -(lo + size * t))
        rubble(x, y, random.uniform(.015, .055))
    for i in range(3 * size):
        t = random.uniform(.15, .8)
        x, y = (lo + size * t, -hi - .06) if i % 2 else (hi + .06, -(lo + size * t))
        a = random.uniform(0, 3)
        rod((x, y, .02), (x + math.cos(a) * .22, y + math.sin(a) * .1, random.uniform(.03, .12)), .017, soot if i % 3 else wood(1))
    return gone

# nome -> (caselle, altezza): si rendono anche in rovina
RUINED = {'casello': (2, .6), 'cacciatore': (2, .55), 'canile': (2, .4), 'rocca': (3, .95), 'casa': (2, .62), 'casa1': (2, .62), 'casa2': (2, .62), 'casaT': (2, .62), 'casaT1': (2, .62), 'casaT2': (2, .62), 'cantiere': (3, .5), 'faro': (2, 1.3), 'ospedale': (2, .75), 'locanda': (2, .65), 'portoP': (2, .6), 'boscaiolo': (2, .5), 'caserma': (2, .62), 'officina': (2, .58), 'taverna': (2, .58), 'cappella': (2, .7), 'arcaio': (2, .55),
          'lanciaio': (2, .55), 'fabbro': (2, .55), 'miniera': (2, .4), 'fattoria': (2, .4), 'forno': (2, .45), 'mercato': (2, .45), 'prigione': (2, .5), 'granaio': (2, .55), 'mulino': (2, .85)}
RUINED |= {f'torre{q}': (2, 1.25) for q in GRADES} | {f'muro{k}{q}': (1, 1.05) for k in range(16) for q in GRADES} | {f'porta{a}{q}': (1, 1.35) for a in (0, 1) for q in GRADES} | {f'palizzata{k}': (1, .5) for k in range(16)}

# edificio -> caselle per lato
GROUNDED = {n: 2 for n in ('casello', 'canile', 'cacciatore', 'faro', 'ospedale', 'locanda', 'covo', 'torre', 'torrem', 'torreb', 'casa', 'boscaiolo', 'cava', 'caserma', 'officina', 'taverna', 'arcaio', 'lanciaio',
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
    todo = [j for j in todo if not j[0].startswith(('pontile', 'sponda')) and j[0] != 'fondo']        # solo per la vista 3D
    if '--elenco' in sys.argv:              # per tools/studio.cjs, che ritrae i modelli della vista 3D
        return json.dump([[*j[:5], j[6]] for j in todo], open(option('--elenco'), 'w'))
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
        random.seed(sum(map(ord, name.split('_')[0].removesuffix('Rotto'))))
        make()
        if name.endswith('Rotto'):
            ruin(*RUINED[name[:-5]])
        if name.removesuffix('Rotto') in GROUNDED:
            clutter(GROUNDED[name.removesuffix('Rotto')])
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
        spot = os.path.join(tmp, name + '.json')            # ritratti di tools/studio.cjs: già ritagliati, con la loro origine
        if os.path.exists(spot):
            (ox, oy), (w, h) = json.load(open(spot)), (im.width + 6, im.height + 6)
            wide = Image.new('RGBA', (w, h))
            wide.paste(im, (3, 3))
            im, ox, oy = wide, ox + 3, oy + 3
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
    family = lambda n: n.split('_')[0] if '_' in n else (re.search('Ottomani|Nord|Steppa', n) or [''])[0]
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
