# Source: https://datasheets.raspberrypi.com/rpi3/raspberry-pi-3-b-plus-mechanical-drawing.pdf (Pi 3B / 3B+) - official mechanical drawing: board outline, hole pattern, hole dia, connector centres
from build123d import *

meta(
    name="raspberry-pi-3b-case",
    license="CC0-1.0",
    title="Raspberry Pi 3B case",
    description="Raspberry Pi 3 Model B / B+ case base with four standoffs for the 58 x 49 mm hole pattern (4 x M2.5), cut-outs for Ethernet, 2 x USB, micro-USB, HDMI and audio jack, 85 x 56 mm board.",
    tags=['raspberry pi 3 case', 'raspberry pi 3b case', 'raspberry pi 3b+ case', 'pi 3 enclosure', 'rpi 3 case 3d print'],
    kit="board-enclosures",
    category="item",
    origin="base",
    compat=["electronics", "maker", "3d-print"],
    triangle_budget=3400,
)

wall = param("wall", 2.0, label="Wall thickness", unit="mm", min=1.6, max=4)
clr = param("clearance", 0.6, label="Board clearance", unit="mm", min=0.2, max=2)
post = param("standoff", 5, label="Standoff height", unit="mm", min=3, max=10)
head = param("headroom", 17, label="Headroom above PCB", unit="mm", min=11, max=31)
vents = param("vents", "none", choices=["none", "floor slots"], label="Floor vents")

case = param("case", "#2f3a40", label="Case colour")
presets({"orange": {"case": "#d9622b"}, "white": {"case": "#e4e6e8"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(x, y, z, r, h):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

L, W, T = 85, 56, 1.6
MARG = (0, 0, 0, 0)
HOLES = [(3.5, 3.5), (61.5, 3.5), (3.5, 52.5), (61.5, 52.5)]
PORTS = [('R', 10.25, 16.2, 13.5), ('R', 29, 13.6, 16.0), ('R', 47, 13.6, 16.0), ('B', 10.6, 8.8, 3.6), ('B', 32, 15.2, 6.0), ('B', 53.5, 7.4, 6.6)]
x0, x1 = -MARG[0] - clr, L + MARG[1] + clr
y0, y1 = -MARG[2] - clr, W + MARG[3] + clr
cx, cy, iw, ih = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
floor = 2.0
zp = floor + post + T
H = zp + head
shell = blk(0, 0, 0, iw + 2 * wall, ih + 2 * wall, H) - blk(0, 0, floor, iw, ih, H)

for hx, hy in HOLES:
    shell += cyl(hx - cx, hy - cy, floor - 0.1, 3.0, post + 0.1)
for hx, hy in HOLES:
        shell -= cyl(hx - cx, hy - cy, floor + 1, 1.1, post + 1)
    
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
