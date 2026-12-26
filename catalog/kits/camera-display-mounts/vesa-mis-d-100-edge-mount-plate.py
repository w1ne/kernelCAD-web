# Source: https://en.wikipedia.org/wiki/Flat_Display_Mounting_Interface - VESA MIS-D 75x75 and 100x100 M4 patterns, edge patterns 50x75 / 50x100 with 10 mm edge distance, 5 mm bracket hole, 10 mm max screw depth
from build123d import *

meta(
    name="vesa-mis-d-100-edge-mount-plate",
    license="CC0-1.0",
    title="VESA MIS-D 100 edge mount plate (50x100, M4)",
    description="VESA MIS-D edge-mount plate, 100 x 50 mm hole pattern with 10 mm edge distance, four 4.5 mm holes for M4 screws, 120 x 70 mm with twin cable slots. Knobs: thickness, clearance, flange height.",
    tags=["vesa edge mount 50x100", "vesa mis-d 100 edge plate", "vesa 100 edge bracket", "vesa plate m4"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=1800,
)

thick = param("thick", 4, label="Plate thickness", unit="mm", min=3, max=10, step=0.5)
cl = param("cl", 0, label="Hole clearance", unit="mm", min=0, max=0.6, step=0.1)
flange = param("flange", 10, label="Edge flange height", unit="mm", min=0, max=25, step=5)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

t = thick
plate = blk(-60, -35, 0, 120, 70, t)
for hx in (-50, 50):
    for hy in (-25, 25):
        plate -= cyl((4.5 + cl) / 2, t + 2, hx, hy, -1)
for sx in (-20, 20):
    plate -= blk(sx - 10, -5, -1, 20, 10, t + 2)
part = plate
if flange > 0:
    part = plate + blk(-60, 35 - t, t, 120, t, flange)
emit_part("vesa-mis-d-100-edge-mount-plate", part, color=col)
