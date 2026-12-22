# A hollow through-wall bulkhead adapter: a brass barrel passes through two steel flanges, with a visible rubber seal and hex locknut at the panel face.
from build123d import *
from math import sin, cos, pi

meta(
    name="bulkhead-adapter",
    license="CC0-1.0",
    title="Bulkhead adapter",
    description="Hollow through-wall fitting with a long brass barrel, paired stainless flanges, a sealing washer and a six-flat locknut. Knobs: size, stainless steel, brass and sealing rubber.",
    tags=["bulkhead adapter","panel fitting","pipe adapter","connector"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=620,
)

size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
stainless = param("stainless", "#b8c1c6", label="Stainless steel")
brass = param("brass", "#b28a4d", label="Brass")
sealRubber = param("sealRubber", "#343c3e", label="Sealing rubber")
presets({
    "dark": {
        "stainless": "#7d8a91",
        "brass": "#725938",
        "sealRubber": "#252b2d"
    },
    "brass": {
        "stainless": "#b38b52",
        "brass": "#c0944d",
        "sealRubber": "#342d23"
    },
    "weathered": {
        "stainless": "#8b8275",
        "brass": "#8c734d",
        "sealRubber": "#4b4942"
    }
})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def cyl(r, h, z=0):
    return Pos(0,0,z) * Cylinder(r,h,align=(Align.CENTER,Align.CENTER,Align.MIN))

def ring(ro, ri, h, z=0):
    return cyl(ro,h,z) - cyl(ri,h+2*s,z-s)

emit_part('barrel',ring(12*s,8*s,36*s),color=brass)
emit_part('lower-flange',ring(21*s,8*s,5*s),color=stainless)
emit_part('upper-flange',ring(21*s,8*s,5*s,25*s),color=stainless)
emit_part('sealing-washer',ring(19*s,12.5*s,1.5*s,30*s),color=sealRubber)
hexagon = extrude(RegularPolygon(18*s,6),amount=5*s)
emit_part('hex-locknut',Pos(0,0,31.5*s)*hexagon-cyl(12.5*s,7*s,30.5*s),color=stainless)
