# Original kernelCAD low-poly claw hammer lying on its side as a pickup item:
# an octagonal striking face, a curved or straight rip claw and a tapered
# handle with a rubber grip. Millimetres, Z up, base on z = 0 centred on
# x = y = 0, handle along X with the head at +X and the face toward -Y.
from build123d import *

meta(
    name="claw-hammer",
    license="CC0-1.0",
    title="Claw hammer",
    description="Claw hammer lying flat as a pickup or workshop prop, with a steel head, curved or straight rip claw and a wooden or fibreglass handle with grip. Knobs: claw style, size, head, handle and grip colours.",
    tags=["hammer", "claw hammer", "tool", "hand tool", "carpentry", "workshop", "item", "pickup"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["indoor", "workshop", "garage", "construction"],
    triangle_budget=220,
)

claw = param("claw", "curved", choices=["curved", "rip"], label="Claw style")
size = param("size", "16oz", choices=["12oz", "16oz", "20oz"], label="Size")
head = param("head", "#5b6066", label="Head")
handle = param("handle", "#c08a4e", label="Handle")
grip = param("grip", "#2a2a2c", label="Grip")

presets({
    "fibreglass": {"handle": "#e0b21e", "grip": "#1f1f21"},
    "framing": {"claw": "rip", "size": "20oz", "handle": "#2b2d31", "grip": "#c83a2a"},
})

s = {"12oz": 0.88, "16oz": 1.0, "20oz": 1.12}[size]
L = 330 * s  # overall handle length
T = 30 * s  # head thickness (Z)
zc = T / 2
hx = L / 2 - 18 * s  # head centre line along X


def slab(pts, thickness):
    """Outline in the XY plane extruded to the given thickness, centred on z = zc."""
    return Pos(0, 0, zc - thickness / 2) * extrude(Polygon(*pts, align=None), thickness, dir=(0, 0, 1))


def octagon_along_y(length, radius, y):
    """Octagonal prism along -Y from y, centred on the head axis."""
    return Pos(hx, y, zc) * Rot(X=90) * extrude(RegularPolygon(radius, 8), length)


# Handle: tapered outline seen from above, flared at the butt, thinner than the head.
ht = 22 * s
emit_part("handle", slab([(-L / 2, -17 * s), (-L / 2 + 120 * s, -12 * s), (hx, -13 * s), (hx, 13 * s),
                          (-L / 2 + 120 * s, 12 * s), (-L / 2, 17 * s)], ht), color=handle)
# Rubber grip sleeve over the butt end.
emit_part("grip", slab([(-L / 2 - 3, -19 * s), (-L / 2 + 110 * s, -14 * s), (-L / 2 + 110 * s, 14 * s),
                        (-L / 2 - 3, 19 * s)], ht + 6), color=grip)

# Head: block around the eye, an octagonal neck and face toward -Y, claw toward +Y.
w = 30 * s
h = Pos(hx, -2 * s, zc) * Box(w, 46 * s, T)
h += octagon_along_y(48 * s, 13 * s, -20 * s)
h += octagon_along_y(12 * s, 15 * s, -62 * s)
if claw == "rip":
    claw_pts = [(-w / 2, 15 * s), (w / 2, 15 * s), (9 * s, 92 * s), (-3 * s, 98 * s), (-11 * s, 90 * s)]
else:
    claw_pts = [(-w / 2, 15 * s), (w / 2, 15 * s), (10 * s, 50 * s), (-10 * s, 78 * s), (-40 * s, 92 * s),
                (-28 * s, 72 * s), (-14 * s, 46 * s)]
h += slab([(hx + x, y) for x, y in claw_pts], T - 8 * s)
emit_part("head", h, color=head)
