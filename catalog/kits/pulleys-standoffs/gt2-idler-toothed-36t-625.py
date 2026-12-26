# Source: https://www.oss.nsk.com/f625zzmc3-apn.html (F625ZZ 5x16x5, flange 18 mm x 1 mm) and https://docs.rs-online.com/08a3/A700000014747459.pdf (623 3x10x4); F623 flange 11.5 mm x 1 mm from https://alpha3dlab.com/products/f623zz-flanged-ball-bearing
from build123d import *
from math import sin, cos, pi

meta(
    name="gt2-idler-toothed-36t-625",
    license="CC0-1.0",
    title="GT2 toothed 36 tooth idler pulley for 625 bearings",
    description="Toothed GT2 idler, 36 teeth (22.41 mm tooth OD, 22.92 mm pitch diameter), 28 mm flanges and two pockets for 5 x 16 x 5 mm 625 bearings. Knobs: belt zone, flange thickness, pocket clearance.",
    tags=["625 bearing idler", "36 tooth gt2 idler", "toothed idler pulley 5mm", "2gt idler"],
    kit="pulleys-standoffs",
    category="item",
    origin="base",
    compat=["mechanical", "3d-printer", "workshop"],
    triangle_budget=2700,
)

BRG_OD, BRG_W, BORE = 16, 5, 5
colour = param("colour", "#2b2e33", label="Colour")
presets({"black": {"colour": "#1f2124"}, "white": {"colour": "#e8e6df"}})
clr = param("pocketClearance", 0.1, label="Bearing pocket clearance", unit="mm", min=0.0, max=0.3)
zone = param("beltZone", 11, label="Belt zone width", unit="mm", min=10, max=16)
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

FD = 28
OD = 2.0 * 36 / pi - 0.508
total = zone + 2 * fl_t
body = cyl(FD / 2, fl_t) + Pos(0, 0, fl_t - 0.01) * teeth(zone + 0.02, 36, OD) + cyl(FD / 2, fl_t, fl_t + zone - 0.02)
body -= cyl(BRG_OD / 2 + clr, BRG_W, -0.01) + cyl(BRG_OD / 2 + clr, BRG_W, total - BRG_W + 0.01)
body -= cyl(BORE / 2 + 0.1, total + 2, -1)
emit_part("idler", body, color=colour)
