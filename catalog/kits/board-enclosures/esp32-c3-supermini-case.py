# Source: https://components101.com/development-boards/esp32c3-mini-development-board-datasheet-pinout - ESP32-C3 SuperMini 22.5 x 18 mm board, 2.54 mm pitch, USB-C (no mounting holes)
from build123d import *

meta(
    name="esp32-c3-supermini-case",
    license="CC0-1.0",
    title="ESP32-C3 SuperMini case",
    description="ESP32-C3 SuperMini case base for the 22.52 x 18 mm board: the board rests on a centre rib with a USB-C opening centred on the short end.",
    tags=['esp32-c3 supermini case', 'esp32 c3 super mini enclosure', 'supermini box', 'esp32c3 supermini 3d print case'],
    kit="board-enclosures",
    category="item",
    origin="base",
    compat=["electronics", "maker", "3d-print"],
    triangle_budget=600,
)

wall = param("wall", 2.0, label="Wall thickness", unit="mm", min=1.6, max=4)
clr = param("clearance", 0.6, label="Board clearance", unit="mm", min=0.2, max=2)
post = param("standoff", 4, label="Standoff height", unit="mm", min=3, max=10)
head = param("headroom", 8, label="Headroom above PCB", unit="mm", min=2, max=22)
vents = param("vents", "none", choices=["none", "floor slots"], label="Floor vents")

case = param("case", "#2f3a40", label="Case colour")
presets({"orange": {"case": "#d9622b"}, "white": {"case": "#e4e6e8"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(x, y, z, r, h):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

L, W, T = 22.52, 18, 1.6
MARG = (0, 0, 0, 0)
HOLES = []
PORTS = [('L', 9.0, 9.6, 3.8)]
x0, x1 = -MARG[0] - clr, L + MARG[1] + clr
y0, y1 = -MARG[2] - clr, W + MARG[3] + clr
cx, cy, iw, ih = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
floor = 2.0
zp = floor + post + T
H = zp + head
shell = blk(0, 0, 0, iw + 2 * wall, ih + 2 * wall, H) - blk(0, 0, floor, iw, ih, H)

shell += blk(11.26 - cx, 9 - cy, floor - 0.1, 14, 6, post + 0.1)
for side, c, w, h in PORTS:
    if side in "LR":
        sx = (x0 - wall / 2) if side == "L" else (x1 + wall / 2)
        cut = blk(sx, c - cy, zp - 0.3, wall + 2, w, h + 0.6)
    else:
        sy = (y0 - wall / 2) if side == "B" else (y1 + wall / 2)
        cut = blk(c - cx, sy, zp - 0.3, w, wall + 2, h + 0.6)
    shell -= cut
if vents == "floor slots":
    for i in range(-2, 3):
        shell -= blk(i * 6 + 3 * 0, 0, -1, 2.4, ih * 0.4, floor + 2)
emit_part("case", shell, color=case)
