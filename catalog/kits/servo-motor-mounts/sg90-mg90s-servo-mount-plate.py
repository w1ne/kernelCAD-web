# Source: https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf (Luxorparts SG90 drawing) - SG90 case 22.8 x 12.4 mm, 32.0 mm over ears; MG90S shares the SG90 case
from build123d import *

meta(
    name="sg90-mg90s-servo-mount-plate",
    license="CC0-1.0",
    title="SG90 / MG90S servo mounting plate",
    description="Flat 3D-printable plate for a SG90 / MG90S servo with a body cut-out (22.8 x 12.4 mm case, 32.0 mm over the ears) and four 3.4 mm M3 corner holes. Knobs: plate thickness, clearance, border.",
    tags=['sg90', 'mg90s', 'micro servo', '9g servo', 'servo mounting plate', 'servo bracket'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=1800,
)

t = param("t", 4, label="Plate thickness", min=2.4, max=8, unit="mm")
clr = param("clr", 0.3, label="Clearance", min=0.1, max=0.8, unit="mm")
edge = param("edge", 12, label="Border width", min=8, max=24, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

BL, BW, ES = 22.8, 12.4, 32.0
hs = 3.4
W, H = ES + 2*edge, BW + 2*edge
solid = blk(0, 0, 0, W, H, t)
solid -= blk(0, 0, -1, BL + 2*clr, BW + 2*clr, t + 2)
for sx in (-1, 1):
    for sy in (-1, 1):
        solid -= cyl(hs/2, t + 2, sx*(W/2 - 4.5), sy*(H/2 - 4.5), -1)
emit_part("sg90-mg90s-servo-mount-plate", solid, color=color)
