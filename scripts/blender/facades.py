"""Parts for Colombo's street fronts: window bays, balconies, shops with real rooms, roof clutter.

  blender -b -P facades.py -- <out facades.glb>

Every part stands on a wall: x along it, y up, z out towards the street, origin at the middle of its foot.
Bays are 3 m wide and 3.4 m high, shops 5 m by 3.4 m; the game stretches them to fit (src/world/facadeKit.ts).
Colour is linear RGB times how closed-in the point is. TEXCOORD_0.x says what the colour is of:
  0 its own, 1 the wall's paint, 2 the trim's paint, 3 window glass, 4 bare metal, 5 a light, 6 a curtain behind glass
"""
import sys, math, json, struct, random
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index('--') + 1]
OWN, WALL, TRIM, GLASS, METAL, LIGHT, CURTAIN = range(7)
W, H = 3.0, 3.4


def rgb(h):
    c = [((h >> s & 255) / 255) for s in (16, 8, 0)]
    return tuple(x / 12.92 if x < 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


WHITE = (1, 1, 1)
STEEL, ALU, DARK, WOOD, CONC, RUST = rgb(0x55585c), rgb(0xa9acae), rgb(0x1c1e20), rgb(0x6a4326), rgb(0xb3aea4), rgb(0x7a4a30)
PANE = rgb(0x26333b)


class Part:
    def __init__(self, name, seed=1):
        self.name, self.q, self.R = name, [], random.Random(seed)

    def quad(self, a, b, c, d, slot=OWN, col=WHITE):
        """corners counter-clockwise seen from outside"""
        self.q.append(([Vector(a), Vector(b), Vector(c), Vector(d)], slot, col))

    def box(self, x0, x1, y0, y1, z0, z1, slot=OWN, col=WHITE, skip=''):
        """skip: faces left out, of l r b t k(back) f(front)"""
        p = lambda x, y, z: (x, y, z)
        F = dict(f=[p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)], k=[p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0)],
                 l=[p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0)], r=[p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1)],
                 t=[p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0)], b=[p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)])
        for k, v in F.items():
            if k not in skip: self.quad(*v, slot, col)

    def rod(self, pts, r, slot=METAL, col=STEEL, n=5, caps=False):
        pts = [Vector(p) for p in pts]
        R = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
            u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0))).normalized(); v = d.cross(u)
            R.append([p + (u * math.cos(k / n * math.tau) + v * math.sin(k / n * math.tau)) * r for k in range(n)])
        for a, b in zip(R, R[1:]):
            for k in range(n):
                self.quad(a[k], a[(k + 1) % n], b[(k + 1) % n], b[k], slot, col)
        if caps:
            for s, c in ((1, R[-1]), (-1, R[0])):
                m = sum(c, Vector()) / n
                for k in range(n):
                    a, b = c[k], c[(k + 1) % n]
                    self.quad(*((a, b, m, m) if s > 0 else (b, a, m, m)), slot, col)

    def lathe(self, x, z, prof, slot=OWN, col=WHITE, n=8, y=0):
        """(radius, height) pairs going up"""
        for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
            for k in range(n):
                a, b = k / n * math.tau, (k + 1) / n * math.tau
                q = lambda r, t, h: (x + math.sin(t) * r, y + h, z + math.cos(t) * r)
                self.quad(q(r0, a, y0), q(r0, b, y0), q(r1, b, y1), q(r1, a, y1), slot, col)

    def blob(self, x, y, z, r, col, slot=OWN, n=6, sy=1.0):
        self.lathe(x, z, [(r * math.sin(t), -r * sy * math.cos(t)) for t in (0.01, 0.9, 1.9, 3.13)], slot, col, n, y)

    def holed(self, x0, x1, y0, y1, z, holes, depth, slot=WALL, col=WHITE, ends=''):
        """a wall face with openings (x0, x1, y0, y1), each with a reveal going `depth` in"""
        xs = sorted({x0, x1, *(v for h in holes for v in h[:2])}); ys = sorted({y0, y1, *(v for h in holes for v in h[2:4])})
        for a, b in zip(xs, xs[1:]):
            for c, d in zip(ys, ys[1:]):
                m = ((a + b) / 2, (c + d) / 2)
                if any(h[0] < m[0] < h[1] and h[2] < m[1] < h[3] for h in holes): continue
                self.quad((a, c, z), (b, c, z), (b, d, z), (a, d, z), slot, col)
        for a, b, c, d in holes:
            k = z - depth
            self.quad((a, c, z), (a, d, z), (a, d, k), (a, c, k), slot, col)
            self.quad((b, c, k), (b, d, k), (b, d, z), (b, c, z), slot, col)
            self.quad((a, d, z), (b, d, z), (b, d, k), (a, d, k), slot, col)
            self.quad((a, c, k), (b, c, k), (b, c, z), (a, c, z), slot, col)
        if 'b' in ends: self.quad((x0, y0, 0), (x1, y0, 0), (x1, y0, z), (x0, y0, z), slot, col)
        if 't' in ends: self.quad((x0, y1, z), (x1, y1, z), (x1, y1, 0), (x0, y1, 0), slot, col)

    def frame(self, x0, x1, y0, y1, z, t=0.05, d=0.05, slot=METAL, col=ALU, bars=(), rails=()):
        """a window or door frame with uprights at bars and cross rails"""
        k = dict(slot=slot, col=col, skip='k')
        self.box(x0, x1, y0, y0 + t, z, z + d, **k); self.box(x0, x1, y1 - t, y1, z, z + d, **k)
        self.box(x0, x0 + t, y0 + t, y1 - t, z, z + d, **k); self.box(x1 - t, x1, y0 + t, y1 - t, z, z + d, **k)
        for x in bars: self.box(x - t * 0.4, x + t * 0.4, y0 + t, y1 - t, z, z + d * 0.9, **k)
        for y in rails: self.box(x0 + t, x1 - t, y - t * 0.4, y + t * 0.4, z, z + d * 0.8, **k)

    def pane(self, x0, x1, y0, y1, z, curtains=0.0):
        self.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), GLASS, PANE)
        if curtains:
            w = (x1 - x0) * curtains
            c = self.R.choice([rgb(0xd8cdb8), rgb(0xc9b7a0), rgb(0xb9c4c9), rgb(0xd9c7c2)])
            for a in (x0, x1 - w):
                n = 6
                for i in range(n):
                    k = 1.0 if i % 2 else 0.72
                    self.quad((a + w * i / n, y0, z + .004), (a + w * (i + 1) / n, y0, z + .004), (a + w * (i + 1) / n, y1, z + .004), (a + w * i / n, y1, z + .004), CURTAIN, tuple(v * k for v in c))


parts = []


def part(name, seed=1):
    p = Part(name, seed); parts.append(p)
    return p


