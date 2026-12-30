"""Sculpts the Buddha statues. Run through `npm run scenery -- buddha`.

blender -b --factory-startup -P buddha.py -- <pose> <out.glb>      pose: dhyana, earth, standing, reclining, lion

Each statue is worked out as a distance field (smooth solids, with the robe laid over the body and its folds
raised on it), turned into a fine mesh, and then into a light one that keeps the detail in a normal map.
Traditional form: half-closed eyes, long ear lobes, three lines on the neck, hair in curls, ushnisha with the
flame above it, the robe over the left shoulder, a lotus throne. Metres; the figure looks along +z, his left is +x.
"""
import sys, os, math, time
import numpy as np
import bpy, openvdb

args = sys.argv[sys.argv.index('--') + 1:]
POSE, OUT = args[0], args[1]
FAST = '--fast' in args
T0 = time.time()
V = lambda *a: np.array(a, np.float32)
clip = np.clip


def smin(a, b, k):
    h = clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


smax = lambda a, b, k: -smin(-a, -b, k)
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(clip((x - a) / (b - a), 0, 1))


class Field:
    """a block of space, each point holding its distance to the surface"""
    def __init__(s, lo, hi, h):
        s.lo, s.h = V(*lo), h
        s.n = [int(math.ceil((b - a) / h)) + 1 for a, b in zip(lo, hi)]
        s.ax = [s.lo[i] + np.arange(s.n[i], dtype=np.float32) * h for i in range(3)]
        s.d = np.full(s.n, 1., np.float32)

    def box(s, lo, hi):
        k = [slice(max(0, int((a - l) / s.h)), max(0, min(n, int((b - l) / s.h) + 2))) for a, b, l, n in zip(lo, hi, s.lo, s.n)]
        return tuple(k), [s.ax[0][k[0]][:, None, None], s.ax[1][k[1]][None, :, None], s.ax[2][k[2]][None, None, :]]

    def do(s, f, lo, hi, k, op=smin):
        i, p = s.box([a - k - .012 for a in lo], [a + k + .012 for a in hi])
        if s.d[i].size:
            s.d[i] = op(s.d[i], f(*p), max(k, 1e-5))

    def ell(s, c, r, k=.02, cut=False, rx=0, ry=0, rz=0):
        R = rot(rx, ry, rz)
        m = max(r)

        def f(x, y, z):
            q = [(R[0][j] * (x - c[0]) + R[1][j] * (y - c[1]) + R[2][j] * (z - c[2])) for j in range(3)]
            a = np.sqrt(sum((q[j] / r[j]) ** 2 for j in range(3))) + 1e-6
            b = np.sqrt(sum((q[j] / r[j] ** 2) ** 2 for j in range(3))) + 1e-6
            d = a * (a - 1) / b
            return -d if cut else d
        s.do(f, [a - m for a in c], [a + m for a in c], k, smax if cut else smin)

    def cap(s, a, b, r0, r1, k=.02, flat=None, cut=False):
        """a rounded limb; flat = (direction, share): thinner that way"""
        a, b, m = V(*a), V(*b), max(r0, r1)
        f = lambda x, y, z: cone(x, y, z, a, b, r0, r1, flat) * (-1 if cut else 1)
        s.do(f, np.minimum(a, b) - m, np.maximum(a, b) + m, k, smax if cut else smin)

    def path(s, pts, r, k=.004, join=.004, flat=None, cut=False):
        """a rope through points with a radius at each"""
        P, r = smooth(pts, r)
        join = 0
        m = max(r)

        def f(x, y, z):
            d = None
            for i in range(len(P) - 1):
                e = cone(x, y, z, P[i], P[i + 1], r[i], r[i + 1], flat)
                d = e if d is None else np.minimum(d, e)
            return -d if cut else d
        s.do(f, np.min(P, 0) - m, np.max(P, 0) + m, k, smax if cut else smin)

    def front(s, x, y):
        """how far forward the surface is at (x, y)"""
        i, j = int(round((x - s.lo[0]) / s.h)), int(round((y - s.lo[1]) / s.h))
        c = s.d[i, j]
        k = int(np.nonzero(c < 0)[0].max())
        return float(s.ax[2][k] + s.h * c[k] / (c[k] - c[k + 1]))

    def draw(s, pts, r, out=0., **k):
        """a line drawn on the face: points (x, y), standing out (or, cut, sunk in) by `out`"""
        s.path([(x, y, s.front(x, y) + out) for x, y in pts], r, **k)

    def mesh(s, name):
        g = openvdb.FloatGrid(4 * s.h)
        g.copyFromArray(clip(s.d, -4 * s.h, 4 * s.h).astype(np.float32))
        g.transform = openvdb.createLinearTransform(s.h)
        p, tri, quad = g.convertToPolygons(0., 0.)
        me = bpy.data.meshes.new(name)
        p = p + s.lo
        # Blender stands on z: x, y, z here -> x, -z, y there
        me.from_pydata(np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).tolist(), [], tri.tolist() + quad.tolist())
        o = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(o)
        bpy.context.view_layer.objects.active = o
        for q in bpy.data.objects: q.select_set(q == o)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
        bpy.ops.object.shade_smooth()
        return o


