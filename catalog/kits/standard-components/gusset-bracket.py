from build123d import *

meta(
    name="gusset-bracket",
    license="CC0-1.0",
    title="Gusset bracket",
    description="Illustrative right-angle gusset bracket with touching wall, toe and diagonal web, plus four through mounting holes. Not a load-rated fabrication drawing. Knobs: model size, steel, stainless steel.",
    tags=["gusset bracket","shelf support","mounting bracket","plate"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=380,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
stainless = param("stainless", "#b8c1c6", label="Stainless steel")
presets({"dark":{"steel":"#3e484e","stainless":"#7d8a91"},"brass":{"steel":"#646f75","stainless":"#b38b52"},"weathered":{"steel":"#665b4d","stainless":"#8b8275"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))

wall = block(-28*s, -3*s, 0, 56*s, 6*s, 44*s)
toe = block(-28*s, -43*s, 0, 56*s, 40*s, 6*s)
for x in (-18, 18):
    wall -= Pos(x*s, 4*s, 31*s) * Rot(90, 0, 0) * Cylinder(3.2*s, 8*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
    toe -= Pos(x*s, -30*s, -s) * Cylinder(3.2*s, 8*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
web_profile = Plane.YZ * Polygon((-41*s, 6*s), (-3*s, 6*s), (-3*s, 38*s), align=None)
web = Pos(-2.5*s, 0, 0) * extrude(web_profile, amount=5*s)
emit_part("wall-plate", wall, color=steel)
emit_part("horizontal-toe", toe, color=steel)
emit_part("diagonal-web", web, color=stainless)
