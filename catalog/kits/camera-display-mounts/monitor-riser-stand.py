# Source: Generic desk monitor riser - no published standard; width, depth and height are design parameters
from build123d import *

meta(
    name="monitor-riser-stand",
    license="CC0-1.0",
    title="Monitor riser stand with side panels",
    description="Desk monitor riser: 420 x 240 mm shelf on two side panels with cable openings, 100 mm tall by default. Knobs: width, depth, height, panel thickness.",
    tags=["monitor riser", "monitor stand riser 3d print", "desk shelf riser", "monitor riser stand"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=300,
)

width = param("width", 420, label="Width", unit="mm", min=300, max=600, step=10)
depth = param("depth", 240, label="Depth", unit="mm", min=180, max=320, step=10)
height = param("height", 100, label="Height", unit="mm", min=60, max=160, step=5)
wall = param("wall", 12, label="Panel thickness", unit="mm", min=6, max=20, step=1)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

part = blk(-width / 2, -depth / 2, height - wall, width, depth, wall)
for x0 in (-width / 2, width / 2 - wall):
    p = blk(x0, -depth / 2, 0, wall, depth, height - wall + 1)
    p -= blk(x0 - 1, -depth / 2 + 30, -1, wall + 2, depth - 60, (height - wall) * 0.6 + 1)
    part += p
emit_part("monitor-riser-stand", part, color=col)
