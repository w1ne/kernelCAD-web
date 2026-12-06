from build123d import *

meta(
    name="knurled-knob",
    license="CC0-1.0",
    title="Knurled knob",
    description="Compact control knob with a broad grip body, raised crown, center stem and visible radial grip flutes. Knobs: model size, steel, aluminum, engineering polymer.",
    tags=["knob","control knob","machine control","handwheel"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=480,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
aluminum = param("aluminum", "#aebac0", label="Aluminum")
polymer = param("polymer", "#e46b3c", label="Engineering polymer")
presets({"dark":{"steel":"#3e484e","aluminum":"#586970","polymer":"#244956"},"brass":{"steel":"#646f75","aluminum":"#aab8bc","polymer":"#1d5364"},"weathered":{"steel":"#665b4d","aluminum":"#788177","polymer":"#96734f"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

emit_part("stem", Cylinder(6*s, 10*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=steel)
emit_part("grip", Pos(0, 0, 10*s) * Cylinder(18*s, 18*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=polymer)
emit_part("crown", Pos(0, 0, 28*s) * Cylinder(15*s, 5*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=aluminum)
for i in range(16):
    flute = Rot(0, 0, i*22.5) * Pos(0, 18.5*s, 19*s) * Box(1.5*s, 3*s, 13*s)
    emit_part(f"raised-grip-flute-{i}", flute, color=aluminum)