def smooth(pts, r, n=5):
    """a curve through the points, cut fine enough that no joint shows"""
    q = np.array([[*p, w] for p, w in zip(pts, r)], np.float64)
    if len(q) < 3: return [V(*p[:3]) for p in q], list(q[:, 3])
    q = np.vstack([2 * q[0] - q[1], q, 2 * q[-1] - q[-2]])
    out = []
    for i in range(1, len(q) - 2):
        for t in np.arange(n) / n:
            out.append(.5 * (2 * q[i] + (q[i + 1] - q[i - 1]) * t + (2 * q[i - 1] - 5 * q[i] + 4 * q[i + 1] - q[i + 2]) * t * t + (3 * q[i] - q[i - 1] - 3 * q[i + 1] + q[i + 2]) * t ** 3))
    out.append(q[-2])
    return [V(*p[:3]) for p in out], [max(3e-4, p[3]) for p in out]


def rot(rx, ry, rz):
    c, s = math.cos, math.sin
    X = np.array([[1, 0, 0], [0, c(rx), -s(rx)], [0, s(rx), c(rx)]]); Y = np.array([[c(ry), 0, s(ry)], [0, 1, 0], [-s(ry), 0, c(ry)]]); Z = np.array([[c(rz), -s(rz), 0], [s(rz), c(rz), 0], [0, 0, 1]])
    return (Y @ X @ Z).astype(np.float32)


def cone(x, y, z, a, b, r0, r1, flat=None):
    ab = b - a
    L = float(ab @ ab) + 1e-9
    t = clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / L, 0, 1)
    q = [x - a[0] - ab[0] * t, y - a[1] - ab[1] * t, z - a[2] - ab[2] * t]
    if flat:
        n, w = V(*flat[0]), flat[1]
        n = n / np.linalg.norm(n)
        e = (q[0] * n[0] + q[1] * n[1] + q[2] * n[2]) * (1 / w - 1)
        q = [q[i] + n[i] * e for i in range(3)]
        return (np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2) - (r0 + (r1 - r0) * t)) * (.5 + .5 * w)
    return np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2) - (r0 + (r1 - r0) * t)


# ---------------------------------------------------------------- the head
def curls(x, y, z, c, size):
    """snail-shell curls in rows round a centre: height of the bump, 0 to 1"""
    dx, dy, dz = x - c[0], y - c[1], z - c[2]
    R = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6
    th = np.arccos(clip(dy / R, -1, 1))
    row = np.round(th / size)
    n = np.maximum(1, np.round(2 * math.pi * np.sin(np.maximum(row * size, 1e-3)) / size))
    ph = np.arctan2(dx, dz) + row * 0.5 * 2 * math.pi / n
    col = np.round(ph / (2 * math.pi) * n)
    u = (ph / (2 * math.pi) * n - col) * 2 * math.pi / n * np.sin(np.maximum(row * size, .2 * size)) / size
    v = th / size - row
    r = np.sqrt(u * u + v * v)
    spiral = .5 + .5 * np.cos(r * 13 + np.arctan2(v, u))
    return clip(1 - (r / .56) ** 2, 0, 1) ** .5 * (1 - .22 * spiral * step(.08, .2, r))


