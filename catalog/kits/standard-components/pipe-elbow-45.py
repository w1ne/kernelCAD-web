from build123d import *

meta(
    name="pipe-elbow-45",
    license="CC0-1.0",
    title="45 degree pipe elbow",
    description="Illustrative 45-degree elbow with two open ports and one connected Ø16 mm passage at standard size. End collars are separate visual bodies, not specified pressure fittings. Knobs: model size and finish colors only.",
    tags=["pipe elbow","45 degree elbow","plumbing fitting","tube"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=560,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Body finish color (visual only)")
bronze = param("bronze", "#98714c", label="Collar finish color (visual only)")
presets({"dark":{"steel":"#3e484e","bronze":"#684d37"},"brass":{"steel":"#646f75","bronze":"#b0804d"},"weathered":{"steel":"#665b4d","bronze":"#6e583f"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

from math import sin, cos, radians

def cyl(r, h):
    return Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))
angle = 45
outer_radius, bore_radius = (12*s, 8*s)
lower, upper = (20*s, 29*s)
bend = Pos(0, 0, lower)
body = cyl(outer_radius, lower) + bend*Rot(Y=angle)*cyl(outer_radius, upper) + bend*Sphere(outer_radius)
inlet = Pos(0, 0, -s)*cyl(bore_radius, lower+2*s)
outlet = bend*Rot(Y=angle)*Pos(0, 0, -s)*cyl(bore_radius, upper+2*s)
shell = body - (inlet + outlet)
collar = cyl(outer_radius+s, 2*s) - Pos(0, 0, -s)*cyl(bore_radius, 4*s)
emit_part('connected-open-elbow', shell, color=steel)
emit_part('lower-port-collar', collar, color=bronze)
end = upper-s
emit_part('angled-port-collar', Pos(end*sin(radians(angle)), 0, lower+end*cos(radians(angle)))*Rot(Y=angle)*collar, color=bronze)
