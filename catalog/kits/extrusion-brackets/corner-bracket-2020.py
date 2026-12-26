# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm; 2020/2040 slot pitch 20 mm
from build123d import *

meta(
    name="corner-bracket-2020",
    license="CC0-1.0",
    title="2020 corner bracket L bracket for aluminium extrusion",
    description="20 x 20 mm right-angle corner bracket for 2020 V-slot and T-slot profile, one 5.5 mm M5 hole per leg on the 10 mm slot centreline. Knobs: leg thickness, M4 or M5 screw, side ribs.",
    tags=['2020 corner bracket', '2020 L bracket', 'v-slot corner bracket', 'aluminium extrusion bracket'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 3, label="Leg thickness", unit="mm", min=2, max=6, step=0.5)
screw = param("screw", "M5", choices=['M4', 'M5'], label="Screw size")
rib = param("rib", "none", choices=['none', 'side ribs'], label="Corner ribs")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M4': 4.5, 'M5': 5.5}[screw]
S = 20
L = S + t
p = blk(-10.0, 0, 0, 10.0, L, t) + blk(-10.0, 0, 0, 10.0, t, L)
for x in (0,):
    for y in (10,):
        p -= zh(x, t + y, 0, d) + yh(x, 0, t + y, d, 3 * t)
if rib == "side ribs":
    for x in (-10.0, 7.0):
        p += web(x, 3, [(t - 0.5, t - 0.5), (t + 0.7 * S, t - 0.5), (t - 0.5, t + 0.7 * S)])
emit_part("corner-bracket-2020", p, color=colour)
