#!/usr/bin/env python3
"""Generate the app icons (a barbell on a dark tile). Usage: python3 tools/make_icons.py"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BG, FG = (15, 17, 21), (200, 240, 60)


def draw(size, scale, rounded):
    s = 4  # supersample
    n = size * s
    im = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if rounded:
        d.rounded_rectangle([0, 0, n - 1, n - 1], radius=int(n * 0.22), fill=BG)
    else:
        d.rectangle([0, 0, n, n], fill=BG)
    c = n / 2
    u = n * scale / 100  # 100-unit design grid

    def rr(x0, y0, x1, y1, r):
        d.rounded_rectangle([c + x0 * u, c + y0 * u, c + x1 * u, c + y1 * u], radius=r * u, fill=FG)

    rr(-30, -4, 30, 4, 2)        # bar
    rr(-27, -22, -17, 22, 4)     # inner plates
    rr(17, -22, 27, 22, 4)
    rr(-39, -13, -31, 13, 3.5)   # outer plates
    rr(31, -13, 39, 13, 3.5)
    return im.resize((size, size), Image.LANCZOS)


os.makedirs(os.path.join(ROOT, "icons"), exist_ok=True)
draw(192, 0.82, True).save(os.path.join(ROOT, "icons", "icon-192.png"))
draw(512, 0.82, True).save(os.path.join(ROOT, "icons", "icon-512.png"))
draw(512, 0.60, False).save(os.path.join(ROOT, "icons", "icon-maskable-512.png"))
print("icons written")
