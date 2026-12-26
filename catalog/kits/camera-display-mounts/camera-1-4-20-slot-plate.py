# Source: ISO 1222 tripod connections via https://en.wikipedia.org/wiki/Tripod_(photography) - 1/4-20 UNC and 3/8-16 UNC camera threads
from build123d import *

meta(
    name="camera-1-4-20-slot-plate",
    license="CC0-1.0",
    title="Camera 1/4-20 adjustable slot plate",
    description="Camera base plate 76 x 40 mm with a long 6.6 mm slot for a 1/4-20 tripod screw and raised side rails. Knobs: plate thickness, slot length, rail height.",
    tags=["camera slot plate 1/4-20", "adjustable camera base plate", "tripod slot plate", "camera mount plate"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=400,
)

thick = param("thick", 5, label="Plate thickness", unit="mm", min=3, max=10, step=1)
slot = param("slot", 30, label="Slot length", unit="mm", min=10, max=50, step=5)
rail = param("rail", 6, label="Rail height", unit="mm", min=0, max=12, step=1)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

plate = blk(-38, -20, 0, 76, 40, thick)
plate -= blk(-slot / 2, -3.3, -1, slot, 6.6, thick + 2) + cyl(3.3, thick + 2, -slot / 2, 0, -1) + cyl(3.3, thick + 2, slot / 2, 0, -1)
part = plate
if rail > 0:
    for sy in (-1, 1):
        part += blk(-38, sy * 17.5 - 1.5, thick, 76, 3, rail)
emit_part("camera-1-4-20-slot-plate", part, color=col)
