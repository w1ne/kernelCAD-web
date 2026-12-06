# SPDX-License-Identifier: CC0-1.0
from build123d import *
from math import sin, cos, pi

meta(
    name="din-rail",
    license="CC0-1.0",
    title="DIN rail (TH35 illustrative)",
    description="Illustrative CC0 low-poly 35 mm top-hat DIN mounting rail: raised crown, open underside, continuous outward retaining lips, and three actual oblong mounting slots. This is a scene prop, not a dimensionally certified IEC 60715 profile; lip radii, coating, load, tolerances, and mounting pitch are not specified. Model size scales all dimensions; finish color changes appearance only.",
    tags=["din rail","TH35","top-hat","mounting rail","control cabinet","electrical","CC0","scene prop"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=450,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Illustrative model scale")
steel = param("steel", "#a5adb1", label="Rail finish appearance")
presets({
    "dark": {
        "steel": "#59646a"
    },
    "galvanized": {
        "steel": "#a5adb1"
    },
    "weathered": {
        "steel": "#777870"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x,y,z,w,d,h):
    return Pos(x*s,y*s,z*s)*Box(w*s,d*s,h*s,align=(Align.MIN,Align.MIN,Align.MIN))

def cyl(r,h,x,y,z):
    return Pos(x*s,y*s,z*s)*Cylinder(r*s,h*s,align=(Align.CENTER,Align.CENTER,Align.MIN))

rail = block(-55, -13, 5.9, 110, 26, 1.6)
rail = rail + block(-55,-13.1,1.35,110,1.65,4.7)
rail = rail + block(-55,11.45,1.35,110,1.65,4.7)
rail = rail + block(-55,-17.5,0,110,5.5,1.5)
rail = rail + block(-55,12,0,110,5.5,1.5)
for x in (-34,0,34):
    opening = block(x-4,-2.5,5.5,8,5,3) + cyl(2.5,3,x-4,0,5.5) + cyl(2.5,3,x+4,0,5.5)
    rail = rail - opening
emit_part('connected-steel-top-hat-rail',rail,color=steel)
