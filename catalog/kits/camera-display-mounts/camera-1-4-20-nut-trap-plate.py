# Source: ASME B18.2.2 hex nut 1/4-20: 7/16 in (11.11 mm) across flats, 7/32 in (5.56 mm) thick; ISO 1222 tripod connections via https://en.wikipedia.org/wiki/Tripod_(photography) - 1/4-20 UNC and 3/8-16 UNC camera threads
from build123d import *

meta(
    name="camera-1-4-20-nut-trap-plate",
    license="CC0-1.0",
    title="Camera 1/4-20 nut trap plate",
    description="Camera mounting plate 60 x 36 mm with a hex pocket for a 1/4-20 nut (11.11 mm across flats, 5.56 mm thick) and 6.6 mm bolt hole, two M3 holes. Knobs: plate thickness, fit clearance, plate length.",
    tags=["1/4-20 nut trap plate", "camera mount plate 1/4 20", "tripod screw plate", "camera base plate"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=1400,
)

thick = param("thick", 8, label="Plate thickness", unit="mm", min=7, max=14, step=1)
cl = param("cl", 0.2, label="Nut pocket clearance", unit="mm", min=0, max=0.6, step=0.1)
length = param("length", 60, label="Plate length", unit="mm", min=50, max=90, step=5)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

plate = blk(-length / 2, -18, 0, length, 36, thick)
plate -= cyl(3.3, thick + 2, 0, 0, -1)
nut = extrude(RegularPolygon(radius=(11.11 + cl) / 1.7320508, side_count=6), amount=5.96)
plate -= Pos(0, 0, thick - 5.96) * nut
for hx in (-1, 1):
    plate -= cyl(1.7, thick + 2, hx * (length / 2 - 8), 0, -1)
part = plate
emit_part("camera-1-4-20-nut-trap-plate", part, color=col)
