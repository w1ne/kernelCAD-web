# Source: https://www.electronicoscaldas.com/datasheet/MG996R_Tower-Pro.pdf (TowerPro MG996R) and Pololu bracket drawing 3435 - case 40.7 x 19.7 mm, 53.6 mm over ears
from build123d import *

meta(
    name="mg995-mg996r-pan-tilt-bracket",
    license="CC0-1.0",
    title="MG995 / MG996R pan tilt bracket",
    description="U-shaped tilt bracket: servo (40.7 x 19.7 mm case, 53.6 mm over the ears) sits in a cut-out in one side wall, the other wall has a 5 mm pivot hole, base has a 3.4 mm pan hole. Knobs: thickness, inner gap, clearance.",
    tags=['mg996r', 'mg995', 'standard servo', 'metal gear servo', 'pan tilt bracket', 'pan tilt servo mount'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=900,
)

t = param("t", 3, label="Wall thickness", min=2, max=6, unit="mm")
clr = param("clr", 0.3, label="Clearance", min=0.1, max=0.8, unit="mm")
gap = param("gap", 50.7, label="Inner gap", min=44.7, max=70.7, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

BL, BW, ES = 40.7, 19.7, 53.6
hs = 3.4
H = BW + 2*clr + 16
W = gap + 2*t
L = BL + 2*clr + 16
solid = blk(0, 0, 0, W, L, t)
for sx in (-1, 1):
    solid += blk(sx*(gap/2 + t/2), 0, 0, t, L, H)
solid -= blk(-(gap/2 + t/2), 0, 8 + t/2, t + 2, BL + 2*clr, BW + 2*clr)
solid -= Pos(gap/2 + t/2, 0, H/2 + t/2) * Rot(Y=90) * Cylinder(2.5, t + 2)
solid -= cyl(hs/2, t + 2, 0, 0, -1)
emit_part("mg995-mg996r-pan-tilt-bracket", solid, color=color)
