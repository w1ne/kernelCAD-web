# Source: design dimensions only: M3 clearance hole 3.4 mm (ISO 273 medium); no standard exists for printed saddle clips
from build123d import *
from math import sin, cos, pi

meta(
    name="cable-saddle-clip-single",
    license="CC0-1.0",
    title="Cable saddle clip screw mount",
    description="Single screw-down cable saddle clip: arch for a 6 mm cable (adjustable 3-12 mm), 1.8 mm wall, two feet with 3.4 mm holes for M3 screws. Knobs: cable diameter, wall, hole.",
    tags=["cable clip", "cable saddle clip", "wire holder screw mount", "cable clamp 3d print"],
    kit="pulleys-standoffs",
    category="attachment",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=1300,
)

colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
cable = param("cableDiameter", 6, label="Cable diameter", unit="mm", min=3, max=12)
wall = param("wall", 1.8, label="Clip wall", unit="mm", min=1.6, max=3.5)
hole = param("holeDia", 3.4, label="Screw hole (M3)", unit="mm", min=3.0, max=4.0)
n = 1
ro = cable / 2 + wall
pitch = cable + 2 * wall
body = None
for i in range(n):
    x = (i - (n - 1) / 2) * pitch
    ring = Pos(x, 0, 0) * Rot(X=90) * Cylinder(ro, 8, align=(Align.CENTER, Align.CENTER, Align.CENTER))
    ring &= Pos(x, 0, ro / 2) * Box(pitch, 8, ro, align=(Align.CENTER, Align.CENTER, Align.CENTER))
    body = ring if body is None else body + ring
w = pitch * n / 2
for s in (-1, 1):
    body += Pos(s * (w + 4), 0, 0) * Box(8, 8, 2.2, align=(Align.CENTER, Align.CENTER, Align.MIN))
for i in range(n):
    x = (i - (n - 1) / 2) * pitch
    body -= Pos(x, 0, 0) * Rot(X=90) * Cylinder(cable / 2, 10, align=(Align.CENTER, Align.CENTER, Align.CENTER))
for s in (-1, 1):
    body -= Pos(s * (w + 4.4), 0, -1) * Cylinder(hole / 2, 5, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("clip", body, color=colour)
