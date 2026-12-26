# Source: https://github.com/BelfrySCAD/BOSL2/blob/master/nema_steppers.scad (nema_motor_info: frame, pilot, screw spacing per NEMA size) and https://www.reprap.org/wiki/NEMA_Motor (31.0 / 47.1 mm hole spacing); ISO 273 clearance holes, 80/20 slot sizes
from build123d import *

meta(
    name="nema17-motor-mount-2020",
    license="CC0-1.0",
    title="NEMA 17 motor mount bracket for 2020 aluminium extrusion",
    description="L-shaped NEMA 17 stepper mount: 42.3 mm frame, 31 mm hole pitch with four 3.4 mm M3 holes, 22 mm pilot hole, two M5 holes at 20 mm pitch for 2020. Knobs: plate thickness, pilot clearance, M4 or M5 screw, ribs.",
    tags=['nema 17 motor mount', 'nema17 bracket 2020', 'stepper motor mount extrusion'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 4, label="Plate thickness", unit="mm", min=3, max=6, step=0.5)
clear = param("clear", 0.3, label="Pilot clearance", unit="mm", min=0.1, max=1, step=0.1)
screw = param("screw", "M5", choices=['M4', 'M5'], label="Screw size")
rib = param("rib", "ribs", choices=['ribs', 'none'], label="Side ribs")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M4': 4.5, 'M5': 5.5}[screw]
F = 42.3
PW = F + 8
zc = F / 2 + 4
ZH = zc + F / 2 + 4
p = blk(-PW / 2, 0, 0, PW / 2, t, ZH) + blk(-PW / 2, -60, 0, PW / 2, t, t)
if rib == "ribs":
    for x in (-PW / 2, PW / 2 - 3):
        p += web(x, 3, [(0.5, t - 0.5), (-18, t - 0.5), (0.5, zc)])
p -= yh(0, t / 2, zc, 22 + clear, 3 * t)
for sx in (-1, 1):
    for sz in (-1, 1):
        p -= yh(sx * 15.5, t / 2, zc + sz * 15.5, 3.4, 3 * t)
for i in range(2):
    p -= zh(0, -10.0 - i * 20, 0, d)
emit_part("nema17-motor-mount-2020", p, color=colour)
