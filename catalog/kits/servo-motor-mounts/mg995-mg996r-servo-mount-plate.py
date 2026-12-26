# Source: https://www.electronicoscaldas.com/datasheet/MG996R_Tower-Pro.pdf (TowerPro MG996R) and Pololu bracket drawing 3435 - case 40.7 x 19.7 mm, 53.6 mm over ears
from build123d import *

meta(
    name="mg995-mg996r-servo-mount-plate",
    license="CC0-1.0",
    title="MG995 / MG996R servo mounting plate",
    description="Flat 3D-printable plate for a MG995 / MG996R servo with a body cut-out (40.7 x 19.7 mm case, 53.6 mm over the ears) and four 3.4 mm M3 corner holes. Knobs: plate thickness, clearance, border.",
    tags=['mg996r', 'mg995', 'standard servo', 'metal gear servo', 'servo mounting plate', 'servo bracket'],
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

BL, BW, ES = 40.7, 19.7, 53.6
hs = 3.4
W, H = ES + 2*edge, BW + 2*edge
solid = blk(0, 0, 0, W, H, t)
solid -= blk(0, 0, -1, BL + 2*clr, BW + 2*clr, t + 2)
for sx in (-1, 1):
    for sy in (-1, 1):
        solid -= cyl(hs/2, t + 2, sx*(W/2 - 4.5), sy*(H/2 - 4.5), -1)
emit_part("mg995-mg996r-servo-mount-plate", solid, color=color)
