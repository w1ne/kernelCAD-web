from build123d import *

meta(
    name="pipe-saddle-clamp",
    license="CC0-1.0",
    title="Pipe saddle clamp",
    description="Illustrative CC0 two-piece pipe saddle clamp with a lower curved cradle, a separate bolted top cap, two rubber half-liners, an open horizontal pipe passage, and four mounting-foot holes. Not manufacturer-grade CAD: no pipe standard, bolt specification, clearance tolerance or load rating. Knobs change scale and appearance colors only.",
    tags=["pipe clamp","saddle clamp","tube support","plumbing"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=1500,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Illustrative model size")
steel = param("steel", "#85929a", label="Steel appearance color")
rubber = param("rubber", "#353a3d", label="Rubber appearance color")
presets({"dark":{"steel":"#3e484e","rubber":"#242729"},"brass":{"steel":"#646f75","rubber":"#2a2d2f"},"weathered":{"steel":"#665b4d","rubber":"#3b3935"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x*s, y*s, z*s)*Box(w*s, d*s, h*s, align=(Align.MIN, Align.MIN, Align.MIN))
def cyl(r, h):
    return Cylinder(r*s, h*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
def half_band(outer, inner):
    band = cyl(outer, 32) - Pos(0, 0, -s)*cyl(inner, 34)
    return Pos(0, 16*s, 19*s)*Rot(X=90)*band
def lower_half(shape):
    return shape & block(-17, -18, 0, 34, 36, 19)
def upper_half(shape):
    return shape & block(-17, -18, 19, 34, 36, 18)
steel_band, liner = half_band(15, 13), half_band(13, 11.5)
lower = block(-32, -22, 0, 64, 44, 5) + lower_half(steel_band)
cap = upper_half(steel_band)
for x in (-22, 13):
    lower += block(x, -18, 15, 9, 36, 4)
    cap += block(x, -18, 19, 9, 36, 6)
for x in (-18, 18):
    bore = Pos(x*s, 0, -s)*cyl(2.3, 28)
    lower -= bore
    cap -= bore
for x in (-26, 26):
    for y in (-14, 14):
        lower -= Pos(x*s, y*s, -s)*cyl(2.3, 7)
emit_part('lower-saddle-and-foot', lower, color=steel)
emit_part('removable-upper-cap', cap, color=steel)
emit_part('lower-rubber-liner', lower_half(liner), color=rubber)
emit_part('upper-rubber-liner', upper_half(liner), color=rubber)
for x, name in ((-18, 'left-clamp-bolt'), (18, 'right-clamp-bolt')):
    bolt = Pos(x*s, 0, 4*s)*cyl(1.9, 21) + Pos(x*s, 0, 25*s)*cyl(3.4, 3)
    emit_part(name, bolt, color=steel)
