# Source: https://brassland.com/products/standard-parts/hex-standoffs/ (M4 hex 7.0 mm AF, 8 mm male thread; lengths 8-30 mm), https://www.essentracomponents.com (M2 4.0 mm AF, M2.5 5.0 mm AF), https://www.farnell.com/datasheets/1496355.pdf (M3 5.5 mm AF); tap drills ISO 262 M2 1.6 / M2.5 2.05 / M3 2.5 / M4 3.3
from build123d import *
from math import sin, cos, pi

meta(
    name="round-standoff-m3-female-female",
    license="CC0-1.0",
    title="M3 round standoff female-female",
    description="M3 round PCB standoff, female-female: 6 mm OD, 5-20 mm lengths, 2.5 mm tap-drill through hole, chamfered end. Knobs: length, hole diameter.",
    tags=["m3 round standoff", "m3 round spacer female", "pcb standoff round", "cylindrical standoff"],
    kit="pulleys-standoffs",
    category="item",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=1600,
)

OD = 6
colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
length = int(param("length", "10", choices=["5", "8", "10", "15", "20"], label="Body length (mm)"))
hole = param("holeDia", 2.5, label="Hole diameter", unit="mm", min=2.2, max=3.5)

body = Cylinder(OD / 2, length, align=(Align.CENTER, Align.CENTER, Align.MIN))
body -= Pos(0, 0, -1) * Cylinder(hole / 2, length + 2, align=(Align.CENTER, Align.CENTER, Align.MIN))
body = chamfer(body.edges().filter_by(GeomType.CIRCLE).group_by(Axis.Z)[-1], 0.4)
emit_part("spacer", body, color=colour)