def head(h):
    """centred on the face: the chin at y -0.13, the crown near 0.16; h = size of a grid cell"""
    F = Field((-.17, -.27, -.18), (.17, .42, .19), h)
    # skull, cheeks, jaw: a full oval face
    F.ell((0, .03, -.012), (.112, .128, .124), .001)
    F.ell((0, -.035, .02), (.093, .098, .094), .05)
    for s in (1, -1):
        F.ell((s * .052, -.03, .062), (.04, .045, .04), .035)
    F.ell((0, -.105, .068), (.034, .026, .032), .04)
    F.ell((0, -.108, .012), (.05, .03, .05), .04)
    # sockets, softly sunk under the brows
    for s in (1, -1):
        F.ell((s * .046, .008, F.front(s * .046, .008) + .014), (.036, .017, .02), .016, cut=True)
    # nose: long and straight, running up into the brows
    F.path([(0, .034, .1035), (0, .0, .1145), (0, -.026, .125), (0, -.0395, .1285)], [.0075, .0075, .0095, .0118], .012, .008)
    for s in (1, -1):
        F.ell((s * .0125, -.043, .1155), (.0098, .0082, .0115), .006)
        F.ell((s * .0065, -.0525, .1225), (.0038, .003, .005), .003, cut=True)
    for s in (1, -1):
        # brows: one fine arch each, running into the bridge of the nose
        F.draw([(s * .0095, .018), (s * .02, .0305), (s * .036, .0375), (s * .054, .0375), (s * .071, .029), (s * .083, .0155)], [.0026, .003, .0031, .003, .0025, .0014], -.0006, k=.005)
        # the eye, looking down: a full upper lid like a lotus petal, a narrow opening, a soft lower lid
        z = F.front(s * .0455, .0)
        F.ell((s * .0455, .0, z - .0125), (.0295, .0165, .021), .003, ry=s * .32)
        lid = [(.0165, -.0055), (.0225, -.0082), (.031, -.0102), (.0415, -.0112), (.052, -.0104), (.0625, -.0074), (.0725, -.002)]
        lid = [(s * a, b) for a, b in lid]
        F.draw([(a, b - .0062) for a, b in lid], [.001, .0018, .0024, .0026, .0024, .0018, .001], -.0004, k=.004)
        F.draw([(a, b - .002) for a, b in lid], [.0007, .0013, .0017, .0018, .0017, .0013, .0007], .0002, k=.0008, cut=True)
        F.draw([(a, b + .001) for a, b in lid], [.0008, .0014, .0018, .0019, .0018, .0014, .0008], .0002, k=.0014)
        F.draw([(s * .0185, .0055), (s * .029, .0142), (s * .0435, .0178), (s * .059, .0148), (s * .0735, .0055)], [.0006, .001, .0011, .001, .0006], .0002, k=.002, cut=True)
    # mouth: full, wide lips with the trace of a smile
    F.ell((0, -.074, .0935), (.04, .02, .019), .022)
    F.ell((0, -.1115, .088), (.023, .016, .018), .016)
    F.draw([(-.034, -.0685), (-.02, -.0705), (-.0065, -.0668), (0, -.0688), (.0065, -.0668), (.02, -.0705), (.034, -.0685)], [.0009, .0036, .0046, .0043, .0046, .0036, .0009], -.0004, k=.003, join=.003)
    F.draw([(-.028, -.0762), (-.014, -.0822), (0, -.0838), (.014, -.0822), (.028, -.0762)], [.0012, .0046, .0054, .0046, .0012], -.0002, k=.003, join=.003)
    F.draw([(-.0365, -.0672), (-.029, -.0716), (-.018, -.0757), (-.0065, -.0748), (0, -.0757), (.0065, -.0748), (.018, -.0757), (.029, -.0716), (.0365, -.0672)], [.0008, .0011, .0014, .0014, .0014, .0014, .0014, .0011, .0008], .0004, k=.0016, cut=True)
    F.draw([(0, -.056), (0, -.0625)], [.0022, .0026], .0012, k=.003, cut=True)
    F.draw([(-.013, -.0955), (0, -.0965), (.013, -.0955)], [.002, .003, .002], .0014, k=.006, cut=True)
    for s in (1, -1):
        F.draw([(s * .0375, -.0672), (s * .0385, -.0665)], [.002, .002], .001, k=.004, cut=True)
        # ears: a long shell with its rim, the heavy lobe reaching below the jaw
        F.ell((s * .1125, -.018, -.004), (.0085, .062, .0195), .006, rx=.1)
        F.ell((s * .1125, -.079, .002), (.0085, .034, .0125), .008)
        F.path([(s * .1085, .008, .016), (s * .115, .034, .011), (s * .1205, .046, -.006), (s * .1225, .034, -.022), (s * .121, .0, -.0245), (s * .1185, -.036, -.018), (s * .117, -.07, -.008), (s * .1155, -.106, .0), (s * .114, -.1, .0095), (s * .1135, -.06, .0125)],
               [.0038, .005, .0056, .0056, .005, .0048, .0048, .006, .005, .0036], .003, .004)
        F.path([(s * .117, .026, -.006), (s * .119, .006, -.0125), (s * .1165, -.016, -.007), (s * .115, -.024, .004)], [.0032, .0038, .0034, .0026], .003)
        F.path([(s * .1215, -.056, .0025), (s * .12, -.09, .0045)], [.0022, .0026], .003, cut=True)
    # neck with its three lines
    F.cap((0, -.11, -.02), (0, -.25, -.03), .056, .064, .022)
    i, p = F.box((-.1, -.24, -.12), (.1, -.115, .1))
    for a in (-.15, -.172, -.194):
        F.d[i] += .0016 * np.exp(-((p[1] - a + .22 * (p[2] - .03) * .5) / .0036) ** 2)
    # hair: a cap of curls with a low peaked line, the ushnisha, and the flame
    C = (0, .03, -.012)
    x, y, z = [a[:, None, None] if j == 0 else a[None, :, None] if j == 1 else a[None, None, :] for j, a in enumerate(F.ax)]

    def e(c, r):
        q = [(v - c[j]) / r[j] for j, v in enumerate((x, y, z))]
        a = np.sqrt(sum(v * v for v in q)) + 1e-6
        b = np.sqrt(sum((v / r[j]) ** 2 for j, v in enumerate(q))) + 1e-6
        return a * (a - 1) / b
    cap = e(C, (.1165, .1335, .1285)) - .0072 * curls(x, y, z, C, .125)
    front = .078 - .05 * step(.045, .108, np.abs(x)) - .008 * np.exp(-(x / .02) ** 2)
    line = np.where(z > -.012, front - .32 * (.1 - z) * step(.05, .11, np.abs(x)), 0)
    line = np.maximum(-.088, line * step(-.045, .02, z) + (1 - step(-.045, .02, z)) * -.088)
    cap = smax(cap, (line - y) * .9, .006)
    U = (0, .158, -.022)
    bun = e(U, (.062, .05, .06)) - .0066 * curls(x, y, z, U, .235)
    F.d = np.minimum(F.d, smin(cap, bun, .006))
    # a thin band where the hair begins
    F.path([(0, .232 - .03, -.022), (0, .222, -.022)], [.024, .019], .006)
    F.path([(0, .205, -.022), (0, .232, -.022), (0, .27, -.022), (0, .306, -.022), (0, .345, -.022)], [.013, .0195, .017, .009, .0016], .006, .014, flat=((0, 0, 1), .62))
    for q in (1, -1):
        for r0, h0, t in ((.0175, .222, .07), (.0125, .25, .062)):
            F.path([(q * r0 * .5, h0, -.022), (q * (r0 + .006), h0 + t * .3, -.022), (q * (r0 + .001), h0 + t * .66, -.022), (q * (r0 + .0035), h0 + t, -.022)], [.0085, .0085, .005, .0012], .003, .008, flat=((0, 0, 1), .62))
    return F


