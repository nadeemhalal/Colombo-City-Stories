"""How cloth folds, what is printed on it, and how hair lies: ten grey pictures one below the other (cloth.webp).

  python scripts/blender/cloth.py [out.webp]

Height maps, laid round whoever wears them by models.ts, which also works out the slopes. Across: once round the
body, the arm, the leg or the skirt, starting at the back. Up: see SPAN there.
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 512
R = np.random.default_rng(11)
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def grid(round_, y0, y1):
    """metres round (0 in front) and up"""
    x = ((np.arange(S) + .5) / S - .5) * round_
    y = y1 - (np.arange(S) + .5) / S * (y1 - y0)
    return np.meshgrid(x, y)


def soft(cells_x, cells_y, seed, octaves=3):
    """smooth noise that joins up at the sides"""
    r, out, amp = np.random.default_rng(seed), np.zeros((S, S)), 1.0
    for o in range(octaves):
        nx, ny = cells_x * 2 ** o, cells_y * 2 ** o
        g = r.uniform(-1, 1, (ny + 1, nx)); g = np.concatenate([g, g[:, :1]], 1)
        x, y = np.arange(S) / S * nx, np.arange(S) / S * ny
        i, j = x.astype(int), y.astype(int); u, v = x - i, y - j; u, v = u * u * (3 - 2 * u), (v * v * (3 - 2 * v))[:, None]
        a, b = g[j][:, i] * (1 - u) + g[j][:, i + 1] * u, g[j + 1][:, i] * (1 - u) + g[j + 1][:, i + 1] * u
        out += amp * (a * (1 - v) + b * v); amp *= 0.5
    return out


class Folds:
    def __init__(self, round_, y0, y1):
        self.w = round_; self.X, self.Y = grid(round_, y0, y1); self.H = np.zeros((S, S))

    def fold(self, a, b, bow, width, high, sharp=0.45):
        """a ridge from a to b, bowed sideways; one side steeper than the other; thickest near a"""
        a, b = np.array(a, float), np.array(b, float); d = b - a; L = math.hypot(*d) + 1e-9; d /= L; n = np.array([-d[1], d[0]])
        x = (self.X - a[0] + self.w / 2) % self.w - self.w / 2; y = self.Y - a[1]
        # measured from the middle of the ridge, so that one crossing the back joins up
        t, q = (x * d[0] + y * d[1]) / L, x * n[0] + y * n[1]
        q = q - bow * L * 4 * t * (1 - t) - 0.12 * width * np.sin(t * 9 + a[0] * 50)
        w = width * (0.65 + 0.6 * np.clip(t, 0, 1))
        k = np.where(q > 0, q / w, -q / (w * sharp))
        r = high * np.exp(-k * k * 1.6) * smooth(t, -0.06, 0.22) * (1 - smooth(t, 0.55, 1.06))
        self.H = np.maximum(self.H, r) + 0.35 * np.minimum(np.maximum(self.H, 0), r)

    def many(self, n, make):
        for _ in range(n): self.fold(*make())

    def done(self, noise=0.1, seed=1):
        return self.H + noise * soft(7, 6, seed)


u = R.uniform


def shirt():
    f = Folds(1.0, 0.75, 1.5)
    for side in (-1, 1):
        for back in (0, 1):
            pit = lambda: (side * (0.25 + (0.035 if back else -0.035) * u(0.4, 1.6)), u(1.24, 1.32))
            for k in range(6):  # pulled from the armpit across the chest or the back, and down
                p = pit(); r = u(0.12, 0.24); a = math.radians(u(-78, 8) if k else -60); s = side if back else -side
                f.fold(p, (p[0] + s * math.cos(a) * r, p[1] + math.sin(a) * r), u(-.12, .12), u(.009, .016), u(.5, 1.0))
            for k in range(5):  # slack over the belt, from the side seam
                y = u(0.86, 1.1); x = side * 0.25 + (side if back else -side) * u(0, .03)
                f.fold((x, y), (x + (side if back else -side) * u(.07, .15), y + u(-.05, .03)), u(-.25, .25), u(.008, .014), u(.4, .85))
    f.many(13, lambda: (lambda x, y: ((x, y), (x + u(-.05, .05), y - u(.2, .42)), u(-.06, .06), u(.014, .026), u(.3, .65), .8))(u(-.5, .5), u(1.05, 1.32)))
    return f.done(.12, 1)


def sleeve():
    f = Folds(0.42, 0.75, 1.4)
    f.many(9, lambda: (lambda x, y: ((x, y), (x + u(.08, .15) * R.choice((-1, 1)), y - u(.05, .13)), u(-.15, .15), u(.008, .013), u(.45, .9)))(u(-.21, .21), u(1.2, 1.36)))
    for k in range(12):  # crushed in the bend of the elbow, which is in front
        y = 1.1 + u(-.085, .085); s = R.choice((-1, 1)); f.fold((u(-.03, .03), y), (s * u(.07, .13), y + u(-.045, .045)), u(-.2, .2), u(.006, .010), u(.55, 1.0))
    f.many(9, lambda: (lambda x, y: ((x, y), (x + u(.05, .12) * R.choice((-1, 1)), y + u(-.03, .05)), u(-.2, .2), u(.006, .010), u(.4, .75)))(u(-.21, .21), u(.87, 1.0)))
    return f.done(.12, 2)


def leg():
    f = Folds(0.5, 0.0, 1.0)
    for k in range(7): f.fold((u(-.03, .03), u(.8, .87)), (R.choice((-1, 1)) * u(.07, .15), u(.83, .95)), u(-.15, .15), u(.008, .013), u(.45, .85))  # at the hip
    for k in range(11):  # behind the knee
        y = .52 + u(-.08, .08); s = R.choice((-1, 1)); f.fold((s * .25 - s * u(0, .03), y), (s * u(.08, .16), y + u(-.04, .05)), u(-.2, .2), u(.007, .012), u(.5, .95))
    f.many(15, lambda: (lambda x, y: ((x, y), (x + u(.07, .16) * R.choice((-1, 1)), y + u(-.03, .03)), u(-.25, .25), u(.007, .012), u(.45, 1.0)))(u(-.25, .25), u(.06, .2)))  # resting on the shoe
    f.many(8, lambda: (lambda x, y: ((x, y), (x + u(-.03, .03), y - u(.16, .3)), u(-.06, .06), u(.012, .022), u(.25, .5), .8))(u(-.25, .25), u(.42, .8)))
    crease = np.exp(-(np.abs(f.X) / .0035) ** 2) * .16 * smooth(f.Y, .1, .2) * (1 - smooth(f.Y, .72, .8))
    return f.done(.12, 3) + crease


def skirt():
    f = Folds(1.1, 0.0, 1.0)
    f.many(30, lambda: (lambda x, y: ((x + u(-.03, .03), y), (x, y - u(.35, .8)), u(-.03, .03), u(.010, .022), u(.35, 1.0), .6))(u(-.55, .55), u(.55, .97)))
    f.many(16, lambda: (lambda x, y: ((x, y), (x + u(-.02, .02), y + u(.2, .5)), u(-.03, .03), u(.013, .024), u(.4, .9), .6))(u(-.55, .55), u(.0, .08)))
    f.many(12, lambda: (lambda x, y: ((x, y), (x + u(.05, .1) * R.choice((-1, 1)), y - u(.05, .16)), u(-.1, .1), u(.007, .012), u(.3, .6)))(u(-.55, .55), u(.88, .98)))
    return f.done(.08, 4)


# ---- prints: 1 where the second colour goes; each tile is repeated
def paint(draw, blur=1.0):
    im = Image.new('L', (S * 3, S * 3), 0); draw(ImageDraw.Draw(im))
    im = im.crop((S, S, 2 * S, 2 * S)) if blur is None else im.filter(ImageFilter.GaussianBlur(blur)).crop((S, S, 2 * S, 2 * S))
    return np.asarray(im, float) / 255


def checks():
    t = (np.arange(S) + .5) / S
    band = lambda c, w: (np.abs((t - c + .5) % 1 - .5) < w).astype(float)
    a = .55 * band(.25, .11) + .3 * band(.75, .05) + .85 * band(.52, .012) + .6 * band(.98, .012)
    return np.clip(a[:, None] * .6 + a[None] * .6, 0, 1)


def stripes():
    t = (np.arange(S) + .5) / S * 8
    a = np.clip((.17 - np.abs(t % 1 - .5)) * 18 + .5, 0, 1)
    return np.repeat(a[None], S, 0)


def each(d, x, y, draw):
    for i in (0, 1, 2):
        for j in (0, 1, 2): draw(x + i * S, y + j * S)


def flowers(d):
    """frangipani and leaves, as on a batik"""
    def petal(x, y, a, l, w, c):
        c_, s_ = math.cos(a), math.sin(a)
        d.polygon([(x + c_ * l * t - s_ * w * k * math.sin(math.pi * t ** .8), y + s_ * l * t + c_ * w * k * math.sin(math.pi * t ** .8)) for k, ts in ((1, np.linspace(0, 1, 12)), (-1, np.linspace(1, 0, 12))) for t in ts], fill=c)
    r = np.random.default_rng(5)
    spots = [(70, 90, 74), (300, 60, 58), (430, 230, 78), (190, 270, 66), (60, 400, 62), (330, 420, 76)]
    for x, y, l in spots:
        a0 = r.uniform(0, 6)
        for k in range(3): each(d, x, y, lambda X, Y: petal(X + math.cos(a0 + k * 2.1) * l * .7, Y + math.sin(a0 + k * 2.1) * l * .7, a0 + k * 2.1, l * 1.1, l * .2, 120))
        for k in range(5): each(d, x, y, lambda X, Y: petal(X, Y, a0 + k * math.tau / 5, l, l * .34, 255))
        for k in range(5): each(d, x, y, lambda X, Y: petal(X, Y, a0 + k * math.tau / 5, l * .55, l * .09, 90))
    for _ in range(60):
        x, y, q = r.uniform(0, S), r.uniform(0, S), r.uniform(2, 5); each(d, x, y, lambda X, Y: d.ellipse((X - q, Y - q, X + q, Y + q), fill=170))


def motifs(d):
    """rows of little woven figures, with lines between"""
    for r_ in range(4):
        y = r_ * 128 + 64
        for k in range(4):
            x = k * 128 + (64 if r_ % 2 else 0)
            each(d, x, y, lambda X, Y: (d.polygon([(X, Y - 34), (X + 24, Y), (X, Y + 34), (X - 24, Y)], fill=220), d.polygon([(X, Y - 17), (X + 11, Y), (X, Y + 17), (X - 11, Y)], fill=40)))
        each(d, 0, y + 64, lambda X, Y: (d.rectangle((X, Y - 9, X + S, Y - 5), fill=200), d.rectangle((X, Y + 5, X + S, Y + 9), fill=200)))


# ---- hair
def strands():
    r = np.random.default_rng(3)
    a = np.zeros((S, S))
    for cells, amp in ((24, .5), (64, .55), (170, .5)):
        n = soft(cells, 2, int(r.integers(1e6)), 1); a += amp * n
    return (a - a.min()) / np.ptp(a)


def curls():
    r = np.random.default_rng(8); a = np.zeros((S, S)); Y, X = np.mgrid[0:S, 0:S]
    for _ in range(330):
        x, y, q, p = r.uniform(0, S), r.uniform(0, S), r.uniform(17, 32), r.uniform(0, 6)
        dx, dy = (X - x + S / 2) % S - S / 2, (Y - y + S / 2) % S - S / 2
        m = np.hypot(dx, dy); k = m < q
        v = (1 - (m[k] / q) ** 2) ** .5 * (.62 + .38 * np.cos(m[k] / q * 7 + np.arctan2(dy[k], dx[k]) + p))
        a[k] = np.maximum(a[k] * .8, v)
    return a / a.max()


def level(a):
    lo, hi = np.percentile(a, .3), np.percentile(a, 99.7); return np.clip((a - lo) / (hi - lo), 0, 1)


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/models/cloth.webp')
    L = [level(shirt()), level(sleeve()), level(leg()), level(skirt()), checks(), stripes(), paint(flowers, 1.2), paint(motifs, 1.2), strands(), curls()]
    im = Image.fromarray((np.concatenate(L) * 255).round().astype(np.uint8))
    im.save(out, quality=90, method=6)
    print(os.path.getsize(out) // 1024, 'KB')
