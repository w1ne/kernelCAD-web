from build123d import *

meta(
    name="linear-guide-carriage",
    license="CC0-1.0",
    title="Linear guide carriage",
    description="Illustrative CC0 guide-carriage prop with an open end-to-end underside rail channel, separate polymer end wipers, four top fastener wells, and a brass grease fitting. Not manufacturer-grade CAD: no recirculating balls, vendor raceways, tolerances or load rating. Knobs change model size and colors only.",
    tags=["linear guide carriage","rail carriage","motion block","machine"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=460,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
polymer = param("polymer", "#34393d", label="Engineering polymer")
brass = param("brass", "#b28a4d", label="Brass")
presets({"dark":{"steel":"#3e484e","polymer":"#181c1e","brass":"#5a503d"},"brass":{"steel":"#646f75","polymer":"#244956","brass":"#d0a458"},"weathered":{"steel":"#665b4d","polymer":"#514438","brass":"#64734c"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))

shoe = block(-22*s, -20*s, 0, 44*s, 40*s, 20*s) - block(-23*s, -8*s, -s, 46*s, 16*s, 13*s)
emit_part("steel-body", shoe, color=steel)
top_pad = block(-16*s, -14*s, 20*s, 32*s, 28*s, 5*s)
for x in (-10, 10):
    for y in (-8, 8):
        top_pad -= Pos(x*s, y*s, 19.5*s) * Cylinder(2.25*s, 6*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("mounting-pad", top_pad, color=steel)
for name, x in (("left", -23), ("right", 21.9)):
    for section, y, z, depth, height in (("front", -18, 2, 10, 16), ("back", 8, 2, 10, 16), ("bridge", -8, 12, 16, 6)):
        emit_part(f"{name}-wiper-{section}", block(x*s, y*s, z*s, 1.1*s, depth*s, height*s), color=polymer)
emit_part("grease-fitting-base", Pos(0, 0, 25*s) * Cylinder(3*s, 1.5*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=brass)
emit_part("grease-nipple", Pos(0, 0, 26.2*s) * Cylinder(1.4*s, 3*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=brass)
