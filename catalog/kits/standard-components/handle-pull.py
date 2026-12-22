from build123d import *

meta(
    name="handle-pull",
    license="CC0-1.0",
    title="Handle pull",
    description="Raised U-shaped cabinet pull with two mounting feet and a straight grip bar Knobs: model size, steel, engineering polymer.",
    tags=["pull handle","cabinet handle","grab handle","hardware"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=320,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
polymer = param("polymer", "#e46b3c", label="Engineering polymer")
presets({"dark":{"steel":"#3e484e","polymer":"#244956"},"brass":{"steel":"#646f75","polymer":"#1d5364"},"weathered":{"steel":"#665b4d","polymer":"#96734f"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

for side, x in [("left", -22), ("right", 22)]:
    emit_part(f"foot-{side}", Pos(x*s, 0, 0) * Cylinder(8*s, 4*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=steel)
    emit_part(f"post-{side}", Pos(x*s, 0, 4*s) * Cylinder(4*s, 28*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=steel)
grip = Pos(-22*s, 0, 30*s) * Rot(0, 90, 0) * Cylinder(5*s, 44*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("grip", grip, color=polymer)
