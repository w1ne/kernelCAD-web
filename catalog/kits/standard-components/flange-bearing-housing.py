from build123d import *

meta(
    name="flange-bearing-housing",
    license="CC0-1.0",
    title="Flange bearing housing",
    description="Illustrative CC0 flange bearing housing: one-piece cast housing with a raised circular seat, two usable through-holes, and a separate plain bronze sleeve bearing with an open shaft bore. Not a ball bearing, vendor drawing, rated part, or fit specification. Knobs: model size and display colors.",
    tags=["bearing housing","flange bearing","shaft support","mount"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=360,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
castIron = param("castIron", "#68747a", label="Cast iron")
bronze = param("bronze", "#98714c", label="Bronze")
presets({"dark":{"castIron":"#3b4246","bronze":"#684d37"},"brass":{"castIron":"#69645b","bronze":"#b0804d"},"weathered":{"castIron":"#4d4b46","bronze":"#6e583f"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

plate = Pos(-28*s, -18*s, 0) * Box(56*s, 36*s, 8*s, align=(Align.MIN, Align.MIN, Align.MIN))
boss = Pos(0, 0, 7.9*s) * Cylinder(15*s, 12.1*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
casting = plate + boss
casting -= Pos(0, 0, -s) * Cylinder(11.5*s, 22*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
for x in (-21, 21):
    casting -= Pos(x*s, 0, -s) * Cylinder(3.5*s, 10*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("one-piece-cast-iron-housing", casting, color=castIron)
sleeve = Cylinder(11.3*s, 20*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
sleeve -= Pos(0, 0, -s) * Cylinder(8.5*s, 22*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("plain-bronze-sleeve-bearing", sleeve, color=bronze)
