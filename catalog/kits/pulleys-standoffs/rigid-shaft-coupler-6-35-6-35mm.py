# Source: https://www.omc-stepperonline.com/5mm-8mm-rigid-coupling-20x25mm-cnc-stepper-motor-shaft-coupler-gx2025-5-8 (20 mm OD x 25 mm, 5-8 mm bore) and https://vxb.com/products/5mm-to-10mm-bore-rigid-shaft-coupler-with-set-scre (L25xD20, M4 set screws, 5-10 mm family)
from build123d import *
from math import sin, cos, pi

meta(
    name="rigid-shaft-coupler-6-35-6-35mm",
    license="CC0-1.0",
    title="Rigid shaft coupler 6.35 to 6.35 mm set screw",
    description="Set-screw rigid shaft coupler 6.35 mm to 6.35 mm bore, 20 mm OD x 25 mm long, four M4 set screw holes (3.3 mm tap drill) at 90 degrees. Knobs: length, outer diameter, bore clearance.",
    tags=["6.35mm to 6.35mm shaft coupler", "rigid shaft coupler set screw", "d20 l25 coupler", "stepper motor coupler"],
    kit="pulleys-standoffs",
    category="attachment",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=3000,
)

B1, B2 = 6.35, 6.35
colour = param("colour", "#8d9299", label="Colour")
presets({"steel": {"colour": "#8d9299"}, "black": {"colour": "#2a2d31"}})
length = param("length", 25, label="Overall length", unit="mm", min=20, max=35)
od = param("outerDiameter", 20, label="Outer diameter", unit="mm", min=16, max=24)
clr = param("boreClearance", 0.1, label="Bore print clearance", unit="mm", min=0.0, max=0.4)
body = Cylinder(od / 2, length, align=(Align.CENTER, Align.CENTER, Align.MIN))
body -= Pos(0, 0, -1) * Cylinder(B1 / 2 + clr, length / 2 + 1, align=(Align.CENTER, Align.CENTER, Align.MIN))
body -= Pos(0, 0, length / 2) * Cylinder(B2 / 2 + clr, length / 2 + 1, align=(Align.CENTER, Align.CENTER, Align.MIN))
for z, a in ((length * 0.22, 0), (length * 0.22, 90), (length * 0.78, 45), (length * 0.78, 135)):
    body -= Rot(Z=a) * Pos(0, 0, z) * Rot(Y=90) * Cylinder(1.65, od, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("coupler", body, color=colour)
