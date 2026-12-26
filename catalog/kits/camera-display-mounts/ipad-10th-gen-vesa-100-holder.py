# Source: iPad 10th generation 248.6 x 179.5 x 7 mm per https://deviceguides.vodafone.co.uk/apple/ipad-10th-generation-ipados-17/specifications (also EE, Optus guides); https://en.wikipedia.org/wiki/Flat_Display_Mounting_Interface - VESA MIS-D 75x75 and 100x100 M4 patterns, edge patterns 50x75 / 50x100 with 10 mm edge distance, 5 mm bracket hole, 10 mm max screw depth
from build123d import *

meta(
    name="ipad-10th-gen-vesa-100-holder",
    license="CC0-1.0",
    title="iPad 10th generation VESA 100x100 holder",
    description="VESA 100x100 M4 wall or arm holder for an iPad 10th generation (179.5 x 248.6 x 7 mm): 200 mm back plate with 4.5 mm holes, bottom shelf and side stops. Knobs: back thickness, fit clearance, stop height.",
    tags=["ipad vesa mount", "ipad 10th generation vesa holder", "tablet vesa 100x100 holder", "ipad wall mount"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=1800,
)

back = param("back", 5, label="Back plate thickness", unit="mm", min=4, max=10, step=1)
cl = param("cl", 0.8, label="Fit clearance", unit="mm", min=0, max=2, step=0.1)
stop = param("stop", 40, label="Side stop height", unit="mm", min=20, max=80, step=5)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

pw, pt = 179.5 + cl, 7 + cl
W = pw + 20
plate = blk(-W / 2, 0, 0, W, back, 150) - blk(-35, -1, 40, 70, back + 2, 70)
for hx in (-50, 50):
    for hz in (25, 125):
        plate -= Pos(hx, 0, hz) * Rot(X=90) * Cylinder(2.25, 20)
shelf = blk(-W / 2, 0, 0, W, back + pt + 6, 8) - blk(-pw / 2 + 12, back, -1, pw - 24, pt + 8, 10)
stops = blk(-W / 2, 0, 8, 10, back + pt + 6, stop - 8) + blk(W / 2 - 10, 0, 8, 10, back + pt + 6, stop - 8)
stops -= blk(-W / 2 - 1, back, 8, W + 2, pt, stop)
part = plate + shelf + stops
emit_part("ipad-10th-gen-vesa-100-holder", part, color=col)
