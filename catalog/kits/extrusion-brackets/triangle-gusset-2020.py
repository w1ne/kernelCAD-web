# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm; holes on profile centrelines
from build123d import *

meta(
    name="triangle-gusset-2020",
    license="CC0-1.0",
    title="2020 triangle corner gusset plate",
    description="60 mm right-triangle gusset plate for 2020 frames, two 5.5 mm M5 holes on the 10 mm slot centrelines of the meeting profiles. Knobs: thickness, M4 or M5 screw, hypotenuse cut-out.",
    tags=['2020 gusset', 'triangle gusset aluminium extrusion', '2020 corner brace'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 3, label="Gusset thickness", unit="mm", min=2, max=6, step=0.5)
screw = param("screw", "M5", choices=['M4', 'M5'], label="Screw size")
hypotenuse = param("hypotenuse", "straight", choices=['straight', 'cut-out'], label="Hypotenuse")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M4': 4.5, 'M5': 5.5}[screw]
p = extrude(Polygon((0, 0), (60, 0), (0, 60), align=None), amount=t)
if hypotenuse == "cut-out":
    p -= Pos(16.8, 16.8, -1) * extrude(Polygon((0, 0), (12.0, 0), (0, 12.0), align=None), amount=t + 2)
p = Pos(-20.0, -20.0, 0) * p
for x, y in [(30, 10), (10, 30)]:
    p -= zh(x - 20.0, y - 20.0, 0, d)
emit_part("triangle-gusset-2020", p, color=colour)
