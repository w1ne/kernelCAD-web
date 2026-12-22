# Original kernelCAD low-poly sledgehammer standing upright on its head: an
# octagonal steel head with bevelled striking faces and a tapered handle with
# a grip sleeve. Millimetres, Z up, base on z = 0 centred on x = y = 0, head
# along X, handle up +Z.
import math

from build123d import *

meta(
    name="sledgehammer",
    license="CC0-1.0",
    title="Sledgehammer",
    description="Sledgehammer standing on its octagonal steel head with a long wooden or fibreglass handle, from short club hammer to heavy demolition sledge. Knobs: weight, head, handle and grip colours.",
    tags=["sledgehammer", "sledge", "hammer", "mallet", "demolition", "construction", "tool", "item"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["outdoor", "workshop", "garage", "construction", "mine", "farm"],
    triangle_budget=140,
)

weight = param("weight", "8lb", choices=["3lb", "8lb", "12lb"], label="Weight")
head = param("head", "#4a4e54", label="Head")
handle = param("handle", "#c49556", label="Handle")
grip = param("grip", "#d8a520", label="Grip")

presets({
    "rusty": {"head": "#6b4632", "handle": "#8f6a43", "grip": "#5a3e2a"},
    "orange": {"head": "#2d2f33", "handle": "#e06a1c", "grip": "#232323"},
})

HL = {"3lb": 140, "8lb": 200, "12lb": 230}[weight]  # head length (X)
R = {"3lb": 30, "8lb": 40, "12lb": 46}[weight]  # head octagon radius
HH = {"3lb": 280, "8lb": 860, "12lb": 900}[weight]  # handle length above the head


def ngon(r, z=0, n=8):
    """Regular n-gon at height z, rotated so a flat face sits at the bottom."""
    return Plane.XY.offset(z) * RegularPolygon(r, n, rotation=180 / n)


ap = R * math.cos(math.pi / 8)  # apothem: head centre height
bev = HL * 0.08

# Head: octagonal bar along X with bevelled striking faces.
bar = loft([ngon(R * 0.82, 0), ngon(R, bev), ngon(R, HL - bev), ngon(R * 0.82, HL)], ruled=True)
emit_part("head", Pos(-HL / 2, 0, ap) * Rot(Y=90) * bar, color=head)

# Handle: slightly tapered hexagonal shaft from inside the head eye upward.
z0 = ap
z_top = ap + R + HH
hr = max(R * 0.5, 18)
GL = 100 if weight == "3lb" else 140  # grip sleeve length
emit_part("handle", loft([ngon(hr, z0, 6), ngon(hr * 0.8, z_top - GL + 20, 6)], ruled=True), color=handle)
# Grip sleeve and a flared knob at the top end.
emit_part("grip", loft([ngon(hr * 0.95, z_top - GL, 6), ngon(hr * 0.95, z_top - 20, 6), ngon(hr * 1.15, z_top, 6)],
                       ruled=True), color=grip)
