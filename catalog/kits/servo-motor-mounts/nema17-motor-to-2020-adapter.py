# Source: https://pic.hallikainen.org/techref/io/stepper/nemasizes.htm (NEMA ICS 16 table) - hole square, pilot, shaft and hole sizes ; https://api.uk.misumi-ec.com/vona2/detail/110302685660 (Misumi 20x20 5-series) - 20 mm profile, 6 mm slot, M5 bolts
from build123d import *

meta(
    name="nema17-motor-to-2020-adapter",
    license="CC0-1.0",
    title="NEMA 17 motor to 2020 extrusion adapter",
    description="Motor plate with a 20 mm wide foot for 20 x 20 mm T-slot extrusion: NEMA 17 42.3 mm frame, 31 mm hole square, 22 mm pilot, 4 x 3.4 mm holes; two 5.5 mm M5 foot holes on 20 mm pitch. Knobs: thickness, foot length, pilot clearance.",
    tags=['nema 17 2020 adapter', 'nema 17 t-slot mount', 'stepper motor 2020 bracket'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=3100,
)

t = param("t", 4, label="Wall thickness", min=3, max=8, unit="mm")
foot = param("foot", 42, label="Foot length", min=40, max=60, unit="mm")
clr = param("clr", 0.4, label="Pilot clearance", min=0.1, max=1.0, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

p, pil, hd = 31, 22, 3.4
W = max(p + 2*(hd/2 + 5), 24)
zc = p/2 + hd/2 + 5
H = 2*zc
solid = blk(0, 0, 0, 20, foot, t) + blk(0, -foot/2 + t/2, 0, W, t, H)
solid += blk(0, -foot/2 + t + 6, 0, t, 12, H*0.45)
solid -= Pos(0, -foot/2 + t/2, zc) * Rot(X=90) * Cylinder(pil/2 + clr, t + 2)
for sx in (-1, 1):
    for sz in (-1, 1):
        solid -= Pos(sx*p/2, -foot/2 + t/2, zc + sz*p/2) * Rot(X=90) * Cylinder(hd/2, t + 2)
for y in (-10, 10):
    solid -= cyl(2.75, t + 2, 0, foot/2 - 14 + y, -1)
emit_part("nema17-motor-to-2020-adapter", solid, color=color)
