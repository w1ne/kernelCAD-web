# Source: ISO 15 deep-groove bearing boundary dimensions (608 8x22x7, 625 5x16x5, 6001 12x28x8) via NSK/RS bearing tables; 80/20 Product Overview https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf slot sizes; ISO 273 M5/M6 clearance
from build123d import *

meta(
    name="bearing-block-6001-3030",
    license="CC0-1.0",
    title="6001 bearing block pillow mount for 3030 extrusion",
    description="Bearing block for a 6001 bearing (12 x 28 x 8 mm) with a 28.15 mm pocket, 20 mm shaft opening and three 6.6 mm M6 holes at 20 mm pitch for 3030. Knobs: fit clearance, base thickness, M5 or M6 screw, ribs.",
    tags=['6001 bearing block', '6001 pillow block', 'bearing mount 3030'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
fit = param("fit", 0.15, label="Bearing fit clearance", unit="mm", min=0.05, max=0.4, step=0.05)
t = param("t", 4, label="Base thickness", unit="mm", min=3, max=8, step=0.5)
screw = param("screw", "M6", choices=['M5', 'M6'], label="Screw size")
rib = param("rib", "ribs", choices=['ribs', 'none'], label="Side ribs")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

d = {'M5': 5.5, 'M6': 6.6}[screw]
OD, B = 28, 8
BW = OD + 10
zc = OD / 2 + 5 + t
tb = B + 3
def ycyl(r, y0, h): return Pos(0, y0, zc) * Rot(X=-90) * Cylinder(r, h, align=(Align.CENTER, Align.CENTER, Align.MIN))
p = blk(-BW / 2, 0, 0, BW / 2, tb, zc) + ycyl(BW / 2, 0, tb) + blk(-BW / 2, -80, 0, BW / 2, tb, t)
if rib == "ribs":
    for x in (-BW / 2, BW / 2 - 3):
        p += web(x, 3, [(0.5, t - 0.5), (-18, t - 0.5), (0.5, zc)])
p -= ycyl((OD + fit) / 2, 3, B + 1)
p -= yh(0, 0, zc, 20.0)
for i in range(3):
    p -= zh(0, -15.0 - i * 20, 0, d)
emit_part("bearing-block-6001-3030", p, color=colour)
