# Source: iPad 10th generation 248.6 x 179.5 x 7 mm per https://deviceguides.vodafone.co.uk/apple/ipad-10th-generation-ipados-17/specifications (also EE, Optus guides)
from build123d import *

meta(
    name="ipad-10th-gen-desk-stand",
    license="CC0-1.0",
    title="iPad 10th generation desk stand",
    description="Portrait desk stand for an iPad 10th generation (179.5 x 248.6 x 7 mm): tilted 7 mm slot in a 200 mm wide base block with cable pass-through. Knobs: lean angle, fit clearance, base height.",
    tags=["ipad 10th generation stand", "ipad desk stand 3d print", "tablet stand ipad 10", "ipad dock stand"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=500,
)

tilt = param("tilt", 20, label="Lean angle from vertical", unit="deg", min=10, max=40, step=1)
cl = param("cl", 0.8, label="Fit clearance", unit="mm", min=0, max=2, step=0.1)
height = param("height", 40, label="Base height", unit="mm", min=30, max=60, step=5)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

pw, pt = 179.5 + cl, 7 + cl
body = blk(-pw / 2 - 10, -45, 0, pw + 20, 90, height)
body -= Pos(0, 0, 12) * Rot(X=-tilt) * Pos(0, 0, 150) * Box(pw, pt, 300)
body -= blk(-30, -45, 6, 60, 25, height)
part = body
emit_part("ipad-10th-gen-desk-stand", part, color=col)
