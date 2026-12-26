# Source: https://www.mcmaster.com/products/pulleys/manufacturer~gates (2GT 20T OD 12.22 mm = PD 12.73 - 2x0.254) and https://www.adafruit.com/product/1251 (20T 6 mm belt, 16 mm OD flange); PD = 2 mm x N / pi
from build123d import *
from math import sin, cos, pi

meta(
    name="gt2-pulley-20t-6-35mm-bore",
    license="CC0-1.0",
    title="GT2 20 tooth timing pulley 6.35 mm bore",
    description="GT2 2 mm pitch timing pulley, 20 teeth, 6.35 mm bore, for 6 mm belt: 12.73 mm pitch diameter, 12.22 mm tooth OD, 16 mm flange, 16 mm hub with M3 set screw holes. Knobs: hub length, flange thickness, bore clearance.",
    tags=["gt2 20 tooth pulley", "gt2 pulley 6.35mm bore", "2gt timing pulley 6mm belt", "3d printer pulley"],
    kit="pulleys-standoffs",
    category="item",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=2800,
)

N = 20
BORE = 6.35
PD = 2.0 * N / pi
OD = PD - 0.508
hub_d = 16
fl_d = 16
colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
hub_h = param("hubLength", 8, label="Hub length", unit="mm", min=5, max=14)
fl_t = param("flangeThickness", 1.0, label="Flange thickness", unit="mm", min=1.0, max=2.0)
clr = param("boreClearance", 0.1, label="Bore print clearance", unit="mm", min=0.0, max=0.4)
screws = int(param("setScrews", "2", choices=["1", "2"], label="Set screws"))

def cyl(r, h, z=0, x=0, y=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def teeth(h):
    pts = []
    step = 2 * pi / N
    for k in range(N):
        for f, r in ((0.12, OD / 2 - 0.75), (0.28, OD / 2), (0.72, OD / 2), (0.88, OD / 2 - 0.75)):
            a = (k + f) * step
            pts.append((r * cos(a), r * sin(a)))
    return extrude(Polygon(*pts, align=None), amount=h)

belt = 7
body = cyl(hub_d / 2, hub_h) + Pos(0, 0, hub_h) * teeth(belt) + cyl(fl_d / 2, fl_t, hub_h + belt - 0.01)
total = hub_h + belt + fl_t - 0.01
body -= cyl(BORE / 2 + clr, total + 2, -1)
for i in range(screws):
    body -= Rot(Z=90 * i) * Pos(0, 0, hub_h / 2) * Rot(Y=90) * Cylinder(1.25, hub_d, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part("pulley", body, color=colour)
