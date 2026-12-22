from build123d import *

meta(
    name="panel-clamp",
    license="CC0-1.0",
    title="Panel clamp",
    description="Illustrative CC0 low-poly panel clamp with a fixed base, overhead bridge, bored pressure-screw guide and a separate rubber pressure pad. Not load-rated, threaded or manufacturing CAD. Controls: model size and three material colors.",
    tags=["panel clamp","edge clamp","mounting hardware","fixture"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=320,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
zinc = param("zinc", "#cbd1d5", label="Zinc-plated steel")
rubber = param("rubber", "#353a3d", label="Rubber")
presets({"dark":{"steel":"#3e484e","zinc":"#929da3","rubber":"#242729"},"brass":{"steel":"#646f75","zinc":"#c29a5c","rubber":"#2a2d2f"},"weathered":{"steel":"#665b4d","zinc":"#a19682","rubber":"#3b3935"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))

base = block(-24*s, -20*s, 0, 48*s, 40*s, 6*s)
upright = block(-24*s, 14*s, 6*s, 48*s, 6*s, 27*s)
bridge = block(-15*s, -10*s, 27*s, 30*s, 30*s, 6*s)
screw_bore = Pos(0, -2*s, 26*s) * Cylinder(3.4*s, 8*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
frame = (base + upright + bridge) - screw_bore
shaft = Pos(0, -2*s, 13*s) * Cylinder(2.9*s, 22*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
head = Pos(0, -2*s, 33*s) * Cylinder(5*s, 4*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
pressure_pad = Pos(0, -2*s, 10*s) * Cylinder(7*s, 3*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("c-frame", frame, color=steel)
emit_part("pressure-screw", shaft + head, color=zinc)
emit_part("rubber-pad", pressure_pad, color=rubber)