Z = 0.26  # how far the new face stands out from the wall behind it
h2 = W / 2


def ac(p, x, y, z):
    """an air conditioner on its bracket, with its hose"""
    c = rgb(0xdcdad2)
    p.box(x - .4, x + .4, y, y + .56, z + .08, z + .38, OWN, c)
    p.quad((x - .36, y + .03, z + .383), (x + .18, y + .03, z + .383), (x + .18, y + .53, z + .383), (x - .36, y + .53, z + .383), OWN, rgb(0xc6c4bc))
    n = 14
    for r, k, dz in ((.235, rgb(0x2a2c2e), .386), (.06, rgb(0xb5b3ab), .392)):
        for i in range(0, n, 1):
            a, b = i / n * math.tau, (i + 1) / n * math.tau
            m = (x - .09, y + .28, z + dz)
            p.quad(m, (m[0] + math.cos(a) * r, m[1] + math.sin(a) * r, m[2]), (m[0] + math.cos(b) * r, m[1] + math.sin(b) * r, m[2]), m, OWN, k)
    for q in range(5): p.box(x - .33, x + .15, y + .06 + q * .105, y + .07 + q * .105, z + .39, z + .4, OWN, rgb(0xc9c7bf), 'klr')
    for s in (-.3, .3): p.box(x + s - .02, x + s + .02, y - .04, y, z, z + .4, METAL, STEEL); p.rod([(x + s, y - .3, z), (x + s, y - .03, z + .36)], .012, n=3)
    p.rod([(x + .4, y + .15, z + .2), (x + .52, y + .1, z + .16), (x + .55, y + .3, z + .05), (x + .55, y + .62, z + .03)], .02, OWN, rgb(0xe6e3da), 4)


def pots(p, xs, y, z):
    for x in xs:
        p.lathe(x, z, [(.07, 0), (.1, .19), (.085, .19), (0.0, .17)], OWN, p.R.choice([rgb(0x9a4f33), rgb(0x7f8a86), rgb(0x2f4c5e)]), 7, y)
        g = p.R.choice([rgb(0x3e6b2a), rgb(0x2f5a2c), rgb(0x5d7f34)])
        for _ in range(9):
            a, l = p.R.random() * math.tau, .2 + p.R.random() * .25
            d = Vector((math.cos(a), 0, math.sin(a))); s = Vector((-d.z, 0, d.x)) * .035
            b = Vector((x, y + .17, z)); m = b + d * l * .45 + Vector((0, l * .85, 0)); t = b + d * l + Vector((0, l * .75, 0))
            p.quad(b, b, m + s, m - s, OWN, g); p.quad(m - s, m + s, t, t, OWN, g); p.quad(b, b, m - s, m + s, OWN, g); p.quad(m + s, m - s, t, t, OWN, g)


# ------------------------------------------------------------- upper floors
def slab(p, z=Z + .06, col=WHITE, slot=TRIM):
    p.box(-h2, h2, -.12, .14, 0, z, slot, col, 'lr')


p = part('bay_modern', 2)  # wide sliding window in a square hood
slab(p, Z + .02, WHITE, WALL)
o = (-1.12, 1.12, .92, 2.72)
p.holed(-h2, h2, .14, H - .12, Z, [o], .22)
for a in ((o[0] - .1, o[1] + .1, o[3], o[3] + .1), (o[0] - .1, o[1] + .1, o[2] - .1, o[2]), (o[0] - .1, o[0], o[2], o[3]), (o[1], o[1] + .1, o[2], o[3])):
    p.box(*a, Z, Z + .3, TRIM, WHITE, 'k')
p.pane(o[0], o[1], o[2], o[3], .05, .2)
p.frame(*o, .05, bars=(-.38, .38), col=DARK)

p = part('bay_grille', 3)  # older: twin casements, iron grille, sunshade slab, stained sill
slab(p)
o = (-.95, .95, 1.0, 2.45)
p.holed(-h2, h2, .14, H - .12, Z, [o], .2)
p.box(-1.25, 1.25, 2.56, 2.64, Z - .02, Z + .55, TRIM, WHITE, 'k')
p.box(-1.05, 1.05, .93, 1.0, Z - .02, Z + .1, TRIM, WHITE, 'k')
p.pane(*o, .06, .26)
p.frame(*o, .06, .07, slot=OWN, col=rgb(0x5b3a24), bars=(0,), rails=(2.05,))
for i in range(11):
    x = -.9 + i * .18; p.box(x - .008, x + .008, 1.0, 2.45, .2, .216, METAL, rgb(0xd5d2c8), 'ktb')
for y in (1.25, 1.72, 2.2): p.box(-.95, .95, y - .01, y + .01, .205, .22, METAL, rgb(0xd5d2c8), 'klr')

p = part('bay_fins', 4)  # 1970s office: deep concrete fins over louvred glass
slab(p, .62)
p.box(-h2, h2, .14, .85, 0, Z, WALL, WHITE, 'klr')
p.pane(-h2, h2, .85, H - .12, .1)
for i in range(8):
    y = .95 + i * .3; p.box(-h2, h2, y, y + .025, .1, .13, METAL, ALU, 'klr')
for i in range(6):
    x = -h2 + .1 + i * .56; p.box(x - .045, x + .045, .14, H - .12, 0, .55, TRIM, WHITE, 'ktb')
p.box(-h2, h2, H - .5, H - .12, 0, .2, WALL, WHITE, 'klr')

p = part('bay_jali', 5)  # breeze-block screen lighting a stairwell, with a slot window beside it
slab(p)
o1, o2 = (-1.25, .35, .35, 3.0), (.7, 1.25, 1.1, 2.5)
p.holed(-h2, h2, .14, H - .12, Z, [o1, o2], .2)
p.quad((o1[0], o1[2], .04), (o1[1], o1[2], .04), (o1[1], o1[3], .04), (o1[0], o1[3], .04), OWN, rgb(0x15130f))
nx, ny = 5, 8
sx, sy = (o1[1] - o1[0]) / nx, (o1[3] - o1[2]) / ny
for i in range(nx):
    for j in range(ny):
        a, b = o1[0] + i * sx, o1[2] + j * sy
        c = tuple(v * (0.92 + .1 * p.R.random()) for v in CONC)
        cx, cy, e, f = a + sx / 2, b + sy / 2, sx / 2, sy / 2
        # a square block with a diamond hole
        P0 = [(cx - e, cy - f), (cx + e, cy - f), (cx + e, cy + f), (cx - e, cy + f)]; D = [(cx, cy - f * .78), (cx + e * .78, cy), (cx, cy + f * .78), (cx - e * .78, cy)]
        for k in range(4):
            l = (k + 1) % 4
            p.quad((*P0[k], .2), (*P0[l], .2), (*D[k], .2), (*D[k], .2), TRIM, WHITE)
            p.quad((*D[k], .2), (*P0[l], .2), (*D[l], .2), (*D[l], .2), TRIM, WHITE)
            p.quad((*D[k], .2), (*D[l], .2), (*D[l], .06), (*D[k], .06), TRIM, WHITE)
