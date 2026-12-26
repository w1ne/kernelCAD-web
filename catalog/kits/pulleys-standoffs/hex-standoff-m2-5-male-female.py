# Source: https://brassland.com/products/standard-parts/hex-standoffs/ (M4 hex 7.0 mm AF, 8 mm male thread; lengths 8-30 mm), https://www.essentracomponents.com (M2 4.0 mm AF, M2.5 5.0 mm AF), https://www.farnell.com/datasheets/1496355.pdf (M3 5.5 mm AF); tap drills ISO 262 M2 1.6 / M2.5 2.05 / M3 2.5 / M4 3.3
from build123d import *
from math import sin, cos, pi

meta(
    name="hex-standoff-m2-5-male-female",
    license="CC0-1.0",
    title="M2.5 hex standoff male-female",
    description="M2.5 hex PCB standoff, male-female: 5.0 mm across flats, 6-16 mm body lengths, 5 mm male stud, 2.05 mm tap-drill female hole. Knobs: length, stud length, hole diameter.",
    tags=["m2.5 hex standoff", "m2.5 male female standoff", "pcb standoff 3d print", "hex spacer"],
    kit="pulleys-standoffs",
    category="item",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=900,
)

M = 2.5
AF = 5.0
colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
length = int(param("length", "10", choices=["6", "8", "10", "12", "16"], label="Body length (mm)"))
hole = param("holeDia", 2.05, label="Thread hole (tap drill)", unit="mm", min=1.7499999999999998, max=3.05)
stud = param("studLength", 5, label="Male stud length", unit="mm", min=3, max=10)
body = extrude(RegularPolygon(radius=AF / 3 ** 0.5, side_count=6), amount=length)
body += Pos(0, 0, length - 0.01) * Cylinder(M / 2, stud + 0.01, align=(Align.CENTER, Align.CENTER, Align.MIN))
body -= Pos(0, 0, -1) * Cylinder(hole / 2, min(length - 1.6, 2 * M) + 1, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("standoff", body, color=colour)
