# Source: https://datasheets.raspberrypi.com/rpizero2/raspberry-pi-zero-2-w-mechanical-drawing.pdf - 65 x 30 mm outline, 58 x 23 mm hole pattern, connector centres 12.4/41.4/54 mm (hole dia 2.75 mm from the Pi 3B drawing)
from build123d import *

meta(
    name="raspberry-pi-zero-2w-case-lid",
    license="CC0-1.0",
    title="Raspberry Pi Zero 2 W case lid",
    description="Friction-fit lid for the Raspberry Pi Zero 2 W case with GPIO header slot, optional vent slots or stiffening ribs; lip fits the 65 x 30 mm board cavity.",
    tags=['raspberry pi zero case lid', 'pi zero 2 w lid', 'pi zero cover'],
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
gpio = param("gpio", "slot", choices=["closed", "slot"], label="GPIO header slot")
lid = param("lid", "#2f3a40", label="Lid colour")
presets({"orange": {"lid": "#d9622b"}, "white": {"lid": "#e4e6e8"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(x, y, z, r, h):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

L, W = 65, 30
MARG = (0, 0, 0, 0)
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
if gpio == "slot":
    top -= blk(32.5 - cx, 26.5 - cy, -1, 52.2, 5.2, plate + 2)
emit_part("lid", top, color=lid)
