# Original kernelCAD low-poly pickaxe lying on its side as a pickup item: a
# curved steel head with sharpened points (or a prospector's pick with a
# hammer poll) on a hexagonal wooden haft. Millimetres, Z up, base on z = 0
# centred on x = y = 0, haft along X with the head at +X.
from build123d import *

meta(
    name="pickaxe",
    license="CC0-1.0",
    title="Pickaxe",
    description="Pickaxe lying flat as a pickup or mining prop, with a curved double-pointed steel head or a prospector pick and hammer poll on a wooden haft. Knobs: style, haft length, head, tip and haft colours.",
    tags=["pickaxe", "pick", "mattock", "mining", "miner", "dig", "tool", "item", "pickup", "fantasy"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["outdoor", "mine", "cave", "construction", "medieval", "fantasy"],
    triangle_budget=160,
)

style = param("style", "double", choices=["double", "prospector"], label="Style")
length = param("length", "long", choices=["short", "long"], label="Haft length")
head = param("head", "#55595f", label="Head")
tips = param("tips", "#c4c9cf", label="Sharpened tips")
haft = param("haft", "#a8743f", label="Haft")

presets({
    "rusty": {"head": "#6a4a36", "tips": "#9a7a62"},
    "diamond": {"head": "#3a8fa0", "tips": "#a8f0ff", "haft": "#6a4a2a"},
})

L = 420 if length == "short" else 900
hs = 0.6 if length == "short" else 1.0  # head scale
T = 36 * hs  # head thickness (Z)
zc = T / 2
hx = L / 2 - 40 * hs


def head_slab(pts, thickness):
    """Head outline (scaled, relative to the eye) extruded up from z = 0."""
    return extrude(Polygon(*[(hx + x * hs, y * hs) for x, y in pts], align=None), thickness, dir=(0, 0, 1))


# Haft: hexagonal rod along X with a corner resting on the floor, ending just past the head.
emit_part("haft", Pos(-L / 2, 0, zc) * Rot(Y=90) * extrude(RegularPolygon(zc, 6), L), color=haft)

# Head: arms sweep back toward the haft from a boxed eye.
pick = style == "double"
if pick:
    arm = [(-95, -280), (-35, -160), (-8, -60), (30, -30), (30, 30), (-8, 60), (-35, 160), (-95, 280), (-55, 150),
           (-30, 40), (-30, -40), (-55, -150)]
else:
    arm = [(-70, -200), (-25, -110), (-6, -50), (30, -30), (30, 34), (-30, 34), (-30, -40), (-42, -110)]
h = head_slab(arm, T) + Pos(hx, 0, zc) * Box(70 * hs, 76 * hs, T)
if not pick:
    # Square hammer poll on the +Y side.
    h += Pos(hx, 70 * hs, zc) * Box(48 * hs, 110 * hs, T)
emit_part("head", h, color=head)
# Sharpened steel points over the arm tips.
if pick:
    emit_part("tip-front", head_slab([(-98, -285), (-51, -201), (-75, -197)], T + 2), color=tips)
    emit_part("tip-back", head_slab([(-75, 197), (-51, 201), (-98, 285)], T + 2), color=tips)
else:
    emit_part("tip-front", head_slab([(-72, -204), (-38, -141), (-53, -138)], T + 2), color=tips)