p.pane(*o2, .06); p.frame(*o2, .06, rails=(1.8,), col=DARK)
ac(p, .98, .3, Z)


def balcony(p, solid):
    slab(p, .2)
    o = (-1.2, 1.2, .14, 2.45)
    p.holed(-h2, h2, .14, H - .12, .12, [o], .1)
    p.pane(*o, .03, .3); p.frame(*o, .03, .06, bars=(-.4, .4), col=ALU if solid else DARK)
    d = 1.15
    p.box(-h2, h2, -.14, .06, 0, d, TRIM, WHITE, 'k')
    if solid:
        p.box(-h2, h2, .06, .92, d - .11, d, WALL, WHITE, ''); p.box(-h2 - .02, h2 + .02, .92, .98, d - .15, d + .04, TRIM)
        for s in (-1, 1): p.box(min(s * h2, s * (h2 - .1)), max(s * h2, s * (h2 - .1)), .06, .92, 0, d - .11, WALL)
    else:
        p.box(-h2, h2, 1.0, 1.05, d - .07, d - .01, METAL, DARK); p.box(-h2, h2, .16, .19, d - .055, d - .025, METAL, DARK)
        n = 22
        for i in range(n + 1):
            x = -h2 + .02 + (W - .04) * i / n; p.box(x - .009, x + .009, .06, 1.0, d - .05, d - .03, METAL, DARK, 'tb')
        for s in (-1, 1):
            x = s * (h2 - .02); p.box(x - .02, x + .02, 1.0, 1.05, 0, d - .05, METAL, DARK)
            for i in range(7): p.box(x - .009, x + .009, .06, 1.0, .1 + i * .15, .12 + i * .15, METAL, DARK, 'tb')


p = part('balcony_rail', 6); balcony(p, False); pots(p, (-1.25, -.95, 1.2), .06, .9)
p = part('washing', 22)  # on a line across a balcony, tinted differently each time
p.rod([(-1.3, 2.2, .75), (1.3, 2.2, .75)], .006, n=3)
for x, w, h, c in ((-.8, .42, .62, WALL), (-.25, .38, .5, TRIM), (.35, .7, .85, OWN), (.95, .3, .45, WALL)):
    for s in (1, -1):
        a, b = (x - w / 2, x + w / 2) if s > 0 else (x + w / 2, x - w / 2)
        p.quad((a, 2.2 - h, .75 + s * .012), (b, 2.2 - h, .75 + s * .012), (b, 2.2, .75 + s * .004), (a, 2.2, .75 + s * .004), c, rgb(0xe9e2cf) if c == OWN else WHITE)
p = part('balcony_solid', 7); balcony(p, True); pots(p, (-1.1, 1.05), .06, .8); ac(p, .75, 2.52, .12)

p = part('bay_colonial', 8)  # tall shuttered window with a fanlight, between pilasters
p.box(-h2, h2, -.1, .16, 0, Z + .12, TRIM, WHITE, 'lr'); p.box(-h2, h2, .16, .22, 0, Z + .06, TRIM, WHITE, 'lr')
o = (-.62, .62, .55, 2.35)
p.holed(-h2, h2, .22, H - .1, .16, [(o[0], o[1], o[2], 2.35)], .13)
cx, r, n = 0, .62, 12
for i in range(n):  # the arch: a moulded band round a glazed fan
    a, b = math.pi * i / n, math.pi * (i + 1) / n
    q = lambda t, k, z: (cx - math.cos(t) * k, 2.35 + math.sin(t) * k * .8, z)
    p.quad(q(b, r, .24), q(a, r, .24), q(a, r + .13, .24), q(b, r + .13, .24), TRIM); p.quad(q(a, r + .13, .16), q(b, r + .13, .16), q(b, r + .13, .24), q(a, r + .13, .24), TRIM)
    p.quad(q(b, 0, .175), q(a, 0, .175), q(a, r, .175), q(b, r, .175), GLASS, PANE)
    p.quad(q(a, r, .24), q(b, r, .24), q(b, r, .175), q(a, r, .175), TRIM)
    if i % 3 == 0 and i: p.rod([q(a, .05, .19), q(a, r, .19)], .014, OWN, rgb(0xe8e2d2), 4)
p.box(-.09, .09, 2.8, 3.02, .16, .32, TRIM)
p.pane(*o, .04); p.frame(*o, .04, .05, slot=OWN, col=rgb(0xe8e2d2), bars=(0,), rails=(1.15, 1.75))
for s in (-1, 1):  # louvred shutters folded back
    a, b = sorted((s * .64, s * 1.2)); p.box(a, b, .57, 2.33, .16, .19, TRIM, rgb(0x5f8f86), 'k')
    for y0, y1 in ((.65, 1.4), (1.5, 2.25)):
        for i in range(9):
            y = y0 + (y1 - y0) * i / 9; p.quad((a + .06, y, .215), (b - .06, y, .215), (b - .06, y + .07, .192), (a + .06, y + .07, .192), TRIM, rgb(0x6a9d93))
    x = s * (h2 - .13); p.box(x - .13, x + .13, .22, 3.0, .1, .27, TRIM, WHITE, 'k'); p.box(x - .17, x + .17, 3.0, 3.1, .1, .33, TRIM, WHITE, 'k'); p.box(x - .16, x + .16, .22, .42, .1, .31, TRIM, WHITE, 'k')
p.box(-.8, .8, .45, .55, .1, .34, TRIM, WHITE, 'k')
for s in (-.6, .6): p.box(s - .06, s + .06, .28, .45, .1, .28, TRIM, WHITE, 'k')

p = part('bay_glass', 9)  # framed curtain wall with solid spandrels and seams
p.box(-h2, h2, -.12, .75, 0, .2, TRIM, WHITE, 'klr')
for x in (-.75, 0, .75): p.box(x - .008, x + .008, -.12, .75, .2, .203, OWN, DARK, 'klrtb')
p.pane(-h2, h2, .75, H - .12, .1)
for x in (-1.5, -.75, 0, .75, 1.5): p.box(x - .03, x + .03, .75, H - .12, .1, .24, METAL, ALU, 'ktb')
for y in (.75, 2.35, H - .16): p.box(-h2, h2, y - .025, y + .025, .1, .22, METAL, ALU, 'klr')
p.quad((.05, 1.9, .2), (.7, 1.9, .2), (.7, 2.34, .16), (.05, 2.34, .16), GLASS, PANE)

