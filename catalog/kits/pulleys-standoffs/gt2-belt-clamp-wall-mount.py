# Source: https://www.adafruit.com/product/1251 (GT2 belt 6 mm wide, 2 mm pitch; ridges at 2 mm pitch)
from build123d import *
from math import sin, cos, pi

meta(
    name="gt2-belt-clamp-wall-mount",
    license="CC0-1.0",
    title="GT2 belt clamp 6 mm wall mount lug",
    description="L-shaped GT2 belt clamp for 6 mm belt: 30 mm wide base with 6.4 mm gripped belt slot and a 22 mm tall mounting wall with 2 x 3.4 mm screw holes at 20 mm pitch. Knobs: wall thickness, slot width, screw hole.",
    tags=["gt2 belt clamp", "belt tensioner lug", "belt holder bracket", "3d printer belt mount"],
    kit="pulleys-standoffs",
    category="attachment",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=1100,
)

colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
wall_t = param("wallThickness", 4, label="Mounting wall thickness", unit="mm", min=3, max=8)
slot_w = param("slotWidth", 6.4, label="Belt slot width", unit="mm", min=6.2, max=7.0)
hole = param("holeDia", 3.4, label="Screw hole", unit="mm", min=3.0, max=4.0)

def box(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

body = box(0, 0, 0, 30, 16, 4) + box(0, -8 + wall_t / 2, 0, 30, wall_t, 22)
body -= box(0, 2, 2.6, 32, slot_w, 2)
for i in range(-6, 7):
    body += box(i * 2, 2, 2.6, 1.0, slot_w - 0.2, 0.8)
for x in (-10, 10):
    body -= Pos(x, 0, 14) * Rot(X=90) * Cylinder(hole / 2, 30, align=(Align.CENTER, Align.CENTER, Align.CENTER))
emit_part("clamp", body, color=colour)
