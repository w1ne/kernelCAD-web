# Original kernelCAD low-poly adjustable wrench lying flat as a pickup item: a
# tapered handle with a hang hole, a fixed and a sliding jaw and the knurled
# worm screw between them. Millimetres, Z up, base on z = 0 centred on
# x = y = 0, handle along X with the jaws opening toward +X.
from build123d import *

meta(
    name="adjustable-wrench",
    license="CC0-1.0",
    title="Adjustable wrench",
    description="Adjustable spanner lying flat as a pickup or workshop prop, with fixed and sliding jaws, worm screw and a bare or rubber-dipped handle. Knobs: size, grip, steel, screw and grip colours.",
    tags=["wrench", "adjustable wrench", "spanner", "crescent wrench", "tool", "hand tool", "plumbing", "mechanic", "item", "pickup"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["indoor", "workshop", "garage", "construction"],
    triangle_budget=280,
)

size = param("size", "10in", choices=["6in", "10in", "12in"], label="Size")
grip_style = param("gripStyle", "dipped", choices=["bare", "dipped"], label="Handle grip")
steel = param("steel", "#a9afb6", label="Steel")
screw = param("screw", "#4a4f56", label="Worm screw")
grip = param("grip", "#c8322a", label="Grip")

presets({
    "blue": {"grip": "#2d5ea8"},
    "black": {"steel": "#3b3e43", "screw": "#a9afb6", "grip": "#d9a21b"},
})

s = {"6in": 0.6, "10in": 1.0, "12in": 1.2}[size]
HT = 14 * s  # head thickness
ht = 8 * s  # handle thickness
zc = HT / 2


def slab(pts, thickness, z0):
    """Outline in the XY plane (scaled by size) extruded up from z0."""
    return Pos(0, 0, z0) * extrude(Polygon(*[(x * s, y * s) for x, y in pts], align=None), thickness, dir=(0, 0, 1))


def hang_hole():
    return Pos(-110 * s, 0, 0) * extrude(RegularPolygon(5 * s, 6), HT)


# Handle: tapered bar with a cut end and a hexagonal hang hole near the butt.
body = slab([(-125, -9), (-118, -12), (60, -15), (60, 15), (-118, 12), (-125, 9)], ht, zc - ht / 2) - hang_hole()
# Fixed jaw and head body (the upper jaw, +Y side), with the jaw slot open to +X.
body += slab([(45, -14), (70, -30), (92, -30), (92, 9), (132, 13), (134, 24), (118, 34), (84, 34), (56, 18)], HT, 0)
# Window through the head that shows the worm screw.
body -= Pos(77 * s, -21 * s, 0) * Box(26 * s, 14 * s, HT * 3)
emit_part("steel", body, color=steel)
# Sliding jaw below the slot, riding in the head.
emit_part("jaw", slab([(90, -26), (128, -26), (134, -15), (132, -7), (91, -7)], HT - 2 * s, s), color=steel)
# Knurled worm screw: an octagonal roller across the head, proud of both faces.
roller = extrude(RegularPolygon(7 * s, 8), 30 * s)
emit_part("screw", Pos(62 * s, -20 * s, zc) * Rot(Y=90) * roller, color=screw)
if grip_style == "dipped":
    gt = ht + 3 * s
    sleeve = slab([(-127, -11), (-118, -14), (20, -16), (20, 16), (-118, 14), (-127, 11)], gt, zc - gt / 2)
    emit_part("grip", sleeve - hang_hole(), color=grip)