p = part('bay_side', 10)  # side and back walls: a bathroom vent, a small window, pipes
p.box(-h2, h2, -.06, .06, 0, .1, WALL, WHITE, 'klr')
o = (-.7, .5, 1.05, 2.3)
p.box(o[0] - .12, o[1] + .12, 2.4, 2.47, 0, .42, TRIM, WHITE, 'k'); p.box(o[0] - .08, o[1] + .08, .97, 1.05, 0, .14, TRIM, WHITE, 'k')
p.pane(*o, .012, .25); p.frame(*o, .012, .06, bars=(-.1,), col=ALU)
p.box(.85, 1.25, 1.75, 2.3, .0, .05, TRIM, WHITE, 'k')
for i in range(5): p.quad((.89, 1.8 + i * .09, .1), (1.21, 1.8 + i * .09, .1), (1.21, 1.88 + i * .09, .055), (.89, 1.88 + i * .09, .055), GLASS, PANE)
p.rod([(1.38, -.1, .09), (1.38, 3.5, .09)], .055, OWN, rgb(0xb9b4a6), 7)
p.rod([(1.05, 1.6, .06), (1.2, 1.45, .08), (1.38, 1.3, .09)], .035, OWN, rgb(0xb9b4a6), 6)
for y in (.6, 2.6): p.box(1.3, 1.46, y, y + .05, 0, .15, METAL, STEEL, 'k')

p = part('pier', 11)  # closes the end of a run of bays
p.box(-.16, .16, -.12, H + .02, 0, .36, WALL, WHITE, 'k')

# ------------------------------------------------------------- along the roof
p = part('top_modern', 12)
p.box(-h2, h2, -.16, .14, -.1, .5, TRIM, WHITE, 'lr'); p.box(-h2, h2, .14, 1.0, .06, .22, WALL, WHITE, 'lr'); p.box(-h2, h2, 1.0, 1.08, 0, .3, TRIM, WHITE, 'lr')
p = part('top_rail', 13)
p.box(-h2, h2, -.12, .12, -.1, .38, TRIM, WHITE, 'lr')
for y in (.45, .75, 1.05): p.rod([(-h2, y, .26), (h2, y, .26)], .022, METAL, ALU, 5)
for x in (-1.45, 0, 1.45): p.box(x - .025, x + .025, .12, 1.05, .235, .285, METAL, ALU)
p = part('top_colonial', 14)
for y0, y1, z in ((-.2, -.06, .24), (-.06, .06, .34), (.06, .18, .48), (.95, 1.08, .34)): p.box(-h2, h2, y0, y1, -.05, z, TRIM, WHITE, 'lr')
for i in range(12): x = -h2 + .125 + i * .25; p.box(x - .05, x + .05, -.05, .06, .3, .43, TRIM, WHITE, 'k')
for i in range(9):
    x = -1.2 + i * .3; p.lathe(x, .2, [(.06, .18), (.055, .26), (.03, .33), (.075, .48), (.06, .62), (.03, .78), (.055, .88), (.06, .95)], TRIM, WHITE, 7)
p.box(-h2, -h2 + .18, .18, 1.2, .04, .38, TRIM); p.box(h2 - .18, h2, .18, 1.2, .04, .38, TRIM)

p = part('dish', 15)
p.rod([(0, 0, 0), (0, .8, 0)], .025, n=5)
for i in range(3):
    r0, r1 = .4 * i / 3, .4 * (i + 1) / 3
    for k in range(12):
        a, b = k / 12 * math.tau, (k + 1) / 12 * math.tau
        q = lambda r, t: Vector((math.cos(t) * r, .85 + math.sin(t) * r * .8 - r * r * .1, .02 + math.sin(t) * r * -.55 + r * r * .9))
        p.quad(q(r0, a), q(r0, b), q(r1, b), q(r1, a), OWN, rgb(0xcfcdc6)); p.quad(q(r0, b), q(r0, a), q(r1, a), q(r1, b), OWN, rgb(0x9a9890))
p.rod([(0, .5, .05), (0, .92, .5)], .012, n=4); p.box(-.03, .03, .9, .97, .44, .54, OWN, DARK)
p = part('rebar', 16)  # columns left ready for the next floor
p.box(-.14, .14, 0, .75, -.14, .14, OWN, CONC, 'b')
for a in (-.09, .09):
    for b in (-.09, .09): p.rod([(a, .7, b), (a * 1.1, 1.25, b * 1.1), (a * 1.5, 1.6 + a, b * 1.3)], .011, OWN, RUST, 4)
p = part('solar', 17)
for i in range(3):
    x = -1.1 + i * 1.08
    a, b, c, d = (x - .5, .25, .8), (x + .5, .25, .8), (x + .5, .75, -.8), (x - .5, .75, -.8)
    p.quad(a, b, c, d, GLASS, rgb(0x14203c)); p.quad(b, a, d, c, OWN, rgb(0xb9bcc0))
    for t in (.33, .66): p.quad((x - .5, .252 + .5 * t, .8 - 1.6 * t), (x + .5, .252 + .5 * t, .8 - 1.6 * t), (x + .5, .262 + .5 * t, .78 - 1.6 * t), (x - .5, .262 + .5 * t, .78 - 1.6 * t), METAL, ALU)
    for s in (-.4, .4): p.rod([(x + s, 0, .7), (x + s, .27, .7)], .02, n=4); p.rod([(x + s, 0, -.7), (x + s, .72, -.7)], .02, n=4)
p = part('tower', 18)  # water tanks up on a steel stand
for a in (-.8, .8):
    for b in (-.6, .6): p.rod([(a, 0, b), (a, 1.8, b)], .045, n=4)
    p.rod([(a, .1, -.6), (a, 1.7, .6)], .02, n=3)
for b in (-.6, .6): p.rod([(-.8, .1, b), (.8, 1.7, b)], .02, n=3)
p.box(-.95, .95, 1.8, 1.88, -.75, .75, METAL, STEEL)
prof = [(.5, 0), (.52, .1), (.5, .2), (.52, .4), (.5, .5), (.52, .7), (.5, .8), (.46, 1.0), (.2, 1.12), (.16, 1.2), (0, 1.2)]
p.lathe(0, 0, prof, OWN, rgb(0x17191c), 14, 1.88); p.rod([(.5, 1.95, 0), (.75, 1.95, 0), (.75, .05, 0)], .03, OWN, rgb(0x3f76b0), 5)
p = part('billboard', 19)
for x in (-1.9, 0, 1.9):
    p.rod([(x, 0, .1), (x, 3.6, .1)], .05, n=4); p.rod([(x, 0, -1.2), (x, 2.8, .05)], .035, n=4)