# ---------------------------------------------------------------- hands
def hand(F, wrist, palm, fingers, thumb, r=.0125, w=.036, n=(0, 1, 0), k=.01):
    """palm from the wrist to the knuckles; fingers are lists of joints, thumb the same; n = across the thickness"""
    F.cap(wrist, palm, .031, w, k, flat=(n, .5))
    for i, f in enumerate(fingers):
        s = (1, 1.04, 1, .86)[i]
        m = len(f)
        F.path(f, [r * s * (1.02 - .3 * j / (m - 1)) for j in range(m)], .0045, .003)
    F.path(thumb, [r * 1.35, r * 1.12, r * .85][:len(thumb)], .007, .004)


# ---------------------------------------------------------------- the lotus throne
def lotus(F, y0, y1, rx, rz, cz=0., n=20):
    """two rows of petals, one turned down and one up, between a foot and a rim"""
    H = y1 - y0
    i, (x, y, z) = F.box((-rx - .06, y0 - .01, cz - rz - .06), (rx + .06, y1 + .01, cz + rz + .06))
    zz = (z - cz) * rx / rz
    r = np.sqrt(x * x + zz * zz)
    a = np.arctan2(x, zz)
    t = (y - y0) / H
    prof = rx * (.9 - .1 * np.exp(-((t - .5) / .17) ** 2))

    def petals(shift, up, out):
        q = (a / (2 * math.pi) * n + shift) % 1 - .5
        v = clip((t - .53) / .36 if up else (.47 - t) / .36, 0, 1.3)
        edge = .49 * np.sqrt(clip(1 - np.abs(v * 1.02 - .22) ** 2.6 / .56, 0, 1))  # broad, then drawn to a point
        inside = step(0, .07, edge - np.abs(q)) * step(0, .06, v)
        rim = .0045 * step(.13, .03, edge - np.abs(q))
        return inside * (out + .014 * v ** 1.5 + .010 * (1 - (2 * q) ** 2) + rim + .003 * np.exp(-(q / .035) ** 2))
    prof = prof + np.maximum.reduce([petals(0, True, .03), petals(.5, True, .014), petals(0, False, .03), petals(.5, False, .014)])
    prof = np.maximum(prof, rx * 1.02 * step(.075, .05, t))
    prof = np.maximum(prof, rx * .93 * step(.9, .93, t))
    d = np.maximum((r - prof) * .62 * min(1, rz / rx), np.maximum(y0 - y, y - y1))
    F.d[i] = np.minimum(F.d[i], d)


