# Source: https://docs.arduino.cc/resources/datasheets/A000005-datasheet.pdf - section 6: 43.2 x 18 mm board, 4 x 1.8 mm holes 40.64 x 15.24 mm apart, pins 2.5 mm below the PCB
from build123d import *

meta(
    name="arduino-nano-case",
    license="CC0-1.0",
    title="Arduino Nano case",
    description="Arduino Nano case base for the 43.2 x 18 mm board with four locating pegs for the 1.8 mm holes (40.64 x 15.24 mm pattern) and a mini-USB opening on the right wall.",
    tags=['arduino nano case', 'arduino nano enclosure', 'nano v3 box', 'arduino nano 3d print case'],
    kit="board-enclosures",
    category="item",
    origin="base",
    compat=["electronics", "maker", "3d-print"],
    triangle_budget=3400,
)

wall = param("wall", 2.0, label="Wall thickness", unit="mm", min=1.6, max=4)
clr = param("clearance", 0.6, label="Board clearance", unit="mm", min=0.2, max=2)
post = param("standoff", 4, label="Standoff height", unit="mm", min=3.5, max=10)
head = param("headroom", 9, label="Headroom above PCB", unit="mm", min=3, max=23)
vents = param("vents", "none", choices=["none", "floor slots"], label="Floor vents")

case = param("case", "#2f3a40", label="Case colour")
presets({"orange": {"case": "#d9622b"}, "white": {"case": "#e4e6e8"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(x, y, z, r, h):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

L, W, T = 43.2, 18, 1.6
MARG = (0, 2.0, 0, 0)
HOLES = [(1.28, 1.38), (41.92, 1.38), (1.28, 16.62), (41.92, 16.62)]
PORTS = [('R', 9.0, 9.0, 4.6)]
x0, x1 = -MARG[0] - clr, L + MARG[1] + clr
y0, y1 = -MARG[2] - clr, W + MARG[3] + clr
cx, cy, iw, ih = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
floor = 2.0
zp = floor + post + T
H = zp + head
shell = blk(0, 0, 0, iw + 2 * wall, ih + 2 * wall, H) - blk(0, 0, floor, iw, ih, H)

for hx, hy in HOLES:
    shell += cyl(hx - cx, hy - cy, floor - 0.1, 1.7, post + 0.1)
for hx, hy in HOLES:
    shell += cyl(hx - cx, hy - cy, floor + post - 0.1, 0.8, 2.0)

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
