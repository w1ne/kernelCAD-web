# Original kernelCAD low-poly pliers lying flat as a pickup item: closed
# steel jaws (blunt combination or long needle nose) on a riveted pivot and
# two splayed handles with dipped grips. Millimetres, Z up, base on z = 0
# centred on x = y = 0, jaws pointing +X.
import math

from build123d import *

meta(
    name="pliers",
    license="CC0-1.0",
    title="Pliers",
    description="Pliers lying flat as a pickup or workshop prop: combination or needle-nose steel jaws on a riveted pivot with splayed dipped handle grips. Knobs: style, steel, grip and rivet colours.",
    tags=["pliers", "needle nose pliers", "combination pliers", "tool", "hand tool", "electrician", "workshop", "item", "pickup"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["indoor", "workshop", "garage", "construction"],
    triangle_budget=200,
)

style = param("style", "combination", choices=["combination", "needle-nose"], label="Style")
steel = param("steel", "#8f969e", label="Steel")
grip = param("grip", "#d0342a", label="Grips")
rivet = param("rivet", "#c9ced4", label="Pivot rivet")

presets({
    "electrician": {"grip": "#e8b21c"},
    "blue": {"grip": "#2f5fa8", "steel": "#3d4148"},
})

needle = style == "needle-nose"
T = 16  # grip thickness, the steel sits inside it
xs = -10 if needle else 20  # shift that centres the tool on x = 0


def slab(pts, thickness, z0=0):
    return Pos(xs, 0, z0) * extrude(Polygon(*pts, align=None), thickness, dir=(0, 0, 1))


def band(p0, p1, w0, w1):
    """Quad around the segment p0 -> p1 with end widths w0 and w1."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    nx, ny = -dy / math.hypot(dx, dy), dx / math.hypot(dx, dy)
    return [(p0[0] - nx * w0 / 2, p0[1] - ny * w0 / 2), (p1[0] - nx * w1 / 2, p1[1] - ny * w1 / 2),
            (p1[0] + nx * w1 / 2, p1[1] + ny * w1 / 2), (p0[0] + nx * w0 / 2, p0[1] + ny * w0 / 2)]


# Jaws and pivot boss, with the jaw parting line cut from the nose back.
if needle:
    jaw = [(-22, -15), (10, -15), (55, -6), (112, -2), (115, 0), (112, 2), (55, 6), (10, 15), (-22, 15)]
else:
    jaw = [(-22, -15), (12, -17), (45, -12), (72, -6), (78, 0), (72, 6), (45, 12), (12, 17), (-22, 15)]
st = slab(jaw, 12, 2) - Pos(xs + 95, 0, 0) * Box(150, 2, 40)
# Steel handle cores splaying out from the pivot.
for sy in (-1, 1):
    st += slab(band((-5, sy * 3), (-165, sy * 36), 14, 11), 12, 2)
emit_part("steel", st, color=steel)
for sy in (-1, 1):
    emit_part("grip-right" if sy < 0 else "grip-left", slab(band((-48, sy * 12), (-178, sy * 39), 20, 18), T), color=grip)
emit_part("rivet", Pos(xs, 0, 0) * extrude(RegularPolygon(8, 8), T + 1), color=rivet)
