# Source: https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf (Luxorparts SG90 drawing) - SG90 case 22.8 x 12.4 mm, 32.0 mm over ears; MG90S shares the SG90 case
from build123d import *

meta(
    name="sg90-mg90s-servo-l-bracket",
    license="CC0-1.0",
    title="SG90 / MG90S servo L bracket",
    description="Right-angle L bracket with gussets that holds a SG90 / MG90S servo (22.8 x 12.4 mm case, 32.0 mm over the ears) in a wall cut-out, two M3 base holes. Knobs: thickness, base depth, clearance.",
    tags=['sg90', 'mg90s', 'micro servo', '9g servo', 'servo L bracket', 'servo angle bracket'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=1000,
)

t = param("t", 3, label="Wall thickness", min=2, max=6, unit="mm")
depth = param("depth", 30, label="Base depth", min=24, max=60, unit="mm")
clr = param("clr", 0.3, label="Clearance", min=0.1, max=0.8, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

BL, BW, ES = 22.8, 12.4, 32.0
hs = 3.4
W = ES + 16
zc = t + BW/2 + clr + 6
H = zc + BW/2 + clr + 8
solid = blk(0, 0, 0, W, depth, t) + blk(0, -depth/2 + t/2, 0, W, t, H)
for sx in (-1, 1):
    rib = extrude(Polygon((0, 0), (depth - t, 0), (0, H - 6), align=None), amount=t)
    solid += Pos((W/2 - t) if sx > 0 else -W/2, -depth/2 + t, 0) * Rot(Z=90) * Rot(X=90) * rib
solid -= blk(0, -depth/2 + t/2, zc - BW/2 - clr, BL + 2*clr, t + 2, BW + 2*clr)
for sx in (-1, 1):
    solid -= cyl(hs/2, t + 2, sx*(W/2 - t - 5), depth/2 - 8, -1)
emit_part("sg90-mg90s-servo-l-bracket", solid, color=color)
