# Original kernelCAD low-poly chainsaw standing on its engine housing: a
# bevelled motor body with filter cover, closed rear handle, wrap-around top
# handle, hand guard and a guide bar ringed by its chain. Millimetres, Z up,
# base on z = 0 centred on x = y = 0, bar pointing +X.
from build123d import *

meta(
    name="chainsaw",
    license="CC0-1.0",
    title="Chainsaw",
    description="Petrol chainsaw resting on its engine body with rear and wrap-around handles, hand guard and a guide bar with chain, for forestry, lumberjack and horror scenes. Knobs: bar length, chain teeth, body, trim, bar and chain colours.",
    tags=["chainsaw", "chain saw", "saw", "power tool", "lumberjack", "forestry", "logging", "tool", "item"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["outdoor", "forest", "workshop", "garage", "construction", "farm"],
    triangle_budget=380,
)

bar_len = param("barLen", "450", choices=["350", "450", "600"], label="Bar length (mm)")
teeth = param("teeth", "toothed", choices=["plain", "toothed"], label="Chain")
body = param("body", "#e8641c", label="Body")
trim = param("trim", "#2b2b2e", label="Handles and cover")
bar = param("bar", "#a3a9b0", label="Guide bar")
chain = param("chain", "#4a4d52", label="Chain")

presets({
    "green": {"body": "#3f8a3a", "trim": "#e3b41f"},
    "red": {"body": "#c22a24", "trim": "#e8e8e8"},
    "rusty": {"body": "#8a5a3a", "bar": "#7a6a5a", "chain": "#5a3e2c"},
})

BL = int(bar_len)
x_end = 50 + BL  # end of the straight bar
X0 = -(x_end + 30 - 340) / 2  # centres rear handle to nose on x = 0


def side(pts, width, yc=0):
    """Side profile (x, z) extruded across Y, centred on y = yc."""
    profile = Plane.XZ * Polygon(*[(x + X0, z) for x, z in pts], align=None)
    return Pos(0, yc, 0) * extrude(profile, amount=width / 2, both=True)


emit_part("body", side([(-180, 0), (60, 0), (72, 40), (62, 170), (12, 230), (-130, 230), (-180, 180)], 160), color=body)
emit_part("cover", side([(-140, 222), (0, 222), (-20, 252), (-120, 252)], 130), color=trim)
# Closed rear handle loop behind the body.
rear = side([(-170, 20), (-320, 32), (-342, 80), (-325, 125), (-170, 150)], 40)
rear -= side([(-300, 60), (-205, 55), (-205, 118), (-300, 102)], 120)
emit_part("rear-handle", rear, color=trim)
# Wrap-around top handle: a three-bar hoop across the body at x = 20.
hx = 20 + X0
hoop = Pos(hx, -82, 175) * Box(30, 30, 250) + Pos(hx, -22, 300) * Box(30, 150, 30) + Pos(hx, 38, 250) * Box(30, 30, 100)
emit_part("top-handle", hoop, color=trim)
# Hand guard: a slanted plate in front of the top handle.
emit_part("guard", side([(66, 130), (84, 130), (122, 310), (104, 310)], 140, -10), color=trim)
# Guide bar inside a slightly bigger, thinner chain loop.
emit_part("bar", side([(30, 50), (x_end, 58), (x_end + 20, 80), (x_end, 102), (30, 110)], 10, 20), color=bar)


# Chain loop: straight runs from the body to the nose, optionally with
# shark-fin cutters every ~75 mm along the top and bottom runs.
def z_bottom(x):
    return 44 + 7 * (x - 40) / (x_end - 40)


def z_top(x):
    return 116 - 7 * (x - 40) / (x_end - 40)


lo, hi = [(40, 44)], [(40, 116)]
if teeth == "toothed":
    n = round(BL / 75)
    for i in range(n):
        x = 60 + (x_end - 110) * i / (n - 1)
        lo += [(x, z_bottom(x)), (x + 40, z_bottom(x + 40) - 9), (x + 40, z_bottom(x + 40))]
        hi += [(x, z_top(x)), (x + 40, z_top(x + 40) + 9), (x + 40, z_top(x + 40))]
loop = lo + [(x_end, 51), (x_end + 30, 80), (x_end, 109)] + hi[::-1]
emit_part("chain", side(loop, 5, 20), color=chain)
