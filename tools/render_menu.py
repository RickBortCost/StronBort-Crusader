"""Cornici dei menu: radici intrecciate con foglie e brace, più le miniature di edifici e truppe.

    PHOTO_DIR=... python tools/render_menu.py cornice|fregio      (serve bpy)
    PHOTO_DIR=... SPRITE_DIR=... python tools/render_menu.py miniature

La cornice è divisa in nove: angoli da 1 unità, lati da 2 che si ripetono senza stacchi, quindi
sui lati tutto è periodico e niente attraversa il confine tra una ripetizione e l'altra.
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

def turn(s):
    """Giri compiuti: uno ogni unità sui lati, uno per angolo, senza strappi tra l'uno e l'altro."""
    k, r = divmod(s, 2 + CORNER)
    if r <= 2:
        return 3 * k + r
    u, m = (r - 2) / CORNER, CORNER
    return 3 * k + 2 + (u ** 3 - 2 * u * u + u) * m + (3 * u * u - 2 * u ** 3) + (u ** 3 - u * u) * m

def quiet(s):
    """1 in mezzo al lato, 0 ai confini della ripetizione e negli angoli."""
    r = s % (2 + CORNER)
    return math.sin(math.pi * r / 2) ** 2 if r < 2 else 0.0

def strand(spread, phase, radius, seed, spin=1, wild=.05):
    rnd = random.Random(seed)
    a, b, c = rnd.random() * TAU, rnd.random() * TAU, rnd.random() * TAU
    side = [rnd.uniform(-1, 1) for _ in range(4)]
    pts, radii, us, n = [], [], [], 2600
    for i in range(n + 1):
        s = LAP * i / n
        x, y, d = track(s)
        t = TAU * turn(s) * spin + phase
        k = int(s // (2 + CORNER)) % 4
        out = spread * math.cos(t) * (1 + .18 * math.sin(TAU * turn(s) + a)) + wild * quiet(s) * math.sin(5 * s + 9 * side[k])
        up = spread * .8 * math.sin(t)
        pts.append((x - math.sin(d) * out, -(y + math.cos(d) * out), up))
        radii.append(radius * (1 + .16 * math.sin(TAU * turn(s) + b) + .1 * math.sin(TAU * 3 * turn(s) + c) + .22 * quiet(s) * math.sin(7 * s + 5 * side[k])))
        us.append(turn(s) * 1.0)
    return pts, radii, us

# --- scena ---
def stage(w, h, left, top, wide, shadow=True):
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
    turn_.inputs['Rotation'].default_value = (math.radians(-60), 0, math.radians(30))
    nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Generated'], turn_.inputs['Vector'])
    nt.links.new(turn_.outputs['Vector'], sky.inputs['Vector'])
    clip = nt.nodes.new('ShaderNodeVectorMath')
    clip.operation = 'MINIMUM'
    clip.inputs[1].default_value = (1.5, 1.5, 1.5)
    nt.links.new(sky.outputs['Color'], clip.inputs[0])
    nt.links.new(clip.outputs['Vector'], nt.nodes['Background'].inputs['Color'])
    nt.nodes['Background'].inputs['Strength'].default_value = .55
    # l'ombra che la cornice getta sul pannello
    if shadow:
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -.27))
        bpy.context.object.is_shadow_catcher = True
    for energy, col, at in ((4.5, (1, .87, .68), (-.6, .8, .9)), (1.2, (.6, .75, 1), (.8, -.5, .5))):
        l = bpy.data.lights.new('l', 'SUN')
        l.energy, l.color, l.angle = energy, col, .12
        o = bpy.data.objects.new('l', l)
        sc.collection.objects.link(o)
        o.rotation_euler = Vector(at).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c')
    cam.type, cam.ortho_scale = 'ORTHO', wide
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    co.location = (left + wide / 2, top - wide * h / w / 2, 10)
    sc.camera = co
    return bpy

def image(bpy, path, colour):
    n = bpy.data.images.load(path, check_existing=True)
    if not colour:
        n.colorspace_settings.name = 'Non-Color'
    return n

def bark(bpy, tint, name, moss=.5):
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
    geo, split = new('ShaderNodeNewGeometry'), new('ShaderNodeSeparateXYZ')
    link(geo.outputs['Normal'], split.inputs['Vector'])
    facing = new('ShaderNodeMath')
    facing.operation = 'MULTIPLY_ADD'
    link(split.outputs['Y'], facing.inputs[0])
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

def palette(bpy):
    woods = [bark(bpy, c, f'b{i}', moss) for i, (c, moss) in enumerate((((.95, .72, .54), .55), ((.62, .47, .36), .75), ((1.1, .86, .66), .3), ((.42, .32, .25), .4)))]
    greens = [ivy(bpy, c, f'g{i}') for i, c in enumerate(((.62, .72, .5), (.8, .85, .55), (.42, .55, .38), (.6, .72, .5), (1.25, .5, .22)))]
    return woods, greens, coal(bpy)

def cornice():
    bpy = stage(640, 640, 0, 0, SIDE, False)
    woods, greens, ember = palette(bpy)
    for k, (spread, phase, r) in enumerate(((.15, 0, .115), (.15, TAU / 3, .095), (.155, TAU * 2 / 3, .08))):
        tube(bpy, *strand(spread, phase, r, 11 + k), woods[k])
    tube(bpy, *strand(.225, 1.1, .034, 31, spin=-1, wild=.03), woods[3], 20, .15)
    tube(bpy, *strand(.24, 3.6, .026, 32, spin=2, wild=.02), woods[2], 20, .15)
    tube(bpy, *strand(.2, 5.2, .017, 33, spin=-2, wild=.04), woods[1], 14, .1)
    tube(bpy, *strand(.235, 2.4, .013, 34, spin=3, wild=.03), woods[3], 12, .1)
    tube(bpy, *strand(.02, 0, .075, 40, wild=0), ember, 40, .5)
    rnd = random.Random(5)
    # rametti sui lati: lontani dai confini della ripetizione
    for k in range(4):
        base = k * (2 + CORNER)
        for s, side in ((.42, 1), (.95, -1), (1.45, 1)):
            x, y, d = track(base + s)
            a = d + side * rnd.uniform(.35, .6)
            sprig(bpy, rnd, (x - math.sin(d) * side * .12, -(y + math.cos(d) * side * .12), .2), -a, .3, woods[1], greens, 3, -.5 if side < 0 else .5, .15)
        # negli angoli un ciuffo più ricco
        x, y, d = track(base + 2 + CORNER / 2)
        for da, long, n in ((.55, .3, 4), (-.6, .3, 4), (math.pi - .8, .28, 4), (math.pi + .8, .28, 4), (math.pi / 2, .34, 4)):
            sprig(bpy, rnd, (x, -y, .26), -(d + da), long, woods[1], greens, n, .7, .19)
    bpy.context.scene.render.filepath = os.path.join(OUT, 'cornice.png')
    bpy.ops.render.render(write_still=True)

def fregio():
    """Il ramo sotto i titoli: due radici che si annodano al centro attorno alla brace."""
    bpy = stage(1200, 290, -5, 1.21, 10, False)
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

MEN = 'arciere balestriere lanciere picchiere spadaccino cavaliere balista catapulta trabucco geniere scalatore predone fromboliere incursore bruto ariete torreassedio mangano signore'.split()

def ritratti():
    """Le truppe in grande, dagli stessi modelli del gioco: a schermo sono troppo piccole per ingrandirle. SHARD=0/2 divide il lavoro."""
    import render_sprites as rs
    part, parts = map(int, os.environ.get('SHARD', '0/1').split('/'))
    todo, q = {j[0]: j for j in rs.jobs()}, 1.8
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

def miniature():
    """Un foglio con edifici e truppe, senza l'ombra, per i pulsanti."""
    from PIL import Image, ImageEnhance
    src, big, cell, wide = os.environ['SPRITE_DIR'], os.environ['RENDER_DIR'], 160, 8
    pick = {k: k for k in 'rocca casa boscaiolo cava orto caserma officina campo taverna cappella giardino gogna prigione granaio fattoria mulino forno miniera arcaio lanciaio fabbro mercato torre'.split()}
    pick |= {'muro': 'muro10', 'porta': 'porta0', 'fossato': 'fossato0', 'ponte': 'ponte10', 'pece': 'fossato0', 'demolisci': 'macerie0'}
    names = [*pick, *MEN]
    sheet = Image.new('RGBA', (wide * cell, math.ceil(len(names) / wide) * cell))
    for i, k in enumerate(names):
        im = Image.open(os.path.join(src, pick[k] + '.png') if k in pick else os.path.join(big, k + '.png')).convert('RGBA')
        # via l'ombra a terra, nera e trasparente: ritagliata sembrerebbe una macchia
        px = np.asarray(im).astype(float)
        ghost = px[..., :3].max(-1) < 26
        px[..., 3] = np.where(ghost, np.clip((px[..., 3] - 235) / 20, 0, 1) * 255, px[..., 3])
        im = Image.fromarray(px.astype('uint8'), 'RGBA')
        solid = im.getchannel('A').point(lambda v: 255 if v > 225 else 0)
        im = im.crop(solid.getbbox())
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
    for n in ('cornice', 'fregio'):
        Image.open(os.path.join(src, n + '.png')).save(os.path.join(MENU, n + '.webp'), quality=88, method=6)
    im = Image.open(assets.texture('bark_willow_02', '2k')[0]).convert('RGB').resize((320, 320), Image.LANCZOS)
    im = ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(.7)).enhance(.6)
    im.point(lambda v: round(v * .34)).save(os.path.join(MENU, 'corteccia.webp'), quality=70, method=6)

if __name__ == '__main__':
    globals()[sys.argv[1]]()
