"""Parts for Colombo's street fronts: window bays, balconies, shops with real rooms, roof clutter.

  blender -b -P facades.py -- <out facades.glb> <out oldtown.glb>

The parts from shop_sarees on are only used in Pettah and Fort and go in the second file, which loads after the game has started.

Every part stands on a wall: x along it, y up, z out towards the street, origin at the middle of its foot.
Bays are 3 m wide and 3.4 m high, shops 5 m by 3.4 m; the game stretches them to fit (src/world/facadeKit.ts).
Colour is linear RGB times how closed-in the point is. TEXCOORD_0.x says what the colour is of:
  0 its own, 1 the wall's paint, 2 the trim's paint, 3 window glass, 4 bare metal, 5 a light, 6 a curtain behind glass,
  7 wood, 8 cardboard, 9 jute, 10 plastic, 11 cloth, 12 a printed packet, 13 fur
TEXCOORD_0.y is a number of its own for a packet (0 to 63) times four, plus which corner of the face this is.
"""
import sys, math, json, struct, random
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT, OUT2 = sys.argv[sys.argv.index('--') + 1:][:2]
OWN, WALL, TRIM, GLASS, METAL, LIGHT, CURTAIN, TIMBER, CARD, JUTE, PLASTIC, FABRIC, PACK, FUR = range(14)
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
        self.round, self.groups = 0, 0  # faces of one round thing share a number, and are shaded as one surface

    def begin(self):
        self.groups += 1; self.round = self.groups

    def end(self): self.round = 0

    def turned(self, x, z, a, make):
        """what make() adds, turned by a about the upright through x, z"""
        i = len(self.q); make(); s, c = math.sin(a), math.cos(a)
        for v, *_ in self.q[i:]:
            for k, q in enumerate(v): v[k] = Vector((x + (q.x - x) * c + (q.z - z) * s, q.y, z + (q.z - z) * c - (q.x - x) * s))

    def quad(self, a, b, c, d, slot=OWN, col=WHITE, n=0):
        """corners counter-clockwise seen from outside"""
        if slot == OWN and col == WOOD: slot = TIMBER
        self.q.append(([Vector(a), Vector(b), Vector(c), Vector(d)], slot, col, self.round, n))

    def box(self, x0, x1, y0, y1, z0, z1, slot=OWN, col=WHITE, skip='', n=0):
        """skip: faces left out, of l r b t k(back) f(front)"""
        p = lambda x, y, z: (x, y, z)
        F = dict(f=[p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)], k=[p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0)],
                 l=[p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0)], r=[p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1)],
                 t=[p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0)], b=[p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)])
        for k, v in F.items():
            if k not in skip: self.quad(*v, slot, col, n)

    def rod(self, pts, r, slot=METAL, col=STEEL, n=5, caps=False):
        pts = [Vector(p) for p in pts]
        R = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
            u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0))).normalized(); v = d.cross(u)
            R.append([p + (u * math.cos(k / n * math.tau) + v * math.sin(k / n * math.tau)) * r for k in range(n)])
        self.begin()
        for a, b in zip(R, R[1:]):
            for k in range(n):
                self.quad(a[k], a[(k + 1) % n], b[(k + 1) % n], b[k], slot, col)
        self.end()
        if caps:
            for s, c in ((1, R[-1]), (-1, R[0])):
                m = sum(c, Vector()) / n
                for k in range(n):
                    a, b = c[k], c[(k + 1) % n]
                    self.quad(*((a, b, m, m) if s > 0 else (b, a, m, m)), slot, col)

    def lathe(self, x, z, prof, slot=OWN, col=WHITE, n=8, y=0):
        """(radius, height) pairs going up"""
        self.begin()
        for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
            for k in range(n):
                a, b = k / n * math.tau, (k + 1) / n * math.tau
                q = lambda r, t, h: (x + math.sin(t) * r, y + h, z + math.cos(t) * r)
                self.quad(q(r0, a, y0), q(r0, b, y0), q(r1, b, y1), q(r1, a, y1), slot, col)
        self.end()

    def blob(self, x, y, z, r, col, slot=OWN, n=6, sy=1.0):
        self.lathe(x, z, [(r * math.sin(t), -r * sy * math.cos(t)) for t in ((0.01, 0.9, 1.9, 3.13) if n < 7 else (.6, 1.2, 1.8, 2.45, 3.13))], slot, col, n, y)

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
    x = -1.2 + i * .3; p.lathe(x, .2, [(.06, .18), (.03, .32), (.075, .5), (.03, .8), (.06, .95)], TRIM, WHITE, 5)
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


BOXES = [0xb03c34, 0xd0a840, 0x3c6e4c, 0x38608e, 0xe0dac8, 0xc0743a, 0x7a3c62, 0x508e98, 0xdccb9c, 0x67442e]


def shelf(p, x0, x1, z, side, levels, cols, fill=.9, h=(.14, .28), dep=.3, board=rgb(0xb9b2a4), what=PACK, jars=0.0):
    """goods on shelves along the back (side 0) or a side wall (side -1 or 1, x0..x1 is then along z)"""
    def bx(a, b, y0, y1, d0, d1, slot, col, skip='', n=0):
        if side == 0: p.box(a, b, y0, y1, z + d0, z + d1, slot, col, 'kb' + skip, n)
        elif side < 0: p.box(z + d0, z + d1, y0, y1, a, b, slot, col, 'lbk' + skip, n)
        else: p.box(z - d1, z - d0, y0, y1, a, b, slot, col, 'rbk' + skip, n)
    for y in levels:
        bx(x0, x1, y - .03, y, 0, dep, OWN, board)
        t = x0 + .03
        while t < x1 - .1:
            w = p.R.uniform(.1, .26); c = rgb(p.R.choice(cols)); n = max(1, int(p.R.random() * 3)); kind = p.R.randint(1, 63); tall = p.R.uniform(*h); jar = p.R.random() < jars
            for _ in range(n):
                if t + w > x1 - .02: break
                if p.R.random() < fill and jar:  # a jar or a tin with a lid
                    a, r = t + w * .5, min(w * .46, .075); X, Z_ = (a, z + dep - .04 - r) if side == 0 else (z - side * (dep - .04 - r), a)
                    p.lathe(X, Z_, [(r, 0), (r, tall * .7), (r * .8, tall * .78)], PACK, c, 7, y); p.lathe(X, Z_, [(r * .84, tall * .78), (r * .84, tall * .9), (0, tall * .91)], PLASTIC, rgb(0xe9e4d6), 7, y)
                elif p.R.random() < fill:  # the same thing side by side, none standing quite straight
                    d = dep - .03 - p.R.uniform(0, .05); k = p.R.uniform(.92, 1.04)
                    bx(t, t + w * .95, y, y + (tall if what == PACK else p.R.uniform(*h)), .04, d, what, tuple(v * k for v in c), '', kind)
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
    p.lathe(x, z, [(.13, .6), (.15, .85), (.12, 1.0)], FABRIC, low, 12, FL); p.lathe(x, z, [(.13, .95), (.12, 1.08), (.17, 1.33), (.15, 1.43), (.05, 1.48)], FABRIC, top, 12, FL)
    p.lathe(x, z, [(.045, 1.46), (.045, 1.54), (.08, 1.6), (.085, 1.68), (.05, 1.77), (0, 1.78)], PLASTIC, skin, 10, FL)
    for s in (-1, 1): p.rod([(x + s * .17, FL + 1.4, z), (x + s * .22, FL + 1.12, z), (x + s * .19, FL + .86, z + .06)], .042, FABRIC if arms else PLASTIC, top if arms else skin, 7)


