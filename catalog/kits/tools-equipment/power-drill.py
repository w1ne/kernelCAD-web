# Original kernelCAD low-poly cordless drill standing upright on its battery
# pack: a slanted rubber pistol grip, motor housing, trigger, faceted chuck
# and a drill or driver bit. Millimetres, Z up, base on z = 0 centred on
# x = y = 0, chuck pointing +X.
from build123d import *

meta(
    name="power-drill",
    license="CC0-1.0",
    title="Cordless power drill",
    description="Cordless drill-driver standing on its battery with pistol grip, trigger, keyless chuck and a drill or screwdriver bit. Knobs: battery size, bit, body, trim, chuck and bit colours.",
    tags=["drill", "power drill", "cordless drill", "drill driver", "power tool", "tool", "diy", "construction", "item"],
    kit="tools-equipment",
    category="item",
    origin="base",
    compat=["indoor", "workshop", "garage", "construction"],
    triangle_budget=220,
)

battery = param("battery", "standard", choices=["compact", "standard", "extended"], label="Battery")
bit = param("bit", "drill", choices=["drill", "driver", "none"], label="Bit")
body = param("body", "#e8b21c", label="Body")
trim = param("trim", "#2a2a2d", label="Grip and battery")
chuck = param("chuck", "#3d4045", label="Chuck")
steel = param("steel", "#c3c8ce", label="Bit")

presets({
    "green": {"body": "#2f8a4a"},
    "red": {"body": "#c8322a", "trim": "#1f1f21"},
    "teal": {"body": "#1f8a9a", "trim": "#3a3c40"},
})

BH = {"compact": 42, "standard": 60, "extended": 80}[battery]  # battery height
W = 60  # housing width (Y)
X0 = -60  # shift so the whole drill is centred on x = 0
zc = BH + 163  # chuck axis height


def side(pts, width):
    """Side profile (x, z above the battery) extruded across Y, centred on y = 0."""
    profile = Plane.XZ * Polygon(*[(x + X0, z + BH) for x, z in pts], align=None)
    return extrude(profile, amount=width / 2, both=True)


def along_x(x, sections):
    """Ruled loft of octagons (radius, offset) along +X from x, on the chuck axis."""
    rings = [Plane.XY.offset(dz) * RegularPolygon(r, 8, rotation=22.5) for r, dz in sections]
    return Pos(x, 0, zc) * Rot(Y=90) * loft(rings, ruled=True)


# Battery pack with a housing collar above it.
emit_part("battery", Pos(-80 + X0, -42, 0) * Box(110, 84, BH, align=Align.MIN), color=trim)
# Grip leaning back toward the top, narrower than the housing.
emit_part("grip", side([(-62, -4), (6, -4), (-12, 128), (-76, 128)], 44), color=trim)
# Motor housing: foot collar on the battery and the main barrel over the grip.
emit_part("collar", side([(-104, -6), (32, -6), (26, 12), (-98, 12)], W - 4), color=body)
emit_part("housing", side([(-108, 145), (-82, 120), (72, 124), (96, 136), (96, 190), (72, 202), (-86, 202), (-108, 186)], W),
          color=body)
emit_part("trigger", side([(-14, 86), (8, 92), (8, 120), (-20, 120)], 16), color=body)
# Keyless chuck: octagonal frustum along +X.
emit_part("chuck", along_x(90 + X0, [(27, 0), (26, 34), (17, 60)]), color=chuck)
if bit != "none":
    length = 90 if bit == "drill" else 40
    r = 4.5 if bit == "drill" else 3.5
    b = along_x(145 + X0, [(r, 0), (r, length)])
    if bit == "drill":
        b += along_x(143 + X0 + length, [(r * 0.9, 0), (1.5, 12)])
    else:
        b += Pos(149 + X0 + length, 0, zc) * Box(10, 7, 2)
    emit_part("bit", b, color=steel)
