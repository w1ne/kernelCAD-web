# Distinctive geometry: Open-top channel mounting bracket with a flat back and two parallel side ears
from build123d import *

meta(
    name="u-bracket",
    license="CC0-1.0",
    title="U bracket",
    description="Illustrative CC0 low-poly U-channel bracket with an X-axis pin through both bored side ears. Not manufacturer CAD or load-rated hardware. Knobs: model size, steel, stainless steel.",
    tags=["u bracket", "channel bracket", "mounting bracket", "clevis"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical", "industrial", "workshop", "assembly"],
    triangle_budget=320,
)

size = param("size", "standard", choices=["compact", "standard", "large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
stainless = param("stainless", "#b8c1c6", label="Stainless steel")
presets({
    "dark": {"steel": "#3e484e", "stainless": "#7d8a91"},
    "brass": {"steel": "#646f75", "stainless": "#b38b52"},
    "weathered": {"steel": "#665b4d", "stainless": "#8b8275"},
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]


def block(x, y, z, width, depth, height):
    return Pos(x, y, z) * Box(width, depth, height, align=(Align.MIN, Align.MIN, Align.MIN))


def axial_cylinder(x, length, radius, z):
    return Pos(x, 0, z) * Rot(Y=90) * Cylinder(radius, length, align=(Align.CENTER, Align.CENTER, Align.MIN))


emit_part("back", block(-28*s, -20*s, 0, 56*s, 40*s, 5*s), color=steel)
# The 4.15 mm bore clears the 4 mm radius removable pin in both cheeks.
for name, x in (("left-ear", -28), ("right-ear", 23)):
    ear = block(x*s, -20*s, 5*s, 5*s, 40*s, 28*s)
    ear -= axial_cylinder((x-1)*s, 7*s, 4.15*s, 19*s)
    emit_part(name, ear, color=steel)
emit_part("cross-pin", axial_cylinder(-28*s, 56*s, 4*s, 19*s), color=stainless)
