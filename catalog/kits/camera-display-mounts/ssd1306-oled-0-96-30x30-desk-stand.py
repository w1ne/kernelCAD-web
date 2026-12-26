# Source: https://wiki.dfrobot.com/dfr0650/ - DFR0650 SSD1306 0.96 in module 30 x 30 mm, 2.0 mm mounting holes, 21.744 x 10.864 mm display area
from build123d import *

meta(
    name="ssd1306-oled-0-96-30x30-desk-stand",
    license="CC0-1.0",
    title="SSD1306 0.96 inch OLED 30x30 desk stand",
    description="Tilted desk stand for a 30 x 30 mm SSD1306 0.96 inch OLED module with 21.74 x 10.86 mm window and braced base plate. Knobs: lean angle, face thickness, clearance.",
    tags=["oled desk stand", "ssd1306 stand", "0.96 oled holder angled", "oled module stand 3d print"],
    kit="camera-display-mounts",
    category="item",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=500,
)

phi = param("phi", 20, label="Screen tilt", unit="deg", min=5, max=40, step=1)
face = param("face", 2, label="Front face thickness", unit="mm", min=1.6, max=4, step=0.2)
wall = param("wall", 2.4, label="Rim wall", unit="mm", min=1.6, max=4, step=0.2)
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

fr = bezel(30, 30, 21.744, 10.864, face, 6, wall, cl)
part = stand(fr, phi, 4, 14)
emit_part("ssd1306-oled-0-96-30x30-desk-stand", part, color=col)
