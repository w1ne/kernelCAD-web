# Original kernelCAD low-poly carpenter's hand saw lying flat as a pickup item:
# a tapered steel blade with a zig-zag toothed edge and a closed wooden
# pistol handle held by brass screws. Millimetres, Z up, base on z = 0
# centred on x = y = 0, blade along X with the toe at +X and teeth toward -Y.
from build123d import *

meta(
    name="hand-saw",
    license="CC0-1.0",
    title="Hand saw",
    description="Carpenter hand saw lying flat as a pickup or workshop prop, with a tapered toothed steel blade and a closed wooden handle with brass screws. Knobs: length, tooth count, blade, handle and screw colours.",
    tags=["saw", "hand saw", "handsaw", "carpentry", "woodworking", "tool", "hand tool", "item", "pickup"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["indoor", "workshop", "garage", "construction"],
    triangle_budget=420,
)

length = param("length", "550", choices=["400", "550", "650"], label="Blade length (mm)")
teeth = param("teeth", "16", choices=["10", "16", "24"], label="Teeth")
blade = param("blade", "#b9bfc6", label="Blade")
handle = param("handle", "#9c5f32", label="Handle")
screws = param("screws", "#d1a43a", label="Screws")

presets({
    "modern": {"handle": "#d8402a", "screws": "#2a2a2c"},
    "old": {"blade": "#8a8478", "handle": "#6b4226", "screws": "#a07a3a"},
})

BL = int(length)
n = int(teeth)
xh = 75 - BL / 2  # heel of the blade, placed so handle + blade centre on x = 0
xt = xh + BL  # toe
T = 24  # handle thickness
zc = T / 2


def slab(pts, thickness, z0=0):
    return Pos(0, 0, z0) * extrude(Polygon(*pts, align=None), thickness, dir=(0, 0, 1))


# Blade: bottom edge is a row of teeth pointing -Y, back edge tapers to the toe.
dx = (xt - xh) / n
outline = []
for i in range(n):
    outline += [(xh + i * dx, 0), (xh + (i + 0.65) * dx, -min(9, dx * 0.45))]
outline += [(xt, 0), (xt, 62), (xh, 128)]
emit_part("blade", slab(outline, 2, zc - 1), color=blade)

# Closed pistol handle with a hand hole, wrapped round the heel of the blade.
grip = slab([(30, -12), (-60, -28), (-120, -24), (-150, 18), (-140, 62), (-110, 112), (-80, 152), (-35, 162),
             (10, 148), (22, 100), (22, 20)], T)
grip -= slab([(-110, 40), (-35, 32), (-20, 106), (-62, 128), (-88, 104)], T * 3, -T)
emit_part("handle", Pos(xh, 0, 0) * grip, color=handle)
# Brass screws through the handle cheek.
for i, (x, y) in enumerate([(0, 15), (-2, 60), (-20, 140)]):
    emit_part(f"screw-{i + 1}", Pos(xh + x, y, 0) * extrude(RegularPolygon(7, 6), T + 2), color=screws)
