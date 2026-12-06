from build123d import *

meta(
    name="retaining-ring",
    license="CC0-1.0",
    title="Retaining ring",
    description="Illustrative CC0 C-type external retaining ring: one connected spring body, open slit and two integral plier ears with real through-holes. Not manufacturer-grade CAD: nominal groove fit, edge radii, spring properties, tolerances and DIN 471 compliance are not verified. Controls change only model size and whole-piece appearance color.",
    tags=["retaining ring","circlip","shaft retainer","hardware"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=300,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
springSteel = param("springSteel", "#78868e", label="Metal appearance color")
presets({"dark":{"springSteel":"#4c585e"},"brass":{"springSteel":"#75838a"},"weathered":{"springSteel":"#5b5550"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def block(x, y, z, w, d, h):
    return Pos(x*s, y*s, z*s)*Box(w*s, d*s, h*s, align=(Align.MIN, Align.MIN, Align.MIN))
def cyl(r, h):
    return Cylinder(r*s, h*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
ring = cyl(20, 3) - Pos(0, 0, -s)*cyl(16, 5)
ring -= block(-3, 15, -1, 6, 10, 5)
ring = ring + block(-9, 17, 0, 6, 7, 3) + block(3, 17, 0, 6, 7, 3)
for x in (-6, 6):
    ring -= Pos(x*s, 20.5*s, -s)*cyl(1.3, 5)
emit_part('retaining-ring-body', ring, color=springSteel)
