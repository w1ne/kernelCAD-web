# A low-poly cable saddle, with usable mounting holes and a cable passage.
from build123d import *
from math import sin, cos, pi

meta(
    name="cable-clamp",
    license="CC0-1.0",
    title="Cable clamp",
    description="Illustrative CC0 low-poly cable saddle: two open mounting holes, a connected steel arch and a separate rubber liner around the cable passage. Not a load-rated, toleranced or vendor manufacturing model. Knobs: model size and display colors.",
    tags=["cable clamp","wire clamp","strain relief","electrical"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=420,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
rubber = param("rubber", "#353a3d", label="Rubber")
presets({
    "dark": {
        "steel": "#3e484e",
        "rubber": "#242729"
    },
    "brass": {
        "steel": "#646f75",
        "rubber": "#2a2d2f"
    },
    "weathered": {
        "steel": "#665b4d",
        "rubber": "#3b3935"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x,y,z,w,d,h):
    return Pos(x,y,z)*Box(w,d,h,align=(Align.MIN,Align.MIN,Align.MIN))

def cyl(r,h,x=0,y=0,z=0):
    return Pos(x,y,z)*Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

frame = block(-24*s,-17*s,0,48*s,34*s,3*s)
for x in (-18,18):
    hole = cyl(3.1*s,5*s,x*s,0,-s)
    frame = frame - hole
upper_clip = block(-13*s,-10.5*s,10.5*s,26*s,21*s,12*s)
arch = cyl(11*s,19*s) - cyl(8.5*s,21*s,0,0,-s)
arch = (Pos(0,9.5*s,10.5*s)*Rot(X=90)*arch) & upper_clip
frame = frame + block(-11*s,-9.5*s,3*s,2.7*s,19*s,8*s)
frame = frame + block(8.3*s,-9.5*s,3*s,2.7*s,19*s,8*s)
frame = frame + arch
emit_part('connected-steel-frame',frame,color=steel)
liner = cyl(8.5*s,19*s) - cyl(7.2*s,21*s,0,0,-s)
liner = (Pos(0,9.5*s,10.5*s)*Rot(X=90)*liner) & upper_clip
emit_part('separate-rubber-liner',liner,color=rubber)
