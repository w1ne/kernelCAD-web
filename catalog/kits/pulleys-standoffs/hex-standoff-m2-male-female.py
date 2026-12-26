# Source: https://brassland.com/products/standard-parts/hex-standoffs/ (M4 hex 7.0 mm AF, 8 mm male thread; lengths 8-30 mm), https://www.essentracomponents.com (M2 4.0 mm AF, M2.5 5.0 mm AF), https://www.farnell.com/datasheets/1496355.pdf (M3 5.5 mm AF); tap drills ISO 262 M2 1.6 / M2.5 2.05 / M3 2.5 / M4 3.3
from build123d import *
from math import sin, cos, pi

meta(
    name="hex-standoff-m2-male-female",
    license="CC0-1.0",
    title="M2 hex standoff male-female",
    description="M2 hex PCB standoff, male-female: 4.0 mm across flats, 4-12 mm body lengths, 4 mm male stud, 1.6 mm tap-drill female hole. Knobs: length, stud length, hole diameter.",
    tags=["m2 hex standoff", "m2 male female standoff", "pcb standoff 3d print", "hex spacer"],
    kit="pulleys-standoffs",
    category="item",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=120,
)

M = 2
AF = 4.0
colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
length = int(param("length", "8", choices=["4", "6", "8", "10", "12"], label="Body length (mm)"))
hole = param("holeDia", 1.6, label="Thread hole (tap drill)", unit="mm", min=1.3, max=2.6)
stud = param("studLength", 4, label="Male stud length", unit="mm", min=3, max=10)
body = extrude(RegularPolygon(radius=AF / 3 ** 0.5, side_count=6), amount=length)
body += Pos(0, 0, length - 0.01) * Cylinder(M / 2, stud + 0.01, align=(Align.CENTER, Align.CENTER, Align.MIN))
body -= Pos(0, 0, -1) * Cylinder(hole / 2, min(length - 1.6, 2 * M) + 1, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("standoff", body, color=colour)
