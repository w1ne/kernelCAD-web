# Source: https://docs.arduino.cc/resources/datasheets/A000067-datasheet.pdf - section 6.2 mount holes drawing: 101.6 x 53.3 mm board, 6 x 3.2 mm holes at (13.97,2.54) (15.24,50.8) (66.04,7.62) (66.04,35.56) (90.17,50.8) (96.52,2.54) mm, read from the drawing
from build123d import *

meta(
    name="arduino-mega-2560-case-lid",
    license="CC0-1.0",
    title="Arduino Mega 2560 case lid",
    description="Friction-fit lid for the Arduino Mega 2560 case with optional vent slots or stiffening ribs; lip fits the 101.6 x 53.3 mm board cavity.",
    tags=['arduino mega case lid', 'mega 2560 lid', 'arduino mega cover'],
    kit="board-enclosures",
    category="item",
    origin="base",
    compat=["electronics", "maker", "3d-print"],
    triangle_budget=500,
)

wall = param("wall", 2.0, label="Case wall thickness", unit="mm", min=1.6, max=4)
clr = param("clearance", 0.6, label="Board clearance", unit="mm", min=0.2, max=2)
plate = param("plate", 2.4, label="Lid plate thickness", unit="mm", min=1.6, max=5)
fit = param("fit", 0.25, label="Lip fit gap", unit="mm", min=0.1, max=0.6)
style = param("style", "vented", choices=["flat", "vented", "ribbed"], label="Lid style")

lid = param("lid", "#2f3a40", label="Lid colour")
presets({"orange": {"lid": "#d9622b"}, "white": {"lid": "#e4e6e8"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(x, y, z, r, h):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

L, W = 101.6, 53.3
MARG = (6.5, 0, 0, 0)
x0, x1 = -MARG[0] - clr, L + MARG[1] + clr
y0, y1 = -MARG[2] - clr, W + MARG[3] + clr
cx, cy, iw, ih = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
lw, ld = iw - 2 * fit, ih - 2 * fit
top = blk(0, 0, 0, iw + 2 * wall, ih + 2 * wall, plate)
ring = blk(0, 0, plate - 0.1, lw, ld, 3.1) - blk(0, 0, plate - 0.2, lw - 3.2, ld - 3.2, 3.4)
top += ring
if style == "vented":
    for i in range(-3, 4):
        top -= blk(i * 5, 0, -1, 2.4, ih * 0.5, plate + 2)
elif style == "ribbed":
    for i in range(-3, 4):
        top += blk(i * 5, 0, plate - 0.1, 1.6, ih * 0.6, 1.5)
emit_part("lid", top, color=lid)
