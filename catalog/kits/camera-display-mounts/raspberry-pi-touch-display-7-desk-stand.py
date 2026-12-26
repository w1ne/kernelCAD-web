# Source: https://www.raspberrypi.com/documentation/accessories/display.html - Raspberry Pi Touch Display outer 192.96 x 110.76 mm, viewable 154.08 x 85.92 mm
from build123d import *

meta(
    name="raspberry-pi-touch-display-7-desk-stand",
    license="CC0-1.0",
    title="Raspberry Pi Touch Display 7 inch desk stand",
    description="Tilted desk stand for the original Raspberry Pi 7 inch Touch Display (192.96 x 110.76 mm outer, 154.08 x 85.92 mm viewable) with braced base. Knobs: screen tilt, pocket depth, base depth.",
    tags=["raspberry pi 7 inch touchscreen stand", "pi touch display stand", "official 7 inch display stand", "raspberry pi display holder"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=500,
)

phi = param("phi", 25, label="Screen tilt", unit="deg", min=5, max=45, step=1)
pd = param("pd", 10, label="Pocket depth", unit="mm", min=6, max=20, step=1)
back = param("back", 60, label="Base rear depth", unit="mm", min=20, max=100, step=5)
cl = param("cl", 0.4, label="Module clearance", unit="mm", min=0, max=1, step=0.1)
col = param("colour", "#2b2d31", label="Print colour")
presets({"white": {"colour": "#e9e9e6"}, "orange": {"colour": "#e8742a"}})

def blk(x, y, z, w, d, h):
    return Pos(x + w / 2, y + d / 2, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def bezel(W, H, ww, wh, face, pd, wall, cl):
    # face sits on z=0 (print face down); pocket opens upward for the module
    outer = blk(-W / 2 - cl / 2 - wall, -H / 2 - cl / 2 - wall, 0, W + cl + 2 * wall, H + cl + 2 * wall, face + pd)
    outer -= blk(-W / 2 - cl / 2, -H / 2 - cl / 2, face, W + cl, H + cl, pd + 1)
    outer -= blk(-ww / 2, -wh / 2, -1, ww, wh, face + 2)
    return outer

def stand(fr, phi, base_t, depth_back):
    # tilt a face-down bezel so the screen looks forward and up, add base plate and side braces
    fr = Rot(X=-(90 + phi)) * fr
    bb = fr.bounding_box()
    fr = Pos(0, 0, -bb.min.Z) * fr
    bb = fr.bounding_box()
    w = bb.max.X - bb.min.X
    base = blk(-w / 2, bb.min.Y - 6, 0, w, bb.max.Y - bb.min.Y + 6 + depth_back, base_t)
    out = fr + base
    for sx in (-1, 1):
        tri = extrude(Polygon((bb.max.Y - 2, base_t - 1), (bb.max.Y - 2, bb.max.Z - 8), (bb.max.Y + depth_back, base_t - 1), align=None), amount=4)
        out += Pos(sx * (w / 2 - 2), 0, 0) * Rot(Z=90) * Rot(X=90) * tri
    return out

fr = bezel(192.96, 110.76, 154.08, 85.92, 2.4, pd, 2.4, cl)
part = stand(fr, phi, 5, back)
emit_part("raspberry-pi-touch-display-7-desk-stand", part, color=col)
