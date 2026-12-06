# SPDX-License-Identifier: CC0-1.0
from build123d import *
from math import sin, cos, pi

meta(
    name="din-rail-end-stop",
    license="CC0-1.0",
    title="DIN rail end stop (TH35 illustrative)",
    description="CC0 low-poly scene prop of a TH35 DIN rail end stop. A two-sided under-lip clip, through-bored clamp housing, separate adjustable screw with a recessed slot, and transverse stop face are modeled. Sized around the illustrative rail cross-section at matching scale, but not a verified clip design, load-rated part, or certified IEC 60715 accessory. Scale changes all dimensions; finish colors are visual only.",
    tags=["din rail end stop","TH35","rail stop","electrical cabinet","clip","CC0","scene prop"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=500,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Illustrative model scale")
bodyFinish = param("steel", "#879299", label="Body finish appearance")
screwFinish = param("zinc", "#cbd1d5", label="Screw finish appearance")
presets({
    "dark": {
        "steel": "#424c52",
        "zinc": "#a0a8ad"
    },
    "brass": {
        "steel": "#626d73",
        "zinc": "#b99b69"
    },
    "weathered": {
        "steel": "#6b685f",
        "zinc": "#9d9a90"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x,y,z,w,d,h):
    return Pos(x*s,y*s,z*s)*Box(w*s,d*s,h*s,align=(Align.MIN,Align.MIN,Align.MIN))

def cyl(r,h,z):
    return Pos(-5*s,0,z*s)*Cylinder(r*s,h*s,align=(Align.CENTER,Align.CENTER,Align.MIN))

housing = block(-12,-20.8,8.5,24,41.6,3.5)
housing = housing + block(-12,-20.8,-1.4,24,1.6,10.1)
housing = housing + block(-12,19.2,-1.4,24,1.6,10.1)
housing = housing + block(-12,-20.8,-1.4,24,5.5,1.1)
housing = housing + block(-12,15.3,-1.4,24,5.5,1.1)
housing = housing + block(9,-18,11.5,4,36,18.5)
housing = housing + block(-9,-6,11.5,8,12,6)
housing = housing - cyl(2.25,12,7.0)
screw = cyl(1.9,10.2,7.4) + cyl(3.6,2.4,17.4)
screw = screw - block(-8.9,-0.75,18.9,7.8,1.5,1.2)
emit_part('under-lip-clip-and-stop-face',Pos(0,0,1.4*s)*housing,color=bodyFinish)
emit_part('separate-slotted-clamping-screw',Pos(0,0,1.4*s)*screw,color=screwFinish)
