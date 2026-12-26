# Source: https://automation.gogcg.com/wp-content/uploads/8020-Product-Overview-RS.pdf (80/20 T-slot size: 20 series 5 mm, 30 series 8 mm, 40 series 8 mm, 45 series 10 mm), Misumi 5-series 6 mm / 6-series 8 mm nut pages (slot 6 mm for 2020 V-slot per OpenBuilds retailers), ISO 273 medium clearance holes M4 4.5 / M5 5.5 / M6 6.6 / M8 9 mm; clip stem 0.4 mm under the slot width
from build123d import *

meta(
    name="panel-clip-3030",
    license="CC0-1.0",
    title="3030 panel clip retainer for 8 mm slot",
    description="Slot panel retainer clip: 7.6 mm stem for the 8 mm slot of 3030 profile, 26 mm flange and hooked lip holding a 2 to 8 mm panel. Knobs: panel thickness, clip length, lip overlap.",
    tags=['3030 panel clip', '30 series panel retainer', 'enclosure panel clip extrusion'],
    kit="extrusion-brackets",
    category="attachment",
    origin="base",
    compat=["workshop", "frame", "3d-printer"],
    triangle_budget=4000,
)

colour = param("colour", "#26282b", label="Colour")
panel = param("panel", 3, label="Panel thickness", unit="mm", min=2, max=8, step=1)
length = param("length", 20, label="Clip length", unit="mm", min=12, max=40, step=2)
lipw = param("lipw", "6", choices=['4', '6', '8'], label="Lip overlap")
presets({"black": {"colour": "#26282b"}, "orange": {"colour": "#e8731a"}})

def blk(x0, y0, z0, x1, y1, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, z0) * Box(x1 - x0, y1 - y0, z1 - z0, align=(Align.CENTER, Align.CENTER, Align.MIN))
def zh(x, y, z, d, n=80): return Pos(x, y, z) * Cylinder(d / 2, n)
def xh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(Y=90) * Cylinder(d / 2, n)
def yh(x, y, z, d, n=80): return Pos(x, y, z) * Rot(X=90) * Cylinder(d / 2, n)
def web(x, w, pts):  # triangle given as (y, z) points, thickness w along +x from x
    return Pos(x, 0, 0) * Rot(Z=90) * Rot(X=90) * extrude(Polygon(*pts, align=None), amount=w)

sw = 8 - 0.4
lw = float(lipw)
p = blk(-sw / 2, -length / 2, 0, sw / 2, length / 2, 4)
p += blk(-13.0, -length / 2, 4, 13.0, length / 2, 4 + 2)
p += blk(-13.0, -length / 2, 6, -13.0 + 2, length / 2, 6 + panel + 2)
p += blk(-13.0, -length / 2, 6 + panel, -13.0 + lw + 2, length / 2, 6 + panel + 2)
emit_part("panel-clip-3030", p, color=colour)
