# Source: https://www.electronicoscaldas.com/datasheet/MG996R_Tower-Pro.pdf (TowerPro MG996R) and Pololu bracket drawing 3435 - case 40.7 x 19.7 mm, 53.6 mm over ears
from build123d import *

meta(
    name="mg995-mg996r-servo-base-plate",
    license="CC0-1.0",
    title="MG995 / MG996R servo base plate with end blocks",
    description="Base plate with two end blocks that locate a MG995 / MG996R servo (40.7 x 19.7 mm case, 53.6 mm over the ears); ears rest on the block tops, three M3 holes. Knobs: ear shelf height, thickness, clearance.",
    tags=['mg996r', 'mg995', 'standard servo', 'metal gear servo', 'servo base plate', 'servo mounting base'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=1400,
)

t = param("t", 3, label="Plate thickness", min=2, max=6, unit="mm")
sh = param("sh", 26.6, label="Ear shelf height", min=20.6, max=34.6, unit="mm")
clr = param("clr", 0.3, label="Clearance", min=0.1, max=0.8, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

BL, BW, ES = 40.7, 19.7, 53.6
hs = 3.4
bt = 4
W, D2 = ES + 12, BW + 2*clr + 2*bt + 10
solid = blk(0, 0, 0, W, D2, t)
for sx in (-1, 1):
    solid += blk(sx*(BL/2 + clr + bt/2), 0, 0, bt, BW + 2*clr + 2*bt, sh + t)
    solid -= cyl(hs/2, t + 2, sx*(W/2 - 3.5), D2/2 - 3.5, -1)
solid -= cyl(hs/2, t + 2, 0, -D2/2 + 3.5, -1)
emit_part("mg995-mg996r-servo-base-plate", solid, color=color)