# ---------------------------------------------------------------- the seated body
def seated(h, earth):
    F = Field((-.62, -.01, -.42), (.62, 1.09, .5), h)
    B = Field((-.62, -.01, -.42), (.62, 1.09, .5), h)
    Y = .17  # the seat
    # ---- body: narrow waist, broad chest and shoulders
    def body(G, robe=False):
        G.ell((0, Y + .10, -.03), (.2, .115, .165), .001)
        G.ell((0, Y + .27, -.02), (.148, .17, .108), .09)
        G.ell((0, Y + .52, -.02), (.188, .165, .118), .1)
        for s in (1, -1):
            G.ell((s * .085, Y + .55, .045), (.095, .075, .05), .05)
            G.ell((s * .205, Y + .625, -.03), (.082, .066, .074), .06)
        G.cap((-.12, Y + .665, -.03), (.12, Y + .665, -.03), .052, .052, .07)
    body(F)
    body(B)
    # arms: his right (-x) bare, his left under the robe
    el = {1: (.335, Y + .335, -.015), -1: (-.335, Y + .335, -.015)}
    wr = {1: (.112, Y + .195, .235), -1: (-.112, Y + .235, .235)}
    if earth:
        el[-1], wr[-1] = (-.345, Y + .36, .02), (-.318, Y + .2, .222)
    for G in (F, B):
        for s in (1, -1):
            if G is B and s < 0: continue
            G.cap((s * .238, Y + .61, -.03), el[s], .062, .05, .035)
            G.cap(el[s], wr[s], .05, .031, .02)
    # ---- crossed legs, the right one on top
    def legs(G):
        for s in (1, -1):
            G.cap((s * .11, Y + .085, -.01), (s * .4, Y + .068, .165), .105, .078, .05)
            G.ell((s * .425, Y + .064, .185), (.085, .066, .085), .04)
        G.cap((.41, Y + .055, .22), (-.1, Y + .05, .325), .062, .05, .025)
        G.cap((-.41, Y + .07, .22), (.12, Y + .118, .3), .062, .047, .022)
        G.ell((0, Y + .06, .18), (.26, .07, .15), .05)
        G.ell((0, Y + .04, .2), (.4, .062, .165), .05)
    legs(F)
    legs(B)
    # ---- the robe: a second skin, open over the right shoulder
    x, y, z = [a[:, None, None] if j == 0 else a[None, :, None] if j == 1 else a[None, None, :] for j, a in enumerate(B.ax)]
    n = V(.66, -.75)
    s_ = -((x - .085) * n[0] + (y - (Y + .675)) * n[1])           # below nought: under the hem
    t_ = (x - .085) * .75 + (y - (Y + .675)) * .66
    onleg = step(Y + .2, Y + .13, y)
    sag = s_ + .55 * (t_ + .13) ** 2
    pleat = lambda q, w: (.5 + .5 * np.cos(2 * math.pi * q / w)) ** 2.2
    torso = (1 - onleg) * pleat(sag, .046) * step(.02, -.05, s_)
    leg = onleg * pleat(y * .8 + z * .62 + .16 * np.abs(x) + .5 * x * x, .042)
    robe = B.d - .0075 - .0042 * torso - .0032 * leg - .0055 * np.exp(-((s_ + .011) / .009) ** 2) * (1 - onleg)
    robe = smax(robe, s_ * (1 - onleg) - onleg * .1, .004)
    F.d = smin(F.d, robe, .003)
    # the folded cloth hanging from the left shoulder
    xc = .128 - .10 * step(Y + .66, Y + .2, y)
    sash = np.maximum.reduce([np.broadcast_to(B.d - .0205 - .003 * pleat(x - xc, .0165), B.d.shape), np.broadcast_to(np.abs(x - xc) - .031, B.d.shape), np.broadcast_to(y - (Y + .72), B.d.shape), np.broadcast_to((Y + .235 + .35 * np.abs(((x - xc) / .021) % 2 - 1) * .035) - y, B.d.shape), np.broadcast_to(-z - .02, B.d.shape)])
    F.d = smin(F.d, sash, .004)
    # ---- feet: the right one resting on the left shin, sole up
    F.path([(.1, Y + .118, .3), (.17, Y + .125, .285), (.235, Y + .122, .262)], [.034, .034, .03], .012, .02, flat=((0, 1, .15), .62))
    for i in range(5):
        u = .247 + .004 * (i == 1) - .006 * i
        F.path([(u - .012, Y + .124 - .001 * i, .243 + i * .0125 - .002), (u + .017 - .002 * i, Y + .127 - .001 * i, .235 + i * .0125)], [.0088 if i == 0 else .0066, .0084 if i == 0 else .0058], .004)
    # ---- hands
    L = [[(.03, Y + .176 - .001 * i, .262 + i * .0175 - .026), (-.015, Y + .172, .264 + i * .0168 - .026), (-.05, Y + .176, .262 + i * .016 - .026), (-.072 + .006 * abs(i - 1), Y + .184, .26 + i * .0155 - .026)] for i in range(4)]
    hand(F, wr[1], (.045, Y + .178, .262), L, [(.075, Y + .2, .225), (.045, Y + .218, .222), (.006, Y + .2335 if not earth else Y + .212, .232)], n=(0, 1, 0))
    if not earth:
        R = [[(-.03, Y + .206 - .001 * i, .262 + i * .0175 - .026), (.015, Y + .2, .264 + i * .0168 - .026), (.05, Y + .203, .262 + i * .016 - .026), (.072 - .006 * abs(i - 1), Y + .211, .26 + i * .0155 - .026)] for i in range(4)]
        hand(F, wr[-1], (-.045, Y + .208, .262), R, [(-.075, Y + .228, .225), (-.045, Y + .244, .224), (-.006, Y + .2365, .232)], n=(0, 1, 0))
    else:
        # reaching down over the knee to touch the earth
        c = V(-.322, Y + .135, .283)
        R = [[tuple(c + V(-.026 + i * .0175, -.01, .004)), tuple(c + V(-.029 + i * .018, -.058, .012)), tuple(c + V(-.03 + i * .0182, -.098 + .006 * abs(i - 1), .008)), tuple(c + V(-.03 + i * .0182, -.128 + .01 * abs(i - 1.2), .0))] for i in range(4)]
        hand(F, wr[-1], tuple(c), R, [(-.288, Y + .165, .262), (-.272, Y + .122, .281), (-.27, Y + .09, .285)], n=(0, .35, 1))
    lotus(F, 0., Y, .5, .385, .045)
    return F, (0, Y + .872, .01), 0.


