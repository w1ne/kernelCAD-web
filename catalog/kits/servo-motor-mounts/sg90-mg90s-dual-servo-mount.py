# Source: https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf (Luxorparts SG90 drawing) - SG90 case 22.8 x 12.4 mm, 32.0 mm over ears; MG90S shares the SG90 case
from build123d import *

meta(
    name="sg90-mg90s-dual-servo-mount",
    license="CC0-1.0",
    title="Dual SG90 / MG90S servo mount plate",
    description="Plate holding two SG90 / MG90S servos side by side (22.8 x 12.4 mm case, 32.0 mm over the ears), cut-outs on a common pitch with a rib between and four M3 holes. Knobs: thickness, clearance, rib.",
    tags=['sg90', 'mg90s', 'micro servo', '9g servo', 'dual servo mount', 'two servo bracket'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=1800,
)

t = param("t", 4, label="Plate thickness", min=2.4, max=8, unit="mm")
clr = param("clr", 0.3, label="Clearance", min=0.1, max=0.8, unit="mm")
rib = param("rib", 4, label="Rib width", min=2, max=10, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

BL, BW, ES = 22.8, 12.4, 32.0
hs = 3.4
pitch = BW + 2*clr + rib
W, H = ES + 2*10, 2*pitch + rib + 2*8
solid = blk(0, 0, 0, W, H, t)
for sy in (-1, 1):
    solid -= blk(0, sy*pitch/2, -1, BL + 2*clr, BW + 2*clr, t + 2)
for sx in (-1, 1):
    for sy in (-1, 1):
        solid -= cyl(hs/2, t + 2, sx*(W/2 - 4), sy*(H/2 - 4), -1)
emit_part("sg90-mg90s-dual-servo-mount", solid, color=color)
