"""Models the rare fast cars. Run through `npm run scenery -- supercars`.

blender -b --factory-startup -P supercars.py -- <car> <out.glb> [preview.png]

One model each: there is never more than a handful of them about, so traffic uses the same one the player drives.
Drawn after the shapes of real cars, without any badge or lettering. Each car is a set of curves along its
length (z, value), from which the shell, the glass and the lines on it are worked out.
Sizes must match VEHICLE_TYPES in src/traffic/models.ts, seats match HANDLING in src/player/vehicle.ts.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from kit import *

args = sys.argv[sys.argv.index('--') + 1:]
WHAT = args.pop(0)
setup(True)
both = (1, -1)
mirrored = lambda p: [(-x, y) for x, y in p]


def curve(keys):
    """a smooth line through (z, value) points, without overshoot"""
    ks = sorted(keys)
    zs, vs = [k[0] for k in ks], [k[1] for k in ks]
    n = len(ks)
    d = [(vs[i + 1] - vs[i]) / (zs[i + 1] - zs[i]) for i in range(n - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1]]

    def f(z):
        if z <= zs[0]:
            return vs[0]
        if z >= zs[-1]:
            return vs[-1]
        i = next(i for i in range(n - 1) if z <= zs[i + 1])
        h = zs[i + 1] - zs[i]
        t = (z - zs[i]) / h
        return (2 * t ** 3 - 3 * t * t + 1) * vs[i] + (t ** 3 - 2 * t * t + t) * h * m[i] + (3 * t * t - 2 * t ** 3) * vs[i + 1] + (t ** 3 - t * t) * h * m[i + 1]
    return f


def attempt(f, *a, **k):
    """a detail that will not go on is left out, not the whole car"""
    try:
        return f(*a, **k)
    except ValueError as e:
        print('SKIPPED', WHAT, e)


def tyre(x, z, r, w, s, spokes, rim='rim', caliper='red', q=.74, twin=False):
    h, q = w / 2, r * q
    lathe('tyre', [(q, -h * .9), (r * .93, -h), (r * .985, -h * .82), (r, -h * .5), (r, h * .5), (r * .985, h * .82), (r * .93, h), (q, h * .9)], 'tyre', (x, r, z), 'x', 28, cap=False)
    lathe('barrel', [(q * 1.02, h * .86), (q * .97, h * .97), (q * .92, h * .84), (q * .9, -h * .1), (0, -h * .1)], rim, (x, r, z), 'x', 28, s, cap=False)
    lathe('brake', [(q * .8, -.012), (q * .8, .012), (0, .013)], 'chrome', (x + s * h * .15, r, z), 'x', 22, s)
    lathe('hub', [(q * .2, h * .3), (q * .19, h * .72), (q * .1, h * .8), (0, h * .8)], rim, (x, r, z), 'x', 10, s)
    for i in range(spokes):
        for t in ((-.13, .13) if twin else (0,)):
            a = i / spokes * math.tau + .2
            c, d = math.cos(a), math.sin(a)
            c1, d1 = math.cos(a + t), math.sin(a + t)
            vs = []
            for rr, hw, xx, cc, dd in ((q * .16, q * .07, h * .7, c, d), (q * .95, q * (.05 if twin or spokes > 8 else .1), h * .88, c1, d1)):
                for ox in (0, -h * .2):
                    for o in (-1, 1):
                        vs.append((x + s * (xx + ox), r + dd * rr + cc * hw * o, z + cc * rr - dd * hw * o))
            mesh('arm', vs, [(0, 1, 5, 4), (2, 3, 7, 6), (0, 4, 6, 2), (1, 3, 7, 5), (0, 2, 3, 1), (4, 5, 7, 6)], rim)
    # the caliper stays put while the wheel turns (it goes by its colour, see wheelsOf in models.ts)
    box('caliper', .05, q * .5, q * .26, x + s * h * .24, r + .02, z - q * .66, caliper, .012)


def plate(b, y, side):
    p, _ = b.hit('z', 0, y, side)
    box('plate', .46, .11, .012, 0, y, p.z + side * .012, 'plate', 0)
    for i in (0, 1, 3, 4, 5, 6):
        box('mark', .034, .06, .002, (i - 3) * .055, y, p.z + side * .019, 'black', 0)


def lamp(b, x, y, r, mat, side=1, lift=0.0):
    p, _ = b.hit('z', x, y, side)
    lathe('lamp', [(r, -.03), (r, .004), (r * .7, .014), (0, .02)], mat, (x, y, p.z + side * lift), 'z', 18, side)


CARS = {}
# yc: middle of bonnet, roof and tail; yb: shoulder; w: half width; xr: edge of the roof or bonnet; wi: foot of the glass
# screen: z of the foot and head of the windscreen; side: z of the ends of the side glass; back: the same for the rear one
CARS['ferrari'] = dict(
    r=.345, wz=(1.29, -1.34), zs=(-2.12, 2.1), yc=[(-2.12, .93), (-1.6, 1.0), (-1.0, 1.12), (-.35, 1.2), (.1, 1.185), (.55, 1.04), (1.0, .83), (1.5, .70), (2.1, .55)],
    yb=[(-2.12, .88), (-1.4, .95), (-.6, .85), (.3, .79), (.9, .83), (1.33, .865), (1.8, .72), (2.1, .55)],
    w=[(-2.12, .86), (-1.4, .975), (-.4, .93), (.4, .915), (1.3, .955), (1.8, .92), (2.1, .82)],
    xr=[(-2.12, .64), (-1.2, .5), (-.3, .5), (.3, .53), (1.0, .66), (2.1, .54)], inset=.17,
    front=[2.12, 2.2, 2.24, 2.27, 2.2], rear=[-2.14, -2.2, -2.2, -2.22, -2.12], bow=(.42, .16), screen=(.93, .06), side=(-.82, .68),
    deck=[(-.4, -1.05), (.4, -1.05), (.33, -1.72), (-.33, -1.72)],
    head=[(.5, .66), (.58, .585), (.86, .6), (.86, .72), (.7, .76)], rake=1.0, round_tail=[(.62, .8, .085)], rearpanel=[(-.76, .7), (.76, .7), (.66, .36), (-.66, .36)],
    mouth=[[(-.62, .4), (-.2, .4), (-.16, .22), (-.56, .2)], [(.62, .4), (.2, .4), (.16, .22), (.56, .2)]],
    intake=[(-.62, .64), (-1.0, .78), (-1.02, .55), (-.8, .5)], pipes=[(.12, .5), (-.12, .5)], spokes=(5, True), rim='rim', caliper='yellow')
CARS['lamborghini'] = dict(
    r=.35, wz=(1.32, -1.34), zs=(-2.12, 2.14), yc=[(-2.12, .9), (-1.6, .98), (-1.0, 1.07), (-.35, 1.135), (.05, 1.12), (.6, .97), (1.1, .81), (1.6, .67), (2.14, .46)],
    yb=[(-2.12, .84), (-1.4, .93), (-.6, .82), (.3, .74), (.95, .82), (1.33, .9), (1.85, .68), (2.14, .46)],
    w=[(-2.12, .9), (-1.4, 1.0), (-.4, .95), (.4, .93), (1.3, .985), (1.8, .95), (2.14, .84)],
    xr=[(-2.12, .7), (-1.2, .47), (-.3, .46), (.3, .5), (1.1, .68), (2.14, .6)], inset=.2, power=5,
    front=[2.14, 2.22, 2.26, 2.3, 2.2], rear=[-2.14, -2.2, -2.18, -2.2, -2.06], bow=(.38, .06), screen=(1.02, .02), side=(-.7, .78), crease=(.75, .8),
    deck=[(-.36, -.95), (.36, -.95), (.44, -1.8), (-.44, -1.8)], slats=5,
    head=[(.5, .56), (.62, .47), (.9, .53), (.9, .62), (.7, .62)], rake=1.4, tails=[[(.42, .76), (.86, .82), (.86, .74), (.62, .7), (.6, .62), (.54, .7)]], rearpanel=[(-.5, .74), (.5, .74), (.8, .4), (.62, .28), (-.62, .28), (-.8, .4)],
    mouth=[[(-.79, .37), (-.25, .4), (-.31, .21), (-.67, .18)], [(.78, .365), (.25, .4), (.31, .21), (.66, .18)]],
    intake=[(-.55, .7), (-1.02, .84), (-1.0, .42), (-.8, .3)], pipes=[(.1, .52), (-.1, .52)], wing=(.98, -2.0, .74, .0), spokes=(5, True), rim='black', caliper='yellow')
CARS['bugatti'] = dict(
    r=.36, wz=(1.33, -1.38), zs=(-2.1, 2.08), yc=[(-2.1, .95), (-1.5, 1.06), (-.9, 1.17), (-.3, 1.215), (.12, 1.2), (.6, 1.05), (1.05, .87), (1.6, .78), (2.08, .66)],
    yb=[(-2.1, .88), (-1.4, .96), (-.6, .88), (.3, .82), (.95, .87), (1.37, .89), (1.8, .77), (2.08, .66)],
    w=[(-2.1, .92), (-1.4, 1.02), (-.4, .97), (.4, .96), (1.3, .995), (1.75, .96), (2.08, .84)],
    xr=[(-2.1, .7), (-1.2, .52), (-.3, .5), (.3, .54), (1.05, .68), (2.08, .52)], inset=.19,
    front=[2.1, 2.2, 2.24, 2.27, 2.2], rear=[-2.12, -2.2, -2.14, -2.16, -2.06], bow=(.42, .2), screen=(.96, .08), side=(-.55, .72),
    two_tone=((0, .7, -.62), (0, 0, -1), 'black'), ring=(-.62, .72, .46),
    head=[(.44, .70), (.44, .635), (.9, .65), (.9, .72)], rake=.8, tails=[[(-.8, .85), (.8, .85), (.8, .815), (-.8, .815)]], rearpanel=[(-.8, .76), (.8, .76), (.7, .34), (-.7, .34)],
    mouth=[[(-.14, .24), (-.19, .42), (-.17, .6), (-.09, .68), (.09, .68), (.17, .6), (.19, .42), (.14, .24)], [(-.8, .46), (-.28, .46), (-.26, .24), (-.7, .24)], [(.8, .46), (.28, .46), (.26, .24), (.7, .24)]], horseshoe=True,
    pipes=[(.14, .42), (-.14, .42)], spokes=(10, False), rim='black', caliper='red')
CARS['mclaren'] = dict(
    r=.345, wz=(1.3, -1.35), zs=(-2.08, 2.08), yc=[(-2.08, .9), (-1.6, .98), (-1.0, 1.11), (-.35, 1.19), (.15, 1.18), (.65, 1.0), (1.1, .79), (1.6, .68), (2.08, .52)],
    yb=[(-2.08, .84), (-1.4, .94), (-.6, .82), (.3, .76), (.95, .83), (1.34, .865), (1.8, .71), (2.08, .52)],
    w=[(-2.08, .84), (-1.4, .965), (-.4, .9), (.4, .89), (1.3, .955), (1.8, .92), (2.08, .8)],
    xr=[(-2.08, .62), (-1.2, .46), (-.3, .47), (.3, .51), (1.1, .66), (2.08, .52)], inset=.19,
    front=[2.1, 2.19, 2.23, 2.27, 2.2], rear=[-2.1, -2.14, -2.12, -2.16, -2.06], bow=(.5, .22), screen=(1.04, .1), side=(-.9, .8),
    deck=[(-.34, -1.0), (.34, -1.0), (.26, -1.62), (-.26, -1.62)],
    head=[(.52, .66), (.55, .52), (.8, .5), (.88, .6), (.78, .7)], eyes=True, rake=1.0, tails=[[(.3, .84), (.86, .8), (.86, .77), (.3, .81)]], rearpanel=[(-.78, .75), (.78, .75), (.7, .36), (-.7, .36)],
    mouth=[[(-.56, .36), (.56, .36), (.44, .2), (-.44, .2)]], intake=[(-.5, .62), (-1.0, .82), (-1.03, .58), (-.75, .46)], pipes=[(.13, .66), (-.13, .66)], wing=(.99, -1.96, .66, .0), spokes=(10, False), rim='black', caliper='yellow')
CARS['audi'] = dict(
    r=.345, wz=(1.33, -1.32), zs=(-2.06, 2.02), yc=[(-2.06, .98), (-1.6, 1.03), (-1.0, 1.15), (-.35, 1.235), (.1, 1.22), (.6, 1.05), (1.05, .87), (1.6, .78), (2.02, .68)],
    yb=[(-2.06, .92), (-1.4, .96), (-.6, .87), (.3, .82), (.95, .87), (1.37, .88), (1.8, .77), (2.02, .68)],
    w=[(-2.06, .88), (-1.4, .97), (-.4, .93), (.4, .92), (1.3, .955), (1.75, .92), (2.02, .84)],
    xr=[(-2.06, .66), (-1.2, .52), (-.3, .52), (.3, .55), (1.05, .68), (2.02, .6)], inset=.16,
    front=[2.04, 2.13, 2.17, 2.2, 2.13], rear=[-2.08, -2.14, -2.13, -2.16, -2.08], bow=(.34, .16), screen=(.95, .07), side=(-.62, .7),
    deck=[(-.4, -1.05), (.4, -1.05), (.34, -1.7), (-.34, -1.7)], slats=4, blade=True,
    head=[(.5, .69), (.52, .6), (.9, .62), (.9, .74)], rake=1.0, tails=[[(.46, .84), (.9, .86), (.9, .74), (.5, .72)]], rearpanel=[(-.8, .66), (.8, .66), (.72, .36), (-.72, .36)],
    mouth=[[(-.36, .62), (.36, .62), (.5, .42), (.34, .22), (-.34, .22), (-.5, .42)], [(-.84, .5), (-.58, .44), (-.5, .24), (-.76, .24)], [(.84, .5), (.58, .44), (.5, .24), (.76, .24)]], grille='rim',
    pipes=[(.56, .42), (-.56, .42)], spokes=(5, True), rim='rim', caliper='red')
CARS['porsche'] = dict(
    r=.345, wz=(1.28, -1.17), zs=(-2.14, 2.06), yc=[(-2.14, .8), (-1.7, .96), (-1.1, 1.15), (-.5, 1.275), (-.05, 1.29), (.3, 1.23), (.7, 1.03), (1.0, .91), (1.5, .82), (2.06, .65)],
    yb=[(-2.14, .74), (-1.6, .9), (-1.0, .93), (-.3, .9), (.5, .885), (1.2, .9), (1.7, .82), (2.06, .65)],
    w=[(-2.14, .78), (-1.2, .935), (-.4, .87), (.4, .86), (1.28, .925), (1.75, .87), (2.06, .74)],
    xr=[(-2.14, .56), (-1.3, .5), (-.4, .53), (.3, .55), (.95, .6), (1.6, .46), (2.06, .44)], inset=.12, power=2.3,
    front=[2.1, 2.2, 2.24, 2.27, 2.2], rear=[-2.18, -2.23, -2.24, -2.27, -2.18], bow=(.48, .34), screen=(.86, .17), side=(-1.0, .62), back=(-.62, -1.42), deckline=True,
    round_head=[(.63, .74, .125)], tails=[[(-.8, .78), (.8, .78), (.8, .735), (-.8, .735)]], rearpanel=[(-.7, .42), (.7, .42), (.62, .26), (-.62, .26)],
    mouth=[[(-.74, .4), (-.3, .4), (-.28, .22), (-.66, .22)], [(.74, .4), (.3, .4), (.28, .22), (.66, .22)], [(-.24, .32), (.24, .32), (.22, .2), (-.22, .2)]],
    pipes=[(.1, .34), (-.1, .34)], wing=(1.2, -2.02, .76, .28), spokes=(5, True), rim='black', caliper='red')
CARS['mercedes'] = dict(
    r=.35, wz=(1.42, -1.21), zs=(-2.08, 2.12), yc=[(-2.08, .92), (-1.7, 1.03), (-1.2, 1.18), (-.65, 1.275), (-.25, 1.26), (.15, 1.1), (.5, .96), (1.2, .9), (1.75, .83), (2.12, .74)],
    yb=[(-2.08, .86), (-1.5, .97), (-.8, .92), (0, .88), (.8, .87), (1.45, .88), (1.85, .8), (2.12, .72)],
    w=[(-2.08, .82), (-1.25, .965), (-.5, .92), (.4, .91), (1.4, .955), (1.85, .92), (2.12, .82)],
    xr=[(-2.08, .58), (-1.4, .5), (-.6, .53), (0, .57), (.5, .66), (1.3, .6), (2.12, .56)], inset=.14,
    front=[2.14, 2.2, 2.23, 2.26, 2.2], rear=[-2.12, -2.2, -2.22, -2.25, -2.18], bow=(.4, .32), screen=(.46, -.2), side=(-1.35, .22), back=(-.95, -1.72),
    head=[(.5, .78), (.5, .67), (.76, .62), (.9, .72), (.88, .82)], rake=1.0, tails=[[(.34, .79), (.42, .72), (.86, .72), (.86, .82), (.44, .83)]], rearpanel=[(-.66, .42), (.66, .42), (.58, .26), (-.58, .26)],
    mouth=[[(-.3, .68), (.3, .68), (.5, .3), (-.5, .3)], [(-.86, .44), (-.6, .42), (-.58, .22), (-.76, .22)], [(.86, .44), (.6, .42), (.58, .22), (.76, .22)]], bars=11, power_bulge=True,
    vent=[(.86, .74), (.62, .72), (.62, .62), (.86, .6)], pipes=[(.44, .32), (-.44, .32)], spokes=(10, False), rim='black', caliper='yellow')
CARS['gtr'] = dict(
    r=.355, wz=(1.4, -1.38), zs=(-2.2, 2.16), yc=[(-2.2, 1.08), (-1.75, 1.12), (-1.2, 1.28), (-.6, 1.37), (-.1, 1.36), (.4, 1.18), (.82, 1.0), (1.5, .92), (2.16, .8)],
    yb=[(-2.2, 1.02), (-1.5, 1.03), (-.6, .97), (.3, .94), (1.0, .95), (1.5, .94), (1.9, .87), (2.16, .78)],
    w=[(-2.2, .87), (-1.4, .95), (-.4, .91), (.5, .905), (1.4, .945), (1.85, .93), (2.16, .85)],
    xr=[(-2.2, .7), (-1.4, .56), (-.5, .57), (.2, .6), (.85, .7), (2.16, .64)], inset=.11, power=4,
    front=[2.18, 2.26, 2.29, 2.33, 2.28], rear=[-2.22, -2.29, -2.29, -2.33, -2.26], bow=(.28, .12), screen=(.78, .05), side=(-1.25, .52), back=(-.9, -1.62), crease=(.6, .6),
    head=[(.54, .82), (.56, .7), (.72, .66), (.92, .74), (.92, .86)], rake=1.0, round_tail=[(.68, .86, .085), (.45, .86, .07)], rearpanel=[(-.7, .46), (.7, .46), (.62, .28), (-.62, .28)],
    mouth=[[(-.42, .74), (.42, .74), (.46, .3), (-.46, .3)], [(-.84, .44), (-.58, .44), (-.58, .26), (-.76, .26)], [(.84, .44), (.58, .44), (.58, .26), (.76, .26)]], mesh=[(.4, y / 100) for y in range(48, 74, 5)],
    pipes=[(.52, .36), (.34, .36), (-.34, .36), (-.52, .36)], wing=(1.28, -2.1, .8, .2), spokes=(10, False), rim='black', caliper='yellow')
CARS['rolls'] = dict(
    r=.4, wz=(1.82, -1.72), zs=(-2.76, 2.6), yc=[(-2.76, 1.02), (-2.2, 1.12), (-1.75, 1.3), (-1.2, 1.56), (-.6, 1.64), (.1, 1.62), (.6, 1.42), (1.02, 1.18), (1.8, 1.12), (2.6, 1.06)],
    yb=[(-2.76, .94), (-1.8, 1.05), (-.6, 1.06), (.6, 1.06), (1.6, 1.05), (2.6, .98)],
    w=[(-2.76, .84), (-1.8, .975), (0, .99), (1.7, .985), (2.3, .96), (2.6, .9)],
    xr=[(-2.76, .62), (-1.6, .62), (-.6, .63), (.2, .64), (1.0, .7), (2.6, .6)], inset=.08, power=5,
    front=[2.62, 2.68, 2.7, 2.72, 2.68], rear=[-2.78, -2.84, -2.85, -2.86, -2.8], bow=(.2, .2), screen=(.98, .28), side=(-1.42, .74), back=(-1.2, -1.95), pillar=-.3, sill=.24, crease=(.4, .3),
    head=[(.5, .9), (.5, .79), (.9, .79), (.9, .9)], rake=.5, tails=[[(.62, .94), (.62, .68), (.76, .68), (.78, .94)]],
    mouth=[[(-.36, 1.02), (.36, 1.02), (.36, .5), (-.36, .5)], [(-.7, .42), (.7, .42), (.66, .32), (-.66, .32)]], pantheon=True,
    pipes=[(.6, .32), (-.6, .32)], spokes=(7, False), rim='chrome', caliper='black', profile=.68)


def shell(c):
    r, wz, sill = c['r'], c['wz'], c.get('sill', .13)
    yc, yb, w, xr = (curve(c[k]) for k in ('yc', 'yb', 'w', 'xr'))
    z0, z1 = c['zs']
    # stations closer together at the ends; one of them on each point the middle line goes through
    zs = sorted({z0, z1, *[z for z, _ in c['yc'][1:-1]]})
    top = []
    for z in zs:
        cy, sy = yc(z), yb(z)
        up = max(0, cy - sy)
        yr = cy - .012 - .03 * min(1, up / .2)
        x = min(xr(z), w(z) - .12)
        glass = min(1, up / .15)
        top.append(dict(z=z, w=w(z), wi=max(x + .02, w(z) - .06 - c['inset'] * glass), xr=x, yb=sy, yr=yr, yc=cy))
    R = r + .028

    def bulge(x, y, z):
        for a in wz:
            d = math.hypot(z - a, y - r)
            if abs(x) > .5 and d < R + .16:
                k = max(0, 1 - max(0, d - R) / .11)
                x += math.copysign(.016 * k * k * (3 - 2 * k), x)
        if c.get('power_bulge') and z > .4 and y > .7:
            y += .02 * math.exp(-((abs(x) - .3) / .07) ** 2) * min(1, (z - .4) * 3) * min(1, max(0, 2.2 - z) * 3)
        return x, y, z
    k5, k0 = c.get('crease', (.45, .3))
    b = Body(top, [(.2, .008), (.48, -.012), (.78, .0), (1, -.05)], c['front'], c['rear'], sill, *c['bow'], power=c.get('power', 2.8),
             bulge=bulge, crease=[('col', 5, k5), ('col', 3, .3), ('level', 0, k0), ('level', 2, .3)])

    # ---- glass, worked out from the curves
    foot, head = c['screen']
    lo, hi = yc(foot) + .035, yc(head) - .02
    screen = [(-(xr(foot) - .02), lo), (xr(foot) - .02, lo), (xr(head) - .045, hi), (-(xr(head) - .045), hi)]
    attempt(b.inlay, [prism(fillet(screen, .06), 'z', head - .12, 3)], .008, 'glass')
    if 'back' in c:
        a, e = c['back']
        rear = [(-(xr(e) - .03), yc(e) + .02), (xr(e) - .03, yc(e) + .02), (xr(a) - .05, yc(a) - .02), (-(xr(a) - .05), yc(a) - .02)]
        attempt(b.inlay, [prism(fillet(rear, .06), 'z', -3, a + .1)], .008, 'glass')
    zb, zf = c['side']
    roofline = lambda z: yc(z) - .042 - .03 * min(1, max(0, yc(z) - yb(z)) / .2)
    n = 9
    up = [(z, max(yb(z) + .05, roofline(z) - .012)) for z in [zb + (zf - zb) * i / n for i in range(n + 1)]]
    lowz = [zf + .06, (zb + zf) / 2, zb - .03]
    outline = up + [(z, yb(z) + .05) for z in lowz]
    windows = [outline]
    if 'pillar' in c:
        q = c['pillar']
        windows = [[(q - .04, yb(q) + .05), (zb - .03, yb(zb) + .05)] + [p for p in up if p[0] < q - .08] + [(q - .04, roofline(q) - .012)],
                   [(q + .04, roofline(q) - .012)] + [p for p in up if p[0] > q + .08] + [(zf + .06, yb(zf) + .05), (q + .04, yb(q) + .05)]]
    for win in windows:
        attempt(b.inlay, [prism(win, 'x', .3, 2)], .01, 'glass')
        attempt(b.inlay, [prism(win, 'x', -2, -.3)], .01, 'glass')
    if 'deck' in c:  # the engine under its cover
        attempt(b.inlay, [prism(fillet(c['deck'], .05), 'y', .8, 2)], .012, 'glass')

    # ---- lamps, grilles and scoops
    f0, r0 = c['front'][0], c['rear'][0]
    if 'head' in c:
        h = c['head']
        base = min(p[1] for p in h)
        reach = lambda p: f0 - .32 - c['bow'][0] * .85 - c['rake'] * (p[1] - base)
        for p in (h, mirrored(h)):
            attempt(b.inlay, [prism(fillet(p, .015), 'z', reach, 3)], .014, 'black' if c.get('eyes') else 'lamp')
    for t in c.get('tails', []):
        for p in ([t] if t[0][0] < 0 else [t, mirrored(t)]):
            attempt(b.inlay, [prism(fillet(p, .012), 'z', -3, r0 + .3 + c['bow'][1])], .008, 'tail', 'tail')
    for m in c.get('mouth', []):
        attempt(b.inlay, [prism(fillet(m, .02), 'z', f0 - .55, 3)], .045, 'black')
    if 'rearpanel' in c:
        attempt(b.inlay, [prism(fillet(c['rearpanel'], .03), 'z', -3, r0 + .35)], .03, 'black')
    for key, deep in (('intake', .05), ('vent', .03)):
        if key in c:
            for lohi in ((.4, 2), (-2, -.4)):
                attempt(b.inlay, [prism(fillet(c[key], .025), 'x', *lohi)], deep, 'black')

    # ---- wheel arches
    m = 24
    for z in wz:
        a = [(z + R * math.cos(i / m * math.pi), r + R * math.sin(i / m * math.pi)) for i in range(m + 1)] + [(z - R, -.2), (z + R, -.2)]
        for s in both:
            b.cut([prism(a, 'x', s * (w(z) - .3), s * (w(z) + .3))], 'dark')
    if 'ring' in c:  # the great curve round the door: all behind it is dark
        z, y, q = c['ring']
        ring = [(z + math.cos(a) * q, y - .02 + math.sin(a) * q * (.56 if math.sin(a) > 0 else .92)) for a in [math.radians(90 - i * 15) for i in range(13)]]
        for lohi in ((.4, 2), (-2, -.4)):
            attempt(b.inlay, [prism(ring, 'x', *lohi)], .004, 'black')
    if c.get('blade'):
        for side in both:
            q = [(-.64, .28), (-.6, yb(-.6) + .03), (-.86, yb(-.86) + .06), (-.92, .28)]
            attempt(b.inlay, [prism(q, 'x', *((.4, 2) if side > 0 else (-2, -.4)))], .006, 'dark')
    b.lighten(8000)
    if 'two_tone' in c:
        b.split(*c['two_tone'])
    b.finish()

    # ---- what is laid on it
    seam = lambda axis, pts, s, wd=.007, mat='black', lift=.0045, **k: attempt(b.ribbon, 'seam', axis, pts, wd, mat, s, lift, **k)
    for s in both:
        z2 = zf + .12
        doorend = c.get('pillar', None)
        back = zb + .12 if doorend is None else doorend
        seam('x', [(z2, yb(z2) - .035), (z2 + .02, .55), (z2 - .08, .24 + sill * .3), (back + .06, .24 + sill * .3), (back - .02, .55), (back, yb(back) - .03)], s)
        if doorend is not None:
            seam('x', [(back - .02, .3), (zb + .15, .34), (zb + .02, .8), (zb + .05, yb(zb) - .03)], s)
        for win in windows:
            seam('x', win, s, .012, closed=True, step=.05)
        p = attempt(b.hit, 'x', back + .18, yb(back) - .12, s)
        if p:
            box('handle', .012, .018, .15, p[0].x + s * .004, yb(back) - .12, back + .18, 'chrome' if WHAT == 'rolls' else 'dark', .005)
        # mirrors on their stalks
        mz, my = zf + .02, yb(zf) + .13
        x = w(zf)
        tube('stem', [(s * (x - .12), my - .12, mz + .04), (s * (x - .01), my - .03, mz)], .014, 'dark', 5)
        box('mirror', .17, .1, .1, s * (x + .03), my, mz, 'paint', .032, bseg=3)
        box('glass', .14, .075, .004, s * (x + .03), my, mz - .052, 'chrome', 0)
        # skirt
        box('skirt', .06, .06, wz[0] - wz[1] - 2 * R - .06, s * (w(0) - .045), sill + .01, (wz[0] + wz[1]) / 2, 'black', .015)
    x0 = xr(foot) + .04
    for s in both:
        seam('y', [(s * x0, foot + .02), (s * (x0 - .04), (foot + f0) / 2), (s * (x0 - .16), f0 - .3)], 1)
    seam('y', [(-(x0 - .16), f0 - .3), (0, f0 - .2), (x0 - .16, f0 - .3)], 1)
    seam('y', [(-(xr(foot) - .02), foot + .015), (0, foot + .05), (xr(foot) - .02, foot + .015)], 1, .04, 'black')
    box('floor', w(0) * 1.6, .05, wz[0] - wz[1] - 2 * R, 0, sill + .02, (wz[0] + wz[1]) / 2, 'black', 0)
    # splitter and diffuser
    zn = c['front'][-1]
    pts = [bow(i / 14, w(z1) - .02, zn + .05, zn - c['bow'][0] - .1, .75) for i in range(15)]
    mesh('splitter', [(x, sill - .015, z) for x, z in pts] + [(x, sill + .015, z) for x, z in pts], [tuple(range(15)), tuple(range(29, 14, -1))] + [(i, i + 1, i + 16, i + 15) for i in range(14)] + [(14, 0, 15, 29)], 'black')
    if WHAT != 'rolls':
        for x in (-.45, -.27, -.09, .09, .27, .45):
            box('fin', .012, .12, .3, x, sill + .05, c['rear'][-1] + .14, 'black', 0)
    for i in range(c.get('slats', 0)):
        z = c['deck'][0][1] - .12 - i * .16
        wd = c['deck'][0][0] * -.9
        attempt(b.ribbon, 'slat', 'y', [(-wd, z), (0, z + .05), (wd, z)], .07, 'black', 1, .02)

    # lights
    if 'head' in c:
        h = c['head']
        cx, cy = sum(p[0] for p in h) / len(h), sum(p[1] for p in h) / len(h)
        for s in both:
            attempt(b.ribbon, 'drl', 'z', [(s * (h[0][0] + .03), cy + .025), (s * (cx + .05), cy + .03)], .018, 'head', 1, .006)
            attempt(lamp, b, s * (cx - .06), cy - .02, .032, 'head', 1, -.004)
            attempt(lamp, b, s * (cx + .03), cy - .015, .028, 'head', 1, -.004)
    for x, y, q in c.get('round_head', []):
        for s in both:
            p, nrm = b.hit('z', s * x, y)
            # laid back with the wing, not upright
            ob = lathe('lamp', [(q, -.05), (q, .0), (q * .93, .012), (q * .6, .03), (0, .036)], 'lamp', (0, 0, 0), 'z', 24)
            inner = [lathe('lamp', [(q * .28, .0), (q * .28, .034), (0, .036)], 'head', (s * dx, dy, 0), 'z', 10) for dx, dy in ((-.045, .045), (.045, .045), (-.045, -.045), (.045, -.045))]
            tilt = (nrm + Vector((0, 0, .7))).normalized()
            rot = Vector(B(0, 0, 1)).rotation_difference(Vector(B(*tilt)))
            for o in [ob] + inner:
                for v in o.data.vertices:
                    v.co = rot @ v.co + Vector(B(p.x, p.y, p.z)) - rot @ Vector(B(0, 0, .004))
                o.data.update()
    for x, y, q in c.get('round_tail', []):
        for s in both:
            attempt(lamp, b, s * x, y, q * 1.18, 'black', -1, -.006)
            attempt(lamp, b, s * x, y, q, 'tail', -1, .004)
            attempt(lamp, b, s * x, y, q * .42, 'black', -1, .008)

    # grilles
    if c.get('horseshoe'):
        attempt(b.ribbon, 'ring', 'z', c['mouth'][0], .028, 'chrome', 1, .016, closed=False, step=.03)
    if c.get('grille'):
        attempt(b.ribbon, 'ring', 'z', c['mouth'][0], .022, c['grille'], 1, .02, closed=True, step=.04)
        for y in (.28, .34, .40, .46, .52, .58):
            attempt(b.ribbon, 'bar', 'z', [(-.33, y), (.33, y)], .008, 'rim', 1, .008)
    for i in range(c.get('bars', 0)):
        t = (i / (c['bars'] - 1)) * 2 - 1
        attempt(b.ribbon, 'bar', 'z', [(t * .29, .66), (t * .45, .33)], .014, 'chrome', 1, .012)
    for x, y in c.get('mesh', []):
        attempt(b.ribbon, 'bar', 'z', [(-x, y), (x, y)], .012, 'dark', 1, .01)
    if c.get('pantheon'):
        p, _ = b.hit('z', 0, .8)
        z = p.z + .035
        box('surround', .82, .06, .12, 0, 1.045, z - .02, 'chrome', .012)
        box('surround', .82, .035, .12, 0, .49, z - .02, 'chrome', .01)
        for s in both:
            box('surround', .05, .56, .12, s * .385, .765, z - .02, 'chrome', .012)
        for i in range(17):
            box('bar', .016, .53, .05, (i - 8) * .042, .765, z - .015, 'chrome', .004)
        tube('figure', [(0, 1.07, z - .03), (0, 1.13, z - .035), (0, 1.17, z + .02)], [.014, .012, .005], 'chrome', 6)
        for s in both:
            tube('figure', [(0, 1.14, z - .03), (s * .03, 1.15, z - .1)], [.01, .004], 'chrome', 5)
    if 'ring' in c:
        for s in both:
            attempt(b.ribbon, 'curve', 'x', [p for p in ring if p[1] < yb(p[0]) + .3 and p[1] > sill + .06], .03, 'chrome', s, .008, step=.04)
    if 'wing' in c:
        y, z, half, lift = c['wing']
        n = 10
        vs = []
        for i in range(n + 1):
            x = (i / n * 2 - 1) * half
            for dz, dy in ((-.16, .035), (.0, .012), (.15, -.012), (.15, -.026), (0, -.016), (-.16, .022)):
                vs.append((x, y + dy - .015 * (x / half) ** 2, z + dz))
        fs = [(i * 6 + k, i * 6 + (k + 1) % 6, i * 6 + 6 + (k + 1) % 6, i * 6 + 6 + k) for i in range(n) for k in range(6)] + [tuple(range(6)), tuple(range(n * 6 + 5, n * 6 - 1, -1))]
        mesh('wing', vs, fs, 'paint' if lift < .25 else 'black')
        if lift:
            for s in both:
                box('endplate', .012, .11, .34, s * half, y, z, 'black', .004)
                p = attempt(b.hit, 'y', s * half * .55, z + .08)
                if p:
                    tube('strut', [(s * half * .55, p[0].y - .02, z + .1), (s * half * .55, y - .02, z)], .018, 'black', 6)
    for x, y in c.get('pipes', []):
        p = attempt(b.hit, 'z', x, y, -1)
        if p:
            lathe('pipe', [(.052, .12), (.056, -.035), (.044, -.035), (.042, .06), (0, .06)], 'chrome', (x, y, p[0].z), 'z', 14)
    attempt(plate, b, .5 if 'rearpanel' in c and WHAT not in ('porsche', 'mercedes', 'gtr') else .58, -1)
    if WHAT not in ('bugatti', 'rolls'):
        attempt(plate, b, .3 if WHAT != 'lamborghini' else .42, 1)
    for z in wz:
        fat = .25 if z > 0 else .31
        for s in both:
            tyre(s * (w(z) + .008 - fat / 2), z, r, fat, s, *(c['spokes'][:1]), rim=c['rim'], caliper=c['caliper'], q=c.get('profile', .76), twin=c['spokes'][1])


# ---------------------------------------------------------------- the racing car
def loft(name, sections, mat, n=20, **kw):
    """rounded-square rings (z, middle x, middle y, half width, half height, squareness) joined up"""
    vs, fs = [], []
    for z, cx, cy, hw, hh, sq in sections:
        for k in range(n):
            a = k / n * math.tau
            c, s = math.cos(a), math.sin(a)
            vs.append((cx + math.copysign(abs(c) ** sq, c) * hw, cy + math.copysign(abs(s) ** sq, s) * hh, z))
    m = len(sections)
    for i in range(m - 1):
        for k in range(n):
            fs.append((i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k))
    fs += [tuple(range(n)), tuple(range(m * n - 1, (m - 1) * n - 1, -1))]
    return mesh(name, vs, fs, mat, smooth=50, **kw)


def blade(y, z, half, chord, tilt, mat, x=0.0, camber=.02, thick=.018):
    """one wing element"""
    vs = []
    prof = [(-.5, 0), (-.15, 1), (.25, .8), (.5, 0)]
    pts = [(t * chord, camber * k + thick * (.5 + .5 * k)) for t, k in prof] + [(t * chord, camber * k - thick * .3) for t, k in prof[::-1]]
    for s in (-1, 1):
        for dz, dy in pts:
            vs.append((x + s * half, y + dy - dz * math.sin(tilt), z + dz * math.cos(tilt)))
    n = len(pts)
    mesh('blade', vs, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], mat, smooth=30)


def f1():
    wf, wr, r = 1.72, -1.58, .355
    # nose and the tub he sits in
    loft('tub', [(2.62, 0, .3, .07, .035, .7), (2.35, 0, .34, .1, .06, .7), (1.9, 0, .42, .14, .1, .65), (1.45, 0, .5, .2, .14, .6), (1.0, 0, .53, .27, .17, .55), (.55, 0, .53, .33, .19, .5), (.1, 0, .52, .36, .2, .5), (-.35, 0, .52, .36, .22, .5), (-.6, 0, .5, .34, .22, .55)], 'paint')
    # the engine cover, down from the airbox behind his head
    loft('cover', [(-.36, 0, .86, .1, .12, .8), (-.5, 0, .82, .15, .2, .75), (-.9, 0, .7, .2, .28, .75), (-1.4, 0, .58, .19, .26, .75), (-1.9, 0, .48, .13, .16, .8), (-2.35, 0, .42, .07, .07, .8)], 'paint')
    loft('scoop', [(-.352, 0, .875, .075, .075, .9), (-.45, 0, .87, .06, .06, .9)], 'black', 14)
    mesh('fin', [(-.008, .9, -.9), (-.008, .92, -1.5), (-.008, .62, -1.95), (-.008, .5, -1.4), (.008, .9, -.9), (.008, .92, -1.5), (.008, .62, -1.95), (.008, .5, -1.4)], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], 'paint')
    for s in both:
        loft('pod', [(.42, s * .56, .47, .22, .15, .5), (.3, s * .58, .46, .26, .18, .5), (-.2, s * .57, .42, .27, .19, .55), (-.8, s * .48, .35, .24, .17, .6), (-1.35, s * .3, .28, .16, .12, .7), (-1.75, s * .2, .24, .08, .07, .8)], 'paint')
        loft('mouth', [(.43, s * .56, .48, .19, .11, .5), (.3, s * .57, .47, .15, .09, .5)], 'black', 16)
        # suspension
        for z, inner, y0 in ((wf, .15, .5), (wr, .14, .42)):
            for dz in (-.28, .22):
                tube('arm', [(s * inner, y0, z + dz), (s * .68, .46, z)], .012, 'black', 5)
                tube('arm', [(s * inner, y0 - .2, z + dz), (s * .68, .24, z)], .012, 'black', 5)
            tube('axle', [(s * .12, r, z), (s * .72, r, z)], .025, 'black', 6)
        # mirrors
        tube('stem', [(s * .33, .68, .42), (s * .52, .76, .42)], .01, 'black', 5)
        box('mirror', .17, .065, .06, s * .58, .78, .42, 'paint', .02)
        box('glass', .14, .045, .004, s * .58, .78, .388, 'chrome', 0)
        # front wing endplates, rear wing endplates
        box('endplate', .014, .17, .52, s * .97, .19, 2.42, 'black', .005)
        box('endplate', .014, .5, .5, s * .5, .73, -2.34, 'paint', .01)
        tyre(s * .815, wf, r, .3, s, 8, 'black', 'red', .7)
        tyre(s * .795, wr, r, .4, s, 8, 'black', 'red', .7)
        for z, x, h in ((wf, .815, .15), (wr, .795, .2)):  # the coloured band on the tyre
            lathe('band', [(r * .9, 0), (r * .82, .004)], 'yellow', (s * (x + h * .985), r, z), 'x', 28, s, cap=False)
    # floor
    mesh('floor', [(-.2, .07, 1.1), (.2, .07, 1.1), (.72, .07, .35), (.78, .07, -1.0), (.5, .07, -1.9), (.45, .16, -2.3), (-.45, .16, -2.3), (-.5, .07, -1.9), (-.78, .07, -1.0), (-.72, .07, .35)], [tuple(range(10))], 'black', solid=.035, offset=1)
    for k in both:
        mesh('under', [(k * .2, .1, 1.0), (k * .7, .1, .3), (k * .76, .1, -1.0), (k * .5, .1, -1.9), (k * .2, .1, -1.9)], [(0, 1, 2, 3, 4) if k < 0 else (4, 3, 2, 1, 0)], 'black', solid=.02)
    # wings
    for i, (y, z, ch, t) in enumerate(((.13, 2.6, .24, .1), (.17, 2.42, .2, .28), (.215, 2.26, .17, .45))):
        blade(y, z, .97, ch, t, 'black' if i == 0 else 'paint')
    for s in both:
        box('pylon', .02, .16, .22, s * .1, .22, 2.48, 'paint', .005)
        box('post', .02, .5, .12, s * .06, .6, -2.2, 'black', .005)
    blade(.86, -2.28, .495, .3, .2, 'black')
    blade(.95, -2.46, .495, .2, .6, 'paint')
    blade(.42, -2.36, .4, .2, .25, 'black')
    # cockpit, halo, wheel, light
    loft('hole', [(.36, 0, .705, .1, .014, .7), (.2, 0, .712, .2, .02, .6), (-.15, 0, .725, .23, .022, .6), (-.36, 0, .735, .18, .02, .6)], 'black', 18)
    tube('halo', [(s * .27, y, z) for s, y, z in ((-1, .74, -.42), (-1.06, .88, -.2), (-.86, .95, .12), (-.42, .95, .32), (0, .945, .4), (.42, .95, .32), (.86, .95, .12), (1.06, .88, -.2), (1, .74, -.42))], .024, 'black', 8)
    tube('halo', [(0, .945, .4), (0, .82, .5), (0, .7, .56)], [.022, .02, .026], 'black', 8)
    box('steer', .24, .11, .03, 0, .73, .24, 'black', .012, rx=-.3)
    loft('screen', [(.56, 0, .7, .14, .02, .8), (.5, 0, .725, .15, .02, .8)], 'dark', 12)
    box('light', .1, .1, .03, 0, .32, -2.42, 'tail', .008)
    tube('pipe', [(0, .55, -1.9), (0, .55, -2.12)], .055, 'chrome', 12)
    for s in both:  # there have to be some to drive on a road
        box('head', .09, .035, .03, s * .17, .52, 1.4, 'head', .008)


if WHAT == 'f1':
    f1()
else:
    shell(CARS[WHAT])
V = [(4.6, 1.9, 5.2), (-4.6, 2.2, -5.2), (8.2, 1.1, 0), (0, 1.3, 8)]
export(WHAT, args[0], args[1] if len(args) > 1 else None, V, (0, .62, 0), 1.2)
