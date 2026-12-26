# Source: https://www.kjell.com/globalassets/mediaassets/701916_87897_datasheet_en.pdf (Luxorparts SG90 drawing) - SG90 case 22.8 x 12.4 mm, 32.0 mm over ears; MG90S shares the SG90 case ; https://api.uk.misumi-ec.com/vona2/detail/110302685660 (Misumi 20x20 5-series) - 20 mm profile, 6 mm slot, M5 bolts
from build123d import *

meta(
    name="sg90-mg90s-servo-2020-mount",
    license="CC0-1.0",
    title="SG90 / MG90S servo mount for 2020 aluminium extrusion",
    description="Servo plate for 20 x 20 mm T-slot extrusion: SG90 / MG90S case cut-out (22.8 x 12.4 mm case, 32.0 mm over the ears) and two 5.5 mm M5 holes on 20 mm pitch. Knobs: thickness, clearance, strip width.",
    tags=['sg90', 'mg90s', 'micro servo', '9g servo', '2020 extrusion servo mount', 't-slot servo bracket'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=140,
)

t = param("t", 4, label="Plate thickness", min=3, max=8, unit="mm")
clr = param("clr", 0.3, label="Clearance", min=0.1, max=0.8, unit="mm")
strip = param("strip", 14, label="Strip width", min=12, max=24, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

BL, BW, ES = 22.8, 12.4, 32.0
hs = 3.4
pw = BW + 2*clr + 2*4
W = ES + 10
solid = blk(0, 0, 0, W, pw + strip, t)
solid -= blk(0, strip/2, -1, BL + 2*clr, BW + 2*clr, t + 2)
for sx in (-1, 1):
    solid -= cyl(2.75, t + 2, sx*10, -(pw + strip)/2 + strip/2 + 2, -1)
emit_part("sg90-mg90s-servo-2020-mount", solid, color=color)
