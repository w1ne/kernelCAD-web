# Original kernelCAD low-poly rolling tool chest: a mechanic's drawer cabinet
# on four castors with full-width drawer pulls, a side push handle and an
# optional top chest with a hinged lid.
# Millimetres, Z up, base on z = 0 centred on x = y = 0, drawers face -Y.
from build123d import *

meta(
    name="rolling-tool-chest",
    license="CC0-1.0",
    title="Rolling tool chest",
    description="Mechanic's rolling tool chest: drawer cabinet on castors with pull bars, side push handle and optional top box with lid. Knobs: drawers, top box, width, body, pull, top and castor colours.",
    tags=["tool chest", "tool cabinet", "roller cabinet", "toolbox", "drawers", "mechanic", "garage", "workshop"],
    kit="tools-equipment",
    category="prop",
    origin="base",
    compat=["indoor", "garage", "workshop", "factory", "industrial"],
    triangle_budget=540,
)

drawers = param("drawers", "5", choices=["3", "4", "5", "6"], label="Drawers")
top_box = param("topBox", "yes", choices=["yes", "no"], label="Top chest")
width = param("width", "680", choices=["520", "680", "900"], label="Width (mm)")
body = param("body", "#c8302a", label="Body")
pull = param("pull", "#c8ced2", label="Drawer pulls")
top_color = param("topColor", "#2a2a2c", label="Worktop and trim")
wheel = param("wheel", "#1c1c1e", label="Castors")

presets({
    "blue": {"body": "#2f6fc0"},
    "black": {"body": "#2a2a2c", "topColor": "#c8302a"},
    "orange": {"body": "#e07a22", "pull": "#2a2a2c"},
})

n = int(drawers)
W = int(width)
D = 460
z0 = 110  # cabinet underside above the floor
H = 800


def blk(x0, y0, zb, x1, y1, z1):
    """Axis-aligned block between two corners."""
    return Pos(x0, y0, zb) * Box(x1 - x0, y1 - y0, z1 - zb, align=Align.MIN)


emit_part("cabinet", blk(-W / 2, -D / 2, z0, W / 2, D / 2, z0 + H), color=body)
emit_part("worktop", blk(-W / 2 - 10, -D / 2 - 10, z0 + H, W / 2 + 10, D / 2 + 10, z0 + H + 25), color=top_color)

# Drawer fronts: proud panels graded deeper toward the bottom, each with a pull bar.
inner = H - 40
weights = [1 + i / max(1, n - 1) * 0.8 for i in range(n)]
zt = z0 + H - 20
for i, w in enumerate(weights):
    h = inner * w / sum(weights)
    emit_part(f"drawer-{i + 1}", blk(-W / 2 + 25, -D / 2 - 12, zt - h + 6, W / 2 - 25, -D / 2 + 1, zt - 6), color=body)
    emit_part(f"pull-{i + 1}", blk(-W / 2 + 50, -D / 2 - 32, zt - 34, W / 2 - 50, -D / 2 - 11, zt - 18), color=pull)
    zt -= h

# Push handle: a U-shaped bar standing off the +X side.
zh0, zh1 = z0 + H - 120, z0 + H - 90
push = blk(W / 2 - 1, -D / 2 + 50, zh0, W / 2 + 70, -D / 2 + 80, zh1)
push += blk(W / 2 - 1, D / 2 - 80, zh0, W / 2 + 70, D / 2 - 50, zh1)
push += blk(W / 2 + 45, -D / 2 + 50, zh0, W / 2 + 75, D / 2 - 50, zh1)
emit_part("handle", push, color=pull)

# Castors: a swivel fork with an octagonal wheel under each corner.
for x, y in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
    cx, cy = x * (W / 2 - 60), y * (D / 2 - 60)
    tyre = Pos(cx - 17, cy, 45) * Rot(Y=90) * extrude(RegularPolygon(45, 8), 34)
    fork = blk(cx - 25, cy - 30, 60, cx + 25, cy + 30, z0 + 1)
    emit_part(f"castor-{'l' if x < 0 else 'r'}{'f' if y < 0 else 'b'}", tyre + fork, color=wheel)

if top_box == "yes":
    # Top chest: a shorter drawer box with a hinged lid.
    tb = z0 + H + 25
    th = 300
    emit_part("top-box", blk(-W / 2 + 10, -D / 2 + 30, tb, W / 2 - 10, D / 2 - 10, tb + th), color=body)
    for i in range(2):
        zz = tb + 30 + i * 110
        emit_part(f"top-drawer-{i + 1}", blk(-W / 2 + 30, -D / 2 + 18, zz, W / 2 - 30, -D / 2 + 31, zz + 95), color=body)
        emit_part(f"top-pull-{i + 1}", blk(-W / 2 + 60, -D / 2 + 2, zz + 65, W / 2 - 60, -D / 2 + 19, zz + 80), color=pull)
    emit_part("lid", blk(-W / 2 + 4, -D / 2 + 24, tb + th, W / 2 - 4, D / 2 - 4, tb + th + 50), color=top_color)