# ---------------------------------------------------------------- the standing body (also laid down to rest)
def standing(h, lying):
    lo, hi = (-.5, -.01, -.3), (.5, 1.62, .4)
    F, B = Field(lo, hi, h), Field(lo, hi, h)
    Y = .16
    for G in (F, B):
        for s in (1, -1):
            G.cap((s * (.05 if lying else .078), Y + .05, 0), (s * (.07 if lying else .088), Y + .42, .005), .055, .073, .03)
            G.cap((s * .088, Y + .42, .005), (s * .085, Y + .78, -.005), .073, .108, .03)
        G.ell((0, Y + .84, -.015), (.178, .15, .125), .06)
        G.ell((0, Y + 1.0, -.01), (.142, .16, .1), .08)
        G.ell((0, Y + 1.2, -.015), (.186, .16, .112), .1)
        for s in (1, -1):
            G.ell((s * .085, Y + 1.225, .045), (.092, .07, .05), .05)
            G.ell((s * .2, Y + 1.3, -.02), (.078, .062, .07), .06)
        G.cap((-.12, Y + 1.335, -.025), (.12, Y + 1.335, -.025), .05, .05, .07)
    # the robe falls straight from the hips, a sheet with the legs showing through it
    B.do(lambda x, y, z: np.sqrt((x / 1.0) ** 2 + ((z + .012) * 1.75) ** 2) - (.172 + (-.052 if lying else .035) * step(Y + .75, Y + .1, y)), (-.25, Y + .1, -.2), (.25, Y + .84, .2), .05,
         lambda a, b, k: smin(a, smax(b, np.maximum((Y + .1) - B.ax[1][B.box((-.25 - k - .012, Y + .1 - k - .012, -.2 - k - .012), (.25 + k + .012, Y + .84 + k + .012, .2 + k + .012))[0][1]][None, :, None], B.ax[1][B.box((-.25 - k - .012, Y + .1 - k - .012, -.2 - k - .012), (.25 + k + .012, Y + .84 + k + .012, .2 + k + .012))[0][1]][None, :, None] - (Y + .84)), .01), k))
    if lying:
        el, wr = {1: (.248, Y + 1.0, .0), -1: (-.215, Y + 1.2, .17)}, {1: (.218, Y + .74, .025), -1: (-.17, Y + 1.41, .125)}
        for G in (F, B): G.ell((.15, Y + 1.03, -.005), (.1, .21, .085), .07)  # the robe fills the hollow under the arm
    else:
        el, wr = {1: (.3, Y + 1.03, -.02), -1: (-.3, Y + 1.03, .0)}, {1: (.262, Y + .8, .035), -1: (-.262, Y + 1.17, .195)}
    for G in (F, B):
        for s in (1, -1):
            if G is B and s < 0: continue
            G.cap((s * .228, Y + 1.285, -.02), el[s], .058, .047, .035)
            G.cap(el[s], wr[s], .047, .029, .02)
    if not lying:  # the robe's edge hangs from the left wrist
        B.path([(.262, Y + .84, .02), (.255, Y + .5, .01), (.24, Y + .2, .0)], [.03, .036, .042], .05, .03, flat=((1, 0, 0), .5))
    x, y, z = [a[:, None, None] if j == 0 else a[None, :, None] if j == 1 else a[None, None, :] for j, a in enumerate(B.ax)]
    s_ = -((x - .085) * .66 + (y - (Y + 1.345)) * -.75)
    low = step(Y + .95, Y + .7, y)
    pleat = lambda q, w: (.5 + .5 * np.cos(2 * math.pi * q / w)) ** 2.2
    t_ = (x - .085) * .75 + (y - (Y + 1.345)) * .66
    fold = (1 - low) * pleat(s_ + .55 * (t_ + .13) ** 2, .048) * step(.02, -.05, s_) + low * pleat(y * .72 + 1.5 * (x - .05) ** 2 - .32 * x, .05)
    robe = B.d - .008 - .0046 * fold - .0055 * np.exp(-((s_ + .011) / .009) ** 2) * (1 - low)
    robe = smax(robe, s_, .004)
    robe = np.maximum(robe, (Y + .1) + .012 * np.cos(x * 40) * .4 - y)
    F.d = smin(F.d, robe, .003)
    if lying:
        c = V(.2, Y + .66, .035)
        f = [[tuple(c + V(.004, .01, -.027 + i * .018)), tuple(c + V(.0, -.04, -.028 + i * .018)), tuple(c + V(-.002, -.1 + .008 * abs(i - 1), -.027 + i * .0175))] for i in range(4)]
        hand(F, wr[1], tuple(c), f, [(.2, Y + .71, .063), (.187, Y + .66, .081)], n=(1, 0, 0))
        c = V(-.122, Y + 1.49, .075)
        f = [[tuple(c + V(.002, -.005, -.027 + i * .018)), tuple(c + V(.006, .045, -.032 + i * .018)), tuple(c + V(.016, .095 - .008 * abs(i - 1), -.036 + i * .0175))] for i in range(4)]
        hand(F, wr[-1], tuple(c), f, [(-.135, Y + 1.455, .113), (-.108, Y + 1.495, .125)], n=(1, 0, 0))
    else:
        c = V(-.266, Y + 1.255, .222)   # raised in blessing, the palm outwards
        f = [[tuple(c + V(-.027 + i * .018, .02, .003)), tuple(c + V(-.029 + i * .0185, .068, .0)), tuple(c + V(-.0295 + i * .0187, .125 - .01 * abs(i - 1.2), .004))] for i in range(4)]
        hand(F, wr[-1], tuple(c), f, [(-.232, Y + 1.215, .23), (-.214, Y + 1.255, .24), (-.21, Y + 1.285, .244)], n=(0, -.1, 1))
        c = V(.262, Y + .735, .055)
        f = [[tuple(c + V(0, -.01, -.026 + i * .0175)), tuple(c + V(-.004, -.05, -.022 + i * .017)), tuple(c + V(-.026, -.07, -.02 + i * .016))] for i in range(4)]
        hand(F, wr[1], tuple(c), f, [(.24, Y + .765, .085), (.228, Y + .725, .088)], n=(1, 0, 0))
    for s in (1, -1):
        c = -.036 if lying else 0  # at rest one foot lies on the other
        foot = [(s * (.08 + c), Y + .03, -.03), (s * (.088 + c * 1.3), Y + .026, .05), (s * (.096 + c * 1.6), Y + .017, .125)]
        F.path(foot, [.04, .034, .026], .02, .02)
        F.d = np.maximum(F.d, np.broadcast_to(Y - .002 - y, F.d.shape))
        for i in range(5):
            F.path([(s * (.075 + c * 1.6 + i * .0125), Y + .013, .138 - i * .004), (s * (.076 + c * 1.6 + i * .0135), Y + .011, .166 - i * .0065)], [.0105 if i == 0 else .008, .0095 if i == 0 else .0068], .004)
    if not lying:
        lotus(F, 0., Y, .3, .27, .03, 16)
    return F, (0, Y + 1.538, .012), 0.


