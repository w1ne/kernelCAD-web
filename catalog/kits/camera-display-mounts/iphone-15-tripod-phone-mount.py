# Source: iPhone 15 147.6 x 71.6 x 7.8 mm per https://deviceguides.vodafone.co.uk/apple/iphone-15-ios-27/specifications and https://www.yugatech.com/spec/apple-iphone-15/; ISO 1222 tripod connections via https://en.wikipedia.org/wiki/Tripod_(photography) - 1/4-20 UNC and 3/8-16 UNC camera threads
from build123d import *

meta(
    name="iphone-15-tripod-phone-mount",
    license="CC0-1.0",
    title="iPhone 15 tripod phone mount (1/4-20)",
    description="Tripod cradle for an iPhone 15 (71.6 x 147.6 x 7.8 mm): 7.8 mm slot, front window, 1/4-20 base hole of 6.6 mm clearance or 5.1 mm tap pilot. Knobs: fit clearance, wall, hole style.",
    tags=["iphone 15 tripod mount", "phone tripod holder 1/4-20", "iphone 15 tripod adapter", "phone cradle tripod"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=500,
)

cl = param("cl", 0.6, label="Fit clearance", unit="mm", min=0, max=1.5, step=0.1)
wall = param("wall", 5, label="Wall thickness", unit="mm", min=3, max=10, step=1)
hole = param("hole", "clearance", choices=["clearance", "tap pilot"], label="Hole style")
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

pw, pt = 71.6 + cl, 7.8 + cl
hd = 6.6 if hole == "clearance" else 5.1
body = blk(-pw / 2 - wall, -pt / 2 - wall, 0, pw + 2 * wall, pt + 2 * wall, 40)
body -= blk(-pw / 2, -pt / 2, 8, pw, pt, 40)
body -= blk(-pw / 2 + 10, -pt / 2 - wall - 1, 14, pw - 20, wall + 2, 40)
foot = cyl(22, 6) + blk(-12, -pt / 2 - wall, 0, 24, pt + 2 * wall, 12)
part = body + foot - cyl(hd / 2, 9, 0, 0, -1)
emit_part("iphone-15-tripod-phone-mount", part, color=col)
