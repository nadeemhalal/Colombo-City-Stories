"""Makes the game's icons from the picture of the tuk-tuk, scripts/art/tuktuk.webp: python scripts/icon.py"""
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / 'public' / 'icons'
OUT.mkdir(exist_ok=True)


def tuktuk(size: int, fill: float, behind=None) -> Image.Image:
    """the tuk-tuk in the middle of a square, `fill` of it wide"""
    art = Image.open(ROOT / 'art' / 'tuktuk.webp').convert('RGBA')
    # (faint specks round it don't count)
    solid = art.getchannel('A').point(lambda a: 255 if a > 100 else 0).filter(ImageFilter.MinFilter(5))
    x0, y0, x1, y1 = solid.getbbox()
    art = art.crop((x0 - 2, y0 - 2, x1 + 2, y1 + 2))
    k = size * fill / max(art.size)
    art = art.resize((round(art.width * k), round(art.height * k)), Image.LANCZOS)
    im = Image.new('RGBA', (size, size))
    if behind:
        top, low = behind
        for y in range(size):
            im.paste(tuple(round(a + (b - a) * y / size) for a, b in zip(top, low)) + (255,), (0, y, size, y + 1))
    im.alpha_composite(art, ((size - art.width) // 2, (size - art.height) // 2))
    return im


small = tuktuk(32, 1)
small.filter(ImageFilter.UnsharpMask(0.6, 60, 0)).save(OUT / 'icon-32.png', optimize=True)
tuktuk(192, 1).save(OUT / 'icon-192.png', optimize=True)
# iPhones round the corners themselves, and show see-through parts as black: a sunset behind it
tuktuk(180, 0.86, ((70, 30, 96), (255, 158, 60))).convert('RGB').save(OUT / 'apple-touch-icon.png', optimize=True)
