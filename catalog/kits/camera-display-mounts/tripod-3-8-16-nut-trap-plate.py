# Source: ASME B18.2.2 hex nut 3/8-16: 9/16 in (14.29 mm) across flats, 21/64 in (8.33 mm) thick; ISO 1222 tripod connections via https://en.wikipedia.org/wiki/Tripod_(photography) - 1/4-20 UNC and 3/8-16 UNC camera threads
from build123d import *

meta(
    name="tripod-3-8-16-nut-trap-plate",
    license="CC0-1.0",
    title="Tripod 3/8-16 nut trap plate",
    description="Tripod mounting plate 80 x 50 mm with a hex pocket for a 3/8-16 nut (14.29 mm across flats, 8.33 mm thick) and 9.9 mm bolt hole, four M4 holes. Knobs: plate thickness, fit clearance, plate length.",
    tags=["3/8-16 nut trap plate", "tripod head plate 3/8", "studio tripod mount plate", "3/8 inch tripod adapter plate"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=2200,
)

thick = param("thick", 12, label="Plate thickness", unit="mm", min=10, max=20, step=1)
cl = param("cl", 0.2, label="Nut pocket clearance", unit="mm", min=0, max=0.6, step=0.1)
length = param("length", 80, label="Plate length", unit="mm", min=60, max=120, step=5)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

plate = blk(-length / 2, -25, 0, length, 50, thick)
plate -= cyl(4.95, thick + 2, 0, 0, -1)
nut = extrude(RegularPolygon(radius=(14.29 + cl) / 1.7320508, side_count=6), amount=8.73)
plate -= Pos(0, 0, thick - 8.73) * nut
for hx in (-1, 1):
    for hy in (-1, 1):
        plate -= cyl(2.25, thick + 2, hx * (length / 2 - 8), hy * 16, -1)
part = plate
emit_part("tripod-3-8-16-nut-trap-plate", part, color=col)
