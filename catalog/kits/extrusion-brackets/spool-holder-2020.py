# Source: https://support.3dfuel.com/hc/en-us/articles/360059449374 (1 kg spool 200 mm flange, 68 mm width, 85 mm core, 52.1 mm centre hole) and https://reprap.org/wiki/Filament_spool; 80/20 slot sizes, ISO 273 clearance
from build123d import *

meta(
    name="spool-holder-2020",
    license="CC0-1.0",
    title="Filament spool holder for 2020 aluminium extrusion",
    description="Hub-style 3D printer spool holder, 50 mm hub for the 52 mm centre hole of 1 kg spools, 75 mm long, two 5.5 mm M5 holes at 20 mm pitch for 2020. Knobs: hub diameter, hub length, base thickness, M4 or M5 screw, retainer lip.",
    tags=['filament spool holder', '2020 spool holder', '3d printer spool mount extrusion'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
od = param("od", 50, label="Hub diameter", unit="mm", min=44, max=51, step=1)
height = param("height", 75, label="Hub length", unit="mm", min=60, max=100, step=5)
t = param("t", 4, label="Base thickness", unit="mm", min=3, max=8, step=0.5)
screw = param("screw", "M5", choices=['M4', 'M5'], label="Screw size")
lip = param("lip", "lip", choices=['lip', 'plain'], label="Retainer lip")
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
BD = od + 8
y1 = -(BD / 2 + 10)
def cyl(r, h): return Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))
p = cyl(BD / 2, t) + blk(-S / 2, y1 - 30, 0, S / 2, 0, t) + cyl(od / 2, height)
if lip == "lip":
    p += Pos(0, 0, height - 4) * Cone(od / 2, od / 2 + 4, 4, align=(Align.CENTER, Align.CENTER, Align.MIN))
p -= Pos(0, 0, t) * cyl(od / 2 - 3, height)
for y in (y1, y1 - 20):
    p -= zh(0, y, 0, d)
emit_part("spool-holder-2020", p, color=colour)