p.box(-2.4, 2.4, 1.0, 3.7, .12, .22, METAL, STEEL)
g = [rgb(0x0f4c81), rgb(0x1a74b0), rgb(0x4aa3cf)]
for i in range(12):  # a painted advertisement: a beach, a sun and a big plain word-block
    y0, y1 = 1.06 + i * .215, 1.06 + (i + 1) * .215; t = i / 11
    c = tuple(lerp for lerp in np.array(rgb(0x1f8f8a)) * (1 - t) + np.array(rgb(0xf3b04a)) * t)
    p.quad((-2.34, y0, .225), (2.34, y0, .225), (2.34, y1, .225), (-2.34, y1, .225), OWN, c)
for k in range(16):
    a, b = k / 16 * math.tau, (k + 1) / 16 * math.tau; m = (-1.3, 2.5, .23)
    p.quad(m, (m[0] + math.cos(a) * .6, m[1] + math.sin(a) * .6, .23), (m[0] + math.cos(b) * .6, m[1] + math.sin(b) * .6, .23), m, OWN, rgb(0xfff0c4))
for y, w, h, c in ((2.6, 2.2, .34, 0xffffff), (2.15, 1.7, .22, 0xffffff), (1.4, 1.2, .3, 0xc8201c)): p.quad((-.1, y, .23), (-.1 + w, y, .23), (-.1 + w, y + h, .23), (-.1, y + h, .23), OWN, rgb(c))
for x in (-1.6, 0, 1.6): p.rod([(x, 3.7, .2), (x, 3.95, .7)], .02, n=4); p.box(x - .12, x + .12, 3.88, 3.95, .62, .8, LIGHT, (1, .95, .8))
p = part('ac', 20); ac(p, 0, 0, 0)
p = part('blade', 21)  # a lit sign standing out over the pavement
p.rod([(0, .3, 0), (0, .3, .25)], .02, n=4); p.rod([(0, 1.5, 0), (0, 1.5, .25)], .02, n=4)
p.box(-.09, .09, 0, 1.8, .25, .95, METAL, STEEL)
for s in (1, -1):
    z = (.29, .91) if s < 0 else (.91, .29); x = s * .093
    p.quad((x, .04, z[0]), (x, .04, z[1]), (x, 1.76, z[1]), (x, 1.76, z[0]), LIGHT, rgb(0xffffff))
    x *= 1.15; a, b = z[0] + (z[1] - z[0]) * .07, z[1] - (z[1] - z[0]) * .07
    for y0, y1 in ((.09, .3), (.36, 1.71)): p.quad((x, y0, a), (x, y0, b), (x, y1, b), (x, y1, a), TRIM)
    for k in range(12):  # a white disc on the painted panel
        t, u = k / 12 * math.tau, (k + 1) / 12 * math.tau; m = (x * 1.1, 1.05, .6); g = 1 if s > 0 else -1
        p.quad(m, (x * 1.1, 1.05 + math.sin(t) * .2, .6 - g * math.cos(t) * .2), (x * 1.1, 1.05 + math.sin(u) * .2, .6 - g * math.cos(u) * .2), m, LIGHT)

# ------------------------------------------------------------- shops: 5 m wide, 2.6 m deep
SW = 2.5
BACK, CEIL, FL = -2.6, 2.72, .1


def shell(p, wall, floor, light=(1, .95, .86), room=True):
    for s in (-1, 1):
        a, b = sorted((s * SW, s * (SW - .2))); p.box(a, b, -.3, 2.5, 0, Z, WALL, WHITE, 'k'); p.box(min(a, b) - .02, max(a, b) + .02, -.3, .45, 0, Z + .03, OWN, rgb(0x6d665c), 'k')
    p.box(-SW, SW, 2.5, 3.4, 0, Z, WALL, WHITE, 'klr'); p.box(-SW, SW, 3.3, 3.42, 0, Z + .1, TRIM, WHITE, 'klr')
    p.box(-SW + .2, SW - .2, -.3, FL, 0, .42, OWN, rgb(0x8b8478), 'k'); p.box(-SW + .2, SW - .2, -.3, FL / 2 - .03, .42, .72, OWN, rgb(0x7d776c), 'k')
    if not room: return
    x0, x1 = -SW + .2, SW - .2
    p.quad((x0, FL, BACK), (x1, FL, BACK), (x1, CEIL, BACK), (x0, CEIL, BACK), OWN, wall)
    p.quad((x0, FL, .1), (x0, FL, BACK), (x0, CEIL, BACK), (x0, CEIL, .1), OWN, wall); p.quad((x1, FL, BACK), (x1, FL, .1), (x1, CEIL, .1), (x1, CEIL, BACK), OWN, wall)
    p.quad((x0, CEIL, BACK), (x1, CEIL, BACK), (x1, CEIL, .1), (x0, CEIL, .1), OWN, rgb(0xdcd8ce))
    n, m = 10, 6
    for i in range(n):
        for j in range(m):
            a, b, c, d = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n, BACK + 2.7 * (j + 1) / m, BACK + 2.7 * j / m
            k = 1 if (i + j) % 2 else .78
            p.quad((a, FL, c), (b, FL, c), (b, FL, d), (a, FL, d), OWN, tuple(v * k for v in floor))
    for x in (-1.1, 1.1): p.box(x - .6, x + .6, CEIL - .07, CEIL - .02, -1.3, -1.22, LIGHT, light, 't')


BOXES = [0xc8322c, 0xe8b62e, 0x2f7a4a, 0x2a5fa8, 0xe9e4d6, 0xd9772b, 0x8a2f6a, 0x43a0b0, 0xf0d9a0, 0x6b3f25]


def shelf(p, x0, x1, z, side, levels, cols, fill=.9, h=(.14, .28), dep=.3, board=rgb(0xb9b2a4)):
    """goods on shelves along the back (side 0) or a side wall (side -1 or 1, x0..x1 is then along z)"""
    def bx(a, b, y0, y1, d0, d1, slot, col, skip=''):
        if side == 0: p.box(a, b, y0, y1, z + d0, z + d1, slot, col, 'kb' + skip)
        elif side < 0: p.box(z + d0, z + d1, y0, y1, a, b, slot, col, 'lbk' + skip)
        else: p.box(z - d1, z - d0, y0, y1, a, b, slot, col, 'rbk' + skip)
    for y in levels:
        bx(x0, x1, y - .03, y, 0, dep, OWN, board)
        t = x0 + .03
        while t < x1 - .1:
            w = p.R.uniform(.1, .26); c = rgb(p.R.choice(cols)); n = max(1, int(p.R.random() * 3))
            for _ in range(n):
                if t + w > x1 - .02: break
                if p.R.random() < fill: bx(t, t + w * .92, y, y + p.R.uniform(*h), .04, dep - .03, OWN, tuple(v * p.R.uniform(.85, 1.1) for v in c), '')
                t += w
            t += .02
    # (uprights)
    for a in (x0, x1 - .03): bx(a, a + .03, FL, levels[-1] + .35, 0, dep, OWN, board)


