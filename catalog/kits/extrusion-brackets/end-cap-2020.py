# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm
from build123d import *

meta(
    name="end-cap-2020",
    license="CC0-1.0",
    title="2020 end cap plug for aluminium extrusion",
    description="20 x 20 mm end cap for 2020 V-slot profile with a cross plug sized to the 6 mm slot (5.7 mm arms). Knobs: flange thickness, plug depth, slot width 6 or 5 mm.",
    tags=['2020 end cap', 'v-slot end cap', 'extrusion end cap 3d print'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 2.5, label="Flange thickness", unit="mm", min=2, max=5, step=0.5)
depth = param("depth", 8, label="Plug depth", unit="mm", min=4, max=12, step=0.5)
slot = param("slot", "6 mm (V-slot, Misumi 5)", choices=['6 mm (V-slot, Misumi 5)', '5 mm (80/20 20 series)'], label="Slot width")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

sw = float(slot.split()[0]) - 0.3
S = 20
a = S / 2 - 1.5
p = blk(-S / 2, -S / 2, 0, S / 2, S / 2, t)
p += blk(-sw / 2, -a, t, sw / 2, a, t + depth) + blk(-a, -sw / 2, t, a, sw / 2, t + depth)
emit_part("end-cap-2020", p, color=colour)
