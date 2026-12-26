# Source: https://www.printables.com/model/93976-parametric-gopro-attachments - GoPro prong 3.02 mm, gap 3.12 mm, 5.09 mm bolt hole; cross-check https://qidi3d.com/blogs/print-lab/gopro-mounts-cyclists (3.0 mm prong, 3.1-3.5 mm gap, 5.0 mm hole, M5 thumbscrew); ISO 1222 tripod connections via https://en.wikipedia.org/wiki/Tripod_(photography) - 1/4-20 UNC and 3/8-16 UNC camera threads
from build123d import *

meta(
    name="gopro-2-prong-to-1-4-20-adapter",
    license="CC0-1.0",
    title="GoPro 2-prong to 1/4-20 tripod adapter (square)",
    description="Square adapter from a GoPro 2-prong mount to a 1/4-20 tripod screw: 28 mm base with 6.6 mm clearance or 5.1 mm tap pilot, 3.02 mm prongs with 5.09 mm bolt hole. Knobs: base height, hole style, prong direction.",
    tags=["gopro 2 prong to 1/4 adapter", "gopro tripod screw adapter", "1/4-20 gopro 2 finger", "gopro tripod mount"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=1800,
)

base = param("base", 8, label="Base height", unit="mm", min=6, max=20, step=1)
hole = param("hole", "clearance", choices=["clearance", "tap pilot"], label="Hole style")
angle = param("angle", "0", choices=["0", "90"], label="Prong direction (deg)")
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def prongs(n, zb, deg=0, x=0, y=0):
    # GoPro-style prongs: 3.02 mm thick, 3.12 mm gaps, 5.09 mm bolt hole, 7.65 mm tip radius
    t, g, r = 3.02, 3.12, 7.65
    zc = zb + 9.0
    s = None
    for i in range(n):
        px = (i - (n - 1) / 2) * (t + g)
        p = blk(px - t / 2, -r, zb - 0.5, t, 2 * r, zc - zb + 0.5) + Pos(px, 0, zc) * Rot(Y=90) * Cylinder(r, t)
        s = p if s is None else s + p
    s -= Pos(0, 0, zc) * Rot(Y=90) * Cylinder(2.545, 40)
    return Pos(x, y, 0) * Rot(Z=deg) * s

hd = 6.6 if hole == "clearance" else 5.1
part = (blk(-14, -14, 0, 28, 28, base) + prongs(2, base, int(angle))) - cyl(hd / 2, base - 1, 0, 0, -1)
emit_part("gopro-2-prong-to-1-4-20-adapter", part, color=col)
