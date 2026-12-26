# Source: https://servocity.com/futaba-heavy-duty-servo-horns (Dubro H25T arm set) - linkage holes at 7, 10, 13, 16 and 19 mm
from build123d import *

meta(
    name="servo-horn-single-arm-blank",
    license="CC0-1.0",
    title="Servo horn single arm blank (25T pitch)",
    description="Printable single-arm servo horn blank with 5 linkage holes at 7, 10, 13, 16, 19 mm and a 3 mm centre hole to drill out to your spline. Knobs: thickness, hub diameter, hole size.",
    tags=['servo horn', 'servo arm', 'single arm horn', '25T servo horn blank'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=3200,
)

t = param("t", 3.5, label="Arm thickness", min=2.4, max=6, unit="mm")
hub = param("hub", 11, label="Hub diameter", min=8, max=16, unit="mm")
hd = param("hd", 2.0, label="Linkage hole", min=1.5, max=3, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

solid = cyl(hub/2, t + 2) + blk(10, 0, 0, 25, 7, t) + cyl(3.5, t, 22.5)
solid -= cyl(1.5, t + 6, 0, 0, -1)
for x in (7, 10, 13, 16, 19):
    solid -= cyl(hd/2, t + 2, x, 0, -1)
emit_part("servo-horn-single-arm-blank", solid, color=color)
