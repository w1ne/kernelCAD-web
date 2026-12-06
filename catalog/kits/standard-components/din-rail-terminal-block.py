# Single-level DIN terminal block with top screw wells, exposed copper clamps, and an undercut clip foot.
from build123d import *
from math import sin, cos, pi

meta(
    name="din-rail-terminal-block",
    license="CC0-1.0",
    title="DIN rail terminal block",
    description="Polymer DIN terminal block with paired screw wells, exposed copper clamp windows and an undercut steel clip foot. Knobs: model size, polymer, steel and copper.",
    tags=["terminal block","din rail","electrical connector","cabinet"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=500,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#b9c4c9", label="Steel")
polymer = param("polymer", "#e46b3c", label="Engineering polymer")
copper = param("copper", "#d9a344", label="Copper contacts")
presets({
    "dark": {
        "steel": "#77858b",
        "polymer": "#244956",
        "copper": "#8a5331"
    },
    "brass": {
        "steel": "#aeb8bd",
        "polymer": "#1d5364",
        "copper": "#e0b356"
    },
    "weathered": {
        "steel": "#8e8578",
        "polymer": "#96734f",
        "copper": "#806747"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x,y,z,w,d,h):
    return Pos(x,y,z)*Box(w,d,h,align=(Align.MIN,Align.MIN,Align.MIN))

def cyl(r,h,x=0,y=0,z=0):
    return Pos(x,y,z)*Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

body = block(-14*s,-12*s,6*s,28*s,24*s,27*s)
for x in (-7,7):
    body -= cyl(2.8*s,11*s,x*s,0,23*s)
    body -= block((x-4)*s,-13*s,14*s,8*s,10*s,9*s)
    body -= block((x-4)*s,3*s,14*s,8*s,10*s,9*s)
emit_part('polymer-housing',body,color=polymer)
for x in (-7,7):
    side = 'left' if x < 0 else 'right'
    emit_part(f'copper-clamp-{side}',block((x-3.8)*s,-11.4*s,15*s,7.6*s,22.8*s,7*s),color=copper)
    emit_part(f'steel-clamp-screw-shank-{side}',cyl(1.35*s,10*s,x*s,0,21*s),color=steel)
    head = cyl(2.55*s,2*s,x*s,0,31*s)-block((x-1.6)*s,-0.4*s,32.3*s,3.2*s,0.8*s,0.8*s)
    emit_part(f'steel-clamp-screw-head-{side}',head,color=steel)
foot = block(-11*s,-10*s,0,22*s,20*s,6*s)-block(-12*s,-5*s,-s,24*s,10*s,4.5*s)
emit_part('formed-steel-clip-foot',foot,color=steel)
emit_part('retaining-spring',block(-6*s,-5.5*s,2*s,12*s,11*s,1.5*s),color=steel)