def counter(p, x0, x1, z0, z1, col, h=.95, glass=False):
    p.box(x0, x1, FL, h - .06 if not glass else .4, z0, z1, OWN, col, 'b')
    if glass:
        p.pane(x0 + .02, x1 - .02, .4, h - .05, z1 - .01)
        for x in np.linspace(x0, x1 - .03, 4): p.box(x, x + .03, .4, h - .05, z1 - .02, z1 + .005, METAL, ALU, 'tb')
        p.box(x0, x0 + .03, .4, h - .05, z0, z1, METAL, ALU); p.box(x1 - .03, x1, .4, h - .05, z0, z1, METAL, ALU)
    p.box(x0 - .03, x1 + .03, h - .06, h, z0 - .02, z1 + .04, OWN, rgb(0xcfc8ba))


def glazing(p, col=ALU, door=0):
    """aluminium shopfront with a door standing open"""
    x0, x1 = -SW + .2, SW - .2
    p.box(x0, x1, 2.2, 2.28, .04, .12, METAL, col); p.box(x0, x1, 2.42, 2.5, .04, .12, METAL, col)
    d0, d1 = door - .5, door + .5
    for x in (x0 + .03, (x0 + d0) / 2, d0, d1, (d1 + x1) / 2, x1 - .03): p.box(x - .03, x + .03, FL, 2.5, .04, .12, METAL, col, 'tb')
    for a, b in ((x0, d0), (d1, x1)): p.box(a, b, FL, FL + .16, .04, .12, METAL, col); p.box(a, b, FL + .16, .5, .05, .09, OWN, rgb(0x54504a), 'k')
    # the door, swung inwards
    p.box(d0 - .02, d0 + .03, FL, 2.2, -.92, .02, METAL, col, 'rl')
    p.box(d0 - .02, d0 + .03, FL, FL + .12, -.92, .02, METAL, col); p.box(d0 + .03, d0 + .07, .9, 1.3, -.8, -.77, METAL, rgb(0xd0d2d4))


def man(p, x, z, top, low, skin=rgb(0x5a3a28), arms=True):
    """a shop dummy"""
    p.lathe(x, z, [(.1, 0), (.1, .03), (.02, .04), (.02, .75)], METAL, STEEL, 8, FL)
    p.lathe(x, z, [(.13, .6), (.15, .85), (.12, 1.0)], OWN, low, 9, FL); p.lathe(x, z, [(.13, .95), (.12, 1.08), (.17, 1.33), (.15, 1.43), (.05, 1.48)], OWN, top, 9, FL)
    p.lathe(x, z, [(.045, 1.46), (.045, 1.54), (.08, 1.6), (.085, 1.68), (.05, 1.77), (0, 1.78)], OWN, skin, 8, FL)
    for s in (-1, 1): p.rod([(x + s * .17, FL + 1.4, z), (x + s * .22, FL + 1.12, z), (x + s * .19, FL + .86, z + .06)], .042, OWN, top if arms else skin, 6)


p = part('shop_grocery', 31)
shell(p, rgb(0xcfd6c2), rgb(0xa9a196))
shelf(p, -2.25, 2.25, BACK, 0, (.55, .95, 1.35, 1.75, 2.15), BOXES)
shelf(p, -2.5, -.6, -SW + .2, -1, (.6, 1.05, 1.5, 1.95), BOXES)
counter(p, .7, 1.95, -1.5, -1.0, rgb(0x3f6b52)); p.box(1.0, 1.35, .95, 1.0, -1.4, -1.1, METAL, ALU); p.box(1.05, 1.3, 1.0, 1.25, -1.36, -1.3, OWN, DARK)
p.box(1.62, 2.28, FL, 2.05, -.95, -.3, OWN, rgb(0xb8201c)); p.pane(1.68, 2.22, .4, 1.75, -.296)  # drinks fridge
# fruit and vegetables on sloping racks out in front
for x0, cols in ((-2.2, (0xd9361f, 0xe8a01e, 0x6a9a2c)), (-.95, (0xe07a1c, 0x3f7a2a, 0xc8b02a)), (.3, (0x7a1f3a, 0xd8c23a, 0x4f8a35))):
    for r in range(3):
        y, z = .55 + r * .24, 1.08 - r * .33
        p.box(x0, x0 + 1.15, y - .16, y, z - .33, z, OWN, WOOD, 'k'); c = rgb(cols[r])
        for i in range(7):
            for j in range(2): p.blob(x0 + .1 + i * .16 + p.R.uniform(-.01, .01), y + .04 + p.R.uniform(0, .04), z - .08 - j * .15, .078, tuple(v * p.R.uniform(.8, 1.12) for v in c), n=6)
    for x in (x0 + .03, x0 + 1.1): p.box(x, x + .04, 0, .45, .78, .82, OWN, WOOD)
