from build123d import *

meta(
    name="pillow-block-housing",
    license="CC0-1.0",
    title="Pillow block housing",
    description="Illustrative CC0 low-poly scene prop; not a vendor manufacturing or load-rated model. Raised pillow-block support with a broad base, round bearing boss and two bolt feet Knobs: model size, zinc-plated steel, cast iron, bronze.",
    tags=["pillow block","bearing housing","shaft support","machine"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=480,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
zinc = param("zinc", "#cbd1d5", label="Zinc-plated steel")
castIron = param("castIron", "#68747a", label="Cast iron")
bronze = param("bronze", "#98714c", label="Bronze")
presets({"dark":{"zinc":"#929da3","castIron":"#3b4246","bronze":"#684d37"},"brass":{"zinc":"#c29a5c","castIron":"#69645b","bronze":"#b0804d"},"weathered":{"zinc":"#a19682","castIron":"#4d4b46","bronze":"#6e583f"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x, y, z)*Box(w, d, h, align=(Align.MIN, Align.MIN, Align.MIN))
def cyl(r, h):
    return Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))
base = block(-42*s, -21*s, 0, 84*s, 42*s, 7*s)
for x in (-30, 30):
    base -= Pos(x*s, 0, -s)*cyl(4*s, 9*s)
riser = block(-18*s, -12*s, 7*s, 36*s, 24*s, 20*s)
housing = Pos(0, 10*s, 28*s)*Rot(X=90)*Rot(Z=90)*cyl(22*s, 20*s)
casting = base + riser + housing
casting -= Pos(0, 22*s, 28*s)*Rot(X=90)*cyl(11*s, 44*s)
insert = cyl(11*s, 18*s) - Pos(0, 0, -s)*cyl(7*s, 20*s)
emit_part('pillow-block-casting', casting, color=castIron)
emit_part('inner-bearing-ring', Pos(0, 9*s, 28*s)*Rot(X=90)*insert, color=zinc)
emit_part('grease-nipple', Pos(0, 0, 49*s)*cyl(3*s, 5*s), color=bronze)
