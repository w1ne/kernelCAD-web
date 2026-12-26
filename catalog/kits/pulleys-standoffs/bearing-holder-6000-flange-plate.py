# Source: https://docs.rs-online.com/6050/A700000014719571.pdf (608 8x22x7), https://boltsparts.github.io/en/parts/standards/DIN625_1.html (625 5x16x5, 6000 10x26x8)
from build123d import *
from math import sin, cos, pi

meta(
    name="bearing-holder-6000-flange-plate",
    license="CC0-1.0",
    title="6000 bearing holder flange plate",
    description="Flange plate holder for a 6000 (10 x 26 x 8 mm) bearing: 46 mm square plate, 26 mm pocket with retaining lip, 4 x 5.5 mm holes on 34 mm square pitch. Knobs: pocket clearance, lip thickness, mounting hole.",
    tags=["6000 bearing holder", "6000zz bearing mount", "bearing housing 3d print", "flange bearing plate"],
    kit="pulleys-standoffs",
    category="attachment",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=3000,
)

BRG_OD, BRG_W, PLATE, HOLE_PITCH = 26, 8, 46, 34
colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
clr = param("pocketClearance", 0.1, label="Bearing pocket clearance", unit="mm", min=0.0, max=0.3)
lip = param("lipThickness", 1.6, label="Retaining lip thickness", unit="mm", min=1.6, max=4.0)
hole = param("holeDia", 5.5, label="Mounting hole", unit="mm", min=5.0, max=7.0)
height = BRG_W + lip + 0.5
body = Box(PLATE, PLATE, height, align=(Align.CENTER, Align.CENTER, Align.MIN))
body += Pos(0, 0, 0) * Cylinder(BRG_OD / 2 + 3.2, height + 3, align=(Align.CENTER, Align.CENTER, Align.MIN))
body -= Pos(0, 0, lip) * Cylinder(BRG_OD / 2 + clr, BRG_W + 4, align=(Align.CENTER, Align.CENTER, Align.MIN))
body -= Pos(0, 0, -1) * Cylinder(BRG_OD / 2 - 3, lip + 2, align=(Align.CENTER, Align.CENTER, Align.MIN))
for sx in (-1, 1):
    for sy in (-1, 1):
        body -= Pos(sx * HOLE_PITCH / 2, sy * HOLE_PITCH / 2, -1) * Cylinder(hole / 2, height + 2, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("holder", body, color=colour)
