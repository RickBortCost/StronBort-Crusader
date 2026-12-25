"""Cavallo per sezioni: tronco, collo e testa sono solidi fatti di ellissi lungo l'asse, le zampe catene
di articolazioni risolte per ogni istante del trotto. Misure nelle unità di render_sprites (garrese a .58)."""
import math
import numpy as np

rs = None                        # render_sprites, impostato da chi lo importa

def loft(rings, m, n=22, power=2.0):
    """Superficie chiusa che passa per ellissi: (centro, mezza larghezza, mezza altezza)."""
    c = np.array([r[0] for r in rings], float)
    k = len(rings)
    verts, faces = [], []
    for i in range(k):
        t = c[min(k - 1, i + 1)] - c[max(0, i - 1)]
        t /= np.linalg.norm(t)
        side = np.array([0, 1.0, 0])
        up = np.cross(t, side)
        up /= np.linalg.norm(up)
        if up[2] < -1e-6 or (abs(up[2]) < 1e-6 and up[0] > 0):
            up = -up
        for j in range(n):
            a = j / n * math.tau
            ca, sa = math.cos(a), math.sin(a)
            r = (abs(ca) ** power + abs(sa) ** power) ** (-1 / power)
            verts.append(tuple(c[i] + side * ca * r * rings[i][1] + up * sa * r * rings[i][2]))
    for i in range(k - 1):
        for j in range(n):
            q = (j + 1) % n
            faces.append((i * n + j, i * n + q, (i + 1) * n + q, (i + 1) * n + j))
    faces += [tuple(range(n)), tuple(reversed(range((k - 1) * n, k * n)))]
    me = rs.mesh_from('loft', verts, faces)
    for p in me.polygons:
        p.use_smooth = True
    return rs.link(me, m, (0, 0, 0))

def egg(at, r, m, turn=0.0):
    """Muscolo: ellissoide inclinato nel piano della marcia."""
    return rs.prim('uv_sphere', m, tuple(at), tuple(r), (0, turn, 0), segments=18, ring_count=12, radius=1)

