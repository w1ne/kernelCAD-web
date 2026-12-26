# Source: https://www.electronicoscaldas.com/datasheet/MG996R_Tower-Pro.pdf (TowerPro MG996R) and Pololu bracket drawing 3435 - case 40.7 x 19.7 mm, 53.6 mm over ears
from build123d import *

meta(
    name="mg995-mg996r-servo-holder-block",
    license="CC0-1.0",
    title="MG995 / MG996R servo holder block",
    description="Tube-style holder that drops over a MG995 / MG996R servo case (40.7 x 19.7 mm case, 53.6 mm over the ears) so the ears rest on top, with a bolt-down base flange. Knobs: wall, height, clearance.",
    tags=['mg996r', 'mg995', 'standard servo', 'metal gear servo', 'servo holder', 'servo cradle'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=900,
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

BL, BW, ES = 40.7, 19.7, 53.6
hs = 3.4
ow, od = BL + 2*clr + 2*wall, BW + 2*clr + 2*wall
solid = blk(0, 0, 0, ow, od, h)
solid += blk(0, 0, 0, ow + 28, od, 3)
solid -= blk(0, 0, -1, BL + 2*clr, BW + 2*clr, h + 2)
for sx in (-1, 1):
    solid -= cyl(hs/2, 5, sx*(ow/2 + 7), 0, -1)
emit_part("mg995-mg996r-servo-holder-block", solid, color=color)
