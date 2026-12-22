from build123d import *

meta(
    name="pipe-coupling",
    license="CC0-1.0",
    title="Pipe coupling sleeve",
    description="Hollow straight pipe sleeve with raised end collars and a visible pair of elastomer bore seals. Choose sealed or bare ends and recolor the steel, stainless collars and rubber seals.",
    tags=["pipe coupling","sleeve coupling","pipe fitting","plumbing"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=640,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
sealConfiguration = param("sealConfiguration", "two-seals", choices=["two-seals","bare-sleeve"], label="Bore seals")
steel = param("steel", "#85929a", label="Sleeve steel")
stainless = param("stainless", "#b8c1c6", label="Collar stainless steel")
seal = param("seal", "#343b3e", label="Elastomer seal")
presets({"dark":{"steel":"#3e484e","stainless":"#7d8a91","seal":"#242729"},"brass":{"steel":"#646f75","stainless":"#b38b52","seal":"#2a2d2f"},"weathered":{"steel":"#665b4d","stainless":"#8b8275","seal":"#3b3935"},"cleanService":{"steel":"#9aa6ad","stainless":"#c8d0d4","seal":"#477c8d"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def tube(ro, ri, height):
    return Cylinder(ro*s, height*s, align=(Align.CENTER, Align.CENTER, Align.MIN)) - Pos(0, 0, -s)*Cylinder(ri*s, (height+2)*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part('coupling-sleeve', tube(17, 12, 28), color=steel)
emit_part('entry-collar-a', tube(19, 12, 4), color=stainless)
emit_part('entry-collar-b', Pos(0, 0, 24*s)*tube(19, 12, 4), color=stainless)
if sealConfiguration == 'two-seals':
    for suffix, z in (('a', 1), ('b', 25)):
        emit_part('bore-seal-'+suffix, Pos(0, 0, z*s)*tube(11.7, 9.5, 2), color=seal)
