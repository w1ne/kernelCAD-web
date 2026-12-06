# Original kernelCAD low-poly screwdriver lying flat as a pickup item: a
# faceted two-tone handle with a bulged grip, a steel ferrule and shaft and a
# flat-blade or cross-head tip. Millimetres, Z up, base on z = 0 centred on
# x = y = 0, tip pointing +X.
import math

from build123d import *

meta(
    name="screwdriver",
    license="CC0-1.0",
    title="Screwdriver",
    description="Screwdriver lying flat as a pickup or workshop prop, with a faceted two-tone handle, steel shaft and flat-blade or Phillips cross tip. Knobs: tip, size, handle, grip and shaft colours.",
    tags=["screwdriver", "phillips", "flathead", "tool", "hand tool", "diy", "workshop", "item", "pickup"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["indoor", "workshop", "garage", "construction"],
    triangle_budget=400,
)

tip = param("tip", "flat", choices=["flat", "phillips"], label="Tip")
size = param("size", "medium", choices=["stubby", "medium", "long"], label="Size")
handle = param("handle", "#d23a2a", label="Handle")
grip = param("grip", "#232325", label="Grip bands")
shaft = param("shaft", "#c4c9cf", label="Shaft")

presets({
    "yellow": {"handle": "#e8b21c"},
    "wooden": {"handle": "#b07a42", "grip": "#7a5030"},
})

HL = 70 if size == "stubby" else 105  # handle length
SL = {"stubby": 35, "medium": 140, "long": 250}[size]  # exposed shaft length
R = 16 if size == "stubby" else 15  # handle radius
zc = 1.03 * R * math.cos(math.pi / 8)  # the proud grip band rests on the floor
x0 = -(HL + SL + 12) / 2  # butt of the handle


def ngon(r, n=8):
    """Regular n-gon with flat faces on the axes, so the tool lies on a flat."""
    return RegularPolygon(r, n, rotation=180 / n)


def along(sections):
    """Ruled loft of (profile, distance from the butt) sections, laid along +X."""
    rings = [Plane.XY.offset(z) * profile for profile, z in sections]
    return Pos(x0, 0, zc) * Rot(Y=90) * loft(rings, ruled=True)


# Handle: bulged octagonal body narrowing to a neck at the ferrule.
emit_part("handle", along([(ngon(R * 0.94), HL * 0.12), (ngon(R), HL * 0.2), (ngon(R), HL * 0.72),
                           (ngon(R * 0.7), HL)]), color=handle)
# Grip: end cap and a band toward the front, a little proud of the handle.
emit_part("grip", along([(ngon(R * 0.8), 0), (ngon(R * 0.95), HL * 0.14)]), color=grip)
emit_part("grip-band", along([(ngon(R * 1.03), HL * 0.5), (ngon(R * 1.03), HL * 0.62)]), color=grip)
# Shaft from inside the handle, with the tip formed at its end.
sr = R * 0.24
rod = along([(ngon(sr, 6), HL - 6), (ngon(sr, 6), HL + SL)])
if tip == "flat":
    # Flat blade: a wedge that widens across Y and thins in Z toward the edge.
    rod += along([(Rectangle(2 * sr * 0.9, 2 * sr * 0.9), HL + SL - 2), (Rectangle(2 * sr * 0.25, 2 * sr * 1.5), HL + SL + 12)])
else:
    # Cross-head: a four-pointed star tapering to a point.
    def star(r):
        return Polygon(*[((r if k % 2 == 0 else r * 0.35) * math.cos(math.pi * k / 4),
                          (r if k % 2 == 0 else r * 0.35) * math.sin(math.pi * k / 4)) for k in range(8)], align=None)

    rod += along([(star(sr * 1.1), HL + SL - 2), (star(sr * 0.3), HL + SL + 12)])
emit_part("shaft", rod, color=shaft)
