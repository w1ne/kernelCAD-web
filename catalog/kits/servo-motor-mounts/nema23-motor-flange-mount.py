# Source: https://pic.hallikainen.org/techref/io/stepper/nemasizes.htm (NEMA ICS 16 table) - hole square, pilot, shaft and hole sizes
from build123d import *

meta(
    name="nema23-motor-flange-mount",
    license="CC0-1.0",
    title="NEMA 23 motor round flange mount",
    description="Round flange with a raised pilot ring for a NEMA 23 stepper: 47.14 mm hole square, 38.1 mm pilot, 4 x 5 mm holes. Three outer lugs with 5.2 mm bolt holes at 120 degrees. Knobs: flange thickness, ring height, pilot clearance.",
    tags=['nema 23 flange mount', 'nema 23 motor flange', 'nema 23 round mount'],
    kit="servo-motor-mounts",
    category="attachment",
    origin="base",
    compat=["robotics", "workshop", "3d-printing"],
    triangle_budget=4300,
)

t = param("t", 4, label="Flange thickness", min=3, max=8, unit="mm")
boss = param("boss", 3, label="Ring height", min=0, max=8, unit="mm")
clr = param("clr", 0.4, label="Pilot clearance", min=0.1, max=1.0, unit="mm")
color = param("color", "#2f3237", label="Colour")
presets({"orange": {"color": "#e8742a"}, "white": {"color": "#e9e9e4"}})

def blk(x, y, z, w, d, h):
    return Pos(x, y, z) * Box(w, d, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def cyl(r, h, x=0, y=0, z=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

p, pil, hd = 47.14, 38.1, 5.0
R = p*0.707 + hd/2 + 5
solid = cyl(R, t)
for a in (90, 210, 330):
    solid += Rot(Z=a) * blk(R + 3, 0, 0, 14, 12, t)
solid += cyl(pil/2 + clr + 3.5, t + boss)
for a in (90, 210, 330):
    solid -= Rot(Z=a) * cyl(2.6, t + 2, R + 7, 0, -1)
solid -= cyl(pil/2 + clr, t + boss + 2, 0, 0, -1)
for k in range(4):
    solid -= Rot(Z=45 + 90*k) * cyl(hd/2, t + boss + 2, p*0.707, 0, -1)
emit_part("nema23-motor-flange-mount", solid, color=color)
