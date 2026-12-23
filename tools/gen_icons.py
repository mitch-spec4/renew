"""Draws the launcher icons for both apps: PNGs for older phones, vectors for adaptive icons.
Usage: python3 gen_icons.py <app> <res_dir>   (app is gawa or renew)"""
import math, os, sys
from PIL import Image, ImageDraw

APP, RES = sys.argv[1], sys.argv[2]
SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
COL = {"gawa": ("#2F5BFF", "#FF4D8D"), "renew": ("#5B3DF5", "#FFD166")}[APP]


def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def draw_fg(d, s, ox=0, oy=0):
    """Draws the symbol on a 108-unit grid scaled by s."""
    W = (255, 255, 255, 255)
    acc = hexrgb(COL[1]) + (255,)
    P = lambda x, y: (ox + x * s, oy + y * s)
    if APP == "gawa":
        # a plate split into shares, one share pulled out
        c, r = 54, 25
        d.pieslice([P(c - r, c - r), P(c + r, c + r)], -10, 280, fill=W)
        dx, dy = 5 * math.cos(math.radians(-55)), 5 * math.sin(math.radians(-55))
        d.pieslice([P(c - r + dx, c - r + dy), P(c + r + dx, c + r + dy)], 280, 350, fill=acc)
        for ang in (100, 190):
            a = math.radians(ang)
            d.line([P(c, c), P(c + r * math.cos(a), c + r * math.sin(a))], fill=hexrgb(COL[0]) + (255,), width=max(1, int(2.6 * s)))
    else:
        # circular renew arrow around a check mark
        c, r, w = 54, 22, 6.5
        d.arc([P(c - r, c - r), P(c + r, c + r)], 40, 330, fill=W, width=max(1, int(w * s)))
        a = math.radians(330)
        tip = (c + r * math.cos(a), c + r * math.sin(a))
        d.polygon([P(tip[0] + 9, tip[1] + 1), P(tip[0] - 7, tip[1] + 3), P(tip[0] + 2, tip[1] - 12)], fill=W)
        d.line([P(44, 55), P(51, 62), P(65, 46)], fill=acc, width=max(1, int(6 * s)), joint="curve")


def legacy_png(px):
    big = px * 8
    im = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = big * 0.04
    d.rounded_rectangle([pad, pad, big - pad, big - pad], radius=big * 0.22, fill=hexrgb(COL[0]) + (255,))
    s = (big - 2 * pad) / 72.0  # 72 units of the 108 grid fill the tile
    draw_fg(d, s, ox=pad - 18 * s, oy=pad - 18 * s)
    return im.resize((px, px), Image.LANCZOS)


def fg_png(px):
    big = px * 8
    im = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw_fg(ImageDraw.Draw(im), big / 108.0)
    return im.resize((px, px), Image.LANCZOS)


for dens, px in SIZES.items():
    d = os.path.join(RES, "mipmap-" + dens)
    os.makedirs(d, exist_ok=True)
    legacy_png(px).save(os.path.join(d, "ic_launcher.png"))
    fg_png(int(px * 108 / 48)).save(os.path.join(d, "ic_launcher_fg.png"))

d = os.path.join(RES, "mipmap-anydpi-v26")
os.makedirs(d, exist_ok=True)
open(os.path.join(d, "ic_launcher.xml"), "w").write(
    '<?xml version="1.0" encoding="utf-8"?>\n'
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
    '  <background android:drawable="@color/brand"/>\n'
    '  <foreground android:drawable="@mipmap/ic_launcher_fg"/>\n'
    '  <monochrome android:drawable="@mipmap/ic_launcher_fg"/>\n'
    '</adaptive-icon>\n')
# a preview for people to look at
legacy_png(512).save(os.path.join(RES, "..", "icon-preview.png"))
print("icons done for", APP)
