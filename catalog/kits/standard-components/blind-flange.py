# Solid pipe-end closure with a raised sealing face, selectable bolt circle,
from build123d import *
from math import sin, cos, pi

meta(
    name="blind-flange",
    license="CC0-1.0",
    title="Blind flange",
    description="Solid cast-iron pipe-end closure with a raised sealing face, four- or eight-hole bolt circle and optional installed bolts. Knobs: size, bolt count, fasteners, cast iron, bronze and zinc finishes.",
    tags=["blind flange","pipe cap","flange","plumbing"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=1500,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
boltCount = param("boltCount", "4", choices=["4","8"], label="Bolt circle holes")
fasteners = param("fasteners", "open", choices=["open","installed"], label="Flange bolts")
castIron = param("castIron", "#68747a", label="Cast iron")
bronze = param("bronze", "#98714c", label="Raised sealing face bronze")
zinc = param("zinc", "#b7c0c5", label="Bolt zinc plating")
presets({
    "dark": {
        "castIron": "#3b4246",
        "bronze": "#684d37",
        "zinc": "#727c81"
    },
    "brass": {
        "castIron": "#69645b",
        "bronze": "#b0804d",
        "zinc": "#a28b68"
    },
    "weathered": {
        "castIron": "#4d4b46",
        "bronze": "#6e583f",
        "zinc": "#756d62"
    },
    "clean": {
        "castIron": "#a9b1b6",
        "bronze": "#b18a53",
        "zinc": "#c4cbd0"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x,y,z) * Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

count = int(boltCount)
positions = [(20.5*cos((i*360/count+(45 if count==4 else 22.5))*pi/180), 20.5*sin((i*360/count+(45 if count==4 else 22.5))*pi/180)) for i in range(count)]
flange = cyl(28*s,8*s)
for x,y in positions:
    flange -= cyl(3.2*s,10*s,x*s,y*s,-s)
emit_part('blind-flange-body',flange,color=castIron)
emit_part('raised-sealing-face',cyl(10.5*s,2.2*s,0,0,8*s),color=bronze)
if fasteners == 'installed':
    for i,(x,y) in enumerate(positions):
        bolt = cyl(2.35*s,8*s,x*s,y*s) + Pos(x*s,y*s,7.85*s) * extrude(RegularPolygon(4.15*s,6),amount=2.3*s)
        emit_part(f'flange-bolt-{i+1}',bolt,color=zinc)
