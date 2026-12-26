# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm; plate holes on 20 mm slot pitch
from build123d import *

meta(
    name="t-joint-plate-2020",
    license="CC0-1.0",
    title="2020 T joint plate flat T bracket",
    description="60 x 50 mm flat T-shaped plate for joining a 2020 profile to the side of another, five M5 holes at 20 mm pitch on the slot centrelines. Knobs: plate thickness, M4 or M5 screw, corners.",
    tags=['2020 T plate', 'T bracket aluminium extrusion', '2020 T joint plate'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 3, label="Plate thickness", unit="mm", min=2, max=6, step=0.5)
screw = param("screw", "M5", choices=['M4', 'M5'], label="Screw size")
corners = param("corners", "square", choices=['square', 'chamfered'], label="Corners")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M4': 4.5, 'M5': 5.5}[screw]
p = blk(-30, -10, 0, 30, 10, t) + blk(-10, -50, 0, 10, -10, t)
if corners == "chamfered":
    p = chamfer(p.edges().filter_by(Axis.Z), 2)
for x, y in [(-20, 0), (0, 0), (20, 0), (0, -20), (0, -40)]:
    p -= zh(x, y, 0, d)
emit_part("t-joint-plate-2020", p, color=colour)