for x in (-1.7, -1.1, .1, .6):  # bananas hanging from the beam
    p.rod([(x, 2.45, .5), (x, 2.1, .5)], .008, OWN, rgb(0x8a7a4a), 3)
    for k in range(14): a = k * 2.4; y = 2.08 - (k // 5) * .13; d = Vector((math.cos(a), 0, math.sin(a))); c = Vector((x, y, .5)); p.rod([c + d * .03, c + d * .1 + Vector((0, .01, 0)), c + d * .13 + Vector((0, .09, 0))], .019, OWN, rgb(0xd8b228 if x < 0 else 0x8fa832), 4)

p = part('shop_clothes', 32)
shell(p, rgb(0xe9e2d6), rgb(0x9a8a76)); glazing(p)
man(p, -1.75, -.45, rgb(0xb02a4a), rgb(0x7a1a3a)); man(p, -1.05, -.5, rgb(0x2a6a8a), rgb(0xd8cfb8)); man(p, 1.35, -.45, rgb(0xe0a52e), rgb(0x2a2f45)); man(p, 1.95, -.55, rgb(0xf0ece0), rgb(0x3c4a3a))
CLOTH = [0xc23b52, 0x2e6f8e, 0xe5b13a, 0x5a3f7a, 0xe9e3d4, 0x3f7d5a, 0xd9772b, 0x27324d, 0xd98aa4]
for y in (1.05, 2.0):
    p.rod([(-2.1, y + .32, BACK + .35), (2.1, y + .32, BACK + .35)], .015, METAL, ALU, 5)
    for i in range(34):
        x = -2.05 + i * .123; c = rgb(p.R.choice(CLOTH)); p.box(x, x + .05, y + .3 - p.R.uniform(.55, .78), y + .3, BACK + .12, BACK + .58, OWN, c, 'k')
shelf(p, -2.5, -.95, SW - .2, 1, (.5, .85, 1.2, 1.55, 1.9), CLOTH, .95, (.1, .2), .35, rgb(0xd9d2c4))
counter(p, .5, 1.5, -1.6, -1.15, rgb(0x6b4a32))

p = part('shop_pharmacy', 33)
shell(p, rgb(0xeef1ee), rgb(0xc9ccc6), (1, 1, 1)); glazing(p, rgb(0xd8dad8), 1.2)
PH = [0xf4f4f0, 0xe8eef2, 0x3f8fc0, 0x4aa56a, 0xf2f0e6, 0xd9534a, 0xf6f6f4, 0xe9b84a]
shelf(p, -2.25, 2.25, BACK, 0, tuple(.5 + i * .27 for i in range(8)), PH, .95, (.1, .2), .24, rgb(0xe9ebe8))
shelf(p, -2.5, -.4, -SW + .2, -1, tuple(.5 + i * .3 for i in range(7)), PH, .95, (.12, .22), .24, rgb(0xe9ebe8))
counter(p, -1.9, .5, -1.55, -1.1, rgb(0xe4e8e4), 1.0, True)
for i in range(9): p.box(-1.8 + i * .24, -1.64 + i * .24, .42, .42 + p.R.uniform(.15, .4), -1.45, -1.12, OWN, rgb(p.R.choice(PH)), 'kb')
for a in ((-.1, .1, -.28, .28), (-.28, .28, -.1, .1)): p.box(2.1 + a[0], 2.1 + a[1], 2.05 + a[2], 2.05 + a[3], .3, .36, LIGHT, rgb(0x20c060))

p = part('shop_cafe', 34)
shell(p, rgb(0xd9c08a), rgb(0x9c5a40), (1, .85, .6))
# short eats in a glass case by the pavement
p.box(-2.2, -.7, FL, .85, -.35, .15, OWN, rgb(0x8f3a24)); p.box(-2.2, -.7, 1.45, 1.5, -.35, .15, METAL, ALU)
for x in (-2.2, -.73): p.box(x, x + .03, .85, 1.45, .12, .15, METAL, ALU, 'tb'); p.box(x, x + .03, .85, 1.45, -.35, -.32, METAL, ALU, 'tb')
for y in (.86, 1.13):
    p.box(-2.17, -.73, y - .015, y, -.32, .1, METAL, rgb(0xc9cbcc))
    for i in range(9):
        for j in range(3): p.blob(-2.08 + i * .155, y + .035, .03 - j * .12, .05, tuple(v * p.R.uniform(.8, 1.2) for v in rgb((0xb06a24, 0xc98a3a, 0x9a4f1c)[(i // 3 + j) % 3])), n=6, sy=.7)
shelf(p, -2.25, .6, BACK, 0, (1.2, 1.6, 2.0), [0xd9361f, 0xe8b62e, 0x2f7a4a, 0xe9e4d6, 0x8a4a22], .9, (.18, .3))
counter(p, -2.25, .2, -2.0, -1.6, rgb(0xa8503a), 1.0)
for x, z in ((1.0, -.7), (1.0, -1.85)):  # tables and plastic chairs
    p.lathe(x, z, [(.05, 0), (.03, .02), (.03, .7)], METAL, STEEL, 6, FL); p.lathe(x, z, [(.36, .7), (.36, .74), (0, .741)], OWN, rgb(0xe9e3d2), 12, FL)
    for s in (-1, 1):
        c, X = rgb(0x2a6fb0 if z > -1 else 0xb8302a), x + s * .62
        p.box(X - .2, X + .2, FL + .4, FL + .44, z - .2, z + .2, OWN, c); a = X + s * .19; p.box(min(a, a + s * .03), max(a, a + s * .03), FL + .44, FL + .85, z - .19, z + .19, OWN, c)
        for i in (-.17, .17):
            for j in (-.17, .17): p.box(X + i - .02, X + i + .02, FL, FL + .4, z + j - .02, z + j + .02, OWN, c, 'tb')
    for s in (-.14, .16): p.lathe(x + s, z + s, [(.035, .742), (.045, .84)], OWN, rgb(0xe8e6e0), 7, FL)
for i, c in enumerate((0xf2d03a, 0xd8402a, 0x3a8a4a)): p.quad((1.0 + i * .42, 1.5, BACK + .01), (1.36 + i * .42, 1.5, BACK + .01), (1.36 + i * .42, 2.1, BACK + .01), (1.0 + i * .42, 2.1, BACK + .01), OWN, rgb(c))

p = part('shop_phones', 35)
shell(p, rgb(0xe6ecf2), rgb(0xb6bac0), (.92, .97, 1)); glazing(p, rgb(0x3a3d42), -.6)
for i in range(6):  # lit posters
    x = -2.1 + i * .72; p.quad((x, 1.35, BACK + .02), (x + .62, 1.35, BACK + .02), (x + .62, 2.45, BACK + .02), (x, 2.45, BACK + .02), LIGHT, tuple(v * .8 for v in rgb((0x1238a0, 0xe83a5a, 0x18a070, 0xf0a020, 0x5a2a9a, 0x20a0d0)[i])))
    p.quad((x + .18, 1.55, BACK + .03), (x + .44, 1.55, BACK + .03), (x + .44, 2.1, BACK + .03), (x + .18, 2.1, BACK + .03), OWN, rgb(0x101216))
shelf(p, -2.25, 2.25, BACK, 0, (.75, 1.05), [0x20242c, 0xe9e9ec, 0x3a6fb0, 0xb0b4b8], .9, (.12, .2))
counter(p, -.1, 2.1, -1.35, -.9, rgb(0xf0f2f4), 1.0, True); counter(p, -2.2, -1.75, -2.2, -.6, rgb(0xf0f2f4), 1.0, True)
for i in range(9): p.box(0 + i * .23, .1 + i * .23, .62, .82, -1.15, -1.13, OWN, DARK)

p = part('shop_hardware', 36)
shell(p, rgb(0xb9b3a4), rgb(0x8c857a))
shelf(p, -2.25, 2.25, BACK, 0, (.55, .95, 1.35, 1.75, 2.15), [0xd8d4c8, 0x2a9ad0, 0xe8781a, 0x7a7d80, 0x3f7a4a, 0xc8322c], .92, (.18, .32))
shelf(p, -2.5, -.3, SW - .2, 1, (.6, 1.1, 1.6), [0x7a7d80, 0xb5b0a4, 0xe8781a, 0x55585c])
counter(p, -1.9, -.6, -1.7, -1.2, rgb(0x5a5f66))
for x, c, n in ((-1.95, 0x2a6fb0, 6), (-1.5, 0xc8322c, 5), (-1.05, 0x2f7a4a, 7)):  # stacked buckets
    for k in range(n): p.lathe(x, .62, [(.13, 0), (.19, .26), (.2, .27), (.17, .27)], OWN, rgb(c), 10, .02 + k * .085)
for i in range(7): x = 1.3 + i * .12; p.rod([(x, .02, .55), (x + .05, 2.2, .2)], .026, OWN, rgb((0xb9b4a6, 0xe9e4d6, 0x3f76b0)[i % 3]), 6)
for x, c in ((.2, 0xe0b52a), (.75, 0x2a2c2e)):  # coils of hose
    for k in range(4): p.rod([(x + math.cos(t / 12 * math.tau) * .2, .06 + k * .055, .75 + math.sin(t / 12 * math.tau) * .2) for t in range(13)], .027, OWN, rgb(c), 4)
for i in range(5): x = -.5 + i * .35; p.rod([(x, 2.45, .35), (x, 1.5, .35)], .012, OWN, WOOD, 4); p.box(x - .14, x + .14, 1.4, 1.52, .3, .4, OWN, rgb((0xc8322c, 0x2f7a4a, 0x2a6fb0)[i % 3]))

p = part('shop_shutter', 37)  # shut
shell(p, WHITE, WHITE, room=False)
n = 26
for i in range(n):
    y0, y1 = FL + (2.3 - FL) * i / n, FL + (2.3 - FL) * (i + 1) / n; m = (y0 + y1) / 2
    p.quad((-2.3, y0, .1), (2.3, y0, .1), (2.3, m, .135), (-2.3, m, .135), TRIM); p.quad((-2.3, m, .135), (2.3, m, .135), (2.3, y1, .1), (-2.3, y1, .1), TRIM, (.8, .8, .8))
p.box(-2.3, 2.3, 2.2, 2.5, 0, .3, METAL, rgb(0x8a8c8e), 'k')
for x in (-2.26, 0, 2.2): p.box(x, x + .07, FL, 2.3, .1, .17, METAL, STEEL, 'k')
for x in (-1.1, 1.1): p.box(x - .1, x + .1, .3, .36, .13, .2, METAL, STEEL)
for x, y, w, h, c in ((-2.0, 1.2, .45, .62, 0xe9d9a0), (-1.6, 1.0, .4, .55, 0xd86a4a), (1.5, 1.15, .5, .7, 0xcfe0ea)): p.quad((x, y, .14), (x + w, y, .14), (x + w, y + h, .14), (x, y + h, .14), OWN, rgb(c))

# ------------------------------------------------------------- how closed in each point is, and out
R = random.Random(2)
dirs = [Vector((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1))).normalized() for _ in range(48)]
blob, views, accs, meshes, nodes = bytearray(), [], [], [], []


def put(a, kind, target, norm=False, stride=0):
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, 'target': target})
    if stride: views[-1]['byteStride'] = stride
    ct = {'float32': 5126, 'uint8': 5121, 'int8': 5120, 'uint16': 5123}[a.dtype.name]
    A = {'bufferView': len(views) - 1, 'componentType': ct, 'count': len(a), 'type': kind}
    if norm: A['normalized'] = True
    if kind == 'VEC3' and ct == 5126: A['min'], A['max'] = a.min(0).tolist(), a.max(0).tolist()
    blob.extend(a.tobytes()); accs.append(A)
    return len(accs) - 1


for p in parts:
    P, F = [], []
    for v, _, _ in p.q:
        f = [len(P) + i for i in range(4)]; P += v; F.append(f)
    b = len(P)
    # the wall behind, so things standing against it darken; bays also have neighbours above and beside
    solid = not p.name.startswith('shop') and p.name not in ('dish', 'rebar', 'solar', 'tower', 'billboard')
    if solid: P += [Vector(q) for q in ((-9, -9, -.001), (9, -9, -.001), (9, 9, -.001), (-9, 9, -.001))]
    else: P += [Vector(q) for q in ((-9, 0, 9), (9, 0, 9), (9, 0, -9), (-9, 0, -9))]
    F.append([b, b + 1, b + 2, b + 3])
    tree = BVHTree.FromPolygons(P, F, all_triangles=False)
    reach = .9 if solid else 1.4
    keys, vs, idx = {}, [], []
    for v, slot, col in p.q:
        n = (v[1] - v[0]).cross(v[2] - v[0])
        if n.length < 1e-9: n = (v[2] - v[0]).cross(v[3] - v[0])
        if n.length < 1e-9: continue
        n.normalize(); mid = sum(v, Vector()) / 4; ids = []
        for q in v:
            k = tuple(round(x, 4) for x in q) + tuple(round(x, 2) for x in n) + (slot, *(round(c, 3) for c in col))
            if k not in keys:
                o = q + (mid - q) * .04 + n * .01; hit = tot = 0.0
                for d in dirs:
                    w = d.dot(n)
                    if w <= .05: continue
                    tot += w; h = tree.ray_cast(o, d, reach)
                    if h[0] is not None: hit += w * (1 - .55 * h[3] / reach)
                a = max(.12, 1 - hit / max(tot, 1e-6)); a = 1 if slot in (LIGHT,) else a if slot not in (GLASS, CURTAIN) else .5 + .5 * a
                if slot in (WALL, TRIM) and n.z > .9: a = .88 + .12 * a  # broad faces stay clean: a dark corner would smear across them
                if p.name == 'shop_shutter': a = .65 + .35 * a
                keys[k] = len(vs); vs.append((q, n, [min(1, c * a) for c in col], slot))
            ids.append(keys[k])
        for t in ((0, 1, 2), (0, 2, 3)):
            i = [ids[x] for x in t]
            if len(set(i)) == 3: idx += i
    pos = np.array([v[0] for v in vs], np.float32); nor = np.array([[*(np.array(v[1]) * 127).round(), 0] for v in vs], np.int8)
    c = np.array([[*(np.sqrt(v[2]) * 255), 255] for v in vs]).round().astype(np.uint8)  # square roots, so darks keep their steps
    uv = np.array([(v[3], 0, 0, 0) for v in vs], np.uint8); ix = np.array(idx, np.uint16).reshape(-1, 1)
    meshes.append({'name': p.name, 'primitives': [{'attributes': {'POSITION': put(pos, 'VEC3', 34962), 'NORMAL': put(nor, 'VEC3', 34962, True, 4), 'COLOR_0': put(c, 'VEC4', 34962, True), 'TEXCOORD_0': put(uv, 'VEC2', 34962, stride=4)}, 'indices': put(ix, 'SCALAR', 34963)}]})
    nodes.append({'name': p.name, 'mesh': len(meshes) - 1})
    print('TRIS', p.name, len(idx) // 3, 'points', len(vs))
while len(blob) % 4: blob.append(0)
js = json.dumps({'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
open(OUT, 'wb').write(struct.pack('<III', 0x46546c67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4e4f534a) + js + struct.pack('<II', len(blob), 0x4e4942) + blob)
