"""Cornici dei menu: radici intrecciate con foglie e brace, più le miniature di edifici e truppe.

    PHOTO_DIR=... python tools/render_menu.py tratti|angoli|fregio|ritratti      (serve bpy)
    PHOTO_DIR=... SPRITE_DIR=... python tools/render_menu.py miniature|chiudi

La cornice è fatta di tratti tutti diversi che src/frame.ts accosta a caso. Combaciano perché nei
giunti l'intreccio è sempre lo stesso (stessa fase, stessa andatura); ogni irregolarità si spegne
prima del giunto. Si segue il bordo in senso orario: la luce gira al posto dei tratti.
"""
import json, math, os, random, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MENU = os.path.join(ROOT, 'src', 'menu')
OUT = os.environ.get('OUT_DIR', MENU)
IVY = os.path.join(assets.CACHE, 'LeafSet017')      # edera di ambientCG (CC0): https://ambientcg.com/get?file=LeafSet017_2K-JPG.zip
SCALE = float(os.environ.get('SCALE', 1))
TAU = math.tau

# --- percorso della cornice ---
SIDE, INSET, BEND = 4.0, .43, .45            # lato totale, distanza dell'asse dal bordo, raggio degli angoli
CORNER = 2 * (1 - INSET - BEND) + math.pi / 2 * BEND
LAP = 4 * (2 + CORNER)

