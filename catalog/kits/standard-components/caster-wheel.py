# Distinctive geometry: Single low-poly swivel caster with a fork, mounting plate and centered wheel
from build123d import *
from math import sin, cos, pi

meta(
    name="caster-wheel",
    license="CC0-1.0",
    title="Caster wheel",
    description="Illustrative CC0 low-poly scene prop; not a vendor manufacturing or load-rated model. Single low-poly swivel caster with a fork, mounting plate and centered wheel Knobs: model size, steel, zinc-plated steel, rubber.",
    tags=["caster wheel","swivel caster","wheel","mobile base"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=800,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
zinc = param("zinc", "#cbd1d5", label="Zinc-plated steel")
rubber = param("rubber", "#353a3d", label="Rubber")
presets({
    "dark": {
        "steel": "#3e484e",
        "zinc": "#929da3",
        "rubber": "#242729"
    },
    "brass": {
        "steel": "#646f75",
        "zinc": "#c29a5c",
        "rubber": "#2a2d2f"
    },
    "weathered": {
        "steel": "#665b4d",
        "zinc": "#a19682",
        "rubber": "#3b3935"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x,y,z,w,d,h):
    return Pos(x,y,z)*Box(w,d,h,align=(Align.MIN,Align.MIN,Align.MIN))

def cyl(r,h,x=0,y=0,z=0):
    return Pos(x,y,z)*Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

def ycyl(r,h,y,z):
    return Pos(0,y,z)*Rot(X=90)*Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

mount = block(-25*s,-19*s,46*s,50*s,38*s,5*s)
for x in (-18,18):
    for y in (-12,12):
        mount -= cyl(2.5*s,7*s,x*s,y*s,45*s)
emit_part('mounting-plate',mount,color=steel)
fork = block(-8*s,-12*s,34*s,16*s,24*s,4*s) + block(-8*s,-12*s,12*s,16*s,4*s,24*s)
fork = fork + block(-8*s,8*s,12*s,16*s,4*s,24*s) + cyl(6*s,10*s,0,0,36*s)
fork -= ycyl(3.2*s,28*s,14*s,16*s)
emit_part('swivel-fork',fork,color=steel)
emit_part('wheel-axle',ycyl(3*s,26*s,13*s,16*s),color=zinc)
tire = ycyl(16*s,13*s,6.5*s,16*s)-ycyl(5*s,15*s,7.5*s,16*s)
emit_part('rubber-tire',tire,color=rubber)
hub = ycyl(5*s,13*s,6.5*s,16*s)-ycyl(3.2*s,15*s,7.5*s,16*s)
emit_part('wheel-hub',hub,color=zinc)
