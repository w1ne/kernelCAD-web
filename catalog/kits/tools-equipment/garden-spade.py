# Original kernelCAD low-poly garden spade standing upright with its blade
# planted: a flat square digging blade or pointed shovel blade with a foot
# tread, a tapered socket, an octagonal shaft and a D or T grip.
# Millimetres, Z up, base on z = 0 centred on x = y = 0, blade face toward -Y.
from build123d import *

meta(
    name="garden-spade",
    license="CC0-1.0",
    title="Garden spade",
    description="Garden spade or shovel standing upright with the blade planted, square digging or pointed shovel blade, wooden shaft and D or T handle. Knobs: blade style, handle style, blade, shaft and grip colours.",
    tags=["spade", "shovel", "garden", "digging", "gardening", "farm", "tool", "item"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["outdoor", "garden", "farm", "construction", "garage"],
    triangle_budget=200,
)

blade_style = param("bladeStyle", "square", choices=["square", "pointed"], label="Blade")
grip_style = param("gripStyle", "D", choices=["D", "T"], label="Handle")
blade = param("blade", "#6d737a", label="Blade")
shaft = param("shaft", "#b88a52", label="Shaft")
grip = param("grip", "#2f6b3a", label="Grip")

presets({
    "rusty": {"blade": "#7a4a2e", "shaft": "#8a6a45", "grip": "#6a5a3a"},
    "stainless": {"blade": "#c9ced4", "grip": "#2a2a2c"},
})


def front(pts, thickness):
    """Polygon in the XZ plane extruded through Y, centred on y = 0."""
    return extrude(Plane.XZ * Polygon(*pts, align=None), amount=thickness / 2, both=True)


def octagon(radius, z=0):
    """Octagon in a horizontal plane at height z with flats on the axes."""
    return Plane.XY.offset(z) * RegularPolygon(radius, 8, rotation=22.5)


pointed = blade_style == "pointed"
BW = 230 if pointed else 190  # blade width
BH = 300 if pointed else 280  # blade height
z_top = 1000

# Blade with the folded foot tread across its top edge.
if pointed:
    outline = [(0, 0), (BW * 0.32, 70), (BW / 2, 190), (BW / 2, BH), (-BW / 2, BH), (-BW / 2, 190), (-BW * 0.32, 70)]
else:
    outline = [(-BW / 2 + 6, 0), (BW / 2 - 6, 0), (BW / 2, 20), (BW / 2, BH), (-BW / 2, BH), (-BW / 2, 20)]
spade = front(outline, 5) + Pos(0, 0, BH - 4) * Box(BW, 16, 14)
# Tapered socket wrapping the bottom of the shaft.
spade += loft([octagon(30, BH - 10), octagon(20, BH + 130)], ruled=True)
emit_part("blade", spade, color=blade)
# Shaft from inside the socket up to the grip.
z1 = z_top - 140 if grip_style == "D" else z_top - 25
emit_part("shaft", Pos(0, 0, BH + 110) * extrude(octagon(18), z1 + 20 - (BH + 110)), color=shaft)
if grip_style == "D":
    d_grip = front([(-22, 0), (22, 0), (72, 92), (76, 140), (-76, 140), (-72, 92)], 30)
    d_grip -= front([(-11, 32), (11, 32), (50, 96), (50, 112), (-50, 112), (-50, 96)], 90)
    emit_part("grip", Pos(0, 0, z1) * d_grip, color=grip)
else:
    t_grip = Pos(0, 0, z_top - 17) * Box(170, 34, 34) + Pos(0, 0, z_top - 70) * extrude(octagon(22), 60)
    emit_part("grip", t_grip, color=grip)
