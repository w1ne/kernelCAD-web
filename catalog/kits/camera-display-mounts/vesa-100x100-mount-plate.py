# Source: https://en.wikipedia.org/wiki/Flat_Display_Mounting_Interface - VESA MIS-D 75x75 and 100x100 M4 patterns, edge patterns 50x75 / 50x100 with 10 mm edge distance, 5 mm bracket hole, 10 mm max screw depth
from build123d import *

meta(
    name="vesa-100x100-mount-plate",
    license="CC0-1.0",
    title="VESA 100x100 mount plate with spacer bosses (MIS-D, M4)",
    description="VESA MIS-D 100x100 mm mount plate, 120 mm square, four 4.5 mm holes for M4 screws, square cable window and raised bosses. Knobs: thickness, hole clearance, boss height.",
    tags=["vesa 100x100 mount plate", "vesa 100 adapter plate", "mis-d 100 bracket", "vesa plate m4"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=3400,
)

thick = param("thick", 4, label="Plate thickness", unit="mm", min=3, max=10, step=0.5)
cl = param("cl", 0, label="Hole clearance", unit="mm", min=0, max=0.6, step=0.1)
boss = param("boss", 8, label="Boss height", unit="mm", min=0, max=10, step=1)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

t = thick
plate = blk(-60, -60, 0, 120, 120, t) - blk(-30, -30, -1, 60, 60, t + 2)
if boss > 0:
    for hx, hy in [(-50, -50), (50, -50), (-50, 50), (50, 50)]:
        plate += cyl(8, boss, hx, hy, t)
for hx, hy in [(-50, -50), (50, -50), (-50, 50), (50, 50)]:
    plate -= cyl((4.5 + cl) / 2, t + 2, hx, hy, -1)
part = plate
emit_part("vesa-100x100-mount-plate", part, color=col)
