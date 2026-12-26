# Source: https://www.printables.com/model/93976-parametric-gopro-attachments - GoPro prong 3.02 mm, gap 3.12 mm, 5.09 mm bolt hole; cross-check https://qidi3d.com/blogs/print-lab/gopro-mounts-cyclists (3.0 mm prong, 3.1-3.5 mm gap, 5.0 mm hole, M5 thumbscrew)
from build123d import *

meta(
    name="gopro-3-prong-flat-base",
    license="CC0-1.0",
    title="GoPro 3-prong flat mount base",
    description="GoPro-style 3-prong mount base on a 30 x 50 mm flat plate, 3.02 mm prongs, 3.12 mm gaps, 5.09 mm bolt hole for an M5 thumbscrew, two M3 screw holes. Knobs: plate thickness, clearance, prong direction.",
    tags=["gopro 3 prong base", "gopro flat mount", "gopro mount screw base", "action camera mount base"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=2900,
)

thick = param("thick", 4, label="Plate thickness", unit="mm", min=3, max=8, step=0.5)
cl = param("cl", 0, label="Hole clearance", unit="mm", min=0, max=0.6, step=0.1)
angle = param("angle", "0", choices=["0", "90"], label="Prong direction (deg)")
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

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

plate = blk(-15, -25, 0, 30, 50, thick)
for hy in (-19, 19):
    plate -= cyl((3.4 + cl) / 2, thick + 2, 0, hy, -1)
part = plate + prongs(3, thick, int(angle))
emit_part("gopro-3-prong-flat-base", part, color=col)
