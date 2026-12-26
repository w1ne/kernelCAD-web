# Source: https://www.iso.org/standard/ ISO 273 fine clearance holes M3 3.2 / M4 4.3 (https://www.engineersedge.com/hardware/clearance_holes_metric_13810.htm)
from build123d import *
from math import sin, cos, pi

meta(
    name="flanged-spacer-m4-round",
    license="CC0-1.0",
    title="M4 flanged round spacer",
    description="M4 round shoulder spacer with a 10 mm base flange: 8 mm OD, 4.3 mm clearance hole (ISO 273 fine series), 3-15 mm lengths. Knobs: length, hole diameter, flange thickness.",
    tags=["m4 spacer", "m4 flanged spacer", "pcb spacer round", "3d printed spacer washer"],
    kit="pulleys-standoffs",
    category="item",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=1300,
)

OD = 8
colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
length = int(param("length", "8", choices=["3", "5", "8", "10", "15"], label="Body length (mm)"))
hole = param("holeDia", 4.3, label="Hole diameter", unit="mm", min=4.1, max=5.3)
flange = param("flangeThickness", 1.6, label="Flange thickness", unit="mm", min=1.0, max=3.0)
body = Cylinder(OD / 2, length, align=(Align.CENTER, Align.CENTER, Align.MIN)) + Cylinder(10 / 2, flange, align=(Align.CENTER, Align.CENTER, Align.MIN))
body -= Pos(0, 0, -1) * Cylinder(hole / 2, length + 2, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("spacer", body, color=colour)
