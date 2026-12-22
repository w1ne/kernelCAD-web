from build123d import *

meta(
    name="pipe-reducer",
    license="CC0-1.0",
    title="Pipe reducer",
    description="Tapered hollow pipe fitting connecting larger and smaller nominal bores Knobs: model size, steel, bronze.",
    tags=["pipe reducer","reducer fitting","pipe adapter","plumbing"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=520,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
bronze = param("bronze", "#98714c", label="Bronze")
presets({"dark":{"steel":"#3e484e","bronze":"#684d37"},"brass":{"steel":"#646f75","bronze":"#b0804d"},"weathered":{"steel":"#665b4d","bronze":"#6e583f"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def tube(ro, ri, h):
    return Cylinder(ro*s, h*s, align=(Align.CENTER, Align.CENTER, Align.MIN)) - Pos(0, 0, -s)*Cylinder(ri*s, (h+2)*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part('large-end', tube(22, 16, 10), color=steel)
# Revolve the original annular section, preserving both tapered walls.
profile = Plane.XZ * Polygon((16*s, 10*s), (22*s, 10*s), (13*s, 34*s), (10*s, 34*s), align=None)
emit_part('continuous-taper', revolve(profile, axis=Axis.Z), color=bronze)
emit_part('small-end', Pos(0, 0, 34*s)*tube(13, 10, 12), color=steel)