def bend(a, b, l1, l2, sign):
    """Articolazione intermedia di una zampa vista di lato."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    q = min(np.linalg.norm(d), (l1 + l2) * .999)
    u = d / np.linalg.norm(d)
    x = (l1 * l1 - l2 * l2 + q * q) / (2 * q)
    h = math.sqrt(max(0, l1 * l1 - x * x))
    side = np.array([-u[2], 0, u[0]]) * sign
    return a + u * x + side * h, a + u * q

def step(phase, stride, lift):
    """Dove sta lo zoccolo: appoggio lineare, poi volo. Torna (avanti, su, quanto è flesso)."""
    f = phase % 1
    if f < .5:
        return stride * (1 - 4 * f), 0.0, 0.0
    g = (f - .5) * 2
    s = g * g * (3 - 2 * g)
    return stride * (2 * s - 1), lift * math.sin(g * math.pi), math.sin(min(1, g * 1.25) * math.pi)

def legs(hide, points, hoof, pose, phase, bob):
    for i in range(4):
        fore, y = i < 2, (.052, -.052, .056, -.056)[i]
        dx, up, fold = step(phase + (0, .5, .5, 0)[i], .13 if fore else .125, .075 if fore else .06) if pose == 'walk' else ((0, 0, 0) if i != 3 else (.03, .0, .0))
        foot = np.array([(.17 if fore else -.225) + dx, y * .88, .02 + up])
        # pastorale: inclinata in appoggio, piegata all'indietro in volo
        tilt = .52 - 1.5 * fold
        fet = foot + np.array([-math.sin(tilt) * .05, 0, math.cos(tilt) * .05])
        if fore:
            top = np.array([.142, y, .36 + bob])
            knee, fet = bend(top, fet, .168, .125, 1)
            loft([((.2, y * .75, .47 + bob), .034, .06), ((.17, y * .95, .4 + bob), .038, .062), (top, .034, .05), (top * .7 + knee * .3, .029, .04),
                  (top * .35 + knee * .65, .021, .026), (top * .1 + knee * .9, .019, .021), (knee, .0205, .0235), (knee * .82 + fet * .18, .0165, .018)], hide)
            egg(top + [.012, y * .12, -.03], (.032, .02, .06), hide, .1)          # estensore dell'avambraccio
        else:
            hip = np.array([-.18, y * .95, .455 + bob])
            stifle = np.array([-.13 + dx * .3, y * 1.12, .325 + bob + up * .35])
            knee, fet = bend(stifle, fet, .165, .135, -1)
            loft([(hip + [-.01, 0, .035], .046, .085), (hip * .6 + stifle * .4, .05, .082), (stifle, .038, .054), (stifle * .66 + knee * .34, .032, .045),
                  (stifle * .3 + knee * .7, .02, .029), (knee, .021, .028), (knee * .8 + fet * .2, .0175, .021)], hide)
            egg((-.245, y * .9, .41 + bob), (.05, .034, .1), hide, .12)            # semitendinoso
            egg((hip + stifle) / 2 + [.012, 0, -.004], (.062, .036, .1), hide, -.35)   # quadricipite, fino al fianco
            egg(stifle + [.002, 0, -.012], (.05, .034, .052), hide)                 # grassella
            egg(knee + [-.018, 0, .016], (.012, .013, .02), hide, .4)              # punta del garretto
        w = .0142 if fore else .0155
        shin = fet - knee
        loft([(knee + shin * .1, .0145, .017), (knee + shin * .3, w, .0175), (knee + shin * .75, w * .95, .0165), (fet, .0185, .021)], points, 16)
        egg(fet, (.0205, .019, .0195), points)
        down = foot - fet
        loft([(fet, .0165, .018), (fet + down * .6, .0155, .0165), (fet + down * .95, .02, .021)], points, 14)
        # zoccolo: tronco di cono con la corona, punta in avanti
        ax = np.array([math.sin(tilt * .5 if fold == 0 else tilt), 0, -math.cos(tilt * .5 if fold == 0 else tilt)])
        p = fet + down * .88
        loft([(p, .0205, .0215), (p + ax * .012, .0225, .024), (p + ax * .03, .027, .029)], hoof, 16)

TRUNK = [(-.345, .478, .016, .024), (-.325, .474, .05, .058), (-.285, .466, .085, .088), (-.225, .46, .106, .104), (-.16, .457, .11, .108), (-.09, .452, .104, .106),
         (-.02, .444, .11, .115), (.05, .44, .11, .122), (.11, .442, .1, .13), (.165, .448, .09, .128), (.215, .452, .078, .112), (.255, .455, .058, .084), (.285, .457, .03, .045)]

def body(hide, bob, nod):
    loft([((x, 0, z + bob), w, h) for x, z, w, h in TRUNK], hide, 28, 2.15)
    for s in (-1, 1):
        egg((.165, s * .068, .455 + bob), (.05, .03, .095), hide, -.35)            # spalla
        egg((.245, s * .034, .43 + bob), (.034, .034, .05), hide)                  # pettorale
        egg((-.2, s * .056, .478 + bob), (.105, .045, .075), hide, .1)           # gluteo
        egg((-.03, s * .078, .44 + bob), (.1, .035, .085), hide)                   # costato
    egg((.1, 0, .548 + bob), (.075, .022, .03), hide, .1)                          # garrese
    b, n = np.array([0, 0, bob]), np.array([.5 * nod, 0, nod])
    poll = np.array([.372, 0, .752]) + b + n
    neck = [((.13, 0, .49), .07, .118), ((.195, 0, .545), .058, .108), ((.25, 0, .605), .046, .092), ((.3, 0, .665), .038, .075), ((.338, 0, .714), .034, .06)]
    loft([(np.array(c) + b + n * (i / 4), w, h) for i, (c, w, h) in enumerate(neck)] + [(poll, .031, .046)], hide, 22, 1.9)
    for s in (-1, 1):
        egg(np.array([.245, s * .03, .58]) + b + n * .5, (.03, .022, .11), hide, .62)   # sternocefalico
    # testa: dalla nuca al muso
    d = np.array([.565, 0, -.825])
    d /= np.linalg.norm(d)
    q = poll + [.008, 0, .008]
    along = [(-.012, .024, .024), (.02, .0355, .046), (.055, .0375, .056), (.09, .0335, .05), (.13, .026, .039), (.17, .0235, .031), (.2, .026, .031), (.222, .025, .028), (.238, .016, .017)]
    loft([(q + d * t, w, h) for t, w, h in along], hide, 22, 2.3)
    front = np.array([d[2] * -1, 0, d[0]])                                         # verso la fronte
    dark = rs.dark()
    for s in (-1, 1):
        egg(q + d * .058 - front * .02 + [0, s * .022, 0], (.034, .017, .036), hide)     # ganascia
        eye = q + d * .062 + front * .024 + [0, s * .032, 0]
        egg(eye + front * .005 - d * .004, (.017, .009, .011), hide, .9)                 # arcata
        rs.sphere(*(eye + [0, s * .004, 0]), .0082, rs.mat('occhio', (14, 9, 6), rough=.12, noise=0, bump=0))
        egg(q + d * .212 + front * .012 + [0, s * .021, 0], (.008, .005, .01), dark, .9)  # narice
        ear = q - d * .004 + front * .006 + [0, s * .021, 0]
        loft([(ear, .0095, .012), (ear + [-.004, s * .006, .022], .011, .013), (ear + [-.002, s * .01, .045], .0065, .008), (ear + [.004, s * .01, .06], .001, .0015)], hide, 12)
    return poll, q, d, front

def tack(q, d, front, bob, strap, metal, cloth):
    """Testiera, redini, sella e finimenti."""
    def band(a, b, r=.0042): rs.rod(tuple(a), tuple(b), r, strap)
    jaw = q + d * .168
    for s in (-1, 1):
        Y = np.array([0, s, 0])
        bit = q + d * .195 - front * .008 + Y * .028
        crown = q + d * .006 - front * .0 + Y * .036
        band(crown, q + d * .1 - front * .004 + Y * .036)
        band(q + d * .1 - front * .004 + Y * .036, bit)
        band(jaw + front * .032 + Y * .012, jaw + Y * .0275)
        band(jaw + Y * .0275, jaw - front * .032 + Y * .012)
        band(q + d * .03 + front * .044 + Y * .014, q + d * .02 + Y * .039)
        band(q + d * .02 + Y * .039, q + d * .035 - front * .045 + Y * .014)
        rs.sphere(*bit, .0095, metal)
        band(bit, np.array([.235, s * .052, .625 + bob]), .0032)                   # redini
        band(np.array([.235, s * .052, .625 + bob]), np.array([.085, s * .025, .665 + bob]), .0032)
        band((.1, s * .092, .56 + bob), (.215, s * .082, .485 + bob), .006)        # pettorale
        band((.215, s * .082, .485 + bob), (.288, s * .012, .46 + bob), .006)
        band((-.09, s * .09, .54 + bob), (-.24, s * .1, .49 + bob), .005)
        for a, b in (((.06, s * .112, .47), (.07, s * .098, .37)), ((.07, s * .098, .37), (.08, s * .03, .313))):
            band((a[0], a[1], a[2] + bob), (b[0], b[1], b[2] + bob), .0065)        # sottopancia
    band(jaw + front * .032 + [0, .012, 0], jaw + front * .032 - [0, .012, 0])
    band(q + d * .03 + front * .044 + [0, .014, 0], q + d * .03 + front * .044 - [0, .014, 0])
    # panno e sella
    def saddle(x0, x1, w, drop, lift, m, thick=.008, curve=0.0):
        n, k = 9, 20
        verts, faces = [], []
        for i in range(n):
            f = i / (n - 1)
            x = x0 + (x1 - x0) * f
            top = np.interp(x, [t[0] for t in TRUNK], [t[1] + t[3] for t in TRUNK])
            half = np.interp(x, [t[0] for t in TRUNK], [t[2] for t in TRUNK])
            mid = np.interp(x, [t[0] for t in TRUNK], [t[1] for t in TRUNK])
            for j in range(k):
                a = (j / (k - 1) * 2 - 1) * math.pi / 2 * w
                z = mid + (top - mid) * math.cos(a) + lift + curve * (2 * f - 1) ** 2 * math.cos(a) ** 4
                verts.append((x, math.sin(a) * (half + lift), z + bob - drop * max(0, abs(a) - 1.2)))
        for i in range(n - 1):
            for j in range(k - 1):
                faces.append((i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j))
        o = rs.link(rs.mesh_from('sella', verts, faces), m, (0, 0, 0))
        s = o.modifiers.new('t', 'SOLIDIFY')
        s.thickness, s.offset = thick, 1
        z = o.modifiers.new('s', 'SUBSURF')
        z.levels = z.render_levels = 1
    if cloth:
        saddle(-.125, .095, 1.02, .05, .007, cloth, .006)
    saddle(-.085, .075, .78, .0, .016, strap, .014, .042)

def caparison(m, trim, bob, sway):
    """Gualdrappa: copre groppa e petto e cade a pieghe fin sotto il ventre."""
    n, rows = 96, 13
    verts, faces = [], []
    for j in range(rows):
        f = j / (rows - 1)
        over, fall = min(1, f / .38), max(0, (f - .38) / .62)
        for i in range(n):
            a = i / n * math.tau
            ca, sa = math.cos(a), math.sin(a)
            r = (abs(ca) ** 2.7 + abs(sa) ** 2.7) ** (-1 / 2.7)
            fold = 1 + (.075 * math.sin(a * 11 + 1.3 * math.sin(a * 3)) + .03 * math.sin(a * 23)) * fall ** 1.3
            grow = math.sin(over * math.pi / 2)
            x = -.038 + ca * r * (.312 * grow + .03 * fall) * (fold if fall else 1) + sway * fall * .05
            y = sa * r * (.129 * grow + .018 * fall) * fold
            top = np.interp(x, [t[0] for t in TRUNK], [t[1] + t[3] for t in TRUNK]) if -.33 < x < .27 else .53
            z = .02 + (top * (1 - over ** 2) + (top - .07 if abs(ca) < .8 else .5) * over ** 2)
            verts.append((x, y, z - fall * (.33 + .012 * math.sin(a * 11)) + bob))
    for j in range(rows - 1):
        for i in range(n):
            k = (i + 1) % n
            faces.append((j * n + i, (j + 1) * n + i, (j + 1) * n + k, j * n + k))
    for part, mat in ((faces[:-n], m), (faces[-n:], trim)):
        me = rs.mesh_from('gualdrappa', verts, part)
        for p in me.polygons:
            p.use_smooth = True
        o = rs.link(me, mat, (0, 0, 0))
        s = o.modifiers.new('t', 'SOLIDIFY')
        s.thickness = .005
        z = o.modifiers.new('s', 'SUBSURF')
        z.levels = z.render_levels = 1

def horse(coat, barding, pose, phase):
    start = len(rs.OBJS)
    name, colour, legsc = coat
    hide = rs.mat('hide' + name, colour, rough=.56, noise=.2, scale=5, bump=.05)
    points = rs.mat('hide' + name + 'zampe', legsc, rough=.5, noise=.25, scale=12, bump=.06)
    hoof = rs.mat('zoccolo', (44, 36, 30), rough=.45, noise=.3, scale=40, bump=.1)
    walk = pose == 'walk'
    bob = lift(pose, phase)
    nod = math.sin(phase * 2 * math.tau) * .008 if walk else 0
    legs(hide, points, hoof, pose, phase, bob)
    poll, q, d, front = body(hide, bob, nod)
    rs.sculpt(start, voxel=.0068)
    P = rs.people()
    strap = P.leather('finimenti', (58, 34, 20), .42)
    tack(q, d, front, bob, strap, P.brass(), None if barding else P.cloth('sottosella' + name, (112, 40, 34)))
    if barding:
        blue, gold = P.cloth('gualdrappa', barding), P.cloth('gualdrappa oro', (168, 132, 58))
        caparison(blue, gold, bob, math.sin(phase * math.tau) if walk else 0)
        # collo coperto e testiera di ferro
        n = np.array([.5 * nod, 0, nod])
        loft([(np.array(c) + [0, 0, bob] + n * i / 3, w, h) for i, (c, w, h) in enumerate((((.15, 0, .5), .09, .128), ((.215, 0, .56), .073, .116), ((.27, 0, .625), .057, .097), ((.322, 0, .69), .046, .076)))], blue, 26)
        steel = P.polished()
        loft([(q + d * t + front * .014, w, h) for t, w, h in ((.012, .03, .036), (.05, .036, .046), (.1, .03, .04), (.15, .0235, .031), (.19, .022, .027))], steel, 20, 2.4)
        rs.rod(tuple(q + d * .04 + front * .058), tuple(q + d * .03 + front * .1), .006, P.brass(), .001)
    hair(P, poll, bob, nod, bool(barding), math.sin(phase * math.tau) if walk else 0, walk, rs.mat('mane' + name, coat_hair(name), noise=.4, scale=60))

def coat_hair(name): return {'grigio': (118, 112, 104), 'sauro': (92, 52, 28), 'baio': (24, 18, 14), 'tiro': (30, 24, 18)}[name]

def lift(pose, phase): return .012 * (1 - math.cos(phase * 2 * math.tau)) if pose == 'walk' else 0

def hair(P, poll, bob, nod, covered, sway, walk, crin):
    rnd = np.random.default_rng(4)
    def hairs(a, b, n, out, length, width, fall, loose=.2, wide=.005):
        f = rnd.uniform(0, 1, n)[:, None]
        p = np.asarray(a) * (1 - f) + np.asarray(b) * f + rnd.normal(0, wide, (n, 3))
        P.tufts(p, np.tile(out, (n, 1)), length, crin, width, fall, loose)
    crest = [np.array(c) + [0, 0, bob] for c in ((.115, 0, .59), (.17, 0, .635), (.225, 0, .69), (.275, 0, .738), (.33, 0, .765))]
    if not covered:
        for a, b in zip(crest, crest[1:]):
            hairs(a, b, 520, (-.25, -.75, .1), .095, .0021, .85, .16)
    hairs(poll + [-.012, 0, .035], poll + [.02, 0, .032], 420, (.75, -.12, -.2), .075, .002, .7, .16)
    dock = np.array([-.342, 0, .487 + bob])
    hairs(dock, dock + [-.022, 0, -.035], 2100, (-.42 if walk else -.24, .1 * sway, -.6), .3, .0024, .32, .075, .007)
