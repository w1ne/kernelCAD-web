from build123d import *

meta(
    name="pipe-tee",
    license="CC0-1.0",
    title="Pipe tee fitting",
    description="Illustrative CC0 low-poly three-port pipe tee with two inline openings, one side branch and continuous internal flow passages. Not a pressure-rated fitting or vendor manufacturing model. Controls: model size, steel and bronze colors.",
    tags=["pipe tee","tee fitting","plumbing","pipe connector"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=520,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
steel = param("steel", "#85929a", label="Steel")
bronze = param("bronze", "#98714c", label="Bronze")
presets({"dark":{"steel":"#3e484e","bronze":"#684d37"},"brass":{"steel":"#646f75","bronze":"#b0804d"},"weathered":{"steel":"#665b4d","bronze":"#6e583f"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def cyl(r, h):
    return Cylinder(r*s, h*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
run = cyl(12, 44)
branch = Pos(0, 0, 22*s)*Rot(X=90)*cyl(12, 18)
tee = run + branch
tee -= Pos(0, 0, -s)*cyl(8, 46)
tee -= Pos(0, s, 22*s)*Rot(X=90)*cyl(8, 20)
collar = cyl(13, 6) - Pos(0, 0, -s)*cyl(8, 8)
emit_part('continuous-tee-fitting', tee, color=steel)
emit_part('branch-outlet-collar', Pos(0, -13*s, 22*s)*Rot(X=90)*collar, color=bronze)
