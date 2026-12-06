# Original kernelCAD low-poly sawhorse: a timber top beam on four splayed
# A-frame legs held by steel brackets, with end gussets and an optional
# lower tool shelf. Millimetres, Z up, base on z = 0 centred on x = y = 0,
# beam along X.
import math

from build123d import *

meta(
    name="sawhorse",
    license="CC0-1.0",
    title="Sawhorse",
    description="Carpenter sawhorse trestle with a timber top beam, four splayed legs, steel corner brackets, end gussets and an optional tool shelf. Knobs: length, shelf, top, legs and bracket colours.",
    tags=["sawhorse", "trestle", "saw horse", "carpentry", "woodworking", "workshop", "construction site", "barrier"],
    kit="tools-equipment",
    category="prop",
    origin="base",
    compat=["indoor", "outdoor", "workshop", "garage", "construction"],
    triangle_budget=340,
)

length = param("length", "900", choices=["600", "900", "1200"], label="Length (mm)")
shelf = param("shelf", "none", choices=["none", "shelf"], label="Tool shelf")
top = param("top", "#d2a86a", label="Top beam and shelf")
legs = param("legs", "#c4955a", label="Legs")
metal = param("metal", "#5d6268", label="Brackets")

presets({
    "painted": {"top": "#e3b41f", "legs": "#e3b41f", "metal": "#2a2a2c"},
    "barrier": {"top": "#e8e8e8", "legs": "#c8322a", "metal": "#3a3c40"},
    "weathered": {"top": "#9a8a70", "legs": "#8a7a60", "metal": "#6a4a36"},
})

L = int(length)
H = 750  # working height
xt = L / 2 - 110  # leg top x
splay_x = 70  # outward lean along X at the foot
splay_y = 225  # A-frame spread at the foot
yt = 35  # leg top y


def leg(sx, sy):
    """One splayed leg from its foot to the top, clipped flat on the floor."""
    foot = Vector(sx * (xt + splay_x), sy * (yt + splay_y), 0)
    head = Vector(sx * xt, sy * yt, H - 75)
    v = head - foot
    ax = math.degrees(math.asin(-v.Y / v.length))
    ay = math.degrees(math.atan2(v.X, v.Z))
    post = Pos((foot + head) / 2) * Rot(Y=ay) * Rot(X=ax) * Box(70, 38, v.length + 60)
    return split(post, bisect_by=Plane.XY, keep=Keep.TOP)


zg = 300  # gusset and shelf height
f = zg / (H - 75)  # fraction of the way up a leg from its foot
xg = xt + splay_x * (1 - f)
yg = yt + splay_y * (1 - f)


def end_frame(sx):
    """Both legs at one end and the gusset board joining them."""
    return leg(sx, -1) + leg(sx, 1) + Pos(sx * (xg + 35), 0, zg) * Box(20, 2 * yg + 80, 90)


emit_part("top", Pos(0, 0, H - 45) * Box(L, 45, 90), color=top)
if shelf == "shelf":
    frame = end_frame(-1) + end_frame(1)
    frame += Pos(0, -yg, zg) * Box(2 * xg, 30, 40) + Pos(0, yg, zg) * Box(2 * xg, 30, 40)
    emit_part("legs", frame, color=legs)
    emit_part("shelf", Pos(0, 0, zg + 29) * Box(2 * xg - 60, 2 * yg + 10, 18), color=top)
else:
    emit_part("legs-left", end_frame(-1), color=legs)
    emit_part("legs-right", end_frame(1), color=legs)
for sx in (-1, 1):
    emit_part("bracket-left" if sx < 0 else "bracket-right", Pos(sx * xt, 0, H - 75) * Box(120, 130, 70), color=metal)
