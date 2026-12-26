# Source: https://www.printables.com/model/93976-parametric-gopro-attachments - GoPro prong 3.02 mm, gap 3.12 mm, 5.09 mm bolt hole; cross-check https://qidi3d.com/blogs/print-lab/gopro-mounts-cyclists (3.0 mm prong, 3.1-3.5 mm gap, 5.0 mm hole, M5 thumbscrew)
from build123d import *

meta(
    name="gopro-2-prong-round-base",
    license="CC0-1.0",
    title="GoPro 2-prong round mount base",
    description="GoPro-style 2-prong mount base on a 44 mm round plate, 3.02 mm prongs, 3.12 mm gap, 5.09 mm bolt hole, two M3 holes. Knobs: plate thickness, clearance, plate diameter.",
    tags=["gopro 2 prong base", "gopro round mount base", "gopro 2 finger mount", "action camera round base"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=2600,
)

thick = param("thick", 4, label="Plate thickness", unit="mm", min=3, max=8, step=0.5)
cl = param("cl", 0, label="Hole clearance", unit="mm", min=0, max=0.6, step=0.1)
dia = param("dia", 44, label="Plate diameter", unit="mm", min=36, max=60, step=2)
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

plate = cyl(dia / 2, thick)
for hx in (-15, 15):
    plate -= cyl((3.4 + cl) / 2, thick + 2, hx, 0, -1)
part = plate + prongs(2, thick, 90)
emit_part("gopro-2-prong-round-base", part, color=col)
