# Source: https://core-electronics.com.au/1602-character-lcd-black-on-green-hd44780-16x2.html.plain.md - 1602 HD44780 module 80 x 36 x 13.5 mm, 64.5 x 13.8 mm view area (other 1602 datasheets list a 64.5 x 14.0 mm window)
from build123d import *

meta(
    name="lcd-1602-panel-bezel",
    license="CC0-1.0",
    title="1602 LCD (16x2 HD44780) panel bezel",
    description="Front bezel for a 1602 16x2 character LCD module (80 x 36 mm PCB) with 64.5 x 14 mm window, pocket and two M3 mounting ears. Knobs: face thickness, pocket depth, clearance.",
    tags=["1602 lcd bezel", "16x2 lcd mount", "hd44780 lcd holder", "1602 lcd panel mount"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=1000,
)

face = param("face", 2, label="Front face thickness", unit="mm", min=1.6, max=4, step=0.2)
wall = param("wall", 2.4, label="Rim wall", unit="mm", min=1.6, max=4, step=0.2)
cl = param("cl", 0.3, label="Module clearance", unit="mm", min=0, max=0.8, step=0.1)
margin = param("margin", 0, label="Window margin", unit="mm", min=0, max=2, step=0.25)
pd = param("pd", 13.5, label="Pocket depth", unit="mm", min=8, max=20, step=0.5)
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

W, H = 80, 36
part = bezel(W, H, 64.5 + margin * 2, 14 + margin * 2, face, pd, wall, cl)
ox = W / 2 + cl / 2 + wall
for sx in (-1, 1):
    part += blk(sx * ox - (0 if sx > 0 else 12), -8, 0, 12, 16, 3)
    part -= cyl(1.7, 5, sx * (ox + 6), 0, -1)
emit_part("lcd-1602-panel-bezel", part, color=col)
