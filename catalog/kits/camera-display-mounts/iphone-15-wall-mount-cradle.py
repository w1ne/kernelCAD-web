# Source: iPhone 15 147.6 x 71.6 x 7.8 mm per https://deviceguides.vodafone.co.uk/apple/iphone-15-ios-27/specifications and https://www.yugatech.com/spec/apple-iphone-15/
from build123d import *

meta(
    name="iphone-15-wall-mount-cradle",
    license="CC0-1.0",
    title="iPhone 15 wall mount cradle",
    description="Wall-mounted dock for an iPhone 15 (71.6 x 147.6 x 7.8 mm): vertical back plate with two 4.5 mm screw holes and a bottom shelf with 7.8 mm lip slot and cable notch. Knobs: back thickness, fit clearance, plate height.",
    tags=["iphone 15 wall mount", "phone wall holder", "wall charging cradle phone", "phone wall dock 3d print"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=1000,
)

back = param("back", 4, label="Back plate thickness", unit="mm", min=3, max=8, step=1)
cl = param("cl", 0.6, label="Fit clearance", unit="mm", min=0, max=1.5, step=0.1)
height = param("height", 70, label="Plate height", unit="mm", min=50, max=100, step=5)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

pw, pt = 71.6 + cl, 7.8 + cl
W = pw + 12
plate = blk(-W / 2, 0, 0, W, back, height)
shelf = blk(-W / 2, 0, 0, W, back + pt + 5, 12)
shelf -= blk(-pw / 2, back, 4, pw, pt, 20)
shelf -= blk(-15, back + 2, -1, 30, pt + 8, 6)
for hz in (height - 10, height / 2 + 5):
    plate -= Pos(0, 0, hz) * Rot(X=90) * Cylinder(2.25, 20)
part = plate + shelf
emit_part("iphone-15-wall-mount-cradle", part, color=col)
