# Distinctive geometry: Round headed clevis pin with a straight shank and cross-hole collar
from build123d import *
from math import sin, cos, pi

meta(
    name="clevis-pin",
    license="CC0-1.0",
    title="Clevis pin",
    description="Round headed clevis pin with a straight shank and cross-hole collar Knobs: model size, steel, stainless steel.",
    tags=["clevis pin","pivot pin","linkage hardware","fastener"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=280,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
stainless = param("stainless", "#b8c1c6", label="Stainless steel")
presets({
    "dark": {
        "steel": "#3e484e",
        "stainless": "#7d8a91"
    },
    "brass": {
        "steel": "#646f75",
        "stainless": "#b38b52"
    },
    "weathered": {
        "steel": "#665b4d",
        "stainless": "#8b8275"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def cyl(r,h,z=0):
    return Pos(0,0,z) * Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

shank = cyl(5*s,34*s)
shank -= Pos(0,5*s,28*s) * Rot(X=90) * Cylinder(2*s,10*s,align=(Align.CENTER,Align.CENTER,Align.MIN))
emit_part('shank',shank,color=steel)
emit_part('head',cyl(10*s,5*s,34*s),color=stainless)
