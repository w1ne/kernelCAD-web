# Source: https://www.oss.nsk.com/f625zzmc3-apn.html (F625ZZ 5x16x5, flange 18 mm x 1 mm) and https://docs.rs-online.com/08a3/A700000014747459.pdf (623 3x10x4); F623 flange 11.5 mm x 1 mm from https://alpha3dlab.com/products/f623zz-flanged-ball-bearing
from build123d import *
from math import sin, cos, pi

meta(
    name="gt2-idler-toothed-20t-f623",
    license="CC0-1.0",
    title="GT2 toothed 20 tooth idler pulley for F623 bearings",
    description="Toothed GT2 idler, 20 teeth (12.22 mm tooth OD) with 18 mm flanges and two 10 mm pockets for 3 x 10 x 4 mm F623 bearings. Knobs: belt zone, flange thickness, pocket clearance.",
    tags=["gt2 toothed idler", "20 tooth idler pulley", "f623 idler", "2gt idler 3mm bore"],
    kit="pulleys-standoffs",
    category="item",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=2500,
)

BRG_OD, BRG_W, BORE = 10, 4, 3
colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
clr = param("pocketClearance", 0.1, label="Bearing pocket clearance", unit="mm", min=0.0, max=0.3)
zone = param("beltZone", 9, label="Belt zone width", unit="mm", min=8, max=14)
fl_t = param("flangeThickness", 1.0, label="Flange thickness", unit="mm", min=1.0, max=2.0)

def cyl(r, h, z=0, x=0, y=0):
    return Pos(x, y, z) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))

def teeth(h, N, OD):
    pts = []
    step = 2 * pi / N
    for k in range(N):
        for f, r in ((0.12, OD / 2 - 0.75), (0.28, OD / 2), (0.72, OD / 2), (0.88, OD / 2 - 0.75)):
            a = (k + f) * step
            pts.append((r * cos(a), r * sin(a)))
    return extrude(Polygon(*pts, align=None), amount=h)

FD = 18
OD = 2.0 * 20 / pi - 0.508
total = zone + 2 * fl_t
body = cyl(FD / 2, fl_t) + Pos(0, 0, fl_t - 0.01) * teeth(zone + 0.02, 20, OD) + cyl(FD / 2, fl_t, fl_t + zone - 0.02)
body -= cyl(BRG_OD / 2 + clr, BRG_W, -0.01) + cyl(BRG_OD / 2 + clr, BRG_W, total - BRG_W + 0.01)
body -= cyl(BORE / 2 + 0.1, total + 2, -1)
emit_part("idler", body, color=colour)
