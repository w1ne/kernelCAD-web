# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm; floor hole M8 9 mm, M10 11 mm
from build123d import *

meta(
    name="foot-bracket-2020",
    license="CC0-1.0",
    title="2020 foot bracket floor mount for aluminium extrusion",
    description="20 mm wide L foot bracket that bolts a 2020 profile to the floor, two 5.5 mm M5 holes at 20 mm pitch in the upright and two 9 mm M8 floor holes. Knobs: plate thickness, upright height, M4 or M5 screw.",
    tags=['2020 foot bracket', 'floor mount bracket 2020', 'extrusion leg foot'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 4, label="Plate thickness", unit="mm", min=3, max=8, step=0.5)
height = param("height", 60, label="Upright height", unit="mm", min=50, max=100, step=5)
screw = param("screw", "M5", choices=['M4', 'M5'], label="Screw size")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M4': 4.5, 'M5': 5.5}[screw]
W = 20
p = blk(-W / 2 - 16, -40, 0, W / 2 + 16, t, t) + blk(-W / 2, 0, 0, W / 2, t, height)
for x in (-W / 2, W / 2 - 3):
    p += web(x, 3, [(0.5, t - 0.5), (-30, t - 0.5), (0.5, 35)])
for i in range(2):
    p -= yh(0, 0, 15 + i * 20, d, 3 * t)
for x in (-W / 2 - 8, W / 2 + 8):
    p -= zh(x, -24, 0, 9.0)
emit_part("foot-bracket-2020", p, color=colour)
