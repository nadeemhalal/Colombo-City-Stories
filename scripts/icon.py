"""Draws the game's icon, a red tuk-tuk from the front against a Colombo sunset: python scripts/icon.py
With the picture made by scripts/blender/fist.py after it, it makes the fist at the top left of the screen instead."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'public' / 'icons'
K = 20  # drawn on a grid of 64, at 20 dots a step, then shrunk


def icon(rounded: bool, small: bool) -> Image.Image:
    n = 64 * K
    top, low = (58, 24, 84), (255, 150, 50)
    im = Image.new('RGBA', (n, n))
    d = ImageDraw.Draw(im)
    for y in range(n):
        t = (y / n) ** 0.9
        d.line([(0, y), (n, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, low)) + (255,))

    def box(x0, y0, x1, y1, c, r=0.0):
        d.rounded_rectangle([x0 * K, y0 * K, x1 * K, y1 * K], r * K, c)

    def poly(c, *p):
        d.polygon([(x * K, y * K) for x, y in p], c)

    def dot(x, y, r, c):
        d.ellipse([(x - r) * K, (y - r) * K, (x + r) * K, (y + r) * K], c)

    red, dark, ink, glass, light = '#d3202b', '#8f1019', '#1b1220', '#a9dcec', '#fff0b0'
    dot(32, 30, 25, '#ffc24a')
    box(0, 54, 64, 64, ink)
    # wheels: two behind, one in front
    box(10, 47, 17, 59, '#0c080f', 2); box(47, 47, 54, 59, '#0c080f', 2)
    # roof and body
    poly(ink, (17, 9), (47, 9), (54, 32), (10, 32))
    box(14, 6, 50, 13, ink, 3.5)
    poly(glass, (19, 15), (45, 15), (49, 30), (15, 30))
    if not small:
        poly('#d8f1f8', (23, 15), (29, 15), (24, 30), (17, 30))
        d.line([(32 * K, 15 * K), (32 * K, 30 * K)], ink, round(1.3 * K))
    box(8, 30, 56, 52, red, 5)
    box(8, 46, 56, 52, dark, 3)
    # the nose, its lamp and the front wheel
    poly(dark, (24, 30), (40, 30), (43, 52), (21, 52))
    box(28, 47, 36, 61, '#0c080f', 2.5)
    poly(red, (25.5, 30), (38.5, 30), (41, 49), (23, 49))
    for x in (15.5, 48.5):
        dot(x, 38, 5 if small else 4.2, ink); dot(x, 38, 4 if small else 3.2, light)
    if not small:
        dot(32, 37, 3.2, '#f6c530')
        box(27.5, 43.5, 36.5, 46.5, '#f4f0e6', 0.6)
    if rounded:
        m = Image.new('L', (n, n))
        ImageDraw.Draw(m).rounded_rectangle([0, 0, n - 1, n - 1], 13 * K, 255)
        im.putalpha(m)
    return im


OUT.mkdir(exist_ok=True)
if len(sys.argv) > 1:
    im = Image.open(sys.argv[1]).convert('RGBA').crop((74, 78, 342, 346))
    im = ImageEnhance.Contrast(ImageEnhance.Brightness(im).enhance(1.12)).enhance(1.15)
    # a thin dark edge, so that the hand stands out at any size
    edge = Image.new('RGBA', im.size, (34, 16, 20, 255))
    edge.putalpha(im.getchannel('A').filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(1)))
    Image.alpha_composite(edge, im).resize((160, 160), Image.LANCZOS).save(OUT / 'fist.webp', quality=88, method=6)
    sys.exit()
icon(True, True).resize((32, 32), Image.LANCZOS).save(OUT / 'icon-32.png', optimize=True)
icon(True, False).resize((192, 192), Image.LANCZOS).save(OUT / 'icon-192.png', optimize=True)
# iPhones round the corners themselves, and show see-through parts as black
icon(False, False).convert('RGB').resize((180, 180), Image.LANCZOS).save(OUT / 'apple-touch-icon.png', optimize=True)
