from build123d import *

meta(
    name="linear-guide-rail",
    license="CC0-1.0",
    title="Linear guide rail",
    description="Illustrative CC0 linear guide rail with four accessible top-through mounting passages, a broad base and a raised central raceway. Not manufacturer-grade CAD: no vendor groove profile, fasteners, fit tolerances or load rating. Knobs select model size and appearance colors, not steel or aluminum material grades.",
    tags=["linear guide","guide rail","motion rail","machine"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=460,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
aluminum = param("aluminum", "#aebac0", label="Aluminum")
presets({"dark":{"steel":"#3e484e","aluminum":"#586970"},"brass":{"steel":"#646f75","aluminum":"#aab8bc"},"weathered":{"steel":"#665b4d","aluminum":"#788177"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))

base = block(-60*s, -16*s, 0, 120*s, 32*s, 7*s)
raceway = block(-60*s, -7*s, 7*s, 120*s, 14*s, 8*s)
for x in (-45, -15, 15, 45):
    bore = Pos(x*s, 0, -s) * Cylinder(3*s, 17*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
    base -= bore
    raceway -= bore
emit_part("base", base, color=aluminum)
emit_part("raceway", raceway, color=steel)
