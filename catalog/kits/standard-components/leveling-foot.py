from build123d import *

meta(
    name="leveling-foot",
    license="CC0-1.0",
    title="Leveling foot",
    description="Adjustable leveling foot with a wide circular pad and centered support stem Knobs: model size, steel, zinc-plated steel, rubber.",
    tags=["leveling foot","machine foot","adjuster","mount"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=280,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
zinc = param("zinc", "#cbd1d5", label="Zinc-plated steel")
rubber = param("rubber", "#353a3d", label="Rubber")
presets({"dark":{"steel":"#3e484e","zinc":"#929da3","rubber":"#242729"},"brass":{"steel":"#646f75","zinc":"#c29a5c","rubber":"#2a2d2f"},"weathered":{"steel":"#665b4d","zinc":"#a19682","rubber":"#3b3935"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

emit_part("pad", Cylinder(22*s, 8*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=rubber)
emit_part("stem", Pos(0, 0, 8*s) * Cylinder(6*s, 24*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=steel)
emit_part("seat", Pos(0, 0, 28*s) * Cylinder(10*s, 4*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=zinc)
