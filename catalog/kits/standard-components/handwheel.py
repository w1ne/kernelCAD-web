from build123d import *

meta(
    name="handwheel",
    license="CC0-1.0",
    title="Handwheel",
    description="Illustrative CC0 three-spoke handwheel with a raised solid hub envelope and an open circular rim. Not manufacturer-grade CAD: no shaft bore, keyway, tolerances or torque rating. Knobs change model size and colors only.",
    tags=["handwheel","control wheel","valve wheel","machine control"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=340,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
castIron = param("castIron", "#68747a", label="Cast iron")
brass = param("brass", "#b28a4d", label="Brass")
presets({"dark":{"steel":"#3e484e","castIron":"#3b4246","brass":"#725938"},"brass":{"steel":"#646f75","castIron":"#69645b","brass":"#c0944d"},"weathered":{"steel":"#665b4d","castIron":"#4d4b46","brass":"#8c734d"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

rim = Cylinder(30*s, 6*s, align=(Align.CENTER, Align.CENTER, Align.MIN)) - Pos(0, 0, -s) * Cylinder(24*s, 8*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("rim", Pos(0, 3*s, 30*s) * Rot(90, 0, 0) * rim, color=castIron)
emit_part("hub", Pos(0, 9*s, 30*s) * Rot(90, 0, 0) * Cylinder(10*s, 18*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=brass)
for angle in (0, 120, 240):
    spoke = Pos(0, 0, 30*s) * Rot(0, angle, 0) * Pos(16*s, 0, 0) * Box(22*s, 5*s, 5*s)
    emit_part(f"spoke-{angle}", spoke, color=steel)
