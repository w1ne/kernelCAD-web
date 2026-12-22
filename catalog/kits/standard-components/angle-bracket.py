# Distinctive geometry: Low-poly right-angle mounting bracket with two drilled legs and a reinforcing web
from build123d import *
from math import sin, cos, pi

meta(
    name="angle-bracket",
    license="CC0-1.0",
    title="Angle bracket",
    description="Low-poly right-angle mounting bracket with two drilled legs and a reinforcing web Knobs: model size, steel, stainless steel.",
    tags=["angle bracket","mounting bracket","corner","hardware"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=360,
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

def block(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

plate_t = 4*s
foot = block(-24*s, -18*s, 0, 48*s, 36*s, plate_t)
upright = block(-24*s, 14*s, plate_t, 48*s, 2*plate_t, 34*s)
for x in (-14, 14):
    foot -= cyl(3*s, plate_t+2*s, x*s, 0, -s)
    upright -= Pos(x*s, 18*s, 28*s) * Rot(X=90) * Cylinder(3*s, plate_t*2+2*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part('foot', foot, color=steel)
emit_part('upright', upright, color=steel)
web = extrude(Polygon((-22*s,0),(22*s,0),(22*s,27*s), align=None), amount=plate_t)
emit_part('web', Pos(0,14*s,plate_t) * Rot(X=90) * web, color=stainless)
