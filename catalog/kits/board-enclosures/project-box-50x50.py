# Source: ISO 262 / ISO 724 M3 coarse thread - 2.5 mm tapping drill for the corner bosses; box size is a nominal 50 x 50 mm design size, not a vendor part
from build123d import *

meta(
    name="project-box-50x50",
    license="CC0-1.0",
    title="Project box 50x50 mm",
    description="50 x 50 mm square project box, 25 mm tall, with four M3 corner bosses, optional cable hole and wall-mount ears.",
    tags=['50x50 project box', 'small electronics enclosure', '50mm square box', '3d print project box'],
    kit="board-enclosures",
    category="item",
    origin="base",
    compat=["electronics", "maker", "3d-print"],
    triangle_budget=2900,
)

wall = param("wall", 2.0, label="Wall thickness", unit="mm", min=1.6, max=4)
height = param("height", 25, label="Box height", unit="mm", min=15, max=50)
gland = param("gland", "none", choices=["none", "12 mm", "16 mm"], label="Cable hole")
ears = param("ears", "no", choices=["no", "yes"], label="Wall-mount ears")
case = param("case", "#3b4650", label="Box colour")
presets({"orange": {"case": "#d9622b"}, "white": {"case": "#e4e6e8"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(x, y, z, r, h):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

OX, OY = 50, 50
BR = 3.5
shell = blk(0, 0, 0, OX, OY, height) - blk(0, 0, 2, OX - 2 * wall, OY - 2 * wall, height)
px, py = OX / 2 - wall - BR + 0.5, OY / 2 - wall - BR + 0.5
for sx in (-1, 1):
    for sy in (-1, 1):
        shell += cyl(sx * px, sy * py, 1.9, BR, height - 1.9)
for sx in (-1, 1):
    for sy in (-1, 1):
        shell -= cyl(sx * px, sy * py, 4, 1.25, height)
if gland != "none":
    d = float(gland.split()[0])
    shell -= Pos(0, -OY / 2, 2 + d / 2 + 4) * Rot(X=90) * Cylinder(d / 2, 2 * wall + 2, align=(Align.CENTER, Align.CENTER, Align.CENTER))
if ears == "yes":
    for s in (-1, 1):
        ear = blk(s * (OX / 2 + 5), 0, 0, 10 + 2, 14, 2.4)
        shell += ear
        shell -= cyl(s * (OX / 2 + 6), 0, -1, 2.25, 5)
emit_part("box", shell, color=case)
