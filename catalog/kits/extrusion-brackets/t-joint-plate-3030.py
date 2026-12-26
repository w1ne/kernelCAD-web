# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm; plate holes on 20 mm slot pitch
from build123d import *

meta(
    name="t-joint-plate-3030",
    license="CC0-1.0",
    title="3030 T joint plate flat T bracket",
    description="90 x 75 mm flat T plate for 3030 profile with 8 mm slot, five 6.6 mm M6 holes on the 30 mm centreline pitch. Knobs: plate thickness, M5 or M6 screw, corners.",
    tags=['3030 T plate', '3030 T joint plate', '30 series flat bracket'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 4, label="Plate thickness", unit="mm", min=3, max=8, step=0.5)
screw = param("screw", "M6", choices=['M5', 'M6'], label="Screw size")
corners = param("corners", "square", choices=['square', 'chamfered'], label="Corners")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M5': 5.5, 'M6': 6.6}[screw]
p = blk(-45, -15, 0, 45, 15, t) + blk(-15, -75, 0, 15, -15, t)
if corners == "chamfered":
    p = chamfer(p.edges().filter_by(Axis.Z), 2)
for x, y in [(-30, 0), (0, 0), (30, 0), (0, -30), (0, -60)]:
    p -= zh(x, y, 0, d)
emit_part("t-joint-plate-3030", p, color=colour)
