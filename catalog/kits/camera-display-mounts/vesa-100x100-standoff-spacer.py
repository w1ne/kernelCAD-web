# Source: https://en.wikipedia.org/wiki/Flat_Display_Mounting_Interface - VESA MIS-D 75x75 and 100x100 M4 patterns, edge patterns 50x75 / 50x100 with 10 mm edge distance, 5 mm bracket hole, 10 mm max screw depth
from build123d import *

meta(
    name="vesa-100x100-standoff-spacer",
    license="CC0-1.0",
    title="VESA 100x100 standoff spacer frame (M4)",
    description="VESA 100x100 mm spacer frame lifting a monitor off a wall mount: four 14 mm posts with 4.5 mm M4 holes joined by a square base frame. Knobs: post height, hole clearance, frame bar width.",
    tags=["vesa spacer", "vesa standoff 100x100", "vesa extension spacer", "monitor wall mount spacer"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=3500,
)

post = param("post", 15, label="Post height", unit="mm", min=10, max=40, step=1)
cl = param("cl", 0, label="Hole clearance", unit="mm", min=0, max=0.6, step=0.1)
bar = param("bar", 10, label="Frame bar width", unit="mm", min=6, max=20, step=1)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

plate = blk(-57, -57, 0, 114, 114, 4) - blk(-57 + bar, -57 + bar, -1, 114 - 2 * bar, 114 - 2 * bar, 6)
for hx, hy in [(-50, -50), (50, -50), (-50, 50), (50, 50)]:
    plate += cyl(7, post, hx, hy, 0)
for hx, hy in [(-50, -50), (50, -50), (-50, 50), (50, 50)]:
    plate -= cyl((4.5 + cl) / 2, post + 2, hx, hy, -1)
part = plate
emit_part("vesa-100x100-standoff-spacer", part, color=col)
