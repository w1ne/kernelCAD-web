from build123d import *

meta(
    name="rubber-bumper",
    license="CC0-1.0",
    title="Rubber bumper",
    description="Stepped rubber vibration isolator with a broad mounting flange, narrowed crown and selectable male stud or recessed threaded insert. Knobs: size, mounting style, rubber, steel and zinc-plated hardware.",
    tags=["rubber bumper","vibration mount","foot","isolation"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=420,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
mounting = param("mounting", "male-stud", choices=["male-stud","threaded-insert"], label="Mounting interface")
steel = param("steel", "#85929a", label="Stud steel")
rubber = param("rubber", "#353a3d", label="Elastomer body")
zinc = param("zinc", "#b7c0c5", label="Insert hardware zinc")
presets({"dark":{"steel":"#3e484e","rubber":"#242729","zinc":"#727c81"},"brass":{"steel":"#646f75","rubber":"#2a2d2f","zinc":"#a28b68"},"weathered":{"steel":"#665b4d","rubber":"#3b3935","zinc":"#756d62"},"clean":{"steel":"#c1c9ce","rubber":"#454b4e","zinc":"#d1d7db"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def cyl(r, h):
    return Cylinder(r*s, h*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
foot = cyl(18, 2) + Pos(0, 0, 1.9*s)*cyl(15, 7) + Pos(0, 0, 8.8*s)*cyl(12, 4)
foot -= Pos(0, 0, -s)*cyl(3.4, 18)
emit_part('stepped-elastomer-foot', foot, color=rubber)
if mounting == 'male-stud':
    washer = cyl(7, 1.2) - Pos(0, 0, -0.1*s)*cyl(4.5, 1.4)
    emit_part('stud-seat-washer', Pos(0, 0, 12.65*s)*washer, color=zinc)
    emit_part('male-mounting-stud', Pos(0, 0, 12.7*s)*cyl(4.4, 14), color=steel)
else:
    insert = cyl(6.8, 6) - Pos(0, 0, -0.5*s)*cyl(3.2, 7)
    emit_part('threaded-insert', Pos(0, 0, 10.8*s)*insert, color=zinc)
