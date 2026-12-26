# Source: https://github.com/BelfrySCAD/BOSL2/blob/master/nema_steppers.scad (nema_motor_info: frame, pilot, screw spacing per NEMA size) and https://www.reprap.org/wiki/NEMA_Motor (31.0 / 47.1 mm hole spacing); ISO 273 clearance holes, 80/20 slot sizes
from build123d import *

meta(
    name="nema23-motor-mount-4040",
    license="CC0-1.0",
    title="NEMA 23 motor mount bracket for 4040 aluminium extrusion",
    description="L-shaped NEMA 23 stepper mount for 4040 profile: 57 mm frame, 47.1 mm hole pitch with four 5.5 mm holes, 38.1 mm pilot hole, three M8 holes at 20 mm pitch. Knobs: plate thickness, pilot clearance, M6 or M8 screw, ribs.",
    tags=['nema 23 motor mount', 'nema23 bracket 4040', 'cnc stepper mount extrusion'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
t = param("t", 4, label="Plate thickness", unit="mm", min=3, max=6, step=0.5)
clear = param("clear", 0.3, label="Pilot clearance", unit="mm", min=0.1, max=1, step=0.1)
screw = param("screw", "M8", choices=['M6', 'M8'], label="Screw size")
rib = param("rib", "ribs", choices=['ribs', 'none'], label="Side ribs")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M6': 6.6, 'M8': 9.0}[screw]
F = 57
PW = F + 8
zc = F / 2 + 4
ZH = zc + F / 2 + 4
p = blk(-PW / 2, 0, 0, PW / 2, t, ZH) + blk(-PW / 2, -80, 0, PW / 2, t, t)
if rib == "ribs":
    for x in (-PW / 2, PW / 2 - 3):
        p += web(x, 3, [(0.5, t - 0.5), (-18, t - 0.5), (0.5, zc)])
p -= yh(0, t / 2, zc, 38.1 + clear, 3 * t)
for sx in (-1, 1):
    for sz in (-1, 1):
        p -= yh(sx * 23.55, t / 2, zc + sz * 23.55, 5.5, 3 * t)
for i in range(3):
    p -= zh(0, -20.0 - i * 20, 0, d)
emit_part("nema23-motor-mount-4040", p, color=colour)
