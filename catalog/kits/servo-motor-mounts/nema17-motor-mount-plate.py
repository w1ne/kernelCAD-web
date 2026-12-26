# Source: https://pic.hallikainen.org/techref/io/stepper/nemasizes.htm (NEMA ICS 16 table) - hole square, pilot, shaft and hole sizes
from build123d import *

meta(
    name="nema17-motor-mount-plate",
    license="CC0-1.0",
    title="NEMA 17 stepper motor mount plate",
    description="Flat NEMA 17 stepper mounting plate: 42.3 mm frame, 31 mm hole square, 22 mm pilot, 4 x 3.4 mm holes. Two side tabs with 5.5 mm holes. Knobs: thickness, pilot clearance, border.",
    tags=['nema 17 mount plate', 'nema 17 stepper motor bracket', 'nema 17 motor plate'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=3100,
)

t = param("t", 4, label="Plate thickness", min=3, max=10, unit="mm")
clr = param("clr", 0.4, label="Pilot clearance", min=0.1, max=1.0, unit="mm")
edge = param("edge", 10, label="Border", min=5, max=16, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

p, pil, hd = 31, 22, 3.4
W = p + 2*(hd/2 + edge)
tab = 14
solid = blk(0, 0, 0, W, W, t)
for sx in (-1, 1):
    solid += blk(sx*(W/2 + tab/2 - 1), 0, 0, tab, 14, t)
    solid -= cyl(5.5/2, t + 2, sx*(W/2 + tab/2 - 1 + 1), 0, -1)
solid -= cyl(pil/2 + clr, t + 2, 0, 0, -1)
for sx in (-1, 1):
    for sy in (-1, 1):
        solid -= cyl(hd/2, t + 2, sx*p/2, sy*p/2, -1)
emit_part("nema17-motor-mount-plate", solid, color=color)