def ell(p, x, y, z, r, col, slot=OWN, n=10, m=7, e=1.0, cols=None):
    """a round thing of three radii; e under 1 squares it off like a stuffed bag; cols: stripes from pole to pole"""
    s = lambda v: math.copysign(abs(v) ** e, v)
    P = lambda a, t: (x + s(math.sin(a)) * s(math.sin(t)) * r[0], y - s(math.cos(t)) * r[1], z + s(math.cos(a)) * s(math.sin(t)) * r[2])
    p.begin()
    for i in range(m):
        t0, t1 = max(.02, i / m * math.pi), min(math.pi - .02, (i + 1) / m * math.pi)
        for k in range(n):
            a, b = k / n * math.tau, (k + 1) / n * math.tau
            p.quad(P(a, t0), P(b, t0), P(b, t1), P(a, t1), slot, cols[k * len(cols) // n] if cols else col)
    p.end()


def limb(p, a, b, r0, r1, col, slot=OWN, n=8):
    """a stuffed arm or leg, round at both ends"""
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .8 else Vector((0, 1, 0))).normalized(); v = d.cross(u)
    R = [(a - d * r0 * math.cos(t), r0 * math.sin(t)) for t in (.02, .6, 1.1)] + [(a, r0), (b, r1)] + [(b + d * r1 * math.sin(t), r1 * math.cos(t)) for t in (.5, 1.0, 1.55)]
    p.begin()
    for (c0, q0), (c1, q1) in zip(R, R[1:]):
        for k in range(n):
            s, t = k / n * math.tau, (k + 1) / n * math.tau; W = lambda c, q, g: c + (u * math.cos(g) + v * math.sin(g)) * q
            p.quad(W(c0, q0, s), W(c0, q0, t), W(c1, q1, t), W(c1, q1, s), slot, col)
    p.end()


def chairs(p, x, z, col, n):
    """moulded garden chairs, one set into the other: a dished seat, a slatted back, arms and splayed legs"""
    def sheet(P, nu, nv, off, holes=()):
        """both faces of a thin curved sheet"""
        o = Vector(off); g = [[Vector(P(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
        for side in (0, 1):
            p.begin()
            for i in range(nu):
                for j in range(nv):
                    if (i, j) in holes: continue
                    v = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]]
                    p.quad(*(v if not side else [q + o for q in v][::-1]), PLASTIC, c)
            p.end()
    for k in range(n):
        c = tuple(v * p.R.uniform(.9, 1.06) for v in rgb(col)); Y, D = .42 + k * .072, k * .006; top = k == n - 1
        if top or k == 0:
            sheet(lambda u, v: (x + (u - .5) * .43, Y - .022 * math.sin(u * math.pi) * math.sin(min(1, v * 1.15) * math.pi) - .05 * max(0, v - .84) / .16 * (v > .84), z - D + .21 - .43 * (1 - v)), 6, 7, (0, -.012, 0))
        for s in (-1, 1):  # the edge of the seat turned down, all round
            a = x + s * .215; v = [(a, Y, z - D - .22), (a, Y, z - D + .19), (a + s * .012, Y - .055, z - D + .2), (a + s * .012, Y - .055, z - D - .23)]; p.quad(*(v if s < 0 else v[::-1]), PLASTIC, c)
        p.quad((x - .215, Y - .1, z - D + .225), (x + .215, Y - .1, z - D + .225), (x + .215, Y - .045, z - D + .21), (x - .215, Y - .045, z - D + .21), PLASTIC, c)
        def back(u, v):
            q = (u - .5) * 2; return x + q * (.215 - .02 * v), Y + .01 + v * .44 - .075 * abs(q) ** 3 * v, z - D - .215 - .1 * v + .045 * q * q
        sheet(back, 9, 6, (0, 0, -.013), {(i, j) for i in (1, 3, 5, 7) for j in (1, 2, 3, 4)})
        for s in (-1, 1):
            p.rod([(x + s * .2, Y + .27, z - D - .24), (x + s * .255, Y + .235, z - D - .12), (x + s * .262, Y + .225, z - D + .08), (x + s * .25, Y + .16, z - D + .17), (x + s * .225, Y - .05, z - D + .2)], .017, PLASTIC, c, 6)
    for s in (-1, 1):
        for t, o in ((.18, .235), (-.19, -.27)): p.rod([(x + s * .2, .4, z + t), (x + s * .245, .0, z + o)], .021, PLASTIC, rgb(col), 6)


def pails(p, x, z, col, n, r=.17):
    """plastic buckets one in the other, a wire handle hanging from the top one"""
    for k in range(n):
        c = tuple(v * p.R.uniform(.9, 1.07) for v in rgb(col)); y = .02 + k * .075; o = p.R.uniform(-.006, .006)
        p.lathe(x + o, z - o, [(r * .72, 0), (r * .97, .23), (r * 1.08, .235), (r * 1.09, .265), (r * .98, .27)] + ([(r * .74, .06), (0, .05)] if k == n - 1 else []), PLASTIC, c, 14, y)
    y = .02 + (n - 1) * .075 + .25; p.rod([(x + math.cos(t) * r * 1.1, y - math.sin(t) * r * .75, z + r * .35 + math.sin(t) * r * .8) for t in np.linspace(0, math.pi, 8)], .004, METAL, ALU, 4)


def ball(p, x, y, z, r, a, b, slot=PLASTIC): ell(p, x, y, z, (r, r, r), None, slot, 12, 6, 1.0, [rgb(a), rgb(b), rgb(a), rgb(0xf0ece0), rgb(a), rgb(b)])


def bag(p, x, y, z, col):
    """a school bag: stuffed body, front pocket, zips, straps and a loop it hangs by"""
    c, d = rgb(col), tuple(v * .55 for v in rgb(col))
    ell(p, x, y, z, (.15, .2, .085), c, FABRIC, 12, 6, .55); ell(p, x, y - .07, z + .075, (.115, .095, .045), d, FABRIC, 10, 4, .55)
    p.rod([(x + math.cos(t) * .125, y + .035 + math.sin(t) * .13, z + .078 - .012 * math.sin(t)) for t in np.linspace(.05, math.pi - .05, 9)], .006, OWN, DARK, 4)
    p.rod([(x - .1, y + .0, z + .124), (x + .1, y + .0, z + .124)], .005, OWN, DARK, 4); p.rod([(x + .06, y, z + .128), (x + .065, y - .035, z + .13)], .006, METAL, ALU, 4)
    p.rod([(x - .035, y + .19, z), (x - .02, y + .235, z), (x + .02, y + .235, z), (x + .035, y + .19, z)], .008, FABRIC, d, 4)
    for s in (-1, 1): p.rod([(x + s * .14, y + .12, z - .02), (x + s * .17, y - .05, z - .01), (x + s * .15, y - .2, z), (x + s * .16, y - .3, z + .01)], .011, FABRIC, d, 4)


def bear(p, x, z, col=0xb07d4c, s=1.0):
    """a plush bear, sitting"""
    c, l, d = rgb(col), rgb(0xe2c9a0), rgb(0x1a1512); V = lambda a, b, e: (x + a * s, b * s, z + e * s)
    ell(p, *V(0, .3, 0), (.2 * s, .27 * s, .18 * s), c, FUR, 14, 9); ell(p, *V(0, .29, .07), (.135 * s, .19 * s, .125 * s), l, FUR, 12, 8)
    ell(p, *V(0, .69, .02), (.185 * s, .17 * s, .165 * s), c, FUR, 14, 9); ell(p, *V(0, .645, .16), (.085 * s, .065 * s, .07 * s), l, FUR, 10, 7)
    ell(p, *V(0, .675, .228), (.026 * s, .018 * s, .014 * s), d, PLASTIC, 8, 5); p.rod([V(0, .66, .232), V(0, .63, .232), V(-.03, .615, .222)], .004, OWN, d, 4); p.rod([V(0, .63, .232), V(.03, .615, .222)], .004, OWN, d, 4)
    for q in (-1, 1):
        ell(p, *V(q * .075, .725, .165), (.017 * s,) * 3, d, PLASTIC, 7, 5); ell(p, *V(q * .145, .83, .0), (.062 * s, .062 * s, .03 * s), c, FUR, 10, 7); ell(p, *V(q * .145, .828, .02), (.04 * s, .04 * s, .018 * s), l, FUR, 9, 6)
        limb(p, V(q * .18, .46, .03), V(q * .25, .22, .15), .068 * s, .075 * s, c, FUR, 8); limb(p, V(q * .11, .1, .1), V(q * .17, .1, .33), .09 * s, .095 * s, c, FUR); ell(p, *V(q * .178, .1, .415), (.062 * s, .066 * s, .018 * s), l, FUR, 10, 6)
        ell(p, *V(q * .055, .525, .155), (.055 * s, .034 * s, .02 * s), rgb(0xa8202c), FABRIC, 8, 5)  # its bow
    ell(p, *V(0, .525, .165), (.02 * s, .022 * s, .02 * s), rgb(0x8a1822), FABRIC, 7, 5)


def toycar(p, x, y, z, col, s=1.0):
    c = rgb(col); ell(p, x, y + .022 * s, z, (.03 * s, .014 * s, .062 * s), c, PLASTIC, 8, 5, .55); ell(p, x, y + .038 * s, z - .008 * s, (.024 * s, .014 * s, .034 * s), DARK, PLASTIC, 8, 5, .6)
    for a in (-1, 1):
        for b in (-1, 1): ell(p, x + a * .027 * s, y + .012 * s, z + b * .038 * s, (.006 * s, .012 * s, .012 * s), DARK, OWN, 6, 5)


def crate(p, x, y, z, w, h, d, col):
    """a plastic crate: corner posts and slats with air between them"""
    c = rgb(col); a, b, e, f = x - w / 2, x + w / 2, z - d / 2, z + d / 2; t = .016
    p.box(a, b, y + .01, y + .025, e, f, PLASTIC, c)
    for X in (a, b - .035):
        for Z_ in (e, f - .035): p.box(X, X + .035, y, y + h, Z_, Z_ + .035, PLASTIC, c)
    n = max(2, int(h / .085))
    for i in range(n):
        y0 = y + .01 + (h - .05) * i / (n - 1) * .98; q = .05 if i == n - 1 else .04
        for Z_ in (e, f - t): p.box(a + .03, b - .03, y0, y0 + q, Z_, Z_ + t, PLASTIC, c)
        for X in (a, b - t): p.box(X, X + t, y0, y0 + q, e + .03, f - .03, PLASTIC, c)


p = part('shop_grocery', 31)
shell(p, rgb(0xcfd6c2), rgb(0xa9a196))
shelf(p, -2.25, 2.25, BACK, 0, (.55, .95, 1.35, 1.75, 2.15), BOXES, jars=.16)
shelf(p, -2.5, -.6, -SW + .2, -1, (.6, 1.05, 1.5, 1.95), BOXES, jars=.16)
counter(p, .7, 1.95, -1.5, -1.0, rgb(0x3f6b52)); p.box(1.0, 1.35, .95, 1.0, -1.4, -1.1, METAL, ALU); p.box(1.05, 1.3, 1.0, 1.25, -1.36, -1.3, OWN, DARK)
p.box(1.62, 2.28, FL, 2.05, -.95, -.3, OWN, rgb(0xb8201c)); p.pane(1.68, 2.22, .4, 1.75, -.296)  # drinks fridge
# fruit and vegetables on sloping racks out in front
for x0, cols in ((-2.2, (0xb53a24, 0xd09a34, 0x6a8a38)), (-.95, (0xcc7a2c, 0x46703a, 0xb8a43c)), (.3, (0x6c2638, 0xc8b444, 0x557c3c))):
    for r in range(3):
        y, z = .55 + r * .24, 1.08 - r * .33
        p.box(x0, x0 + 1.15, y - .16, y, z - .33, z, OWN, WOOD, 'k'); c = rgb(cols[r])
        for i in range(7):
            for j in range(2): p.blob(x0 + .1 + i * .16 + p.R.uniform(-.01, .01), y + .04 + p.R.uniform(0, .04), z - .08 - j * .15, .078, tuple(v * p.R.uniform(.72, 1.08) for v in c), n=8, sy=p.R.uniform(.86, 1.05))
    for x in (x0 + .03, x0 + 1.1): p.box(x, x + .04, 0, .45, .78, .82, OWN, WOOD)
for x in (-1.7, -1.1, .1, .6):  # bananas hanging from the beam
    p.rod([(x, 2.45, .5), (x, 2.1, .5)], .008, OWN, rgb(0x8a7a4a), 3)
    for k in range(18):
        a = k * math.tau / 6 + (k // 6) * .5 + p.R.uniform(-.12, .12); y = 2.13 - (k // 6) * .1; d = Vector((math.cos(a), 0, math.sin(a))); c = Vector((x, y, .5)); g = p.R.uniform(.78, 1.05); U = Vector((0, 1, 0))
        p.rod([c + d * .015 - U * .0, c + d * .06 - U * .03, c + d * .105 - U * .02, c + d * .125 + U * .035, c + d * .122 + U * .055], .0195, OWN, tuple(v * g for v in rgb(0xc9a636 if x < 0 else 0x8a9c40)), 5)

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
for x, c, n in ((-1.95, 0x3a6a9c, 6), (-1.5, 0xa83c34, 4), (-1.05, 0x3c6e4c, 7)):  # stacked buckets
    pails(p, x, .6, c, n, .18)
for i in range(7): x = 1.3 + i * .12; p.rod([(x, .02, .55), (x + .05, 2.2, .2)], .026, PLASTIC, rgb((0xb9b4a6, 0xe0dac8, 0x4a74a0)[i % 3]), 9)
for x, c in ((.2, 0xe0b52a), (.75, 0x2a2c2e)):  # coils of hose
    for k in range(4): p.rod([(x + math.cos(t / 12 * math.tau) * .2, .06 + k * .055, .75 + math.sin(t / 12 * math.tau) * .2) for t in range(13)], .027, PLASTIC, rgb(c), 6)
for i in range(5): x = -.5 + i * .35; p.rod([(x, 2.45, .35), (x, 1.5, .35)], .012, TIMBER, rgb(0xa8845a), 6); ell(p, x, 1.5, .35, (.13, .03, .035), rgb((0xa83c34, 0x3c6e4c, 0x3a6a9c)[i % 3]), PLASTIC, 10, 5, .6)
for i in range(5):  # their bristles
    x = -.5 + i * .35
    for k in range(9): a = (k - 4) / 4; p.box(x + a * .112 - .012 + a * .012, x + a * .112 + .012 + a * .012, 1.36 + p.R.uniform(0, .015), 1.48, .322, .378, JUTE, tuple(v * p.R.uniform(.8, 1.1) for v in rgb((0xb04a40, 0x4a7e5a, 0x4a78a8)[i % 3])), 't')

p = part('shop_shutter', 37)  # shut
shell(p, WHITE, WHITE, room=False)
n = 26
for i in range(n):
    y0, y1 = FL + (2.3 - FL) * i / n, FL + (2.3 - FL) * (i + 1) / n; m = (y0 + y1) / 2
    p.quad((-2.3, y0, .1), (2.3, y0, .1), (2.3, m, .135), (-2.3, m, .135), TRIM); p.quad((-2.3, m, .135), (2.3, m, .135), (2.3, y1, .1), (-2.3, y1, .1), TRIM, (.8, .8, .8))
p.box(-2.3, 2.3, 2.2, 2.5, 0, .3, METAL, rgb(0x8a8c8e), 'k')
for x in (-2.26, 0, 2.2): p.box(x, x + .07, FL, 2.3, .1, .17, METAL, STEEL, 'k')
for x in (-1.1, 1.1): p.box(x - .1, x + .1, .3, .36, .13, .2, METAL, STEEL)
for x, y, w, h, c in ((-2.0, 1.2, .45, .62, 0xe9d9a0), (-1.6, 1.0, .4, .55, 0xd86a4a), (1.5, 1.15, .5, .7, 0xcfe0ea)): p.quad((x, y, .14), (x + w, y, .14), (x + w, y + h, .14), (x, y + h, .14), PACK, rgb(c), int(x * 7) % 50 + 5)

# ------------------------------------------------------------- Pettah: its shops stand open to the street and spill over
def rope(p, x, y0, y1, z): p.rod([(x, y1, z), (x, y0, z)], .006, OWN, rgb(0x8a7a5a), 3)


def bolt(p, x, z, h, r, col, lean=0.0):
    """a roll of cloth on end, its card core showing"""
    a, b = (x, .06, z), (x + lean, .06 + h, z - .12); p.rod([a, b], r, FABRIC, col, 10, True)
    p.rod([(x + lean, .055 + h, z - .12), (x + lean * 1.04, .1 + h, z - .127)], r * .35, CARD, rgb(0xc9b48a), 7, True)
    f = Vector((math.cos(h * 40), 0, .6)).normalized() * r * 1.02; p.rod([Vector(a) + f, Vector(b) + f], .008, FABRIC, tuple(v * .7 for v in col), 4)  # its loose edge


def sari(p, x, z, w, h, col, edge, top=2.44):
    """hung from the beam in soft folds, with a woven border at the foot and down one side"""
    n = 20; c, e = rgb(col), rgb(edge); ph = p.R.random() * 6; L = p.R.uniform(-.03, .03)
    def P(u, y):
        f = (top - y) / h; q = (u - .5) * w * (.86 + .14 * f)
        return x + q + L * f, y + .012 * math.sin(u * 9 + ph) * f, z + (.012 + .03 * f) * math.sin(u * math.tau * 4.5 + ph + .5 * math.sin(f * 2)) + .012 * math.sin(u * 7 + ph)
    ys = [top - h, top - h + .035, top - h + .05, top - h + .15, top - h * .66, top - h * .33, top]
    for back in (0, 1):
        p.begin()
        for i in range(n):
            a, b = i / n, (i + 1) / n
            for j in range(6):
                v = [Vector(P(a, ys[j])), Vector(P(b, ys[j])), Vector(P(b, ys[j + 1])), Vector(P(a, ys[j + 1]))]; q = e if j in (0, 2) or i < 1 else c
                if back: v = [k - Vector((0, 0, .006)) for k in v][::-1]; q = tuple(k * .8 for k in q)
                p.quad(*v, FABRIC, q)
        p.end()
    p.rod([(x - w * .5, top, z), (x + w * .5, top, z)], .012, OWN, WOOD, 5)


def sack(p, x, z, r, h, fill, jute=0xb79a68):
    """an open sack, slumped, its mouth rolled down round a heap of what is in it"""
    n = 14; f = [1 + p.R.uniform(-.05, .05) for _ in range(n)]; ph = p.R.random() * 6
    prof = [(r * .8, 0), (r * 1.02, h * .1), (r * 1.1, h * .35), (r * 1.03, h * .62), (r * .98, h * .8), (r * 1.1, h * .87), (r * 1.13, h * .95), (r * 1.05, h * 1.01), (r * .9, h * .98)]
    def ring(pr, c, slot, wob):
        p.begin()
        for (r0, y0), (r1, y1) in zip(pr, pr[1:]):
            for k in range(n):
                a, b = k / n * math.tau, (k + 1) / n * math.tau; g = lambda t, i, y: 1 + wob * (f[i % n] - 1 + .03 * math.sin(3 * t + y * 9 + ph))
                q = lambda t, i, rr, y: (x + math.sin(t) * rr * g(t, i, y), .02 + y, z + math.cos(t) * rr * g(t, i, y))
                p.quad(q(a, k, r0, y0), q(b, k + 1, r0, y0), q(b, k + 1, r1, y1), q(a, k, r1, y1), slot, c)
        p.end()
    ring(prof, rgb(jute), JUTE, 1); ring([(r * .93, h * .96), (r * .7, h + r * .14), (r * .38, h + r * .3), (0, h + r * .36)], rgb(fill), OWN, .6)


def lying(p, x, y, z, l, r, col, flat=.62, n=12, m=9):
    """a full sack on its side, sagging, its ends sewn up into ears"""
    c = rgb(col); ph = p.R.random() * 6
    def P(i, k):
        t = i / m * 2 - 1; a = k / n * math.tau; e = (1 - abs(t) ** 5) ** .5 if abs(t) < 1 else 0; w = 1 + .035 * math.sin(a * 2 + t * 5 + ph) + .02 * math.sin(t * 13 + ph)
        sy = math.sin(a) * r * flat * max(.1, e) * w
        return (x + t * l / 2, y + r * flat + max(sy, -r * flat * .92), z + math.cos(a) * r * (.72 + .28 * e) * w)
    p.begin()
    for i in range(m):
        for k in range(n): p.quad(P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1), JUTE, c)
    p.end()


def carton(p, x, y, z, w, h, d, col=0xb98d5a, mark=None, turn=None):
    """a cardboard box, taped and stamped, not quite square to its neighbours"""
    c = tuple(v * p.R.uniform(.82, 1.05) for v in rgb(col)); n = p.R.randint(1, 31) + (32 if mark else 0); a = p.R.uniform(-.09, .09) if turn is None else turn
    def make():
        b = .006; x0, x1, z0, z1 = x - w / 2, x + w / 2, z - d / 2, z + d / 2
        p.box(x0, x1, y, y + h, z0, z1, CARD, c, 'b', n)
        if mark:  # a printed label
            k = p.R.uniform(.28, .42) * w; l = min(k * .7, h * .42); u, v = x0 + w * .1, y + h * .52
            p.quad((u, v, z1 + .003), (u + k, v, z1 + .003), (u + k, v + l, z1 + .003), (u, v + l, z1 + .003), PACK, rgb(mark), p.R.randint(1, 63))
    p.turned(x, z, a, make)


SARI = [(0xa3244a, 0xd0a656), (0x286678, 0xcfae62), (0x5c2a74, 0xd2b058), (0xc76c34, 0x7c2238), (0x2c6a48, 0xcfb066), (0xb84672, 0xdcc488), (0x30457c, 0xc2c6ce), (0xd0aa48, 0x9a2638), (0xd8ccb4, 0xa67e38)]
RICH = [0xa3244a, 0x286678, 0x5c2a74, 0xc76c34, 0x2c6a48, 0xb84672, 0x30457c, 0xd0aa48, 0x8a2230, 0x3a8c8c, 0xe2dac8]

p = part('shop_sarees', 41)
shell(p, rgb(0xe8dcc6), rgb(0xa8947a), (1, .95, .84))
shelf(p, -2.25, 2.25, BACK, 0, (.45, .72, .99, 1.26, 1.53, 1.8, 2.07, 2.34), RICH, .98, (.12, .2), .42, rgb(0xd8cdb8), FABRIC)
for s in (-1, 1): shelf(p, -2.1, -.5, s * (SW - .2), s, (.45, .75, 1.05, 1.35, 1.65, 1.95), RICH, .97, (.13, .22), .36, rgb(0xd8cdb8), FABRIC)
p.box(-1.3, 1.3, FL, .82, -1.7, -1.05, OWN, rgb(0x7a5233)); p.box(-1.36, 1.36, .82, .86, -1.75, -1.0, OWN, rgb(0xe8e0d0))  # the long table they unroll cloth on
for i, c in enumerate((0xd83a7a, 0x1f6f8a, 0xf0c23a)): p.box(-1.1 + i * .75, -.5 + i * .75, .86, .93, -1.6, -1.1, FABRIC, rgb(c), 'b', 9 + i)
p.quad((.55, .86, -.98), (1.15, .86, -.98), (1.15, .3, -.95), (.55, .3, -.95), OWN, rgb(0xf0c23a)); p.quad((1.15, .3, -.95), (.55, .3, -.95), (.55, .86, -.98), (1.15, .86, -.98), OWN, rgb(0xf0c23a))
for i, x in enumerate((-2.0, -1.5, -1.0, 1.0, 1.5, 2.0)): sari(p, x, .46, .44, 1.05 if abs(x) < 1.2 else 1.35, *SARI[i])
for s in (-1, 1):
    p.box(min(s * 1.0, s * 2.2), max(s * 1.0, s * 2.2), 0, .3, .32, .82, OWN, WOOD, 'bk')  # rolls standing in a crate
    for i in range(7):
        for j in range(2): bolt(p, s * (1.1 + i * .165), .7 - j * .2, p.R.uniform(.85, 1.2), .07, rgb(RICH[(i * 3 + j * 5 + (s > 0) * 4) % len(RICH)]), p.R.uniform(-.05, .05))
man(p, -.62, -.2, rgb(0xb01e4a), rgb(0xe0a030)); man(p, .66, -.2, rgb(0x1f7a4a), rgb(0x1a5a3a))

p = part('shop_electric', 42)
shell(p, rgb(0xdfe6ea), rgb(0xb0b2b0), (.94, .98, 1))
CART = [0xb08a5c, 0xe6e4dc, 0x3a6296, 0xb84a38, 0xd2a044, 0xdcdad2, 0x4a7e5e]
shelf(p, -2.25, -.9, BACK, 0, (.5, .95, 1.4, 1.85), CART, .95, (.24, .38), .45); shelf(p, .9, 2.25, BACK, 0, (.5, .95, 1.4, 1.85), CART, .95, (.24, .38), .45)
for i in range(2):  # screens showing the cricket
    y = 1.0 + i * .75; p.box(-.75, .75, y, y + .66, BACK, BACK + .07, OWN, DARK); p.quad((-.71, y + .04, BACK + .075), (.71, y + .04, BACK + .075), (.71, y + .62, BACK + .075), (-.71, y + .62, BACK + .075), LIGHT, rgb((0x2f8a3a, 0x2a6ac0)[i]))
    p.quad((-.12, y + .06, BACK + .08), (.12, y + .06, BACK + .08), (.07, y + .55, BACK + .08), (-.07, y + .55, BACK + .08), LIGHT, rgb(0xd8b878)); p.quad((-.6, y + .5, BACK + .08), (-.25, y + .5, BACK + .08), (-.25, y + .58, BACK + .08), (-.6, y + .58, BACK + .08), LIGHT, rgb(0xf0f0f0))
for s in (-1, 1): shelf(p, -2.0, -.3, s * (SW - .2), s, (.5, 1.0, 1.5, 2.0), CART, .95, (.26, .4), .4)
counter(p, -.7, .7, -1.5, -1.05, rgb(0x3a4a5a), 1.0, True)
for x in (-1.3, 1.3):  # ceiling fans
    p.rod([(x, CEIL, -.6), (x, 2.4, -.6)], .015, METAL, ALU, 4); p.lathe(x, -.6, [(.02, 2.3), (.11, 2.33), (.11, 2.39), (.02, 2.42)], OWN, rgb(0xf0ece0), 9)
    for k in range(3): a = k * math.tau / 3 + x; u, v = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a))); o = Vector((x, 2.35, -.6)); p.quad(o + u * .1 - v * .05, o + u * .6 - v * .065, o + u * .6 + v * .065, o + u * .1 + v * .05, OWN, rgb(0xf0ece0)); p.quad(o + u * .1 + v * .05, o + u * .6 + v * .065, o + u * .6 - v * .065, o + u * .1 - v * .05, OWN, rgb(0xb8b4a8))
