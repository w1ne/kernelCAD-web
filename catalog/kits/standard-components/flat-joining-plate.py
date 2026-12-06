from build123d import *

meta(
    name="flat-joining-plate",
    license="CC0-1.0",
    title="Flat joining plate",
    description="Flat powder-coated steel strap for joining two parts in line, with a selectable three-, four-, or five-hole layout. Changing the hole count resizes the strap and adds or removes matching zinc-plated fasteners. Knobs: model size, mounting-hole count, painted steel, zinc-plated fasteners.",
    tags=["joining plate","strap plate","mounting plate","connector"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=800,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
holeCount = param("holeCount", "four", choices=["three","four","five"], label="Mounting-hole count")
steel = param("steel", "#3d7290", label="Painted steel")
zinc = param("zinc", "#d9dfe2", label="Zinc-plated fasteners")
presets({"dark":{"steel":"#33434b","zinc":"#9ca8ad"},"brass":{"steel":"#536d79","zinc":"#c29a5c"},"weathered":{"steel":"#665b4d","zinc":"#a19682"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

count = {"three": 3, "four": 4, "five": 5}[holeCount]
hole_xs = [(i - (count - 1) / 2) * 20 * s for i in range(count)]
length = (20 * (count - 1) + 24) * s
thickness = 5 * s
plate = Box(length, 24 * s, thickness, align=(Align.CENTER, Align.CENTER, Align.MIN))
for x in hole_xs:
    plate -= Pos(x, 0, -s) * Cylinder(3 * s, 7 * s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("plate", plate, color=steel)
for i, x in enumerate(hole_xs, 1):
    emit_part(f"bolt-shank-{i}", Pos(x, 0, 0) * Cylinder(2.3 * s, thickness, align=(Align.CENTER, Align.CENTER, Align.MIN)), color=zinc)
    head = extrude(RegularPolygon(4 * s, 6), amount=2.5 * s)
    emit_part(f"bolt-head-{i}", Pos(x, 0, thickness) * head, color=zinc)
