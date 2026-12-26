# Source: https://www.adafruit.com/product/1251 (GT2 belt 6 mm wide, 2 mm pitch; ridges at 2 mm pitch)
from build123d import *
from math import sin, cos, pi

meta(
    name="gt2-belt-clamp-flat",
    license="CC0-1.0",
    title="GT2 belt clamp 6 mm flat plate",
    description="Flat GT2 belt clamp for 6 mm belt: 34 x 20 mm plate, 6.4 mm belt slot with 2 mm pitch grip ridges, 4 x 3.4 mm screw holes (M3). Knobs: plate thickness, slot width, screw hole.",
    tags=["gt2 belt clamp", "belt clamp 6mm", "2gt belt holder", "3d printer belt clip"],
    kit="pulleys-standoffs",
    category="attachment",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=2000,
)

colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
plate_t = param("plateThickness", 4, label="Plate thickness", unit="mm", min=3, max=8)
slot_w = param("slotWidth", 6.4, label="Belt slot width", unit="mm", min=6.2, max=7.0)
hole = param("holeDia", 3.4, label="Screw hole", unit="mm", min=3.0, max=4.0)

def box(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

body = box(0, 0, 0, 34, 20, plate_t)
body -= box(0, 0, plate_t - 1.4, 36, slot_w, 2)
for i in range(-7, 8):
    body += box(i * 2, 0, plate_t - 1.4, 1.0, slot_w - 0.2, 0.8)
for x in (-13, 13):
    for y in (-7.2, 7.2):
        body -= Pos(x, y, -1) * Cylinder(hole / 2, plate_t + 2, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("clamp", body, color=colour)