for i in range(12):  # bulbs along the beam
    x = -2.1 + i * .38; rope(p, x, 2.3, 2.48, .3); p.blob(x, 2.25, .3, .05, (1, .86, .55) if i % 3 else rgb((0xff5a4a, 0x5aff8a, 0x5a9aff, 0xffd84a)[i // 3]), LIGHT, 6)
for x, c in ((-1.95, 0xe8e6dc), (-1.4, 0x2a5fa8), (1.75, 0xe8e6dc)):  # standing fans out in front
    p.lathe(x, .6, [(.2, .02), (.19, .05), (.03, .08), (.02, 1.1)], OWN, rgb(0x55585c), 9)
    for k in range(14):
        a, b = k / 14 * math.tau, (k + 1) / 14 * math.tau; P = lambda t, r, z: (x + math.cos(t) * r, 1.25 + math.sin(t) * r, z)
        for r0, r1 in ((.235, .25), (.12, .13)): p.quad(P(a, r0, .72), P(a, r1, .72), P(b, r1, .72), P(b, r0, .72), METAL, ALU)
        p.quad(P(a, .24, .55), P(b, .24, .55), P(b, .245, .72), P(a, .245, .72), METAL, ALU)
        if k % 2: p.quad(P(a - .02, .05, .725), P(a + .03, .05, .725), P(a + .03, .24, .725), P(a - .02, .24, .725), METAL, ALU)
    for k in range(3): a = k * math.tau / 3; p.quad((x, 1.25, .66), (x + math.cos(a) * .2, 1.25 + math.sin(a) * .2, .67), (x + math.cos(a + .7) * .2, 1.25 + math.sin(a + .7) * .2, .63), (x, 1.25, .66), OWN, rgb(c))
    p.blob(x, 1.25, .62, .055, rgb(c), n=7)
for x, y, w, h, m in ((.95, .02, .62, .5, 0x2a5fa8), (.97, .52, .58, .44, 0xd8402a), (.94, .96, .5, .36, 0x3a8a5a)): carton(p, x, y, .56, w, h, .5, 0xb98d5a if m != 0xd8402a else 0xe9e4d6, m)

p = part('shop_toys', 43)
shell(p, rgb(0xf0dfae), rgb(0xa8a098), (1, .97, .9))
TOY = [0xc84458, 0x3f8cb4, 0xdcb444, 0x58985a, 0xd07a3a, 0x77569c, 0xd89ab2, 0xe8e4d8]
shelf(p, -2.25, 2.25, BACK, 0, (.45, .85, 1.25, 1.65, 2.05), TOY, .95, (.2, .33), .4, rgb(0xe8e2d4))
for s in (-1, 1): shelf(p, -2.1, -.3, s * (SW - .2), s, (.45, .9, 1.35, 1.8), TOY, .95, (.2, .36), .36, rgb(0xe8e2d4))
counter(p, -.6, .8, -1.6, -1.2, rgb(0x2a7ab0))
for i in range(7):  # rucksacks and school bags along the beam
    x = -2.05 + i * .33 + (.12 if i > 3 else 0) * 6; c = rgb(TOY[(i * 3 + 1) % 7]); rope(p, x, 2.32, 2.5, .42)
    bag(p, x, 2.1, .44, TOY[(i * 3 + 1) % 7])
for x, y in ((-.62, 2.1), (.2, 2.0)):  # nets of balls
    rope(p, x, y + .25, 2.5, .45)
    for k in range(9): a = k * 2.4; r = .12 if k < 8 else 0; ball(p, x + math.cos(a) * r, y + .18 - (k // 3) * .15, .45 + math.sin(a) * r, .092, TOY[k % 7], TOY[(k + 3) % 7])
    for k in range(10): a = k * math.tau / 10; p.rod([(x + math.cos(a + o) * q, y + h, .45 + math.sin(a + o) * q) for q, h, o in ((.01, .33, 0), (.19, .22, .2), (.225, .03, .5), (.17, -.17, .8), (.02, -.24, 1.0))], .0035, OWN, rgb(0xd8d2c0), 3)
chairs(p, -2.0, .58, 0xb03a34, 5); chairs(p, -1.42, .6, 0x3a6a9c, 4)  # plastic chairs in a stack
for x, c, n in ((1.38, 0x3f8cb4, 6), (1.77, 0xb84656, 4), (2.14, 0x58985a, 7)): pails(p, x, .6, c, n)
bear(p, .92, .5)

p = part('shop_gold', 44)
shell(p, rgb(0x7a1426), rgb(0xd8ccb8), (1, .92, .72)); glazing(p, rgb(0xc9a24a), 0)
GOLD = tuple(v * 1.0 for v in rgb(0xf2bc3e))
for i in range(3):  # lit cases on red velvet
    x0 = -2.2 + i * 1.5; p.box(x0, x0 + 1.4, 1.1, 2.5, BACK, BACK + .05, METAL, rgb(0xc9a24a)); p.quad((x0 + .05, 1.15, BACK + .055), (x0 + 1.35, 1.15, BACK + .055), (x0 + 1.35, 2.45, BACK + .055), (x0 + .05, 2.45, BACK + .055), OWN, rgb(0xa81a34))
    p.box(x0 + .1, x0 + 1.3, 2.38, 2.42, BACK + .06, BACK + .12, LIGHT, (1, .93, .75), 'k')
    for j in range(3):  # necklaces, each a U of beads with a pendant
        for r in range(2):
            cx, cy = x0 + .3 + j * .4, 2.22 - r * .55
            for k in range(9):
                t = math.pi * k / 8; w, h = .13, .3 - r * .04; x, y = cx - math.cos(t) * w, cy - math.sin(t) * h; p.box(x - .018, x + .018, y - .018, y + .018, BACK + .06, BACK + .085, LIGHT if k == 4 else OWN, tuple(v * .8 for v in GOLD) if k == 4 else GOLD, 'k')
            p.box(cx - .035, cx + .035, cy - .38 + r * .04, cy - .3 + r * .04, BACK + .06, BACK + .09, OWN, GOLD, 'k')
for x0, x1, z0, z1 in ((-2.2, -.65, -.5, -.05), (.65, 2.2, -.5, -.05), (-1.6, 1.6, -1.75, -1.3)):
    counter(p, x0, x1, z0, z1, rgb(0x6a3a22), 1.0, True); p.quad((x0 + .04, .62, z1 - .03), (x1 - .04, .62, z1 - .03), (x1 - .04, .8, z0 + .04), (x0 + .04, .8, z0 + .04), OWN, rgb(0xa81a34))
    n = int((x1 - x0) / .13)
    for i in range(n):
        for j in range(2): x = x0 + .1 + i * .13; z = z1 - .1 - j * .16; y = .66 + j * .07; p.box(x - .03, x + .03, y, y + .03, z - .03, z + .03, OWN, GOLD, 'kb')
    p.box(x0 + .05, x1 - .05, .9, .93, z1 - .06, z1 - .03, LIGHT, (1, .93, .75))
for x in (-.9, 0, .9): p.lathe(x, -.95, [(.16, 0), (.02, .03), (.02, .45), (.17, .47), (.17, .54), (0, .55)], OWN, rgb(0x9a1a2e), 9, FL)
for x in (-2.15, 2.15): p.lathe(x, .5, [(.13, 0), (.17, .3), (.15, .3)], METAL, rgb(0xb8862a), 9, .02); [p.quad((x, .3, .5), (x, .3, .5), (x + math.cos(a) * .22 + .03, .85, .5 + math.sin(a) * .2), (x + math.cos(a) * .22 - .03, .85, .5 + math.sin(a) * .2), OWN, rgb(0x3a7a34)) for a in np.linspace(0, 6, 10)]

p = part('shop_paper', 45)
shell(p, rgb(0xe9e6da), rgb(0xa09a90))
PAP = [0xf4f2ea, 0xf0efe6, 0xe8e4d4, 0x2a6fb0, 0xd8402a, 0xf0c23a, 0x3a9a5a, 0xd86a9a, 0xf6f4ee]
shelf(p, -2.25, 2.25, BACK, 0, (.45, .75, 1.05, 1.35, 1.65, 1.95, 2.25), PAP, .97, (.1, .24), .36, rgb(0x8a6a4a))
for s in (-1, 1): shelf(p, -2.1, -.3, s * (SW - .2), s, (.45, .8, 1.15, 1.5, 1.85), PAP, .96, (.12, .28), .32, rgb(0x8a6a4a))
counter(p, -1.2, .9, -1.5, -1.05, rgb(0x5a3a24)); [p.box(-1.0 + i * .4, -.72 + i * .4, .95, .95 + .05 * (i + 1), -1.42, -1.14, OWN, rgb(PAP[i]), 'b') for i in range(4)]
for i in range(9):  # paper lanterns and garlands for weddings and Vesak
    x = -2.05 + i * .51; y = 2.12 - .12 * (i % 3); c = rgb((0xc84458, 0xdcb444, 0x4a90b0, 0xe8e4d8, 0x86a850)[i % 5]); rope(p, x, y + .16, 2.5, .45)
    p.lathe(x, .45, [(.03, .16), (.03, .16), (.14, .06), (.14, -.06), (.03, -.16)][::-1], OWN, c, 8, y)
    for k in range(4): p.quad((x - .05 + k * .03, y - .38, .45), (x - .03 + k * .03, y - .38, .45), (x - .03 + k * .03, y - .15, .45), (x - .05 + k * .03, y - .15, .45), OWN, c)
for s in (-1, 1):  # racks of cards on the pavement
    a, b = sorted((s * 1.15, s * 2.2)); p.box(a, b, 0, .1, .3, .75, OWN, WOOD, 'b')
    for r in range(5):
        y, z = .22 + r * .3, .72 - r * .07; p.box(a, b, y - .03, y, z - .1, z, OWN, WOOD, 'k')
        for i in range(6): x = a + .1 + i * .168; p.quad((x - .07, y, z - .02), (x + .07, y, z - .02), (x + .07, y + .22, z - .06), (x - .07, y + .22, z - .06), OWN, rgb((0xf0e2c0, 0xd84a6a, 0xe8c04a, 0xf6f4ee, 0x8a2f6a, 0x3a8ab0, 0xb8203a)[(i * 2 + r * 3) % 7]))
    for x in (a, b - .03): p.box(x, x + .03, 0, 1.6, .32, .36, OWN, WOOD)

p = part('shop_sacks', 46)
shell(p, rgb(0xb8a688), rgb(0x8c8070), (1, .88, .66))
for i in range(5):  # full sacks to the ceiling
    for j in range(7): lying(p, -1.84 + i * .92 + (.12 if j % 2 else -.05), FL + j * .3, -2.25, .9, .27, (0xe6dfca, 0xc2a878, 0xe9e4d8, 0xb99a66)[(i + j * 2) % 4], n=8, m=7)
for i in range(5): lying(p, -1.86, FL + i * .3, -1.3 + (.05 if i % 2 else 0), .8, .27, (0xe6dfca, 0xc2a878)[i % 2], n=8, m=6)
shelf(p, -2.0, -.4, SW - .2, 1, (.6, 1.0, 1.4, 1.8), [0xb8402a, 0xd8a02a, 0x6a4a2a, 0x8a9a3a, 0xe0d4b0], .95, (.18, .28), .3, rgb(0x7a5a3a))
counter(p, .2, 1.4, -1.5, -1.1, rgb(0x6a4a2c)); p.lathe(.55, -1.3, [(.16, .95), (.16, 1.0), (.03, 1.02), (.03, 1.2), (.15, 1.22), (.17, 1.25), (0, 1.24)], METAL, STEEL, 9)
FILL = [0xe4dcc6, 0xc8692e, 0x8e2418, 0xcc9e2c, 0x5a3a20, 0xd8c08a, 0x7a8a3a, 0xc88a4a, 0x2f2018, 0xe8d8b0]  # rice, dhal, chillies, turmeric, cloves...
for i in range(5): sack(p, -1.95 + i * .47 + (1.55 if i > 2 else 0), .62, .22, .44, FILL[i]); sack(p, -1.95 + i * .47 + (1.55 if i > 2 else 0), .16, .22, .68, FILL[i + 5])
for x in (-2.0, -1.55, 1.5, 1.95):  # nets of onions and garlic from the beam
    c = rgb(0xa83a4a if x > 0 else 0xe9e2d2); rope(p, x, 2.3, 2.5, .4)
    for k in range(12): a = k * 2.4; p.blob(x + math.cos(a) * .07, 2.28 - (k // 3) * .1, .4 + math.sin(a) * .07, .056, tuple(v * p.R.uniform(.75, 1.08) for v in c), n=7, sy=.9)

# ------------------------------------------------------------- Pettah: what stands before the walls
p = part('goods_hawker', 47)  # a trestle of odds and ends under a sunshade
p.box(-1.0, 1.0, .68, .73, .14, .84, OWN, WOOD)
n = 40; E = [(-1.02, .14)] + [(-1.02 + 2.04 * i / n, .85) for i in range(n + 1)] + [(1.02, .14)]  # a cloth pinned round it, hanging in folds
p.begin()
for i, ((xa, za), (xb, zb)) in enumerate(zip(E, E[1:])):
    w = lambda k: .034 * math.sin(k * 1.5) + .02 * math.sin(k * .63)
    f = lambda k, y: (w(k) if 0 < k <= n + 1 else 0) * (1 - (y - .26) / .47)
    for y0, y1 in ((.26, .5), (.5, .73)): p.quad((xa, y0, za + f(i, y0)), (xb, y0, zb + f(i + 1, y0)), (xb, y1, zb + f(i + 1, y1)), (xa, y1, za + f(i, y1)), FABRIC, rgb((0xcfc4aa, 0x9a4a40, 0xcfc4aa, 0x4a6a74)[i // 2 % 4]))
p.end()
for x in (-.95, .9):
    for z in (.18, .78): p.box(x, x + .05, 0, .68, z, z + .05, OWN, WOOD, 'tb')
for i in range(9):  # each row another kind of thing
    for j in range(4):
        x, z = -.86 + i * .215 + p.R.uniform(-.012, .012), .76 - j * .155; c = TOY[(i * 5 + j * 3) % 8]; k = (i // 3 + j) % 4
        if k == 0: toycar(p, x - .045, .73, z, c); toycar(p, x + .045, .73, z, TOY[(i + j * 5) % 7])
        elif k == 1: p.turned(x, z, p.R.uniform(-.25, .25), lambda: p.box(x - .08, x + .08, .73, .73 + .05 + .07 * p.R.random() + .03 * j, z - .055, z + .055, PACK, rgb(c), 'b', p.R.randint(1, 63)))
        elif k == 2: p.turned(x, z, p.R.uniform(-.15, .15), lambda: p.box(x - .085, x + .085, .73, .73 + .03 + .03 * p.R.randint(1, 3), z - .065, z + .065, FABRIC, rgb(c), 'b', 9 + i))
        elif i % 2: ball(p, x, .785, z, .055, c, TOY[(i + 2) % 7])
        else: p.lathe(x, z, [(.036, 0), (.045, .1), (.048, .105), (.04, .1), (.036, .02), (0, .02)], PLASTIC, rgb(c), 10, .73)
p.rod([(.2, 0, .3), (.2, 2.42, .42)], .022, METAL, ALU, 7)
T = Vector((.2, 2.5, .45)); D = Vector((0, .13, 0))
def rim(a, f):  # its panels sag between the ribs
    s = abs(math.sin((a - .39) * 4)); q = T.lerp(Vector((.2 + math.cos(a) * 1.2 * (1 - .03 * s), 2.16, .62 + math.sin(a) * .62 * (1 - .03 * s))), f); q.y -= .05 * s * f * (1.5 - f) - .035 * math.sin(f * math.pi); return q
for k in range(8):  # its eight panels in two colours
    s = WALL if k % 2 else TRIM; A0 = k * math.tau / 8 + .39
    for under in (0, 1):
        p.begin()
        for i in range(3):
            a, b = A0 + i / 3 * math.tau / 8, A0 + (i + 1) / 3 * math.tau / 8
            for f0, f1 in ((0, .34), (.34, .67), (.67, 1)):
                v = [rim(b, f1), rim(a, f1), rim(a, f0), rim(b, f0)]; p.quad(*([q - Vector((0, .004, 0)) for q in v][::-1] if under else v), s, (.6, .6, .6) if under else WHITE)
            e = [D * (1 + .35 * abs(math.sin((t - .39) * 4))) for t in (a, b)]; v = [rim(a, 1) - e[0], rim(b, 1) - e[1], rim(b, 1), rim(a, 1)]; p.quad(*(v[::-1] if under else v), s, (.6, .6, .6) if under else WHITE)
        p.end()
    p.rod([T - Vector((0, .02, 0)), rim(A0, 1) - Vector((0, .012, 0))], .006, METAL, ALU, 4)
p = part('goods_fruit', 48)  # crates of fruit tipped towards the street
for i, c in enumerate((0xd09a34, 0xb53a24, 0x7c9a44, 0xd4b040)):
    x = -.9 + i * .6
    p.turned(x, .4, p.R.uniform(-.07, .07), lambda: crate(p, x, 0, .41, .52, .32, .42, 0x3c6690 if i % 2 else 0x3c6e4c))
    p.lathe(x, .5, [(.2, .3), (.27, .43), (.3, .47), (.31, .49), (.28, .5), (.26, .46)], JUTE, rgb(0xa68450), 16)
    for k in range(23):
        q = k if k < 17 else k - 17; r = (.062 if k < 17 else .058) * math.sqrt(q); a = k * 2.4; C = tuple(v * p.R.uniform(.74, 1.08) for v in rgb(c)); X, Y, Z_ = x + math.cos(a) * r, .52 + .03 * (1 - r / .27) + (.085 if k >= 17 else 0), .5 + math.sin(a) * r
        p.blob(X, Y, Z_, .062 * p.R.uniform(.9, 1.06), C, n=8, sy=p.R.uniform(.88, 1.1 if i != 0 else 1.25))
        if k % 3 == 0: p.rod([(X, Y + .055, Z_), (X + .006, Y + .075, Z_ + .004)], .004, OWN, rgb(0x4a3a20), 3)
p = part('goods_cart', 49)  # a porter's barrow, loaded, its shafts down
PLANK = lambda k: tuple(v * k for v in rgb(0x7d6248))
for z in (.2, .82): p.box(-1.0, 1.0, .5, .57, z - .035, z + .035, TIMBER, PLANK(.9)); p.rod([(1.0, .535, z), (1.25, .5, z), (1.42, .47, z + (.03 if z < .5 else -.03))], .026, TIMBER, PLANK(.95), 8, True)
for i in range(8):
    o = p.R.uniform(-.02, .02); p.box(-.95 + i * .23, -.735 + i * .23, .57, .595 + p.R.uniform(0, .008), .14 + o, .88 + o, TIMBER, PLANK(p.R.uniform(.75, 1.2)))
p.box(-.98, -.94, .595, .9, .18, .22, TIMBER, PLANK(.9)); p.box(-.98, -.94, .595, .9, .8, .84, TIMBER, PLANK(.9)); p.box(-.97, -.945, .78, .86, .2, .82, TIMBER, PLANK(1.05))
for z in (.08, .94):  # wooden wheels shod with a strip of tyre
    M = 24; P = lambda t, r, q: (-.15 + math.cos(t) * r, .44 + math.sin(t) * r, q)
    for r0, z0, r1, z1, sl, col in ((.4, -.026, .4, .026, OWN, DARK), (.4, .026, .385, .032, OWN, DARK), (.385, .032, .335, .03, TIMBER, PLANK(.8)), (.335, .03, .335, -.03, TIMBER, PLANK(.8)), (.335, -.03, .385, -.032, TIMBER, PLANK(.8)), (.385, -.032, .4, -.026, OWN, DARK)):
        p.begin()
        for k in range(M): a, b = k / M * math.tau, (k + 1) / M * math.tau; p.quad(P(a, r0, z + z0), P(a, r1, z + z1), P(b, r1, z + z1), P(b, r0, z + z0), sl, col)
        p.end()
    for k in range(10): a = k * math.tau / 10 + z; p.rod([P(a, .05, z), P(a, .34, z)], .013, TIMBER, rgb(0x8c4a34), 6)
    p.rod([(-.15, .44, z - .06), (-.15, .44, z + .06)], .055, TIMBER, rgb(0x8c4a34), 10, True); p.rod([(-.15, .44, z - .07), (-.15, .44, z + .07)], .022, METAL, STEEL, 8, True)
p.rod([(-.15, .44, .06), (-.15, .44, .96)], .025, METAL, STEEL, 6)
for s in (.26, .76): p.box(1.0, 1.05, 0, .5, s - .025, s + .025, TIMBER, PLANK(.85), 'tb')
for x, y, w, h, m in ((-.6, .6, .6, .42, 0x3a6296), (.02, .6, .56, .5, 0xb84a38), (.58, .6, .5, .36, 0), (-.55, 1.02, .56, .38, 0x4a7e5e), (.04, 1.1, .5, .34, 0)): carton(p, x, y, .51, w, h, .58, 0xb08a5c if m != 0xb84a38 else 0xc9bb9c, m)
lying(p, .58, .96, .51, .62, .24, 0xcfc8b4, .5)
for x, h in ((-.42, 1.41), (.14, 1.455)): p.rod([(x, .56, .86), (x, .62, .845), (x + .01, h - .03, .83), (x + .015, h, .78), (x + .01, h, .24), (x, h - .03, .19), (x, .56, .16)], .009, JUTE, rgb(0xa08c5c), 5)  # roped down
p = part('goods_stack', 50)  # bales and cartons waiting for a porter
for i in range(3): lying(p, -.72 + (.04, -.03, .02)[i], i * .32, .5, .95, .3, (0xd2ccba, 0x8aa0ac, 0xcdc6b2)[i], .56)
for x, y, w, h, d, m in ((.1, .0, .58, .46, .56, 0x3a6296), (.12, .46, .54, .4, .5, 0), (.74, 0, .56, .6, .56, 0xb84a38), (.72, .6, .5, .42, .5, 0x4a7e5e), (.1, .86, .46, .3, .44, 0xd2a044)): carton(p, x, y, .14 + d / 2, w, h, d, 0xb08a5c, m)

p = part('bay_shophouse', 51)  # an old trading house: double doors of slats on to a narrow iron balcony, under a carved vent
p.box(-h2, h2, -.12, .12, 0, Z + .14, TRIM, WHITE, 'lr'); p.box(-h2, h2, H - .3, H - .2, 0, Z + .08, TRIM, WHITE, 'lr')
o = (-.7, .7, .14, 2.85); p.holed(-h2, h2, .12, H - .12, Z, [o], .2)
p.box(-.7, .7, 2.2, 2.28, .04, Z - .02, TRIM); p.quad((-.7, 2.28, .05), (.7, 2.28, .05), (.7, 2.85, .05), (-.7, 2.85, .05), OWN, rgb(0x1c1712))
for i in range(9): x = -.62 + i * .155; p.box(x - .02, x + .02, 2.28, 2.85, .06, .11, TRIM, WHITE, 'ktb')
for i in range(3): p.box(-.7, .7, 2.38 + i * .16, 2.41 + i * .16, .08, .12, TRIM, WHITE, 'klr')
SL = rgb(0x3f7a6a)
for s in (-1, 1):
    a, b = sorted((s * .02, s * .69)); p.box(a, b, .14, 2.2, .05, .09, OWN, SL, 'ktb')
    for y0, y1 in ((.24, 1.05), (1.18, 2.1)):
        for i in range(11): y = y0 + (y1 - y0) * i / 11; p.quad((a + .07, y, .13), (b - .07, y, .13), (b - .07, y + .07, .092), (a + .07, y + .07, .092), OWN, tuple(v * 1.15 for v in SL))
    x0, x1 = sorted((s * (h2 - .26), s * h2)); p.box(x0, x1, .12, H - .3, 0, Z + .07, TRIM, WHITE, 'kb')
p.box(-.95, .95, 2.9, 2.98, Z - .02, Z + .16, TRIM, WHITE, 'k')
p.box(-1.05, 1.05, .1, .16, Z, .82, TRIM, WHITE, 'k')
for z0, z1, X in ((.78, .8, None),):
    p.box(-1.05, 1.05, .98, 1.02, .77, .81, METAL, DARK)
    for i in range(15): x = -1.02 + i * .1457; p.box(x - .008, x + .008, .16, .98, .78, .8, METAL, DARK, 'tb')
for s in (-1, 1): p.box(s * 1.03 - .02, s * 1.03 + .02, .98, 1.02, Z, .8, METAL, DARK); [p.box(s * 1.03 - .008, s * 1.03 + .008, .16, .98, z, z + .016, METAL, DARK, 'tb') for z in (.4, .53, .66)]
p = part('top_shophouse', 52)  # a parapet with a rounded crest in the middle of each bay
p.box(-h2, h2, -.14, .02, -.05, .4, TRIM, WHITE, 'lr'); p.box(-h2, h2, .02, .75, .04, .24, WALL, WHITE, 'lr')
n = 10
for i in range(n):
    a, b = -1.0 + 2.0 * i / n, -1.0 + 2.0 * (i + 1) / n; f = lambda x: .75 + .5 * math.sqrt(max(0, 1 - x * x))
    p.quad((a, .75, .24), (b, .75, .24), (b, f(b), .24), (a, f(a), .24), WALL); p.quad((b, .75, .04), (a, .75, .04), (a, f(a), .04), (b, f(b), .04), WALL)
    p.quad((a, f(a), .3), (b, f(b), .3), (b, f(b) + .07, .3), (a, f(a) + .07, .3), TRIM); p.quad((a, f(a) + .07, .3), (b, f(b) + .07, .3), (b, f(b) + .07, 0), (a, f(a) + .07, 0), TRIM)
for s in (-1, 1): a, b = sorted((s * 1.0, s * h2)); p.box(a, b, .75, .84, 0, .3, TRIM, WHITE)
for k in range(12): a, b = k / 12 * math.tau, (k + 1) / 12 * math.tau; m = (0, .72, .25); p.quad(m, (math.cos(a) * .2, .72 + math.sin(a) * .2, .25), (math.cos(b) * .2, .72 + math.sin(b) * .2, .25), m, TRIM)

# ------------------------------------------------------------- Fort: banks and trading houses of a hundred years ago
def arch(p, x0, x1, y0, y1, z, cx, r, spring, depth, slot=WALL, col=WHITE, band=.13, bslot=TRIM, bcol=WHITE, n=10, other=None, inner=None):
    """a wall face from y0 to y1 with a round-headed opening down to y0; other: every second stone of the band"""
    if cx - r > x0: p.quad((x0, y0, z), (cx - r, y0, z), (cx - r, y1, z), (x0, y1, z), slot, col)
    if cx + r < x1: p.quad((cx + r, y0, z), (x1, y0, z), (x1, y1, z), (cx + r, y1, z), slot, col)
    inner = inner or col; k = z - depth; q = lambda t, R, d: (cx - math.cos(t) * R, spring + math.sin(t) * R, d)
    p.quad((cx - r, y0, z), (cx - r, spring, z), (cx - r, spring, k), (cx - r, y0, k), slot, inner); p.quad((cx + r, y0, k), (cx + r, spring, k), (cx + r, spring, z), (cx + r, y0, z), slot, inner)
    for i in range(n):
        a, b = math.pi * i / n, math.pi * (i + 1) / n; A, B = q(a, r, z), q(b, r, z)
        p.quad(A, B, (B[0], y1, z), (A[0], y1, z), slot, col); p.quad(A, q(a, r, k), q(b, r, k), B, slot, inner)
        if band:
            s, c = (other if other and i % 2 else (bslot, bcol)); f = z + .05
            p.quad(q(b, r, f), q(a, r, f), q(a, r + band, f), q(b, r + band, f), s, c); p.quad(q(a, r + band, z), q(b, r + band, z), q(b, r + band, f), q(a, r + band, f), s, c); p.quad(q(b, r, z), q(a, r, z), q(a, r, f), q(b, r, f), s, c)


TEAK, BRASS, GRANITE = rgb(0x4a2c18), rgb(0xc79a4a), rgb(0x8d8980)


def arcade(p, wall, floor):
    """two arches on piers with a walk behind them"""
    for s in (-1, 1): arch(p, *sorted((0, s * SW)), -.3, 3.12, Z, s * 1.25, .93, 1.95, .62, inner=(.42, .38, .32))
    for x, w in ((-SW + .16, .16), (0, .32), (SW - .16, .16)):  # plinths and the mouldings the arches spring from
        p.box(x - w, x + w, -.3, .42, -.3, Z + .05, OWN, GRANITE, 'k'); p.box(x - w - .02, x + w + .02, 1.86, 1.97, -.34, Z + .06, TRIM, WHITE, 'k')
    for s in (-1.25, 1.25): p.box(s - .09, s + .09, 2.8, 3.08, Z, Z + .12, TRIM, WHITE, 'k')
    p.box(-SW, SW, 3.12, 3.28, 0, Z + .1, TRIM, WHITE, 'klr'); p.box(-SW, SW, 3.28, 3.42, 0, Z + .24, TRIM, WHITE, 'klr')
    x = SW - .02; c = 2.98
    p.quad((-x, FL, BACK), (x, FL, BACK), (x, c, BACK), (-x, c, BACK), OWN, wall)
    p.quad((-x, FL, -.3), (-x, FL, BACK), (-x, c, BACK), (-x, c, -.3), OWN, wall); p.quad((x, FL, BACK), (x, FL, -.3), (x, c, -.3), (x, c, BACK), OWN, wall)
    p.quad((-x, c, BACK), (x, c, BACK), (x, c, -.3), (-x, c, -.3), OWN, rgb(0xe6e2d6))
    for i in range(8): z = BACK + .15 + i * .29; p.box(-x, x, c - .1, c, z, z + .07, OWN, TEAK, 'klrt')
    p.box(-SW, SW, -.3, FL - .001, -.36, .3, OWN, GRANITE, 'k')
    for i in range(12):
        for j in range(5): a, b, e, g = -x + 2 * x * i / 12, -x + 2 * x * (i + 1) / 12, BACK + 2.3 * (j + 1) / 5, BACK + 2.3 * j / 5; p.quad((a, FL, e), (b, FL, e), (b, FL, g), (a, FL, g), OWN, tuple(v * (1 if (i + j) % 2 else .45) for v in floor))
    for s in (-1.25, 1.25):  # lanterns
        p.rod([(s, c, -1.2), (s, 2.62, -1.2)], .012, METAL, DARK, 4); p.lathe(s, -1.2, [(.02, 2.64), (.1, 2.56), (.1, 2.54)][::-1], METAL, DARK, 6); p.lathe(s, -1.2, [(.05, 2.34), (.09, 2.54)], LIGHT, (1, .84, .58), 6)


def teak_door(p, x, z, w=.55, h=2.3, glazed=True):
    p.box(x - w - .08, x + w + .08, FL, h + .1, z, z + .06, OWN, TEAK, 'k')
    for s in (-1, 1):
        a, b = sorted((x + s * .02, x + s * w)); p.box(a, b, FL + .02, h, z + .06, z + .1, OWN, tuple(v * 1.35 for v in TEAK), 'k'); p.box(a + .08, b - .08, FL + .12, .9, z + .1, z + .115, OWN, TEAK, 'k')
        if glazed: p.pane(a + .08, b - .08, 1.05, h - .12, z + .105)
        else: p.box(a + .08, b - .08, 1.05, h - .12, z + .1, z + .115, OWN, TEAK, 'k')
        p.box(x + s * .07 - .015, x + s * .07 + .015, 1.0, 1.3, z + .1, z + .15, METAL, BRASS)


p = part('shop_arcade', 61)  # a jeweller's or curio shop under the arches
arcade(p, rgb(0xeadfc6), rgb(0xd8d2c4)); teak_door(p, 0, BACK)
for s in (-1, 1):
    a, b = sorted((s * .85, s * 2.3)); z = BACK
    p.box(a - .06, b + .06, FL, .62, z, z + .34, OWN, TEAK, 'k'); p.box(a - .06, b + .06, 2.3, 2.42, z, z + .38, OWN, TEAK, 'k')
    for x in (a - .03, b + .03): p.box(x - .04, x + .04, .62, 2.3, z, z + .34, OWN, TEAK, 'ktb')
    p.quad((a, .62, z + .02), (b, .62, z + .02), (b, 2.3, z + .02), (a, 2.3, z + .02), OWN, rgb(0x5a1526 if s < 0 else 0x1f3a4a)); p.box(a, b, 2.24, 2.29, z + .1, z + .2, LIGHT, (1, .93, .78), 'k')
    for j, y in enumerate((.64, 1.18, 1.7)):
        if j: p.box(a, b, y - .025, y, z + .02, z + .24, OWN, rgb(0xb9c4c4), 'k')
        for i in range(6):
            x = a + .13 + i * .238; c = p.R.choice([BRASS, rgb(0xf2bc3e), rgb(0x2a4ab0), rgb(0xb01e3a), rgb(0xe8e4d8), rgb(0x2a8a6a), rgb(0xd8742a)])
            if (i + j) % 3 == 0: p.lathe(x, z + .16, [(.03, 0), (.075, .1), (.06, .22), (.025, .28), (.04, .32)], OWN, c, 7, y)
            elif (i + j) % 3 == 1: p.box(x - .075, x + .075, y, y + .05, z + .08, z + .22, OWN, rgb(0xf0ece0), 'kb'); p.blob(x, y + .08, z + .15, .035, c, n=5)
            else: p.box(x - .07, x + .07, y + .02, y + .3, z + .06, z + .09, OWN, c, 'k'); p.blob(x, y + .18, z + .1, .05, tuple(v * .6 for v in c), n=5)

p = part('shop_arcbank', 62)  # a bank or shipping office: barred windows, a brass plate, a bench
arcade(p, rgb(0xd9d3c4), rgb(0xc9c4ba)); teak_door(p, 0, BACK, .65, 2.45, False)
p.box(-.95, .95, 2.58, 2.72, BACK, BACK + .16, OWN, rgb(0xf0ece2), 'k'); p.box(.82, 1.08, 1.35, 1.72, BACK, BACK + .03, METAL, BRASS, 'k')
for s in (-1, 1):
    x = s * 1.72; p.box(x - .56, x + .56, .85, 2.5, BACK, BACK + .05, OWN, rgb(0xf0ece2), 'k'); p.quad((x - .46, .97, BACK + .055), (x + .46, .97, BACK + .055), (x + .46, 2.4, BACK + .055), (x - .46, 2.4, BACK + .055), CURTAIN, rgb(0xd8c9a0))
    for i in range(7): q = x - .42 + i * .14; p.box(q - .012, q + .012, .97, 2.4, BACK + .09, BACK + .115, METAL, DARK, 'tb')
    for y in (1.2, 1.7, 2.2): p.box(x - .46, x + .46, y - .014, y + .014, BACK + .085, BACK + .12, METAL, DARK, 'k')
p.box(1.2, 2.3, .5, .55, -2.4, -1.98, OWN, TEAK); [p.box(q - .03, q + .03, FL, .5, -2.38, -2.0, OWN, TEAK, 'tb') for q in (1.28, 2.22)]
for q in (-2.1, .75): p.lathe(q, -2.2, [(.14, 0), (.19, .34), (.16, .34)], METAL, BRASS, 9, FL); [p.quad((q, .4, -2.2), (q, .4, -2.2), (q + math.cos(a) * .25 + .03, 1.05, -2.2 + math.sin(a) * .2), (q + math.cos(a) * .25 - .03, 1.05, -2.2 + math.sin(a) * .2), OWN, rgb(0x34702f)) for a in np.linspace(0, 6, 9)]

p = part('shop_arcafe', 63)  # tables under the arches, a lit bar behind
arcade(p, rgb(0x7a4a34), rgb(0xd8cbb0))
p.box(-1.9, 1.9, FL, 1.05, -2.35, -2.0, OWN, TEAK, 'b'); p.box(-1.96, 1.96, 1.05, 1.1, -2.4, -1.94, OWN, rgb(0xd8cbb8)); p.box(-1.9, 1.9, 2.42, 2.47, BACK + .02, BACK + .2, LIGHT, (1, .82, .52), 'k')
for y in (1.35, 1.75, 2.12):
    p.box(-1.9, 1.9, y - .03, y, BACK, BACK + .2, OWN, TEAK, 'k')
    for i in range(20):
        if p.R.random() < .85: x = -1.8 + i * .19; c = p.R.choice([rgb(0x2f6a3a), rgb(0x9a4a1a), rgb(0xd8c070), rgb(0xe8e4dc), rgb(0x7a1a22)]); p.lathe(x, BACK + .1, [(.035, 0), (.035, .17), (.013, .22), (.013, .29)], OWN, c, 5, y)
for x, z in ((-1.55, -1.0), (1.45, -1.05), (0, -1.35)):
    p.lathe(x, z, [(.2, 0), (.03, .04), (.03, .7), (.36, .72), (.36, .75), (0, .751)], OWN, rgb(0xe8e2d4), 12, FL); p.lathe(x + .08, z, [(.05, 0), (.06, .09), (.05, .09)], OWN, rgb(0xf4f2ea), 7, FL + .75)
    for s in (-1, 1):
        q = x + s * .52; [p.box(q + i - .015, q + i + .015, FL, FL + .45, z + j - .015, z + j + .015, OWN, TEAK, 'tb') for i in (-.17, .17) for j in (-.17, .17)]
        p.box(q - .19, q + .19, FL + .45, FL + .49, z - .19, z + .19, OWN, rgb(0xb98d5a)); e = q + s * .18; p.box(e - .02, e + .02, FL + .49, FL + .9, z - .19, z + .19, OWN, TEAK)
p.box(1.0, 1.5, 0, .9, .34, .38, OWN, TEAK); p.quad((1.04, .1, .385), (1.46, .1, .385), (1.46, .86, .385), (1.04, .86, .385), OWN, rgb(0x20262a)); [p.box(1.1, 1.36 - (i % 2) * .08, .66 - i * .13, .69 - i * .13, .386, .39, OWN, rgb(0xe8e4dc), 'k') for i in range(4)]


def rusticated(p, holes, y0=-.3, y1=3.12):
    n = 7; hh = (y1 - y0) / n
    for i in range(n):
        a, b = y0 + i * hh, y0 + (i + 1) * hh; xs = [-h2]
        for h in holes:
            if h[2] < (a + b) / 2 < h[3]: xs += [h[0], h[1]]
        xs.append(h2)
        for u, v in zip(xs[::2], xs[1::2]): p.box(u, v, a + .035, b, 0, Z + .06, WALL, WHITE, 'k')
    for h in holes:
        for u, v in ((-h2, h[0]), (h[1], h2)): p.quad((u, y0, Z), (v, y0, Z), (v, y1, Z), (u, y1, Z), WALL, (.55, .55, .55))
    p.box(-h2, h2, 3.12, 3.28, 0, Z + .12, TRIM, WHITE, 'klr'); p.box(-h2, h2, 3.28, 3.42, 0, Z + .26, TRIM, WHITE, 'klr')


p = part('base_stone', 64)  # the ground floor of a bank: channelled stone, a barred window under a heavy keystone
o = (-.6, .6, .67, 2.63); rusticated(p, [o]); p.quad((o[0], o[2], .02), (o[1], o[2], .02), (o[1], o[3], .02), (o[0], o[3], .02), GLASS, PANE); p.frame(*o, .03, .06, .05, OWN, rgb(0xe8e2d2), (0,), (2.0,))
p.box(-.78, .78, .55, .68, .05, Z + .18, TRIM, WHITE, 'k')
for i in range(5): a = -.72 + i * .29; p.box(a + .01, a + .27, 2.63, 3.02 if i == 2 else 2.92, .05, Z + (.16 if i == 2 else .1), TRIM, WHITE, 'k')
for i in range(8): x = -.52 + i * .149; p.box(x - .012, x + .012, .68, 2.63, .16, .185, METAL, DARK, 'tb')
for y in (1.0, 1.65, 2.3): p.box(-.6, .6, y - .015, y + .015, .15, .2, METAL, DARK, 'klr')

p = part('door_grand', 65)  # the way in, between two columns under a pediment
o = (-.7, .7, -.3, 2.63); rusticated(p, [o]); p.quad((-.7, 0, .02), (.7, 0, .02), (.7, 2.63, .02), (-.7, 2.63, .02), OWN, TEAK)
for s in (-1, 1):
    a, b = sorted((s * .02, s * .64)); p.box(a, b, .16, 2.05, .02, .07, OWN, tuple(v * 1.4 for v in TEAK), 'k')
    for y0, y1 in ((.28, .8), (.92, 1.4), (1.52, 1.93)): p.box(a + .09, b - .09, y0, y1, .07, .1, OWN, tuple(v * 1.1 for v in TEAK), 'k')
    p.box(s * .1 - .02, s * .1 + .02, .98, 1.3, .1, .15, METAL, BRASS)
    x = s * 1.05; p.box(x - .24, x + .24, -.3, .32, .3, .92, TRIM); p.lathe(x, .6, [(.21, .32), (.21, .4), (.17, .44), (.18, 1.2), (.145, 2.36), (.2, 2.42), (.2, 2.48)], TRIM, WHITE, 12); p.box(x - .22, x + .22, 2.48, 2.58, .38, .84, TRIM)
p.box(-.66, .66, 2.12, 2.6, .03, .06, GLASS, PANE, 'k'); p.box(-1.32, 1.32, 2.58, 2.86, .2, .84, TRIM)
p.quad((-1.4, 2.86, .92), (1.4, 2.86, .92), (0, 3.36, .92), (0, 3.36, .92), TRIM); p.quad((1.4, 2.86, .92), (1.4, 2.86, .2), (0, 3.36, .2), (0, 3.36, .92), TRIM); p.quad((-1.4, 2.86, .2), (-1.4, 2.86, .92), (0, 3.36, .92), (0, 3.36, .2), TRIM); p.quad((-1.4, 2.86, .2), (1.4, 2.86, .2), (1.4, 2.86, .92), (-1.4, 2.86, .92), TRIM)
p.box(-.8, .8, -.3, .15, .06, .9, OWN, GRANITE, 'k'); p.box(-.95, .95, -.3, .0, .9, 1.2, OWN, GRANITE, 'k')

BAND = (TRIM, WHITE)
p = part('bay_brick', 66)  # red brick striped with white plaster, a pair of round-headed windows
p.box(-h2, h2, -.12, .1, 0, Z + .16, TRIM, WHITE, 'lr'); p.box(-h2, h2, .1, .2, 0, Z + .08, TRIM, WHITE, 'lr')
p.quad((-h2, .2, Z), (h2, .2, Z), (h2, .72, Z), (-h2, .72, Z), WALL)
for s in (-1, 1):
    arch(p, *sorted((0, s * h2)), .72, H - .12, Z, s * .7, .44, 2.1, .2, band=.17, other=(WALL, WHITE), n=9)
    x = s * .7; p.pane(x - .44, x + .44, .72, 2.1, .05); n = 8
    for i in range(n): a, b = math.pi * i / n, math.pi * (i + 1) / n; p.quad((x, 2.1, .05), (x + math.cos(a) * .44, 2.1 + math.sin(a) * .44, .05), (x + math.cos(b) * .44, 2.1 + math.sin(b) * .44, .05), (x, 2.1, .05), GLASS, PANE)
    p.frame(x - .44, x + .44, .72, 2.12, .06, .05, .05, OWN, rgb(0xf0ece2), (x,), (1.4,)); p.box(x - .54, x + .54, .62, .73, .05, Z + .12, TRIM, WHITE, 'k'); p.box(x - .07, x + .07, 2.5, 2.78, Z, Z + .1, TRIM, WHITE, 'k')
    a, b = sorted((s * (h2 - .15), s * h2)); p.box(a, b, .2, H - .3, Z, Z + .1, TRIM, WHITE, 'ktb')
for y in (1.02, 1.42, 1.82):
    for u, v in ((-h2 + .15, -1.14), (-.26, .26), (1.14, h2 - .15)): p.box(u, v, y, y + .12, Z, Z + .022, TRIM, WHITE, 'klr')
p.box(-h2, h2, H - .34, H - .12, 0, Z + .13, TRIM, WHITE, 'klr')
p = part('bay_order', 67)  # a pedimented window between half columns
p.box(-h2, h2, -.12, .14, 0, Z + .24, TRIM, WHITE, 'lr'); p.box(-h2, h2, .14, .24, 0, Z + .14, TRIM, WHITE, 'lr')
o = (-.52, .52, .72, 2.42); p.holed(-h2, h2, .24, H - .12, Z, [o], .2); p.pane(*o, .05, .2); p.frame(*o, .06, .06, .05, OWN, rgb(0xeae5d8), (0,), (1.9,))
for s in (-1, 1): x = s * .62; p.box(x - .09, x + .09, .72, 2.45, .1, Z + .07, TRIM, WHITE, 'k'); x = s * .55; p.box(x - .1, x + .1, .3, .6, .1, Z + .1, TRIM, WHITE, 'k')
p.box(-.8, .8, .6, .72, .05, Z + .18, TRIM, WHITE, 'k'); p.box(-.8, .8, 2.45, 2.57, .05, Z + .2, TRIM, WHITE, 'k')
p.quad((-.86, 2.57, Z + .22), (.86, 2.57, Z + .22), (0, 2.92, Z + .22), (0, 2.92, Z + .22), TRIM); p.quad((.86, 2.57, Z + .22), (.86, 2.57, Z), (0, 2.92, Z), (0, 2.92, Z + .22), TRIM); p.quad((-.86, 2.57, Z), (-.86, 2.57, Z + .22), (0, 2.92, Z + .22), (0, 2.92, Z), TRIM); p.quad((-.86, 2.57, Z), (.86, 2.57, Z), (.86, 2.57, Z + .22), (-.86, 2.57, Z + .22), TRIM)
for s in (-1, 1):
    x = s * (h2 - .22); p.box(x - .2, x + .2, .24, .5, .1, Z + .26, TRIM, WHITE, 'k'); p.lathe(x, Z, [(.18, .5), (.15, .58), (.155, 1.4), (.125, 2.74), (.13, 2.78), (.21, 2.98)], TRIM, WHITE, 10); p.box(x - .21, x + .21, 2.98, 3.06, .1, Z + .23, TRIM, WHITE, 'k')
p.box(-h2, h2, 3.06, H - .12, 0, Z + .16, TRIM, WHITE, 'klr')
p = part('bay_loggia', 68)  # an open gallery of two arches, tall doors in its shade
d = 1.0
p.box(-h2, h2, -.16, .1, 0, d + .08, TRIM, WHITE, 'k')
for s in (-1, 1):
    arch(p, *sorted((0, s * h2)), .1, H - .16, d, s * .75, .58, 2.12, .24); x = s * .75
    p.quad((*sorted((0, s * h2))[:1], H - .16, d - .24), (sorted((0, s * h2))[1], H - .16, d - .24), (sorted((0, s * h2))[1], H - .16, d), (sorted((0, s * h2))[0], H - .16, d), WALL)
    p.quad((*sorted((0, s * h2))[1:], 2.7, d - .24), (sorted((0, s * h2))[0], 2.7, d - .24), (sorted((0, s * h2))[0], H - .16, d - .24), (sorted((0, s * h2))[1], H - .16, d - .24), WALL)
    p.box(x - .58, x + .58, .88, .98, d - .22, d - .02, TRIM); p.box(x - .58, x + .58, .1, .2, d - .2, d - .04, TRIM, WHITE, 'b')
    for i in range(5): p.lathe(x - .46 + i * .23, d - .12, [(.05, .2), (.03, .3), (.065, .46), (.04, .88)], TRIM, WHITE, 5)
    a, b = sorted((s * (h2 - .16), s * h2)); p.box(a, b, .1, H - .16, 0, d - .24, WALL, WHITE, 'ktb')
    p.box(x - .42, x + .42, .1, 2.6, .02, .06, OWN, rgb(0x2f5a4a), 'k'); [p.box(x + k * .21 - .16, x + k * .21 + .16, .22 + j * .8, .9 + j * .8, .06, .085, OWN, rgb(0x3d7260), 'k') for k in (-1, 1) for j in range(3)]
for x, w in ((0, .17), (-h2 + .085, .085), (h2 - .085, .085)): p.box(x - w - .02, x + w + .02, 2.04, 2.13, d - .25, d + .06, TRIM, WHITE, 'k')
p.quad((-h2, .1, .012), (h2, .1, .012), (h2, H - .16, .012), (-h2, H - .16, .012), WALL, (.9, .9, .9)); p.box(-h2, h2, H - .16, H, 0, d + .12, TRIM, WHITE, 'klr')
p = part('top_gable', 69)  # a shaped gable over the roof line, scrolled at the shoulders
P = [(-1.5, .9), (-1.3, .95), (-1.12, 1.15), (-1.02, 1.5), (-.95, 1.72), (-.7, 1.76), (-.62, 1.95), (-.4, 2.28), (0, 2.45)]; P = P + [(-x, y) for x, y in P[-2::-1]]
p.box(-h2, h2, -.16, .06, -.05, .5, TRIM, WHITE, 'lr')
for (a, y0), (b, y1) in zip(P, P[1:]):
    p.quad((a, .06, .26), (b, .06, .26), (b, y1, .26), (a, y0, .26), WALL); p.quad((b, .06, 0), (a, .06, 0), (a, y0, 0), (b, y1, 0), WALL)
    p.quad((a, y0 - .1, .32), (b, y1 - .1, .32), (b, y1 + .05, .32), (a, y0 + .05, .32), TRIM); p.quad((a, y0 + .05, .32), (b, y1 + .05, .32), (b, y1 + .05, -.04), (a, y0 + .05, -.04), TRIM)
for y in (.5, .95, 1.4): p.box(-.9, .9, y, y + .11, .26, .285, TRIM, WHITE, 'klr')
for k in range(14): a, b = k / 14 * math.tau, (k + 1) / 14 * math.tau; q = lambda t, r, z: (math.cos(t) * r, 1.42 + math.sin(t) * r, z); p.quad((0, 1.42, .3), q(a, .3, .3), q(b, .3, .3), (0, 1.42, .3), GLASS, PANE); p.quad(q(a, .3, .34), q(a, .44, .34), q(b, .44, .34), q(b, .3, .34), TRIM); p.quad(q(a, .44, .26), q(b, .44, .26), q(b, .44, .34), q(a, .44, .34), TRIM)
p.lathe(0, .14, [(.12, 2.45), (.07, 2.55), (.15, 2.72), (.12, 2.86), (0, 2.95)], TRIM, WHITE, 8)
for s in (-1, 1): p.lathe(s * 1.32, .14, [(.1, .98), (.06, 1.08), (.13, 1.22), (0, 1.42)], TRIM, WHITE, 8)
p = part('turret', 70)  # a domed lantern on the corner of the roof
n = 8
p.lathe(0, 0, [(1.55, 0), (1.55, .9), (1.65, .92), (1.65, 1.05), (1.35, 1.06)], WALL, WHITE, n)
for k in range(n):
    t = (k + .5) / n * math.tau; u, v = Vector((math.cos(t), 0, -math.sin(t))), Vector((math.sin(t), 0, math.cos(t))); r = 1.3 * math.cos(math.pi / n); w = 1.3 * math.sin(math.pi / n)
    Q = lambda a, y, o=0: v * (r + o) + u * a + Vector((0, y, 0))
    for a, b in ((-w, -.27), (.27, w)): p.quad(Q(a, 1.06), Q(b, 1.06), Q(b, 3.0), Q(a, 3.0), WALL)
    p.quad(Q(-.27, 2.6), Q(.27, 2.6), Q(.27, 3.0), Q(-.27, 3.0), WALL); p.quad(Q(-.27, 1.06), Q(.27, 1.06), Q(.27, 1.3), Q(-.27, 1.3), WALL); p.quad(Q(-.27, 1.3, -.06), Q(.27, 1.3, -.06), Q(.27, 2.6, -.06), Q(-.27, 2.6, -.06), GLASS, PANE)
    for a, b, c, e in ((-.36, -.26, 1.2, 2.7), (.26, .36, 1.2, 2.7), (-.36, .36, 2.6, 2.72), (-.4, .4, 1.16, 1.28)): p.quad(Q(a, c, .05), Q(b, c, .05), Q(b, e, .05), Q(a, e, .05), TRIM)
    x, z = math.sin(k / n * math.tau) * 1.32, math.cos(k / n * math.tau) * 1.32; p.lathe(x, z, [(.1, 1.06), (.08, 1.2), (.075, 2.85), (.12, 3.0)], TRIM, WHITE, 6)
LEAD = rgb(0x8fa39a)
p.lathe(0, 0, [(1.4, 3.0), (1.62, 3.08), (1.62, 3.22), (1.42, 3.24)], TRIM, WHITE, n * 2)
p.lathe(0, 0, [(1.42, 3.24), (1.4, 3.7), (1.22, 4.2), (.9, 4.62), (.5, 4.9), (.22, 5.02), (.2, 5.3), (.28, 5.34), (.05, 5.6), (.03, 6.5)], OWN, LEAD, n * 2)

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


def write(path):
    while len(blob) % 4: blob.append(0)
    js = json.dumps({'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546c67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4e4f534a) + js + struct.pack('<II', len(blob), 0x4e4942) + blob)
    for l in (blob, views, accs, meshes, nodes): l.clear()


for p in parts:
    if p.name == 'shop_sarees': write(OUT)
    P, F = [], []
    for v, *_ in p.q:
        f = [len(P) + i for i in range(4)]; P += v; F.append(f)
    b = len(P)
    # the wall behind, so things standing against it darken; bays also have neighbours above and beside
    solid = not p.name.startswith(('shop', 'goods')) and p.name not in ('dish', 'rebar', 'solar', 'tower', 'billboard')
    if solid: P += [Vector(q) for q in ((-9, -9, -.001), (9, -9, -.001), (9, 9, -.001), (-9, 9, -.001))]
    else: P += [Vector(q) for q in ((-9, 0, 9), (9, 0, 9), (9, 0, -9), (-9, 0, -9))]
    F.append([b, b + 1, b + 2, b + 3])
    tree = BVHTree.FromPolygons(P, F, all_triangles=False)
    reach = .9 if solid else 1.4
    keys, vs, idx = {}, [], []
    # faces of one round thing share their normals, unless they meet at a sharp edge
    flat, near = [], {}
    for v, _, _, g, _ in p.q:
        n = (v[1] - v[0]).cross(v[2] - v[0])
        if n.length < 1e-9: n = (v[2] - v[0]).cross(v[3] - v[0])
        flat.append(n.normalized() if n.length > 1e-9 else None)
        if g and flat[-1]:
            for k in {tuple(round(x, 4) for x in q) for q in v}: near.setdefault((g, k), []).append(flat[-1])
    for (v, slot, col, g, num), face in zip(p.q, flat):
        corner = (0, 1, 3, 2)
        if slot == TIMBER: num = int((v[1] - v[0]).length < (v[2] - v[1]).length)  # which way the grain runs
        n = (v[1] - v[0]).cross(v[2] - v[0])
        if n.length < 1e-9: n = (v[2] - v[0]).cross(v[3] - v[0])
        if n.length < 1e-9: continue
        n.normalize(); mid = sum(v, Vector()) / 4; ids = []
        for q, turn in zip(v, corner):
            n = face
            if g: n = sum((m for m in near[(g, tuple(round(x, 4) for x in q))] if m.dot(face) > .46), Vector()).normalized()
            k = tuple(round(x, 4) for x in q) + tuple(round(x, 2) for x in n) + (slot, *(round(c, 3) for c in col), num * 4 + turn if slot in (TIMBER, CARD, PACK, FABRIC) and num else 0)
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
                keys[k] = len(vs); vs.append((q, n, [min(1, c * a) for c in col], slot, k[-1]))
            ids.append(keys[k])
        for t in ((0, 1, 2), (0, 2, 3)):
            i = [ids[x] for x in t]
            if len(set(i)) == 3: idx += i
    pos = np.array([v[0] for v in vs], np.float32); nor = np.array([[*(np.array(v[1]) * 127).round(), 0] for v in vs], np.int8)
    c = np.array([[*(np.sqrt(v[2]) * 255), 255] for v in vs]).round().astype(np.uint8)  # square roots, so darks keep their steps
    uv = np.array([(v[3], v[4], 0, 0) for v in vs], np.uint8); ix = np.array(idx, np.uint16).reshape(-1, 1)
    meshes.append({'name': p.name, 'primitives': [{'attributes': {'POSITION': put(pos, 'VEC3', 34962), 'NORMAL': put(nor, 'VEC3', 34962, True, 4), 'COLOR_0': put(c, 'VEC4', 34962, True), 'TEXCOORD_0': put(uv, 'VEC2', 34962, stride=4)}, 'indices': put(ix, 'SCALAR', 34963)}]})
    nodes.append({'name': p.name, 'mesh': len(meshes) - 1})
    print('TRIS', p.name, len(idx) // 3, 'points', len(vs))
write(OUT2)
