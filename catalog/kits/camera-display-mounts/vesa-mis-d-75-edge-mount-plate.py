# Source: https://en.wikipedia.org/wiki/Flat_Display_Mounting_Interface - VESA MIS-D 75x75 and 100x100 M4 patterns, edge patterns 50x75 / 50x100 with 10 mm edge distance, 5 mm bracket hole, 10 mm max screw depth
from build123d import *

meta(
    name="vesa-mis-d-75-edge-mount-plate",
    license="CC0-1.0",
    title="VESA MIS-D 75 edge mount plate (50x75, M4)",
    description="VESA MIS-D edge-mount plate, 75 x 50 mm hole pattern with 10 mm edge distance, four 4.5 mm holes for M4 screws, 95 x 70 mm and a cable slot. Knobs: thickness, clearance, slot length.",
    tags=["vesa edge mount 50x75", "vesa mis-d edge plate", "vesa 75 edge bracket", "vesa plate m4"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=1800,
)

thick = param("thick", 4, label="Plate thickness", unit="mm", min=3, max=10, step=0.5)
cl = param("cl", 0, label="Hole clearance", unit="mm", min=0, max=0.6, step=0.1)
slot = param("slot", 40, label="Cable slot length", unit="mm", min=10, max=50, step=5)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

t = thick
plate = blk(-47.5, -35, 0, 95, 70, t)
for hx in (-37.5, 37.5):
    for hy in (-25, 25):
        plate -= cyl((4.5 + cl) / 2, t + 2, hx, hy, -1)
plate -= blk(-slot / 2, -6, -1, slot, 12, t + 2)
part = plate
emit_part("vesa-mis-d-75-edge-mount-plate", part, color=col)
