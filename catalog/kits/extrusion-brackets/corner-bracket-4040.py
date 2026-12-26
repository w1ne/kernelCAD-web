# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm; 2020/2040 slot pitch 20 mm
from build123d import *

meta(
    name="corner-bracket-4040",
    license="CC0-1.0",
    title="4040 corner bracket L bracket heavy duty",
    description="40 x 40 mm heavy right-angle corner bracket for 4040 profile, two M8 9 mm holes per leg at 20 mm pitch along the profile. Knobs: leg thickness, M6 or M8 screw, side ribs.",
    tags=['4040 corner bracket', '4040 L bracket', 'heavy duty extrusion bracket', '40 series bracket'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 5, label="Leg thickness", unit="mm", min=4, max=10, step=0.5)
screw = param("screw", "M8", choices=['M6', 'M8'], label="Screw size")
rib = param("rib", "none", choices=['none', 'side ribs'], label="Corner ribs")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M6': 6.6, 'M8': 9.0}[screw]
S = 40
L = S + t
p = blk(-20.0, 0, 0, 20.0, L, t) + blk(-20.0, 0, 0, 20.0, t, L)
for x in (0,):
    for y in (10, 30):
        p -= zh(x, t + y, 0, d) + yh(x, 0, t + y, d, 3 * t)
if rib == "side ribs":
    for x in (-20.0, 17.0):
        p += web(x, 3, [(t - 0.5, t - 0.5), (t + 0.7 * S, t - 0.5), (t - 0.5, t + 0.7 * S)])
emit_part("corner-bracket-4040", p, color=colour)
