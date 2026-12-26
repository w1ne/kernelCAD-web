# Source: https://servocity.com/futaba-heavy-duty-servo-horns (Dubro H25T arm set) - linkage holes at 7, 10, 13, 16 and 19 mm
from build123d import *

meta(
    name="servo-horn-cross-arm-blank",
    license="CC0-1.0",
    title="Servo horn cross arm blank (25T pitch)",
    description="Printable four-arm cross servo horn with linkage holes at 7, 10, 13, 16 and 19 mm on each arm and a 3 mm centre hole. Knobs: thickness, arm width, hole size.",
    tags=['servo horn', 'cross servo horn', '4 arm servo horn', 'servo arm'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=1300,
)

t = param("t", 3.5, label="Arm thickness", min=2.4, max=6, unit="mm")
w = param("w", 7, label="Arm width", min=6, max=12, unit="mm")
hd = param("hd", 2.0, label="Linkage hole", min=1.5, max=3, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

solid = blk(0, 0, 0, 44, w, t) + blk(0, 0, 0, w, 44, t) + cyl(6.5, t + 2)
solid -= cyl(1.5, t + 6, 0, 0, -1)
for s in (-1, 1):
    for x in (7, 10, 13, 16, 19):
        solid -= cyl(hd/2, t + 2, s*x, 0, -1)
        solid -= cyl(hd/2, t + 2, 0, s*x, -1)
emit_part("servo-horn-cross-arm-blank", solid, color=color)
