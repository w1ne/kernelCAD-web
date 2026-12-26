# Source: https://en.wikipedia.org/wiki/Flat_Display_Mounting_Interface - VESA MIS-D 75x75 and 100x100 M4 patterns, edge patterns 50x75 / 50x100 with 10 mm edge distance, 5 mm bracket hole, 10 mm max screw depth; ISO 1222 tripod connections via https://en.wikipedia.org/wiki/Tripod_(photography) - 1/4-20 UNC and 3/8-16 UNC camera threads
from build123d import *

meta(
    name="vesa-100x100-quarter-20-camera-plate",
    license="CC0-1.0",
    title="VESA 100x100 plate with 1/4-20 camera hub",
    description="VESA 100x100 mm plate with M4 holes and a central hub drilled for a 1/4-20 tripod screw: 6.6 mm clearance or 5.1 mm tap pilot. Knobs: thickness, hub height, hole style.",
    tags=["vesa to 1/4-20 adapter", "vesa 100x100 camera mount", "monitor camera mount plate", "1/4-20 vesa plate"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=2600,
)

thick = param("thick", 4, label="Plate thickness", unit="mm", min=3, max=10, step=0.5)
cl = param("cl", 0, label="Hole clearance", unit="mm", min=0, max=0.6, step=0.1)
hub = param("hub", 16, label="Hub height", unit="mm", min=8, max=30, step=2)
hole = param("hole", "clearance", choices=["clearance", "tap pilot"], label="Hole style")
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

t = thick
plate = blk(-60, -60, 0, 120, 120, t)
for hx, hy in [(-50, -50), (50, -50), (-50, 50), (50, 50)]:
    plate -= cyl((4.5 + cl) / 2, t + 2, hx, hy, -1)
hd = 6.6 if hole == "clearance" else 5.1
plate += cyl(18, hub, 0, 0, t)
plate -= cyl(hd / 2, t + hub + 2, 0, 0, -1)
part = plate
emit_part("vesa-100x100-quarter-20-camera-plate", part, color=col)
