# Source: Generic laptop riser - no published standard; width and rear height are design parameters
from build123d import *

meta(
    name="laptop-riser-stand",
    license="CC0-1.0",
    title="Laptop riser stand with front lip",
    description="Slanted laptop riser: 300 mm wide on two wedge side panels with a front lip and rear bar, 120 mm rear height by default. Knobs: width, rear height, panel thickness.",
    tags=["laptop riser stand", "laptop stand 3d print", "angled laptop stand", "notebook riser"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=300,
)

width = param("width", 300, label="Width", unit="mm", min=240, max=400, step=10)
rear = param("rear", 120, label="Rear height", unit="mm", min=70, max=180, step=5)
wall = param("wall", 8, label="Panel thickness", unit="mm", min=4, max=14, step=1)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

D, front = 250, 30
tri = extrude(Polygon((-D / 2, 0), (D / 2, 0), (D / 2, rear), (-D / 2, front), align=None), amount=wall)
side = Rot(Z=90) * Rot(X=90) * tri
part = Pos(-width / 2, 0, 0) * side + Pos(width / 2 - wall, 0, 0) * side
part += blk(-width / 2, -D / 2, front, width, wall, 20)
part += blk(-width / 2, D / 2 - wall, rear - 20, width, wall, 20)
emit_part("laptop-riser-stand", part, color=col)