def track(s):
    """Punto e tangente dell'asse a distanza s, partendo dall'inizio del lato alto (x=1)."""
    s %= LAP
    k, s = int(s // (2 + CORNER)), s % (2 + CORNER)
    run = 2 + (1 - INSET - BEND)
    if s <= run:
        x, y, a = 1 + s, INSET, 0.0
    elif s <= run + math.pi / 2 * BEND:
        a = (s - run) / BEND
        x, y = 1 + run + BEND * math.sin(a), INSET + BEND * (1 - math.cos(a))
    else:
        a = math.pi / 2
        x, y = SIDE - INSET, INSET + BEND + (s - run - math.pi / 2 * BEND)
    # un quarto di giro per lato
    for _ in range(k):
        x, y, a = SIDE - y, x, a + math.pi / 2
    return x, y, a

PACE = .42                          # giri per unità nei giunti
def wind(u, length, turns):
    """Da 0 a `turns` giri lungo un tratto, con la stessa andatura ai due capi."""
    m = PACE * length
    return (u ** 3 - 2 * u * u + u) * m + (3 * u * u - 2 * u ** 3) * turns + (u ** 3 - u * u) * m

def turn(s):
    """Un giro per lato; negli angoli le radici corrono affiancate."""
    k, r = divmod(s, 2 + CORNER)
    return k + (wind(r / 2, 2, 1) if r <= 2 else 1 + wind((r - 2) / CORNER, CORNER, 0))

def grain(s):
    """Scorrimento della corteccia: intero nei giunti."""
    k, r = divmod(s, 2 + CORNER)
    return 3 * k + (r if r <= 2 else 2 + (r - 2) / CORNER)

def smooth(a, b, x):
    x = min(1, max(0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)

def waves(rnd, slow=1.0):
    parts = [(rnd.uniform(.6, 1), rnd.uniform(1.2, 2.2) * slow, rnd.random() * TAU), (rnd.uniform(.3, .6), rnd.uniform(2.6, 4.5) * slow, rnd.random() * TAU), (rnd.uniform(.1, .3), rnd.uniform(6, 9) * slow, rnd.random() * TAU)]
    return lambda x: sum(a * math.sin(f * x + p) for a, f, p in parts) / 1.4

# (apertura, fase, raggio, giri): tre radici grosse, quattro sottili
STRANDS = [(.115, 0, .135, 1), (.165, .36, .088, 1), (.18, .62, .058, 1), (.19, .82, .042, 1), (.225, .18, .026, -1), (.24, .57, .019, -2), (.215, .4, .011, 3)]
EMBER = (.02, 0, .075, 1)

def lay(kind, turns, w=0.0, wild=None):
    """Scarto verso l'interno, altezza e raggio di una radice dopo `turns` giri; w = 0 nei giunti."""
    spread, phase, radius, spin = kind
    t = TAU * (turns * spin + phase)
    out, up, r = spread * math.cos(t) * (1 + .14 * math.sin(TAU * turns + 5 * phase)), spread * .8 * math.sin(t), radius * (1 + .14 * math.sin(TAU * turns + 9 * phase))
    if w and wild:
        out, up, r = out * (1 + w * wild['open']) + w * wild['out'], up * (1 + w * wild['open'] * .6) + w * wild['up'], r * max(.3, 1 + w * wild['fat'])
    return out, up, r

# --- scena ---
def stage(w, h, left, top, wide, quarter=0):
    import bpy
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = int(os.environ.get('SAMPLES', 160))
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = .5
    sc.render.resolution_x, sc.render.resolution_y = round(w * SCALE), round(h * SCALE)
    sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    nt = sc.world.node_tree
    sky = nt.nodes.new('ShaderNodeTexEnvironment')
    sky.image = bpy.data.images.load(assets.hdri('kloofendal_48d_partly_cloudy_puresky'))
    turn_ = nt.nodes.new('ShaderNodeMapping')
    turn_.inputs['Rotation'].default_value = (math.radians(-60), 0, math.radians(30 + 90 * quarter))
    nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Generated'], turn_.inputs['Vector'])
    nt.links.new(turn_.outputs['Vector'], sky.inputs['Vector'])
    clip = nt.nodes.new('ShaderNodeVectorMath')
    clip.operation = 'MINIMUM'
    clip.inputs[1].default_value = (1.5, 1.5, 1.5)
    nt.links.new(sky.outputs['Color'], clip.inputs[0])
    nt.links.new(clip.outputs['Vector'], nt.nodes['Background'].inputs['Color'])
    nt.nodes['Background'].inputs['Strength'].default_value = .55
    for energy, col, at in ((4.5, (1, .87, .68), (-.6, .8, .9)), (1.2, (.6, .75, 1), (.8, -.5, .5))):
        l = bpy.data.lights.new('l', 'SUN')
        l.energy, l.color, l.angle = energy, col, .12
        o = bpy.data.objects.new('l', l)
        sc.collection.objects.link(o)
        c_, s_ = math.cos(quarter * math.pi / 2), math.sin(quarter * math.pi / 2)
        o.rotation_euler = Vector((at[0] * c_ - at[1] * s_, at[0] * s_ + at[1] * c_, at[2])).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c')
    cam.type, cam.ortho_scale = 'ORTHO', wide
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    co.location = (left + wide * min(1, w / h) / 2, top - wide * min(1, h / w) / 2, 10)
    sc.camera = co
    return bpy

def image(bpy, path, colour):
    n = bpy.data.images.load(path, check_existing=True)
    if not colour:
        n.colorspace_settings.name = 'Non-Color'
    return n

def bark(bpy, tint, name, moss=.5, quarter=0):
    """Corteccia fotografica; il muschio cresce dove la superficie guarda in alto e nelle pieghe."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    new, link = nt.nodes.new, nt.links.new
    p = nt.nodes['Principled BSDF']
    p.inputs['Roughness'].default_value = .82
    p.inputs['Specular IOR Level'].default_value = .3
    def tex(path, colour):
        n = new('ShaderNodeTexImage')
        n.image = image(bpy, path, colour)
        return n
    colour, height = assets.texture('bark_willow_02', '2k')
    green, _ = assets.texture('moss_wood', '2k')
    mul = new('ShaderNodeMix')
    mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1
    link(tex(colour, True).outputs['Color'], mul.inputs[6])
    mul.inputs[7].default_value = (*tint, 1)
    h = tex(height, False)
    # pieghe più scure, creste più chiare
    deep = new('ShaderNodeMapRange')
    deep.inputs['To Min'].default_value, deep.inputs['To Max'].default_value = .35, 1.25
    link(h.outputs['Color'], deep.inputs['Value'])
    shade = new('ShaderNodeMix')
    shade.data_type, shade.blend_type = 'RGBA', 'MULTIPLY'
    shade.inputs['Factor'].default_value = 1
    link(mul.outputs[2], shade.inputs[6])
    link(deep.outputs['Result'], shade.inputs[7])
    geo, split = new('ShaderNodeNewGeometry'), new('ShaderNodeVectorMath')
    split.operation = 'DOT_PRODUCT'
    split.inputs[1].default_value = (-math.sin(quarter * math.pi / 2), math.cos(quarter * math.pi / 2), 0)
    link(geo.outputs['Normal'], split.inputs[0])
    facing = new('ShaderNodeMath')
    facing.operation = 'MULTIPLY_ADD'
    link(split.outputs['Value'], facing.inputs[0])
    facing.inputs[1].default_value = .55
    link(h.outputs['Color'], facing.inputs[2])
    mask = new('ShaderNodeMapRange')
    mask.inputs['From Min'].default_value, mask.inputs['From Max'].default_value = 1.12 - moss * .5, 1.4 - moss * .5
    link(facing.outputs['Value'], mask.inputs['Value'])
    coat = new('ShaderNodeMix')
    coat.data_type = 'RGBA'
    dim = new('ShaderNodeMix')
    dim.data_type, dim.blend_type = 'RGBA', 'MULTIPLY'
    dim.inputs['Factor'].default_value = 1
    dim.inputs[7].default_value = (.42, .36, .3, 1)
    link(tex(green, True).outputs['Color'], dim.inputs[6])
    link(mask.outputs['Result'], coat.inputs['Factor'])
    link(shade.outputs[2], coat.inputs[6])
    link(dim.outputs[2], coat.inputs[7])
    link(coat.outputs[2], p.inputs['Base Color'])
    b = new('ShaderNodeBump')
    b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = .7, .02
    link(h.outputs['Color'], b.inputs['Height'])
    link(b.outputs['Normal'], p.inputs['Normal'])
    return m

def coal(bpy):
    """Brace: crosta nera, crepe che ardono."""
    m = bpy.data.materials.new('brace')
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (.012, .009, .008, 1)
    h = nt.nodes.new('ShaderNodeTexImage')
    h.image = image(bpy, assets.texture('bark_willow_02', '2k')[1], False)
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = .22, (1, .27, .02, 1)
    e[1].position, e[1].color = .6, (.012, .0004, 0, 1)
    mid = ramp.color_ramp.elements.new(.4)
    mid.color = (.42, .022, .0008, 1)
    nt.links.new(h.outputs['Color'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 2.4
    return m

def ivy(bpy, tint, name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    new, link = nt.nodes.new, nt.links.new
    p, out = nt.nodes['Principled BSDF'], nt.nodes['Material Output']
    def tex(kind, colour):
        n = new('ShaderNodeTexImage')
        n.image = image(bpy, os.path.join(IVY, f'LeafSet017_2K-JPG_{kind}.jpg'), colour)
        return n
    mul = new('ShaderNodeMix')
    mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1
    link(tex('Color', True).outputs['Color'], mul.inputs[6])
    mul.inputs[7].default_value = (*tint, 1)
    link(mul.outputs[2], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = .42
    nor = new('ShaderNodeNormalMap')
    nor.inputs['Strength'].default_value = 1.6
    link(tex('NormalGL', False).outputs['Color'], nor.inputs['Color'])
    link(nor.outputs['Normal'], p.inputs['Normal'])
    glow, blend, clear, cut = new('ShaderNodeBsdfTranslucent'), new('ShaderNodeMixShader'), new('ShaderNodeBsdfTransparent'), new('ShaderNodeMixShader')
    link(mul.outputs[2], glow.inputs['Color'])
    blend.inputs['Fac'].default_value = .25
    link(p.outputs[0], blend.inputs[1])
    link(glow.outputs[0], blend.inputs[2])
    link(tex('Opacity', False).outputs['Color'], cut.inputs['Fac'])
    link(clear.outputs[0], cut.inputs[1])
    link(blend.outputs[0], cut.inputs[2])
    link(cut.outputs[0], out.inputs['Surface'])
    return m

_height = None
def relief(u, v):
    """Altezza della corteccia (0..1) alle coordinate del tubo, periodica."""
    global _height
    if _height is None:
        from PIL import Image
        im = Image.open(assets.texture('bark_willow_02', '2k')[1]).convert('L').resize((512, 512), Image.LANCZOS)
        _height = np.asarray(im, float)[::-1] / 255
    return _height[np.floor(v * 512).astype(int) % 512, np.floor(u * 512).astype(int) % 512]

def tube(bpy, pts, radii, us, m, around=56, rough=.3):
    """Un tubo lungo i punti con la corteccia in rilievo; `us` la fa scorrere, periodica sui lati."""
    P, R, U = np.array(pts, float), np.array(radii, float), np.array(us, float)
    D = np.gradient(P, axis=0)
    D /= np.linalg.norm(D, axis=1, keepdims=True)
    A = np.cross(D, (0, 0, 1))
    A /= np.linalg.norm(A, axis=1, keepdims=True)
    B = np.cross(A, D)
    n, count = around, len(P)
    t = np.arange(n) / n
    h = relief(np.tile(t, (count, 1)), np.repeat(U[:, None], n, 1))
    # nervature lunghe: le radici non sono tonde
    ribs = .1 * np.sin(TAU * (3 * t[None] + U[:, None])) + .07 * np.sin(TAU * (5 * t[None] - 2 * U[:, None]))
    r = R[:, None] * (1 + rough * (h - .5) + ribs * (rough > 0))
    V = P[:, None] + (A[:, None] * np.cos(TAU * t)[None, :, None] + B[:, None] * np.sin(TAU * t)[None, :, None]) * r[..., None]
    i, j = np.meshgrid(np.arange(count - 1), np.arange(n), indexing='ij')
    i, j = i.ravel(), j.ravel()
    k = (j + 1) % n
    faces = np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], 1)
    uv = np.stack([np.stack([j / n, U[i]], 1), np.stack([(j + 1) / n, U[i]], 1), np.stack([(j + 1) / n, U[i + 1]], 1), np.stack([j / n, U[i + 1]], 1)], 1)
    me = bpy.data.meshes.new('t')
    me.from_pydata(V.reshape(-1, 3).tolist(), [], faces.tolist())
    me.uv_layers.new().data.foreach_set('uv', uv.reshape(-1))
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(m)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('t', me))

# le sei foglie del foglio: riquadro e attacco del gambo, in cinquecentesimi
LEAVES = [((22, 5, 193, 163), (114, 160)), ((307, 24, 440, 160), (376, 154)), ((29, 182, 205, 342), (111, 322)),
          ((310, 195, 458, 323), (387, 303)), ((20, 343, 218, 496), (122, 484)), ((293, 342, 453, 493), (381, 484))]
def leaf(bpy, rnd, at, angle, size, m, tilt=0.0):
    from mathutils import Vector, Euler
    (x0, y0, x1, y1), (sx, sy) = rnd.choice(LEAVES)
    n, verts, faces, uv = 12, [], [], []
    curl, fold, wave, ph = rnd.uniform(.12, .5), rnd.uniform(.1, .4), rnd.uniform(.02, .07), rnd.uniform(0, 6)
    for j in range(n + 1):
        for i in range(n + 1):
            u, v = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n
            along, side = (sy - v) / 150, (u - sx) / 150
            verts.append(Vector((along, -side, fold * abs(side) - curl * along * abs(along) + wave * math.sin(9 * side + 6 * along + ph))) * size)
            uv.append((u / 500, 1 - v / 500))
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i
            faces.append((a, a + 1, a + n + 2, a + n + 1))
    me = bpy.data.meshes.new('l')
    me.from_pydata(verts, [], faces)
    layer = me.uv_layers.new()
    for l in me.loops:
        layer.data[l.index].uv = uv[l.vertex_index]
    for f in me.polygons:
        f.use_smooth = True
    me.materials.append(m)
    o = bpy.data.objects.new('l', me)
    bpy.context.scene.collection.objects.link(o)
    o.location, o.rotation_euler = at, Euler((tilt, -.2, angle))

def sprig(bpy, rnd, at, angle, length, woodm, leaves, count=5, bend=.8, big=.17):
    """Un rametto che si arriccia, con le foglie alterne."""
    pts, radii, x, y, a, n = [], [], at[0], at[1], angle, 22
    turnby = bend * rnd.choice((-1, 1)) if bend > 0 else bend
    for i in range(n + 1):
        u = i / n
        pts.append((x, y, at[2] + .12 * math.sin(u * 2.4)))
        radii.append(.026 * (1 - .75 * u))
        x += math.cos(a) * length / n
        y += math.sin(a) * length / n
        a += turnby / n * (1 + 1.6 * u)
    tube(bpy, pts, radii, [i / n for i in range(n + 1)], woodm, 10, .1)
    for k in range(count):
        i = round((k + 1) / count * n)
        d = math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0])
        off = 0 if k == count - 1 else (1 if k % 2 else -1) * rnd.uniform(.7, 1.15)
        leaf(bpy, rnd, (pts[i][0], pts[i][1], pts[i][2] + .03), d + off, big * rnd.uniform(.8, 1.15) * (1 - .25 * k / count), rnd.choice(leaves), rnd.uniform(-.35, .35))

def palette(bpy, quarter=0):
    woods = [bark(bpy, c, f'b{i}', moss, quarter) for i, (c, moss) in enumerate((((.95, .72, .54), .55), ((.62, .47, .36), .75), ((1.1, .86, .66), .3), ((.42, .32, .25), .4)))]
    greens = [ivy(bpy, c, f'g{i}') for i, c in enumerate(((.62, .72, .5), (.8, .85, .55), (.42, .55, .38), (.6, .72, .5), (1.25, .5, .22)))]
    return woods, greens, coal(bpy)

# --- tratti ---
UNIT = 144                          # pixel per unità; il bordo intero è largo un'unità
CUTS = [[(2, 1), (3, 1), (1.5, 0), (2.5, 2), (3.5, 1)], [(2.5, 1), (2, 0), (3.5, 2), (1.5, 1), (3, 2)]]      # lunghezza e giri di ogni tratto, due serie
ROW = 1.5

def loose(bpy, rnd, x, y, side, m):
    """Una radice che esce dall'intreccio, scavalca le altre e finisce libera."""
    way, long, n = rnd.choice((-1, 1)), rnd.uniform(.5, .9), 60
    a, b, thick = rnd.uniform(.14, .27), rnd.uniform(4, 7), rnd.choice((.03, .045, .06))
    pts, radii = [], []
    for i in range(n + 1):
        u = i / n
        pts.append((x + way * long * (u - .5), y - side * (-.12 + a * 1.6 * u * u + .03 * math.sin(b * u)), .02 + .3 * math.sin(math.pi * min(1, u * 1.15)) - .1 * u))
        radii.append(thick * (1 - u) ** .7 * (1 + .2 * math.sin(9 * u + b)) + .004)
    tube(bpy, pts, radii, [i / n * long for i in range(n + 1)], m, 18, .3)

def tratti():
    """Cinque tratti per ognuno dei quattro lati: LATO=0 alto, 1 destro, 2 basso, 3 sinistro; SERIE=0/1."""
    q, serie = int(os.environ.get('LATO', 0)), int(os.environ.get('SERIE', 0))
    cuts = CUTS[serie]
    width = max(c[0] for c in cuts)
    bpy = stage(round(width * UNIT), round(len(cuts) * ROW * UNIT), 0, 0, max(width, len(cuts) * ROW), q)
    woods, greens, ember = palette(bpy, q)
    skins = [woods[0], woods[2], woods[1], woods[0], woods[3], woods[2], woods[3]]
    for row, (length, turns) in enumerate(cuts):
        rnd = random.Random(1000 * serie + 100 * q + row + 7)
        axis = row * ROW + INSET + .1
        sag, sagf = rnd.uniform(.04, .09) * rnd.choice((-1, 1)), waves(rnd, 1.1)
        gap, gapat = rnd.uniform(.1, .75), rnd.uniform(.35, .65)
        for k, kind in enumerate([*STRANDS, EMBER]):
            thin = kind[2] < .04
            a, b, c = waves(rnd), waves(rnd), waves(rnd, 1.6)
            amp = 0 if kind is EMBER else rnd.uniform(.06, .12) if thin else rnd.uniform(.05, .11)
            fat = rnd.uniform(.2, .6)
            pts, radii, us, n = [], [], [], round(length * 260)
            for i in range(-round(n * .5 / length), n + round(n * .5 / length) + 1):
                u = i / n
                x = u * length
                if 0 <= u <= 1:
                    # nei giunti sempre la stessa andatura, in mezzo quello che capita
                    t = wind(u, length, turns)
                else:
                    t = PACE * x if u < 0 else turns + PACE * (x - length)
                w = smooth(0, .24, u) * smooth(1, .76, u) if 0 < u < 1 else 0
                bulge = gap * math.exp(-((u - gapat) * length / .45) ** 2)
                out, up, r_ = lay(kind, t, w, {'open': 0 if kind is EMBER else bulge, 'out': sag * sagf(x) + amp * a(x), 'up': .5 * amp * b(x), 'fat': fat * c(x) + (.5 * bulge if kind is EMBER else 0)})
                pts.append((x, -(axis + out), up))
                radii.append(r_)
                us.append(x if u < 0 else round(length) * u if u <= 1 else round(length) + x - length)
            tube(bpy, pts, radii, us, ember if kind is EMBER else skins[k], 18 if thin else 56, .5 if kind is EMBER else .15 if thin else .34)
        for _ in range(rnd.choice((1, 2, 3)) if length > 2 else 1):
            loose(bpy, rnd, rnd.uniform(.5, length - .5), -axis, rnd.choice((-1, 1)), woods[rnd.randrange(4)])
        # qualche tratto è spoglio, qualcuno ha un ciuffo folto in un punto solo
        style = (row + q + 2 * serie) % 5
        spots = [] if style == 0 else [(rnd.uniform(.45, length - .45), 1)] if style == 1 else [(rnd.uniform(.5, length - .5), 5)] if style == 2 else \
            [(rnd.uniform(.45, length * .5), 1), (rnd.uniform(length * .5, length - .45), 3)] if style == 3 else [(rnd.uniform(.5, length - .5), 2)]
        for x, many in spots:
            for _ in range(many):
                side = rnd.choice((-1, 1, 1))              # più spesso verso l'interno
                sprig(bpy, rnd, (x + rnd.uniform(-.08, .08), -(axis + side * rnd.uniform(.05, .14)), .2), -side * rnd.uniform(.3, 2.8), rnd.uniform(.18, .32), woods[1], greens, rnd.choice((2, 3, 4)), rnd.uniform(.3, .9), rnd.uniform(.12, .19))
    bpy.context.scene.render.filepath = os.path.join(OUT, f'tratti{q}{serie}.png')
    bpy.ops.render.render(write_still=True)

def angoli():
    """Un anello di quattro angoli tra tratti lisci; SEME=0/1 per le due versioni."""
    seed = int(os.environ.get('SEME', 0))
    bpy = stage(round(SIDE * UNIT), round(SIDE * UNIT), 0, 0, SIDE)
    woods, greens, ember = palette(bpy)
    skins = [woods[0], woods[2], woods[1], woods[0], woods[3], woods[2], woods[3]]
    rnd = random.Random(50 + seed)
    for k, kind in enumerate([*STRANDS, EMBER]):
        thin, n = kind[2] < .04, 2600
        noise = [(waves(rnd, 2), waves(rnd, 2), waves(rnd, 2)) for _ in range(4)]
        pts, radii, us = [], [], []
        for i in range(n + 1):
            s_ = LAP * i / n
            x, y, d = track(s_)
            q, u = int(s_ // (2 + CORNER)) % 4, (s_ % (2 + CORNER) - 2) / CORNER
            w = smooth(0, .4, u) * smooth(1, .6, u) if 0 < u < 1 else 0
            a, b, c = noise[q]
            free = 0 if kind is EMBER else .06
            out, up, r_ = lay(kind, turn(s_), w, {'open': .15 if kind is not EMBER else 0, 'out': free * a(u * 2), 'up': free * b(u * 2), 'fat': .35 * c(u * 2)})
            pts.append((x - math.sin(d) * out, -(y + math.cos(d) * out), up))
            radii.append(r_)
            us.append(grain(s_))
        tube(bpy, pts, radii, us, ember if kind is EMBER else skins[k], 18 if thin else 56, .5 if kind is EMBER else .15 if thin else .34)
    for q in range(4):
        x, y, d = track(q * (2 + CORNER) + 2 + CORNER / 2)
        # un angolo spoglio e tre di foltezza diversa
        for _ in range((0, 2, 4, 5)[(q + 2 * seed) % 4]):
            a = d + math.pi / 2 + rnd.uniform(-1.3, 1.3) + rnd.choice((0, 0, math.pi))
            sprig(bpy, rnd, (x + rnd.uniform(-.08, .08), -y + rnd.uniform(-.08, .08), .26), -a, rnd.uniform(.2, .32), woods[1], greens, rnd.choice((3, 4)), .7, rnd.uniform(.14, .2))
    bpy.context.scene.render.filepath = os.path.join(OUT, f'angoli{seed}.png')
    bpy.ops.render.render(write_still=True)

def fregio():
    """Il ramo sotto i titoli: due radici che si annodano al centro attorno alla brace."""
    bpy = stage(1200, 290, -5, 1.21, 10)
    woods, greens, ember = palette(bpy)
    rnd, n = random.Random(9), 1500
    for k, (ph, r) in enumerate(((0, .15), (TAU / 3, .12), (TAU * 2 / 3, .1), (1, .035))):
        pts, radii = [], []
        for i in range(n + 1):
            x = -4.6 + 9.2 * i / n
            fade = max(0.0, 1 - abs(x) / 4.65)
            wide = .1 + .36 * math.exp(-(x / .75) ** 2)
            t = 2.6 * x + ph + .5 * math.sin(x * 1.7 + k)
            pts.append((x, wide * math.cos(t) * (.4 + fade) + .1 * math.sin(x * 1.3), wide * .7 * math.sin(t)))
            radii.append(r * fade ** .6 * (1 + .15 * math.sin(4 * x + k * 2)) + .008)
        tube(bpy, pts, radii, [i / n * 9 for i in range(n + 1)], woods[k], 48 if k < 3 else 16)
    # il tizzone al centro del nodo
    m, steps = 24, [i / 40 for i in range(41)]
    tube(bpy, [(.06 * math.sin(6 * u), -.3 + .6 * u, 0) for u in steps], [.2 * math.sin(math.pi * (.06 + .88 * u)) ** .5 for u in steps], steps, ember, 48, .5)
    for x in (-3.6, -2.8, -2.0, -1.2, -.55, .55, 1.2, 2.0, 2.8, 3.6):
        for side in (-1, 1):
            a = (0 if x > 0 else math.pi) + side * (1 if x > 0 else -1) * rnd.uniform(.5, .9)
            sprig(bpy, rnd, (x + rnd.uniform(-.2, .2), side * .08 + .1 * math.sin(x * 1.3), .2), a, rnd.uniform(.55, .85), woods[1], greens, 4, .8, .3)
    bpy.context.scene.render.filepath = os.path.join(OUT, 'fregio.png')
    bpy.ops.render.render(write_still=True)

MEN = 'arciere balestriere lanciere picchiere spadaccino cavaliere balista catapulta trabucco geniere scalatore predone fromboliere incursore bruto ariete torreassedio mangano signore pavese medico arcierecavallo sabotatore carovana giannizzero azap deli sipahi huscarlo berserker keshik nomade'.split()

def ritratti():
    """Le truppe in grande, dagli stessi modelli del gioco: a schermo sono troppo piccole per ingrandirle. SHARD=0/2 divide il lavoro."""
    import render_sprites as rs
    part, parts = map(int, os.environ.get('SHARD', '0/1').split('/'))
    todo, q = {j[0]: j for j in rs.jobs()}, float(os.environ.get('GRANDE', 1.8))
    rs.setup()
    rs.LIVE, rs.STATIC = True, False
    rs.bpy.data.objects['ground'].hide_render = True      # niente ombra a terra
    sc = rs.bpy.context.scene
    sc.render.threads_mode, sc.render.threads = 'FIXED', max(1, os.cpu_count() // parts)
    for n, k in enumerate(MEN):
        path = os.path.join(OUT, k + '.png')
        if n % parts != part or os.path.exists(path):
            continue
        name, w, h, ox, oy, make, res = todo[f'{k}_0_w0']
        sc.cycles.samples = 40
        random.seed(sum(map(ord, k)))
        make()
        rs.render(path, round(w * q), round(h * q), round(ox * q), round(oy * q), res * q)
        rs.clear()
        print('RITRATTO', k, flush=True)

LORDS = {  # tunica, corporatura, pelle, capelli, barba, elmo, mantello, pelliccia
    'fango': ((104, 82, 48), 'bruto', 'middleage_caucasian_male', ('long01', 'br'), 'br', 'cuoio', (62, 48, 32), (92, 70, 48)),
    'ferro': ((120, 128, 140), 'donna', 'young_caucasian_female', ('braid01', 'bl'), None, 'corona', (58, 74, 104), None),
    'corvo': ((26, 26, 32), 'uomo', 'young_caucasian_male', ('short04', 'bk'), 'bk', None, (20, 20, 26), (24, 22, 24)),
    'visir': ((176, 150, 96), 'uomo', 'middleage_asian_male', None, 'gr', None, (110, 34, 40), None),
    'cenere': ((150, 146, 138), 'donna', 'middleage_caucasian_female', None, None, 'velo', (92, 90, 88), None),
    'volpe': ((112, 62, 28), 'uomo', 'young_caucasian_male2', ('long01', 'rd'), 'rd', 'berretto', (52, 66, 44), None),
    **{k: (None,) * 8 for k in ('pascia', 'jarl', 'khan')},          # vestiti come in campo, da persone.py
    'siniscalco': ((44, 58, 82), 'uomo', 'middleage_caucasian_male', None, 'gr', None, (70, 48, 34), None),
}

def velo(w, p):
    """Velo e soggolo: un guscio di panno attorno al viso, e un lino bianco sotto."""
    import math
    import persone as P
    (x, _, top), rx, ry = P.skull(w)
    dark, white = P.cloth('velo', (62, 60, 62)), P.cloth('soggolo', (222, 216, 204))
    with P.On(p, 'head'):
        for m, grow, low, open_ in ((white, .012, -.2, 44), (dark, .024, -.3, 58)):
            co, f, n, rows = [], [], 64, 26
            for j in range(rows):
                t = j / (rows - 1)
                # calotta, poi il panno scende e si allarga sulle spalle
                z = .014 * (1 if m is dark else .4) + low * t ** 1.35
                k = math.sin(min(1, t * 3.1) * math.pi / 2) ** .8 * (1 + max(0, t - .55) * (.9 if m is dark else .35))
                for i in range(n):
                    gap = math.radians(open_) * min(1, max(0, (t - .14) * 7))
                    a = gap + (math.tau - 2 * gap) * i / (n - 1)
                    fold = 1 + .035 * math.sin(a * 9) * max(0, t - .4)
                    co.append((x - .004 + math.cos(a) * (rx + grow) * k * fold, math.sin(a) * (ry + grow) * k * fold, top + z))
            for j in range(rows - 1):
                for i in range(n - 1):
                    f.append((j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i))
            P.place(P.mesh('velo', co, f), m, ('SOLIDIFY', {'thickness': .004, 'offset': 0}))

def berretto(w, p):
    """Berretto di feltro con la penna."""
    import math
    import persone as P
    (x, _, top), rx, ry = P.skull(w)
    m, R = P.cloth('berretto', (56, 74, 44)), ry + .014
    with P.On(p, 'head'):
        # floscio, più alto dietro e calato sulla fronte
        P.lathe([(.001, .128), (R * .3, .127), (R * .6, .121), (R * .85, .105), (R * 1.02, .078), (R * 1.08, .045), (R * 1.05, .016), (R * 1.04, .0), (R * 1.16, .006), (R * 1.3, .03), (R * 1.33, .046)], m, (x - .006, 0, top - .1), ((rx + .016) / R, 1), thick=.006,
                bumps=lambda a, z: .07 * math.sin(a * 2 + 1) * max(0, z - .04) * 10 + .02 * math.sin(a * 7) * (z > .02))
        pen = P.cloth('penna', (196, 74, 34))
        P.tube([(x + .03 - .05 * t, -R * 1.12 - .02 * t, top - .07 + .17 * t - .06 * t * t) for t in (i / 12 for i in range(13))],
               [.004 + .016 * math.sin(math.pi * min(1, i / 12 * .94 + .03)) for i in range(13)], pen, 8, .2)

def signori():
    """I quattro signori a mezzo busto, per le carte di scelta. LORD=nome ne fa uno solo."""
    import numpy as np
    import persone as P
    import render_sprites as rs
    P.rs, bpy, Vector = rs, rs.bpy, rs.Vector
    who = os.environ['LORD']
    dye, body, tone, hair, beard, helm, mantle, pelt = LORDS[who]
    far = who in P.LIKE
    P.FINE, whisk, mail = True, P.beard, P.mailed
    P.beard = lambda w, p, c, n=.035, count=2600: whisk(w, p, c, n, 26000)
    def mailed():                                 # anelli alla misura giusta per un ritratto
        m = mail()
        for n in m.node_tree.nodes:
            if n.bl_idname == 'ShaderNodeTexVoronoi': n.inputs['Scale'].default_value = 150
            if n.bl_idname == 'ShaderNodeBump': n.inputs['Distance'].default_value = .0022 * P.UNIT
        return m
    P.mailed = mailed
    if not far:
        P.OUTFIT['signore'] = (dye, body, tone, hair, beard)
        P.livery = lambda own, dark=1.0: P.cloth('mantosignore' if dark < 1 else 'veste', dye)      # nel ritratto ogni signore ha i suoi panni
        cloth, helmet, collar = P.cloth, P.helmet, P.fur_collar
        P.cloth = lambda name, c: cloth(name, mantle if name == 'mantosignore' else (206, 194, 164) if name == 'turbante' else c)
        P.helmet = lambda w, p, kind, m=None: P.turban(w, p) if who == 'visir' else velo(w, p) if helm == 'velo' else berretto(w, p) if helm == 'berretto' else helmet(w, p, helm, P.leather('elmo', (78, 52, 34), .5) if helm == 'cuoio' else None) if helm else None
        P.fur = lambda: rs.mat('pelliccia', pelt or (200, 196, 190), rough=.8, noise=.6, scale=30, bump=.1)
        P.fur_collar = lambda *a, **k: collar(*a, **k) if pelt else None
        # senza armi davanti al viso; il Corvo porta la barba corta
        beard_ = P.beard
        P.beard = lambda w, p, c, n=.035, count=2600: beard_(w, p, c, {'corvo': .012, 'volpe': .01, 'siniscalco': .02}.get(who, n), count)
        # gente di chiesa, d'affari e di penna: panno al posto del ferro
        sleeve = {'cenere': (70, 68, 70), 'volpe': (58, 70, 46), 'siniscalco': (92, 40, 36)}.get(who)
        if sleeve:
            P.mailed = lambda: cloth('manica', sleeve)
            lathe = P.lathe
            P.lathe = lambda profile, *a, **k: None if tuple(profile[0]) == (.004, .05) else lathe(profile, *a, **k)
        P.sword = P.heater = lambda *a: None
    P.sword = P.heater = P.mace = P.axe = P.roundel = lambda *a, **k: None
    P.ARMS = {k: P.sword for k in P.ARMS}
    # da vicino la cornea deve essere trasparente, altrimenti copre l'iride di nero
    skin = P.pictured
    P.pictured = lambda name, path, rough=.5, *a, **k: skin(name, path, rough, True) if name == 'occhi' else skin(name, path, rough, *a, **k)
    rs.setup()
    rs.LIVE, rs.STATIC = True, False
    bpy.data.objects['ground'].hide_render = True
    random.seed(4)
    P.person(who if far else 'signore', 'idle')
    bpy.context.view_layer.update()
    top = max((o.matrix_world @ Vector(c)).z for o in rs.OBJS if o.data.name.startswith('pelle') for c in o.bound_box)
    sc = bpy.context.scene
    side = .5 * P.UNIT
    sc.render.resolution_x, sc.render.resolution_y, sc.cycles.samples = 420, 480, int(os.environ.get('SAMPLES', 96))
    look = Vector((1, -.42, .1)).normalized()
    cam = sc.camera
    cam.data.type, cam.data.lens = 'PERSP', 85
    tall = who in ('pascia', 'visir', 'khan')                                  # il turbante chiede spazio in alto
    cam.location = Vector((0, -.01, top - side * (.4 if tall else .5))) + look * (2.0 if tall else 1.75) * P.UNIT
    cam.rotation_euler = look.to_track_quat('Z', 'Y').to_euler()
    cam.data.clip_start = .01
    # luce calda di lato, come da un focolare, e un controluce freddo
    for name, way, power, tint in (('sun', (1, .7, .42), 3.8, (1, .82, .6)), ('rim', (-.6, -.8, .5), 2.6, (.6, .75, 1))):
        o = bpy.data.objects[name]
        o.rotation_euler = Vector(way).to_track_quat('Z', 'Y').to_euler()
        o.data.energy, o.data.color = power, tint
    bpy.data.worlds['w'].node_tree.nodes['Background'].inputs['Strength'].default_value = .4
    sc.render.filepath = os.path.join(OUT, f'signore-{who}.png')
    bpy.ops.render.render(write_still=True)

def figure():
    """Un'immagine grande per ogni voce dell'enciclopedia e per ogni signore, in public/figure. RENDER_DIR: ritratti fatti con `studio.cjs ritratti`."""
    from PIL import Image, ImageEnhance
    src, big, out = os.environ['SPRITE_DIR'], os.environ['RENDER_DIR'], os.path.join(ROOT, 'public', 'figure')
    os.makedirs(out, exist_ok=True)
    for k in [*PICK, *(m for m in MEN if os.path.exists(os.path.join(big, m + '.png')))]:
        if k in ('demolisci', 'merli', 'beccatelli'):
            continue
        im = portrait_of(src, big, k)
        im = trimmed(im)
        z = min(1.5 if k in PICK else 1, 420 / max(im.size))
        im = im.resize((max(1, round(im.width * z)), max(1, round(im.height * z))), Image.LANCZOS)
        ImageEnhance.Brightness(im).enhance(1.1).save(os.path.join(out, k + '.webp'), quality=84, method=6)
    for k in LORDS:
        if not os.path.exists(os.path.join(big, f'signore-{k}.png')):
            continue
        Image.open(os.path.join(big, f'signore-{k}.png')).save(os.path.join(out, f'signore-{k}.webp'), quality=86, method=6)

def portrait_of(src, big, k):
    """L'immagine resa di un edificio o di un soldato; delle mura un tratto di tre caselle."""
    from PIL import Image
    load = lambda n: Image.open(n + '.png').convert('RGBA')
    if k not in PICK or os.path.exists(os.path.join(big, PICK[k] if k != 'muro' else k) + '.png') or k in ('merli', 'beccatelli'):
        return load(os.path.join(big, k if k in ('merli', 'beccatelli') else PICK.get(k, k)))      # ritratti di tools/studio.cjs
    if k not in ('muro', 'merli', 'beccatelli'):
        return load(os.path.join(src, PICK[k]))
    row = [load(os.path.join(src, f'muro{m}{PICK[k][4:]}')) for m in (4, 5, 1)]
    out = Image.new('RGBA', (row[0].width + 192, row[0].height + 96))      # una casella: 96 px a destra, 48 in basso
    for i, im in enumerate(row):
        out.alpha_composite(im, (96 * i, 48 * i))
    return out

def trimmed(im):
    """Via l'ombra a terra, nera e trasparente: ritagliata sembrerebbe una macchia."""
    from PIL import Image
    im = im.crop(im.getbbox())
    px = np.asarray(im).astype(float)
    ghost = px[..., :3].max(-1) < 26
    px[..., 3] = np.where(ghost, np.clip((px[..., 3] - 235) / 20, 0, 1) * 255, px[..., 3])
    im = Image.fromarray(px.astype('uint8'), 'RGBA')
    return im.crop(im.getchannel('A').point(lambda v: 255 if v > 225 else 0).getbbox())

PICK = {k: k for k in 'rocca casa boscaiolo cava orto caserma officina campo taverna cappella giardino gogna prigione granaio fattoria mulino forno miniera arcaio lanciaio fabbro mercato torre pali trappola braciere stendardo tenda'.split()}
PICK |= {'muro': 'muro', 'porta': 'porta0', 'scala': 'scala3', 'merli': 'murom', 'beccatelli': 'murob', 'fossato': 'fossato0', 'ponte': 'ponte10', 'pece': 'fossato0', 'palizzata': 'palizzata5', 'demolisci': 'macerie0'}

def miniature():
    """Un foglio con edifici e truppe, senza l'ombra, per i pulsanti."""
    from PIL import Image, ImageEnhance
    src, big, cell, wide = os.environ['SPRITE_DIR'], os.environ['RENDER_DIR'], 160, 8
    names = [*PICK, *(m for m in MEN if os.path.exists(os.path.join(big, m + '.png')))]
    sheet = Image.new('RGBA', (wide * cell, math.ceil(len(names) / wide) * cell))
    for i, k in enumerate(names):
        im = trimmed(portrait_of(src, big, k))
        if k in ('picchiere', 'lanciere'):       # dell'asta basta l'inizio: l'uomo deve vedersi
            im = im.crop((0, round(im.height * (.4 if k == 'picchiere' else .19)), im.width, im.height))
        if k == 'pece':
            im = Image.merge('RGBA', (*ImageEnhance.Brightness(im.convert('L').convert('RGB')).enhance(.45).split(), im.getchannel('A')))
        k_ = (cell - 6) / max(im.size)
        im = im.resize((max(1, round(im.width * k_)), max(1, round(im.height * k_))), Image.LANCZOS)
        x, y = i % wide * cell, i // wide * cell
        sheet.alpha_composite(im, (x + (cell - im.width) // 2, y + cell - 3 - im.height))
    sheet = ImageEnhance.Brightness(sheet).enhance(1.12)
    sheet.save(os.path.join(OUT, 'miniature.webp'), quality=88, method=6)
    with open(os.path.join(MENU, 'miniature.json'), 'w') as f:
        json.dump(names, f, separators=(',', ':'))

def chiudi():
    """Dalle immagini rese ai file del gioco, più il fondo di corteccia."""
    from PIL import Image, ImageEnhance
    src = os.environ['RENDER_DIR']
    Image.open(os.path.join(src, 'fregio.png')).save(os.path.join(MENU, 'fregio.webp'), quality=88, method=6)
    # tutti i tratti in un foglio, ognuno già girato dalla sua parte; di traverso sono alti ROW,
    # con un margine di .1 verso l'esterno e .4 verso l'interno per le foglie che sporgono
    U = 96
    spot, rows, sheet = {'unit': U, 'sides': [[], [], [], []], 'corners': [[], [], [], []]}, [], []
    def load(name):
        im = Image.open(os.path.join(src, name)).convert('RGBA')
        return im.resize((round(im.width * U / UNIT), round(im.height * U / UNIT)), Image.LANCZOS)
    for q in range(4):
        for serie in range(2):
            im = load(f'tratti{q}{serie}.png')
            for row, (length, _) in enumerate(CUTS[serie]):
                top = round(row * ROW * U)
                sheet.append((spot['sides'][q], im.crop((0, top, round(length * U), top + round(ROW * U))).rotate(-90 * q, expand=True)))
    for v in range(2):
        im = load(f'angoli{v}.png')
        for q, (cx, cy) in enumerate(((3, 0), (3, 3), (0, 3), (0, 0))):       # in fondo al lato q
            sheet.append((spot['corners'][q], im.crop((cx * U, cy * U, (cx + 1) * U, (cy + 1) * U))))
    W, x, y, high = 16 * U, 0, 0, 0
    sheet.sort(key=lambda e: -e[1].height)
    for home, im in sheet:
        if x + im.width > W:
            x, y, high = 0, y + high + 2, 0
        home.append([x, y, im.width, im.height])
        rows.append((im, x, y))
        x, high = x + im.width + 2, max(high, im.height)
    full = Image.new('RGBA', (W, y + high))
    for im, x, y in rows:
        full.paste(im, (x, y))
    full.save(os.path.join(MENU, 'radici.webp'), quality=88, method=6)
    with open(os.path.join(MENU, 'radici.json'), 'w') as f:
        json.dump(spot, f, separators=(',', ':'))
    im = Image.open(assets.texture('bark_willow_02', '2k')[0]).convert('RGB').resize((320, 320), Image.LANCZOS)
    im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(.7)).enhance(.6)
    im.point(lambda v: round(v * .34)).save(os.path.join(MENU, 'corteccia.webp'), quality=70, method=6)

if __name__ == '__main__':
    globals()[sys.argv[1]]()
