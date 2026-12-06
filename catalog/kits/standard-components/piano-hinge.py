from build123d import *

meta(
    name="piano-hinge",
    license="CC0-1.0",
    title="Piano hinge",
    description="Illustrative CC0 low-poly scene prop; not a vendor manufacturing or load-rated model. Long continuous hinge with two flat leaves, alternating knuckles, and a visible stainless hinge pin. Knobs: model size, steel, stainless steel.",
    tags=["piano hinge","continuous hinge","cabinet hardware","pivot"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=1900,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
stainless = param("stainless", "#b8c1c6", label="Stainless steel")
presets({"dark":{"steel":"#3e484e","stainless":"#7d8a91"},"brass":{"steel":"#646f75","stainless":"#b38b52"},"weathered":{"steel":"#665b4d","stainless":"#8b8275"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(radius, height):
    return Cylinder(radius, height, align=(Align.CENTER, Align.CENTER, Align.MIN))

left = block(-45*s, -31*s, 0, 90*s, 27*s, 3*s)
right = block(-45*s, 4*s, 0, 90*s, 27*s, 3*s)
for x in (-32, 0, 32):
    left -= Pos(x*s, -18*s, -s) * cyl(2.6*s, 5*s)
    right -= Pos(x*s, 18*s, -s) * cyl(2.6*s, 5*s)
# Alternating barrels and integral lugs leave a 0.2 mm axial gap.
for i in range(10):
    x = (-45 + i*9)*s
    ring = cyl(4*s, 8.8*s) - Pos(0, 0, -s)*cyl(2.2*s, 10.8*s)
    ring = Pos(x, 0, 4*s) * Rot(Y=90) * ring
    if i % 2 == 0:
        left = left + block(x, -5.5*s, 0, 8.8*s, 3.5*s, 3*s) + ring
    else:
        right = right + block(x, 2*s, 0, 8.8*s, 3.5*s, 3*s) + ring
emit_part('left-leaf', left, color=steel)
emit_part('right-leaf', right, color=steel)
emit_part('hinge-pin', Pos(-45*s, 0, 4*s)*Rot(Y=90)*cyl(2*s, 90*s), color=stainless)
