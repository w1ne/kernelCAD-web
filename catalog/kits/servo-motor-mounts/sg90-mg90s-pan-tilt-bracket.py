# Source: https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf (Luxorparts SG90 drawing) - SG90 case 22.8 x 12.4 mm, 32.0 mm over ears; MG90S shares the SG90 case
from build123d import *

meta(
    name="sg90-mg90s-pan-tilt-bracket",
    license="CC0-1.0",
    title="SG90 / MG90S pan tilt bracket",
    description="U-shaped tilt bracket: servo (22.8 x 12.4 mm case, 32.0 mm over the ears) sits in a cut-out in one side wall, the other wall has a 5 mm pivot hole, base has a 3.4 mm pan hole. Knobs: thickness, inner gap, clearance.",
    tags=['sg90', 'mg90s', 'micro servo', '9g servo', 'pan tilt bracket', 'pan tilt servo mount'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=900,
)

t = param("t", 3, label="Wall thickness", min=2, max=6, unit="mm")
clr = param("clr", 0.3, label="Clearance", min=0.1, max=0.8, unit="mm")
gap = param("gap", 32.8, label="Inner gap", min=26.8, max=52.8, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

BL, BW, ES = 22.8, 12.4, 32.0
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
emit_part("sg90-mg90s-pan-tilt-bracket", solid, color=color)
