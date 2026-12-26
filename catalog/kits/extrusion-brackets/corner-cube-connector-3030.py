# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm
from build123d import *

meta(
    name="corner-cube-connector-3030",
    license="CC0-1.0",
    title="3030 corner cube connector 3 way",
    description="30 mm three-way corner cube for 3030 profile with three 6.6 mm M6 holes meeting at the centre, joining three profiles at 90 degrees. Knobs: cube size, M5 or M6 screw, edge chamfer.",
    tags=['3030 corner cube', '3 way corner connector 3030', '30 series cube connector'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
edge = param("edge", 30, label="Cube size", unit="mm", min=30, max=38, step=1)
screw = param("screw", "M6", choices=['M5', 'M6'], label="Screw size")
bevel = param("bevel", "on", choices=['on', 'off'], label="Edge chamfer")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M5': 5.5, 'M6': 6.6}[screw]
p = blk(-edge / 2, -edge / 2, 0, edge / 2, edge / 2, edge)
if bevel == "on":
    p = chamfer(p.edges(), 1.5)
h = edge / 2 + 1
p -= Pos(0, 0, edge / 2) * Cylinder(d / 2, h, align=(Align.CENTER, Align.CENTER, Align.MIN))
p -= Pos(0, 0, edge / 2) * Rot(Y=90) * Cylinder(d / 2, h, align=(Align.CENTER, Align.CENTER, Align.MIN))
p -= Pos(0, 0, edge / 2) * Rot(X=-90) * Cylinder(d / 2, h, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("corner-cube-connector-3030", p, color=colour)
