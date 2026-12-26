# Source: https://pic.hallikainen.org/techref/io/stepper/nemasizes.htm (NEMA ICS 16 table) - hole square, pilot, shaft and hole sizes
from build123d import *

meta(
    name="nema23-motor-shaft-collar-6-35mm",
    license="CC0-1.0",
    title="NEMA 23 stepper 6.35 mm shaft collar",
    description="Flanged shaft collar with 6.35 mm bore (NEMA 23 shaft) and an M3 set-screw hole, 2.5 mm tap drill. Knobs: length, wall, bore clearance.",
    tags=['nema 23 shaft collar', '6.35mm shaft collar', 'stepper shaft spacer'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=1900,
)

L = param("L", 12, label="Collar length", min=8, max=30, unit="mm")
wall = param("wall", 3, label="Wall thickness", min=1.6, max=6, unit="mm")
clr = param("clr", 0.1, label="Bore clearance", min=0, max=0.4, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

ds = 6.35
od = ds + 2*wall
solid = cyl(od/2, L) + cyl(od/2 + 2, 2)
solid -= cyl(ds/2 + clr, L + 2, 0, 0, -1)
solid -= Pos(od/4 + 1, 0, L*0.6) * Rot(Y=90) * Cylinder(1.25, od/2 + 2)
emit_part("nema23-motor-shaft-collar-6-35mm", solid, color=color)
