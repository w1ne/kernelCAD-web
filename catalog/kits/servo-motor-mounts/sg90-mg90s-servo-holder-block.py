# Source: https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf (Luxorparts SG90 drawing) - SG90 case 22.8 x 12.4 mm, 32.0 mm over ears; MG90S shares the SG90 case
from build123d import *

meta(
    name="sg90-mg90s-servo-holder-block",
    license="CC0-1.0",
    title="SG90 / MG90S servo holder block",
    description="Tube-style holder that drops over a SG90 / MG90S servo case (22.8 x 12.4 mm case, 32.0 mm over the ears) so the ears rest on top, with a bolt-down base flange. Knobs: wall, height, clearance.",
    tags=['sg90', 'mg90s', 'micro servo', '9g servo', 'servo holder', 'servo cradle'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=200,
)

wall = param("wall", 2.4, label="Wall thickness", min=1.6, max=4, unit="mm")
h = param("h", 18, label="Holder height", min=10, max=40, unit="mm")
clr = param("clr", 0.3, label="Clearance", min=0.1, max=0.8, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

BL, BW, ES = 22.8, 12.4, 32.0
hs = 3.4
ow, od = BL + 2*clr + 2*wall, BW + 2*clr + 2*wall
solid = blk(0, 0, 0, ow, od, h)
solid += blk(0, 0, 0, ow + 28, od, 3)
solid -= blk(0, 0, -1, BL + 2*clr, BW + 2*clr, h + 2)
for sx in (-1, 1):
    solid -= cyl(hs/2, 5, sx*(ow/2 + 7), 0, -1)
emit_part("sg90-mg90s-servo-holder-block", solid, color=color)
