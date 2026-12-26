# Source: iPhone 15 147.6 x 71.6 x 7.8 mm per https://deviceguides.vodafone.co.uk/apple/iphone-15-ios-27/specifications and https://www.yugatech.com/spec/apple-iphone-15/
from build123d import *

meta(
    name="iphone-15-desk-stand",
    license="CC0-1.0",
    title="iPhone 15 desk stand (charging slot)",
    description="Desk dock for an iPhone 15 (71.6 x 147.6 x 7.8 mm) with a tilted 7.8 mm slot and a 14 mm cable hole for USB-C charging. Knobs: tilt angle, fit clearance, wall.",
    tags=["iphone 15 desk stand", "phone charging dock stand", "phone stand 3d print", "iphone 15 stand with cable hole"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=500,
)

tilt = param("tilt", 15, label="Lean angle from vertical", unit="deg", min=5, max=35, step=1)
cl = param("cl", 0.6, label="Fit clearance", unit="mm", min=0, max=1.5, step=0.1)
wall = param("wall", 8, label="Side wall", unit="mm", min=5, max=14, step=1)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

pw, pt = 71.6 + cl, 7.8 + cl
body = blk(-pw / 2 - wall, -40, 0, pw + 2 * wall, 80, 38)
body -= Pos(0, 0, 10) * Rot(X=-tilt) * Pos(0, 0, 80) * Box(pw, pt, 160)
body -= cyl(7, 12, 0, -8, -1)
part = body
emit_part("iphone-15-desk-stand", part, color=col)
