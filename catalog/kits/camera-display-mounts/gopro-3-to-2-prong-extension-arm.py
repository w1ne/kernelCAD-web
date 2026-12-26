# Source: https://www.printables.com/model/93976-parametric-gopro-attachments - GoPro prong 3.02 mm, gap 3.12 mm, 5.09 mm bolt hole; cross-check https://qidi3d.com/blogs/print-lab/gopro-mounts-cyclists (3.0 mm prong, 3.1-3.5 mm gap, 5.0 mm hole, M5 thumbscrew)
from build123d import *

meta(
    name="gopro-3-to-2-prong-extension-arm",
    license="CC0-1.0",
    title="GoPro 3-prong to 2-prong extension arm",
    description="GoPro-style extension arm with a 3-prong base on one end and a 2-prong base on the other at 90 degrees, 3.02 mm prongs, 3.12 mm gaps, 5.09 mm bolt holes. Knobs: arm length, arm thickness, arm width.",
    tags=["gopro extension arm", "gopro 3 prong to 2 prong adapter", "gopro offset mount", "action camera extension"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=3300,
)

length = param("length", 70, label="Arm length", unit="mm", min=40, max=140, step=5)
thick = param("thick", 8, label="Arm thickness", unit="mm", min=5, max=14, step=1)
width = param("width", 20, label="Arm width", unit="mm", min=16, max=30, step=1)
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

arm = blk(-length / 2 - 11, -width / 2, 0, length + 22, width, thick)
part = arm + prongs(3, thick, 0, -length / 2) + prongs(2, thick, 90, length / 2)
emit_part("gopro-3-to-2-prong-extension-arm", part, color=col)
