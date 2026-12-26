# Source: https://www.waveshare.com/2.4inch-lcd-module.htm - Waveshare 2.4 in ILI9341 module outline 70.5 x 43.3 mm, display area 36.72 x 48.96 mm
from build123d import *

meta(
    name="tft-2-4-ili9341-desk-stand",
    license="CC0-1.0",
    title="2.4 inch ILI9341 TFT desk stand",
    description="Tilted desk stand for a Waveshare 2.4 inch ILI9341 TFT module (43.3 x 70.5 mm) with 36.72 x 48.96 mm window and braced base. Knobs: screen tilt, pocket depth, clearance.",
    tags=["2.4 tft stand", "ili9341 desk stand", "tft lcd holder angled", "240x320 display stand"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=500,
)

phi = param("phi", 20, label="Screen tilt", unit="deg", min=5, max=40, step=1)
pd = param("pd", 8, label="Pocket depth", unit="mm", min=4, max=14, step=1)
face = param("face", 2, label="Front face thickness", unit="mm", min=1.6, max=4, step=0.2)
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

fr = bezel(43.3, 70.5, 36.72, 48.96, face, pd, 2.4, cl)
part = stand(fr, phi, 4, 25)
emit_part("tft-2-4-ili9341-desk-stand", part, color=col)
