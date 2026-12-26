# Source: iPad 10th generation 248.6 x 179.5 x 7 mm per https://deviceguides.vodafone.co.uk/apple/ipad-10th-generation-ipados-17/specifications (also EE, Optus guides); ISO 1222 tripod connections via https://en.wikipedia.org/wiki/Tripod_(photography) - 1/4-20 UNC and 3/8-16 UNC camera threads
from build123d import *

meta(
    name="ipad-10th-gen-tripod-mount",
    license="CC0-1.0",
    title="iPad 10th generation tripod mount (1/4-20)",
    description="Tripod clamp tray for an iPad 10th generation (179.5 x 248.6 x 7 mm): U-shaped cradle with 7 mm slot and a 1/4-20 base boss, 6.6 mm clearance or 5.1 mm tap pilot. Knobs: fit clearance, wall, hole style.",
    tags=["ipad tripod mount", "ipad 10th generation tripod holder", "tablet tripod mount 1/4-20", "ipad camera tripod bracket"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=700,
)

cl = param("cl", 0.8, label="Fit clearance", unit="mm", min=0, max=2, step=0.1)
wall = param("wall", 6, label="Wall thickness", unit="mm", min=4, max=10, step=1)
hole = param("hole", "clearance", choices=["clearance", "tap pilot"], label="Hole style")
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

pw, pt = 179.5 + cl, 7 + cl
hd = 6.6 if hole == "clearance" else 5.1
tray = blk(-pw / 2 - wall, -pt / 2 - wall, 0, pw + 2 * wall, pt + 2 * wall, 40) - blk(-pw / 2, -pt / 2, 8, pw, pt, 40)
tray -= blk(-pw / 2 + 12, -pt / 2 - wall - 1, 8, pw - 24, wall + 2, 40)
tray -= blk(-pw / 2 + 25, -pt / 2 - 1, -1, pw - 50, pt + 2, 9)
part = tray + cyl(20, 3) + blk(-18, -pt / 2 - wall, 0, 36, pt + 2 * wall, 12) + blk(-20, -pt / 2 - wall - 4, 0, 40, pt + 2 * wall + 8, 8)
part -= cyl(hd / 2, 11, 0, 0, -1)
emit_part("ipad-10th-gen-tripod-mount", part, color=col)
