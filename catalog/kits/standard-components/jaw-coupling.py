from build123d import *

meta(
    name="jaw-coupling",
    license="CC0-1.0",
    title="Jaw coupling",
    description="Illustrative CC0 low-poly jaw coupling: two bored hubs with three offset jaws each, and a separate six-lobed elastomer spider seated in the six alternating spaces. Not a rated torque/fatigue or vendor manufacturing model. Controls: model size, steel and polymer colors.",
    tags=["jaw coupling","flexible coupling","shaft connector","rotary"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=520,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
polymer = param("polymer", "#e46b3c", label="Engineering polymer")
presets({"dark":{"steel":"#3e484e","polymer":"#244956"},"brass":{"steel":"#646f75","polymer":"#1d5364"},"weathered":{"steel":"#665b4d","polymer":"#96734f"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))

def hub():
    return Cylinder(18*s, 12*s, align=(Align.CENTER, Align.CENTER, Align.MIN)) - Pos(0, 0, -s) * Cylinder(7*s, 14*s, align=(Align.CENTER, Align.CENTER, Align.MIN))

emit_part("drive-hub", hub(), color=steel)
emit_part("driven-hub", Pos(0, 0, 24*s) * hub(), color=steel)
for i in range(3):
    emit_part(f"drive-jaw-{i}", Rot(0, 0, 120*i) * block(10*s, -3*s, 12*s, 9*s, 6*s, 8*s), color=steel)
    emit_part(f"driven-jaw-{i}", Rot(0, 0, 120*i+60) * block(10*s, -3*s, 16*s, 9*s, 6*s, 8*s), color=steel)
emit_part("elastomer-core", Pos(0, 0, 15*s) * Cylinder(8*s, 7*s, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=polymer)
for i in range(6):
    emit_part(f"spider-lobe-{i}", Rot(0, 0, i*60+30) * block(7*s, -1.4*s, 15*s, 8*s, 2.8*s, 7*s), color=polymer)
