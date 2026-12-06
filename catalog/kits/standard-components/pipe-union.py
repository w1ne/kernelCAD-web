from build123d import *

meta(
    name="pipe-union",
    license="CC0-1.0",
    title="Pipe union",
    description="Illustrative CC0 low-poly straight pipe union: two detachable tubular tailpieces with external shoulders, a hollow six-flat coupling nut that captures them, and a separate sealing gasket between faces. The central fluid passage is open. Three scaled scene sizes; threaded engagement, pressure rating and leak-tight fit are not verified manufacturing details.",
    tags=["pipe union","union fitting","pipe connector","plumbing","low poly","scene prop","CC0"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=800,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Illustrative overall scale")
steel = param("steel", "#85929a", label="Steel tailpieces")
brass = param("brass", "#b28a4d", label="Brass coupling nut")
gasketColor = param("gasketColor", "#353d41", label="Sealing gasket")
presets({"dark":{"steel":"#3e484e","brass":"#725938"},"brass":{"steel":"#646f75","brass":"#c0944d"},"weathered":{"steel":"#665b4d","brass":"#8c734d"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

def tube(lo, hi, ro, ri=9):
    return Pos(0, 0, lo*s)*Cylinder(ro*s, (hi-lo)*s, align=(Align.CENTER, Align.CENTER, Align.MIN)) - Pos(0, 0, (lo-1)*s)*Cylinder(ri*s, (hi-lo+2)*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
inlet = tube(0, 15, 15) + tube(11, 15, 18) + tube(14, 22.5, 12.5)
outlet = tube(23.5, 34, 12.5) + tube(33, 37, 18) + tube(36, 49, 15)
nut = Pos(0, 0, 15*s)*extrude(RegularPolygon(22*s, 6, rotation=30), amount=18*s)
nut -= Pos(0, 0, 14*s)*Cylinder(13.4*s, 20*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
emit_part('inlet-tailpiece', inlet, color=steel)
emit_part('coupling-hex-nut', nut, color=brass)
emit_part('face-gasket', tube(22.5, 23.5, 12.7, 9.05), color=gasketColor)
emit_part('outlet-tailpiece', outlet, color=steel)
