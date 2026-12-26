# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm
from build123d import *

meta(
    name="end-cap-4040",
    license="CC0-1.0",
    title="4040 end cap plug for aluminium extrusion",
    description="40 x 40 mm end cap for 4040 profile with a cross plug sized to the slot: 8 mm for 80/20 40 series or 10 mm for Misumi HFS8. Knobs: flange thickness, plug depth, slot width.",
    tags=['4040 end cap', '40 series end cap', '4040 profile cover'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 2.5, label="Flange thickness", unit="mm", min=2, max=5, step=0.5)
depth = param("depth", 8, label="Plug depth", unit="mm", min=4, max=12, step=0.5)
slot = param("slot", "8 mm (80/20 40 series)", choices=['8 mm (80/20 40 series)', '10 mm (Misumi HFS8)'], label="Slot width")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

sw = float(slot.split()[0]) - 0.3
S = 40
a = S / 2 - 1.5
p = blk(-S / 2, -S / 2, 0, S / 2, S / 2, t)
p += blk(-sw / 2, -a, t, sw / 2, a, t + depth) + blk(-a, -sw / 2, t, a, sw / 2, t + depth)
emit_part("end-cap-4040", p, color=colour)