def lion(h):
    """a guardian lion of the kind that sits at temple steps, on its plinth"""
    F = Field((-.56, -.01, -.6), (.56, 1.62, .66), h)
    slab = lambda y0, y1, w: F.do(lambda x, y, z: np.maximum.reduce(np.broadcast_arrays(np.abs(x) - w, np.abs(z) - w * 1.05, y0 - y, y - y1)), (-w, y0, -w * 1.05), (w, y1, w * 1.05), .004)
    for y0, y1, w in ((0, .08, .46), (.08, .12, .43), (.12, .36, .39), (.36, .4, .42), (.4, .48, .46)): slab(y0, y1, w)
    Y = .48
    F.ell((0, Y + .22, -.2), (.23, .23, .24), .05)
    F.cap((0, Y + .26, -.18), (0, Y + .58, .06), .2, .19, .08)
    F.ell((0, Y + .46, .13), (.18, .22, .14), .07)
    for s in (1, -1):
        F.ell((s * .19, Y + .17, -.13), (.1, .18, .2), .035, rx=-.25)
        F.path([(s * .21, Y + .045, -.16), (s * .215, Y + .045, .1)], [.055, .05], .02)
        F.path([(s * .125, Y + .5, .14), (s * .135, Y + .27, .215), (s * .135, Y + .06, .22)], [.095, .068, .058], .035)
        for x, z in ((.135, .3), (.215, .15)):
            F.ell((s * x, Y + .045, z - .02), (.07, .048, .085), .02)
            for t in (-1.1, 0, 1.1):
                F.ell((s * x + t * .034, Y + .035, z + .045 - abs(t) * .008), (.021, .032, .036), .006)
    F.path([(.08, Y + .06, -.42), (.24, Y + .07, -.4), (.33, Y + .1, -.2), (.31, Y + .16, -.06)], [.03, .028, .026, .024], .02)
    F.ell((.3, Y + .2, -.03), (.045, .07, .05), .015)
    C = (0, Y + .8, .09)
    F.ell(C, (.2, .2, .19), .03)
    # the mane: rows of curls round the face and down over the chest and shoulders
    x, y, z = [a[:, None, None] if j == 0 else a[None, :, None] if j == 1 else a[None, None, :] for j, a in enumerate(F.ax)]
    for c, r, cut in ((C, (.255, .255, .2), .16), ((0, Y + .6, .04), (.265, .24, .22), .24)):
        q = [(v - c[j]) / r[j] for j, v in enumerate((x, y, z))]
        a = np.sqrt(sum(v * v for v in q)) + 1e-6
        d = a * (a - 1) / (np.sqrt(sum((v / r[j]) ** 2 for j, v in enumerate(q))) + 1e-6) - .024 * curls(x, y, z, c, .27)
        F.d = smin(F.d, np.maximum(d, z - c[2] - cut), .012)
    # the face
    F.ell((0, Y + .82, .2), (.155, .165, .12), .02)
    F.ell((0, Y + .755, .3), (.095, .065, .08), .03)
    F.path([(0, Y + .9, .285), (0, Y + .83, .335), (0, Y + .795, .37)], [.034, .036, .04], .02)
    F.ell((0, Y + .8, .385), (.042, .024, .022), .006)
    F.ell((0, Y + .69, .285), (.075, .04, .07), .02)
    F.path([(-.085, Y + .725, .3), (-.05, Y + .712, .355), (0, Y + .722, .385), (.05, Y + .712, .355), (.085, Y + .725, .3)], [.009, .012, .012, .012, .009], .006, cut=True)
    F.path([(0, Y + .78, .4), (0, Y + .73, .39)], [.006, .006], .004, cut=True)
    for s in (1, -1):
        F.ell((s * .048, Y + .758, .345), (.05, .04, .04), .012)
        F.ell((s * .067, Y + .86, .285), (.035, .028, .03), .006)
        F.path([(s * .03, Y + .845, .322), (s * .068, Y + .84, .318), (s * .1, Y + .86, .29)], [.004, .005, .004], .003, cut=True)
        F.path([(s * .02, Y + .895, .305), (s * .06, Y + .912, .305), (s * .11, Y + .895, .268)], [.014, .018, .012], .012)
        F.ell((s * .155, Y + 1.0, .13), (.05, .06, .03), .015)
        F.ell((s * .155, Y + .995, .16), (.028, .038, .02), .008, cut=True)
    return F


def couch(h):
    """what he rests on, as it lies under the standing figure's right side: a mattress on a base, and a bolster"""
    F, Y = Field((-.4, -.02, -.3), (-.08, 2.1, .3), h), .16
    slab = lambda x0, x1, e, k: F.do(lambda x, y, z: np.sqrt(np.maximum(abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + k, 0) ** 2 + np.maximum(abs(y - (Y + .86)) - .98 - e + k, 0) ** 2 + np.maximum(abs(z - .01) - .21 - e + k, 0) ** 2) - k,
                                     (x0, Y - .12 - e, -.2 - e), (x1, Y + 1.84 + e, .22 + e), .003)
    slab(-.38, -.345, .03, .006); slab(-.35, -.325, .012, .006); slab(-.33, -.243, 0, .03)
    F.cap((-.2, Y + 1.555, -.19), (-.2, Y + 1.555, .21), .07, .07, .01)
    for z in (-.17, .19): F.path([(-.2 + .073 * math.cos(a), Y + 1.555 + .073 * math.sin(a), z) for a in np.linspace(0, 2 * math.pi, 14)], [.006] * 14, .003)
    return F


