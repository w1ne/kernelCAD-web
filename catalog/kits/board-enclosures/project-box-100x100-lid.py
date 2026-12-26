# Source: ISO 262 / ISO 273 M3 screw (3.4 mm medium clearance hole) - lid screw holes; box size is a nominal 100 x 100 mm design size, not a vendor part
from build123d import *

meta(
    name="project-box-100x100-lid",
    license="CC0-1.0",
    title="Project box 100x100 mm lid",
    description="Screw lid for the 100 x 100 mm project box with four 3.4 mm M3 holes, locating tabs and vent slot or rib styles.",
    tags=['100x100 project box lid', '100mm enclosure lid', 'm3 screw lid'],
    kit="board-enclosures",
    category="item",
    origin="base",
    compat=["electronics", "maker", "3d-print"],
    triangle_budget=1800,
)

wall = param("wall", 2.4, label="Box wall thickness", unit="mm", min=1.6, max=4)
plate = param("plate", 3.0, label="Lid thickness", unit="mm", min=2, max=6)
style = param("style", "flat", choices=["flat", "vented", "ribbed"], label="Lid style")
fit = param("fit", 0.3, label="Locating tab gap", unit="mm", min=0.1, max=0.6)
lid = param("lid", "#3b4650", label="Lid colour")
presets({"orange": {"lid": "#d9622b"}, "white": {"lid": "#e4e6e8"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(x, y, z, r, h):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

OX, OY = 100, 100
BR = 4.0
top = blk(0, 0, 0, OX, OY, plate)
px, py = OX / 2 - wall - BR + 0.5, OY / 2 - wall - BR + 0.5
iw, ih = OX - 2 * wall - 2 * fit, OY - 2 * wall - 2 * fit
for s in (-1, 1):
    top += blk(0, s * (ih / 2 - 0.8), plate - 0.1, iw * 0.4, 1.6, 3.1)
    top += blk(s * (iw / 2 - 0.8), 0, plate - 0.1, 1.6, ih * 0.4, 3.1)
for sx in (-1, 1):
    for sy in (-1, 1):
        top -= cyl(sx * px, sy * py, -1, 1.7, plate + 2)
if style == "vented":
    for i in range(-2, 3):
        top -= blk(i * 12, 0, -1, 2.4, OY * 0.3, plate + 2)
elif style == "ribbed":
    for i in range(-2, 3):
        top += blk(0, i * 12, plate - 0.1, OX * 0.5, 1.6, 1.5)
emit_part("lid", top, color=lid)
