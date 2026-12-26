# Source: https://en.wikipedia.org/wiki/Flat_Display_Mounting_Interface - VESA MIS-D 75x75 and 100x100 M4 patterns, edge patterns 50x75 / 50x100 with 10 mm edge distance, 5 mm bracket hole, 10 mm max screw depth; https://www.printables.com/model/93976-parametric-gopro-attachments - GoPro prong 3.02 mm, gap 3.12 mm, 5.09 mm bolt hole; cross-check https://qidi3d.com/blogs/print-lab/gopro-mounts-cyclists (3.0 mm prong, 3.1-3.5 mm gap, 5.0 mm hole, M5 thumbscrew)
from build123d import *

meta(
    name="vesa-100x100-gopro-2-prong-plate",
    license="CC0-1.0",
    title="VESA 100x100 plate with GoPro 2-prong mount",
    description="VESA MIS-D 100x100 mm plate with M4 holes and a GoPro-style 2-prong base (3.02 mm prongs, 3.12 mm gap, 5.09 mm bolt hole), 120 mm square with a cross-braced ring window. Knobs: thickness, clearance, prong direction.",
    tags=["vesa gopro 2 prong mount", "gopro monitor mount plate", "action camera vesa adapter", "vesa 100 gopro adapter"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=3400,
)

thick = param("thick", 4, label="Plate thickness", unit="mm", min=3, max=10, step=0.5)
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

t = thick
plate = blk(-60, -60, 0, 120, 120, t) - blk(-35, -35, -1, 70, 70, t + 2) + cyl(16, t, 0, 0, 0)
plate += blk(-60, -6, 0, 120, 12, t) + blk(-6, -60, 0, 12, 120, t)
for hx, hy in [(-50, -50), (50, -50), (-50, 50), (50, 50)]:
    plate -= cyl((4.5 + cl) / 2, t + 2, hx, hy, -1)
part = plate + prongs(2, t, int(angle))
emit_part("vesa-100x100-gopro-2-prong-plate", part, color=col)