def only(*o):
    for q in bpy.data.objects: q.select_set(q in o)
    bpy.context.view_layer.objects.active = o[-1]


def attach(F, at, h):
    """the head on its neck, in its own finer block"""
    keep = os.environ.get('HEAD')  # the same head for every pose: worked out once
    if keep and os.path.exists(keep):
        H = Field((-.17, -.27, -.18), (.17, .42, .19), h); H.d = np.load(keep)
    else:
        H = head(h)
        if keep: np.save(keep, H.d)
    # the join is hidden inside the body: cut both a little past it
    H.lo = H.lo + V(*at)
    H.ax = [a + at[j] for j, a in enumerate(H.ax)]
    return H


for o in list(bpy.data.objects): bpy.data.objects.remove(o)
hb, hh = (.006, .0018 if '--head' in args else .003) if FAST else (.0044, .0018)
if '--head' in args: F, at = None, (0, 0, 0)
elif POSE == 'lion': F, at = lion(.0052), None
else: F, at, _ = seated(hb, POSE == 'earth') if POSE in ('dhyana', 'earth') else standing(hb, POSE == 'reclining')
print('body', round(time.time() - T0, 1), flush=True)
H = attach(F, at, hh) if at else None
print('head', round(time.time() - T0, 1), flush=True)
if POSE == 'reclining':
    # the hips and legs sink down on to the couch, sloping towards the feet
    o = F.mesh('body')
    for v in o.data.vertices:
        u, t = (min(1, max(0, q)) for q in ((1.36 - v.co.z) / .4, (1.0 - v.co.z) / .85))
        v.co.x -= .062 * u * u * (3 - 2 * u) + .07 * t * t * (3 - 2 * t)
    c = couch(.006).mesh('couch'); only(o, c); bpy.ops.object.join(); F.mesh = lambda name: c
fine = ([F.mesh('body')] if F else []) + ([H.mesh('head')] if H else [])
print('mesh', [len(o.data.polygons) for o in fine], round(time.time() - T0, 1), flush=True)

# ---------------------------------------------------------------- light meshes and their textures
from mathutils import Matrix
N1, N2 = (9500, 1300)


def thin(o, tris, name):
    only(o); bpy.ops.object.duplicate(); q = bpy.context.object; q.name = name
    m = q.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t')
    m = q.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / len(q.data.polygons)); bpy.ops.object.modifier_apply(modifier='d')
    return q


if POSE == 'reclining':  # laid down on his right side, facing +z: the head to the left as one looks at him
    for o in fine:
        # (blender's axes: x, -z, y)  x -> up, up -> -x
        o.data.transform(Matrix(((0, 0, -1, 1.01), (0, 1, 0, 0), (1, 0, 0, .38), (0, 0, 0, 1))))
        o.data.update()
parts = [thin(o, N1 * k, 'near') for o, k in zip(fine, (.52, .48) if H else (.7,))]
for i, o in enumerate(parts):
    only(o)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT')
    for l in o.data.uv_layers[0].data: l.uv = (l.uv[0], l.uv[1] * (.49 if H else .99) + (.505 if i else .005))
only(*parts)
if len(parts) > 1: bpy.ops.object.join()
near = bpy.context.object; near.name = 'near'; bpy.ops.object.shade_smooth()
only(*fine)
if len(fine) > 1: bpy.ops.object.join()
fine = [bpy.context.object]
print('low', len(near.data.polygons), round(time.time() - T0, 1), flush=True)
S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 1; S.render.threads_mode = 'AUTO'
mat = bpy.data.materials.new('statue'); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes['Principled BSDF']
near.data.materials.clear(); near.data.materials.append(mat)
img = {}
for k, size in (('NORMAL', 1024), ('AO', 512)):
    im = img[k] = bpy.data.images.new('statue_' + k.lower(), size, size); im.colorspace_settings.name = 'Non-Color' if k == 'NORMAL' else 'sRGB'
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = im; nt.nodes.active = n; img[k + 'n'] = n
    only(fine[0], near)
    S.cycles.samples = 1 if k == 'NORMAL' else 24
    S.world = S.world or bpy.data.worlds.new('w'); S.world.light_settings.distance = .16
    bpy.ops.object.bake(type=k, use_selected_to_active=True, cage_extrusion=.012, max_ray_distance=.03, margin=8,
                        **(dict(normal_space='OBJECT', normal_r='POS_X', normal_g='POS_Z', normal_b='NEG_Y') if k == 'NORMAL' else {}))
    print('bake', k, round(time.time() - T0, 1), flush=True)
# directions in the statue's own space, x right, y up, z forward: no seams, whatever the mesh (see src/world/statues.ts)
nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(img['NORMALn'].outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], bs.inputs['Normal'])
nt.links.new(img['AOn'].outputs[0], bs.inputs['Base Color']); bs.inputs['Metallic'].default_value = 0; bs.inputs['Roughness'].default_value = .4
far = thin(near, N2, 'far')
only(near, far)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=82, export_yup=True, export_apply=False)
print('out', os.path.getsize(OUT), len(near.data.polygons), len(far.data.polygons), round(time.time() - T0, 1), flush=True)
