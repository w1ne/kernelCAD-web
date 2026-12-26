# Source: https://docs.arduino.cc/resources/datasheets/A000067-datasheet.pdf - section 6.2 mount holes drawing: 101.6 x 53.3 mm board, 6 x 3.2 mm holes at (13.97,2.54) (15.24,50.8) (66.04,7.62) (66.04,35.56) (90.17,50.8) (96.52,2.54) mm, read from the drawing
from build123d import *

meta(
    name="arduino-mega-2560-case",
    license="CC0-1.0",
    title="Arduino Mega 2560 case",
    description="Arduino Mega 2560 R3 case base for the 101.6 x 53.3 mm board, six standoffs for the 3.2 mm holes (M3), USB-B and DC jack openings on the left wall.",
    tags=['arduino mega case', 'arduino mega 2560 enclosure', 'mega 2560 r3 box', 'arduino mega 3d print case'],
    kit="board-enclosures",
    category="item",
    origin="base",
    compat=["electronics", "maker", "3d-print"],
    triangle_budget=5000,
)

wall = param("wall", 2.0, label="Wall thickness", unit="mm", min=1.6, max=4)
clr = param("clearance", 0.6, label="Board clearance", unit="mm", min=0.2, max=2)
post = param("standoff", 5, label="Standoff height", unit="mm", min=3, max=10)
head = param("headroom", 14, label="Headroom above PCB", unit="mm", min=8, max=28)
vents = param("vents", "none", choices=["none", "floor slots"], label="Floor vents")

case = param("case", "#2f3a40", label="Case colour")
presets({"orange": {"case": "#d9622b"}, "white": {"case": "#e4e6e8"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(x, y, z, r, h):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

L, W, T = 101.6, 53.3, 1.6
MARG = (6.5, 0, 0, 0)
HOLES = [(13.97, 2.54), (15.24, 50.8), (66.04, 7.62), (66.04, 35.56), (90.17, 50.8), (96.52, 2.54)]
PORTS = [('L', 38.0, 12.8, 11.0), ('L', 7.5, 9.6, 11.0)]
x0, x1 = -MARG[0] - clr, L + MARG[1] + clr
y0, y1 = -MARG[2] - clr, W + MARG[3] + clr
cx, cy, iw, ih = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
floor = 2.0
zp = floor + post + T
H = zp + head
shell = blk(0, 0, 0, iw + 2 * wall, ih + 2 * wall, H) - blk(0, 0, floor, iw, ih, H)

for hx, hy in HOLES:
    shell += cyl(hx - cx, hy - cy, floor - 0.1, 3.2, post + 0.1)
for hx, hy in HOLES:
        shell -= cyl(hx - cx, hy - cy, floor + 1, 1.25, post + 1)
    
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
