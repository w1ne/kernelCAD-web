# Source: https://pic.hallikainen.org/techref/io/stepper/nemasizes.htm (NEMA ICS 16 table) - hole square, pilot, shaft and hole sizes
from build123d import *

meta(
    name="nema17-motor-l-bracket",
    license="CC0-1.0",
    title="NEMA 17 stepper motor L bracket",
    description="Right-angle L bracket with two gussets for a NEMA 17 stepper: 42.3 mm frame, 31 mm hole square, 22 mm pilot, 4 x 3.4 mm holes. Two 5.5 mm base holes. Knobs: thickness, pilot clearance, base depth.",
    tags=['nema 17 l bracket', 'nema 17 motor bracket', 'nema 17 angle mount'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=3100,
)

t = param("t", 4, label="Wall thickness", min=3, max=8, unit="mm")
clr = param("clr", 0.4, label="Pilot clearance", min=0.1, max=1.0, unit="mm")
depth = param("depth", 36.8, label="Base depth", min=20, max=60, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

p, pil, hd = 31, 22, 3.4
W = p + 2*(hd/2 + 6)
zc = t + p/2 + hd/2 + 4
H = zc + p/2 + hd/2 + 6
solid = blk(0, 0, 0, W, depth, t) + blk(0, -depth/2 + t/2, 0, W, t, H)
for sx in (-1, 1):
    rib = extrude(Polygon((0, 0), (depth - t, 0), (0, H*0.7), align=None), amount=t)
    solid += Pos((W/2 - t) if sx > 0 else -W/2, -depth/2 + t, 0) * Rot(Z=90) * Rot(X=90) * rib
solid -= Pos(0, -depth/2 + t/2, zc) * Rot(X=90) * Cylinder(pil/2 + clr, t + 2)
for sx in (-1, 1):
    for sz in (-1, 1):
        solid -= Pos(sx*p/2, -depth/2 + t/2, zc + sz*p/2) * Rot(X=90) * Cylinder(hd/2, t + 2)
    solid -= cyl(5.5/2, t + 2, sx*(W/2 - t - 4.5), depth/2 - 8, -1)
emit_part("nema17-motor-l-bracket", solid, color=color)
