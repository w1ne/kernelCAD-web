# Source: https://wiki.dfrobot.com/dfr0486/ - DFR0486 SSD1306 module 41.2 x 26.2 mm, mounting holes 35 x 20 mm, 21.744 x 10.864 mm display area
from build123d import *

meta(
    name="ssd1306-oled-41x26-panel-bezel",
    license="CC0-1.0",
    title="SSD1306 OLED 41.2x26.2 panel bezel with screw posts",
    description="Front bezel for the 41.2 x 26.2 mm SSD1306 OLED module (DFRobot DFR0486) with 21.74 x 10.86 mm window and M2 posts on the 35 x 20 mm hole pattern, two M3 ears. Knobs: face, pocket depth, clearance.",
    tags=["ssd1306 oled 35x20 mount", "dfrobot oled mounting bracket", "oled bezel with screw posts", "oled panel mount m2"],
    kit="camera-display-mounts",
    category="attachment",
    origin="base",
    compat=["camera", "display", "mount", "3d-print"],
    triangle_budget=4300,
)

face = param("face", 2, label="Front face thickness", unit="mm", min=1.6, max=4, step=0.2)
wall = param("wall", 2.4, label="Rim wall", unit="mm", min=1.6, max=4, step=0.2)
cl = param("cl", 0.3, label="Module clearance", unit="mm", min=0, max=0.8, step=0.1)
margin = param("margin", 0, label="Window margin", unit="mm", min=0, max=2, step=0.25)
pd = param("pd", 8, label="Pocket depth", unit="mm", min=5, max=14, step=1)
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

W, H = 41.2, 26.2
part = bezel(W, H, 21.744 + margin * 2, 10.864 + margin * 2, face, pd, wall, cl)
for px in (-17.5, 17.5):
    for py in (-10, 10):
        part += cyl(2.8, pd - 2, px, py, face - 0.5) - cyl(0.8, pd, px, py, face + 0.5)
ox = W / 2 + cl / 2 + wall
for sx in (-1, 1):
    part += blk(sx * ox - (0 if sx > 0 else 12), -8, 0, 12, 16, 3)
    part -= cyl(1.7, 5, sx * (ox + 6), 0, -1)
emit_part("ssd1306-oled-41x26-panel-bezel", part, color=col)
