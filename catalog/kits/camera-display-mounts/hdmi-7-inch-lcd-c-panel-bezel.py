# Source: https://www.waveshare.com/wiki/7inch_HDMI_LCD_(C) - 7 in HDMI LCD (C) outline 164.90 x 106.96 x 8 mm, display area 154.21 x 85.92 mm
from build123d import *

meta(
    name="hdmi-7-inch-lcd-c-panel-bezel",
    license="CC0-1.0",
    title="7 inch HDMI LCD (C) 1024x600 panel bezel",
    description="Front bezel for the Waveshare 7 inch HDMI LCD (C), 164.9 x 106.96 x 8 mm, with 154.21 x 85.92 mm window, pocket and four M3 ears. Knobs: face thickness, pocket depth, clearance.",
    tags=["7 inch hdmi lcd bezel", "waveshare 7 inch display frame", "7 inch lcd panel mount", "raspberry pi 7 inch bezel"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=1900,
)

face = param("face", 2, label="Front face thickness", unit="mm", min=1.6, max=4, step=0.2)
wall = param("wall", 2.4, label="Rim wall", unit="mm", min=1.6, max=4, step=0.2)
cl = param("cl", 0.3, label="Module clearance", unit="mm", min=0, max=0.8, step=0.1)
margin = param("margin", 0, label="Window margin", unit="mm", min=0, max=2, step=0.25)
pd = param("pd", 8, label="Pocket depth", unit="mm", min=6, max=16, step=1)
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

W, H = 164.9, 106.96
part = bezel(W, H, 154.21 + margin * 2, 85.92 + margin * 2, face, pd, wall, cl)
ox = W / 2 + cl / 2 + wall
for sx in (-1, 1):
    for sy in (-1, 1):
        part += blk(sx * ox - (0 if sx > 0 else 12), sy * 30 - 8, 0, 12, 16, 3)
        part -= cyl(1.7, 5, sx * (ox + 6), sy * 30, -1)
emit_part("hdmi-7-inch-lcd-c-panel-bezel", part, color=col)
