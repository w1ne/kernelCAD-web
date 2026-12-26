# Source: https://brassland.com/products/standard-parts/hex-standoffs/ (M4 hex 7.0 mm AF, 8 mm male thread; lengths 8-30 mm), https://www.essentracomponents.com (M2 4.0 mm AF, M2.5 5.0 mm AF), https://www.farnell.com/datasheets/1496355.pdf (M3 5.5 mm AF); tap drills ISO 262 M2 1.6 / M2.5 2.05 / M3 2.5 / M4 3.3
from build123d import *
from math import sin, cos, pi

meta(
    name="hex-standoff-m4-female-female",
    license="CC0-1.0",
    title="M4 hex standoff female-female",
    description="M4 hex PCB standoff, female-female: 7.0 mm across flats, 8-30 mm body lengths, 3.3 mm tap-drill through hole. Knobs: length, hole diameter.",
    tags=["m4 hex standoff", "m4 female female standoff", "pcb spacer", "hex spacer 3d print"],
    kit="pulleys-standoffs",
    category="item",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=500,
)

M = 4
AF = 7.0
colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
length = int(param("length", "15", choices=["8", "10", "15", "20", "25", "30"], label="Body length (mm)"))
hole = param("holeDia", 3.3, label="Thread hole (tap drill)", unit="mm", min=3.0, max=4.3)

body = extrude(RegularPolygon(radius=AF / 3 ** 0.5, side_count=6), amount=length)
body -= Pos(0, 0, -1) * Cylinder(hole / 2, length + 2, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("standoff", body, color=colour)
