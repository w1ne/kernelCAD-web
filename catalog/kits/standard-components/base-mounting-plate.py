# Equipment foot plate with a raised locating boss, selectable perimeter hole
from build123d import *
from math import sin, cos, pi

meta(
    name="base-mounting-plate",
    license="CC0-1.0",
    title="Base mounting plate",
    description="Square equipment foot plate with a raised locating boss, four- or eight-hole mounting pattern and optional socket-head bolts. Knobs: size, hole pattern, fasteners, steel, brass and zinc finishes.",
    tags=["mounting plate","base plate","machine foot","flange"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=1300,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
holePattern = param("holePattern", "4-corner", choices=["4-corner","8-perimeter"], label="Hole pattern")
fasteners = param("fasteners", "open", choices=["open","installed"], label="Mounting bolts")
steel = param("steel", "#85929a", label="Plate steel")
brass = param("brass", "#b28a4d", label="Locating boss brass")
zinc = param("zinc", "#b7c0c5", label="Bolt zinc plating")
presets({
    "dark": {
        "steel": "#3e484e",
        "brass": "#725938",
        "zinc": "#727c81"
    },
    "brass": {
        "steel": "#646f75",
        "brass": "#c0944d",
        "zinc": "#9c845e"
    },
    "weathered": {
        "steel": "#665b4d",
        "brass": "#8c734d",
        "zinc": "#756d62"
    },
    "galvanized": {
        "steel": "#aab3b8",
        "brass": "#ad8954",
        "zinc": "#c4cbd0"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

corners = [(-22,-22), (22,-22), (22,22), (-22,22)]
holes = corners + ([(0,-22),(22,0),(0,22),(-22,0)] if holePattern == '8-perimeter' else [])
plate = block(-30*s,-30*s,0,60*s,60*s,5*s)
for x,y in holes:
    plate -= cyl(3.4*s,7*s,x*s,y*s,-s)
emit_part('plate',plate,color=steel)
emit_part('locating-boss',cyl(9*s,12*s,0,0,5*s),color=brass)
if fasteners == 'installed':
    for i,(x,y) in enumerate(holes):
        bolt = cyl(2.45*s,5.2*s,x*s,y*s) + Pos(x*s,y*s,5*s) * extrude(RegularPolygon(4.1*s,6),amount=2.1*s)
        emit_part(f'mounting-bolt-{i+1}',bolt,color=zinc)
