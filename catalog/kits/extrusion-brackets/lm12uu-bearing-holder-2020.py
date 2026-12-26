# Source: LM8UU 15x24, LM10UU 19x29, LM12UU 21x30 mm (https://www.ato.com/lm8uu-metric-size-linear-ball-bearings, https://adafruit.com/product/1181); ISO 273 M5 clearance 5.5 mm; 2020 slot pitch per 80/20 Product Overview
from build123d import *

meta(
    name="lm12uu-bearing-holder-2020",
    license="CC0-1.0",
    title="LM12UU linear bearing holder for 2020 extrusion",
    description="Holder for an LM12UU linear bearing (12 x 21 x 30 mm) with a 21.3 mm bore and two lugs with 5.5 mm M5 holes at 50 mm pitch for 2020 profile. Knobs: bearing fit clearance, lug thickness, M4 or M5 screw.",
    tags=['lm12uu holder', 'lm12uu bearing holder', 'linear bearing mount v-slot'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
fit = param("fit", 0.15, label="Bearing fit clearance", unit="mm", min=0.05, max=0.4, step=0.05)
t = param("t", 4, label="Lug thickness", unit="mm", min=3, max=8, step=0.5)
screw = param("screw", "M5", choices=['M4', 'M5'], label="Screw size")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {"M4": 4.5, "M5": 5.5}[screw]
D, Ln, P = 21, 30, 50
R = D / 2 + 3
p = blk(-R, -Ln / 2, 0, R, Ln / 2, R) + Pos(0, -Ln / 2, R) * Rot(X=-90) * Cylinder(R, Ln, align=(Align.CENTER, Align.CENTER, Align.MIN))
for s in (-1, 1):
    p += blk(-R, min(s * (Ln / 2 - 1), s * (P / 2 + 7)), 0, R, max(s * (Ln / 2 - 1), s * (P / 2 + 7)), t)
p -= Pos(0, 0, R) * Rot(X=-90) * Cylinder(D / 2 + fit, Ln + 2)
for s in (-1, 1):
    p -= zh(0, s * P / 2, 0, d)
emit_part("lm12uu-bearing-holder-2020", p, color=colour)
