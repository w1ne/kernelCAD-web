# Source: https://core-electronics.com.au/1602-character-lcd-black-on-green-hd44780-16x2.html.plain.md - 1602 HD44780 module 80 x 36 x 13.5 mm, 64.5 x 13.8 mm view area (other 1602 datasheets list a 64.5 x 14.0 mm window)
from build123d import *

meta(
    name="lcd-1602-desk-stand",
    license="CC0-1.0",
    title="1602 LCD (16x2) desk stand",
    description="Tilted desk stand for a 1602 16x2 LCD module (80 x 36 mm) with 64.5 x 14 mm window and braced base. Knobs: screen tilt, face thickness, pocket depth.",
    tags=["1602 lcd stand", "16x2 lcd desk holder", "lcd1602 angled stand", "hd44780 lcd stand"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=500,
)

phi = param("phi", 25, label="Screen tilt", unit="deg", min=5, max=45, step=1)
face = param("face", 2, label="Front face thickness", unit="mm", min=1.6, max=4, step=0.2)
pd = param("pd", 13.5, label="Pocket depth", unit="mm", min=8, max=20, step=0.5)
cl = param("cl", 0.3, label="Module clearance", unit="mm", min=0, max=0.8, step=0.1)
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

fr = bezel(80, 36, 64.5, 14, face, pd, 2.4, cl)
part = stand(fr, phi, 4, 20)
emit_part("lcd-1602-desk-stand", part, color=col)
