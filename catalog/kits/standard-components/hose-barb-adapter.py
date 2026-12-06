from build123d import *

meta(
    name="hose-barb-adapter",
    license="CC0-1.0",
    title="Hose barb adapter (illustrative)",
    description="Illustrative CC0 one-piece hose-barb adapter with three real tapered retention lips, a continuous axial bore, and six wrench flats. Nominal envelope only, not manufacturer-grade CAD: hose-ID compatibility, insertion/retention forces, pressure rating, thread form, machining tolerance and material grade are not specified. Size and appearance colors are visual controls, not a parts standard.",
    tags=["hose barb","hose adapter","barbed fitting","plumbing","CC0","scene prop"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=500,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Illustrative model size")
metalColor = param("brass", "#b28a4d", label="Metal appearance color")
presets({"dark":{"brass":"#725938"},"brass":{"brass":"#c0944d"},"weathered":{"brass":"#8c734d"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

import math

# Revolved profile retains the three tapers, retaining shoulders and bore.
outer = [(9.5, 0), (10, 2), (10, 4), (12, 7), (10, 7.4),
         (10, 11), (12, 14), (10, 14.4), (10, 18), (12, 21),
         (10, 21.4), (10, 28)]
profile = Plane.XZ * Polygon(*([(6*s, 0)] + [(r*s, z*s) for r, z in outer] + [(6*s, 28*s)]), align=None)
spigot = revolve(profile, axis=Axis.Z)
radius = 28 / math.sqrt(3)
hexagon = Polygon(*[(radius*s*math.cos(math.radians(i*60+30)), radius*s*math.sin(math.radians(i*60+30))) for i in range(6)], align=None)
wrench = extrude(hexagon, amount=8.5*s) - Pos(0, 0, -0.5*s) * Cylinder(6*s, 9.5*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
fitting = spigot + Pos(0, 0, 27.5*s) * wrench
emit_part("single-piece-bored-barbed-fitting", fitting, color=metalColor)
