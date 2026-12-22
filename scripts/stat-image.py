#!/usr/bin/env python3
"""Menggambar tabel skill (ikon dari .github/skill) per pemain sebagai PNG.
Pemakaian: python3 stat-image.py spec.json folder_keluaran folder_ikon
spec.json: [{"file":"s0.png","rows":[{"skill":"overall","rank":"#4","xp":"1.234"}, ...]}]"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

spec = json.load(open(sys.argv[1], encoding="utf-8"))
out = sys.argv[2]
icons_dir = sys.argv[3]
os.makedirs(out, exist_ok=True)

FONTS = ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", "/usr/share/fonts/dejavu/DejaVuSans.ttf"]
BOLD = ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf"]

def font(paths, size):
    for p in paths:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    try:
        return ImageFont.load_default(size)
    except TypeError:
        return ImageFont.load_default()

S = 2
W, RH = 560, 34
f_n, f_b, f_h = font(FONTS, 16 * S), font(BOLD, 16 * S), font(BOLD, 13 * S)

def star(d, cx, cy, r, fill):
    import math
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.45
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=fill)

def text(d, xy, s, f, fill, anchor="lm"):
    d.text(xy, s, font=f, fill=fill, anchor=anchor)

for item in spec:
    rows = item["rows"]
    H = RH * (len(rows) + 1) + 14
    im = Image.new("RGB", (W * S, H * S), (43, 45, 49))
    d = ImageDraw.Draw(im, "RGBA")
    d.rectangle((0, 0, W * S, RH * S), fill=(255, 255, 255, 18))
    text(d, (52 * S, RH * S // 2), "SKILL", f_h, (181, 186, 193))
    text(d, (360 * S, RH * S // 2), "RANK", f_h, (181, 186, 193), "rm")
    text(d, ((W - 18) * S, RH * S // 2), "XP", f_h, (181, 186, 193), "rm")
    for i, r in enumerate(rows):
        y = RH * (i + 1)
        cy = (y + RH / 2) * S
        if i % 2 == 0:
            d.rectangle((0, y * S, W * S, (y + RH) * S), fill=(255, 255, 255, 9))
        s = r["skill"]
        p = os.path.join(icons_dir, s + ".png")
        if s != "overall" and os.path.exists(p):
            ic = Image.open(p).convert("RGBA").resize((24 * S, 24 * S), Image.LANCZOS)
            im.paste(ic, (16 * S, int(cy - 12 * S)), ic)
        elif s == "overall":
            star(d, 28 * S, cy, 11 * S, (251, 191, 36))
        else:
            d.ellipse((16 * S, cy - 12 * S, 40 * S, cy + 12 * S), fill=(99, 102, 241))
            text(d, (28 * S, cy), s[:1].upper(), f_b, (255, 255, 255), "mm")
        text(d, (52 * S, cy), s.capitalize(), f_b, (255, 255, 255))
        text(d, (360 * S, cy), r["rank"], f_b, (165, 180, 252), "rm")
        text(d, ((W - 18) * S, cy), r["xp"], f_b, (233, 237, 248), "rm")
    im.save(os.path.join(out, item["file"]), optimize=True)
print(f"{len(spec)} gambar dibuat")
