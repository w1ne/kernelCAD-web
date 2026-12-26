# Source: https://en.wikipedia.org/wiki/Flat_Display_Mounting_Interface - VESA MIS-D 75x75 and 100x100 M4 patterns, edge patterns 50x75 / 50x100 with 10 mm edge distance, 5 mm bracket hole, 10 mm max screw depth
from build123d import *

meta(
    name="vesa-75-to-100-adapter-plate",
    license="CC0-1.0",
    title="VESA 75x75 to 100x100 adapter plate",
    description="Adapter plate with both VESA MIS-D patterns: 75x75 and 100x100 mm, eight 4.5 mm holes for M4 screws, 120 mm square with round centre window. Knobs: thickness, clearance, window size.",
    tags=["vesa 75 to 100 adapter", "vesa adapter plate 75x75 to 100x100", "monitor vesa converter", "vesa plate m4"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=3900,
)

thick = param("thick", 4, label="Plate thickness", unit="mm", min=3, max=10, step=0.5)
cl = param("cl", 0, label="Hole clearance", unit="mm", min=0, max=0.6, step=0.1)
window = param("window", 40, label="Window diameter", unit="mm", min=0, max=60, step=5)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

t = thick
plate = blk(-60, -60, 0, 120, 120, t)
for hx, hy in [(-37.5, -37.5), (37.5, -37.5), (-37.5, 37.5), (37.5, 37.5)]:
    plate -= cyl((4.5 + cl) / 2, t + 2, hx, hy, -1)
for hx, hy in [(-50, -50), (50, -50), (-50, 50), (50, 50)]:
    plate -= cyl((4.5 + cl) / 2, t + 2, hx, hy, -1)
if window > 0:
    plate -= cyl(window / 2, t + 2, 0, 0, -1)
part = plate
emit_part("vesa-75-to-100-adapter-plate", part, color=col)
