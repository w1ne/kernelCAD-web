from build123d import *

meta(
    name="pipe-flange",
    license="CC0-1.0",
    title="Pipe flange",
    description="Slip-on pipe flange with a hollow raised neck, four- or eight-hole bolt circle and optional installed bolts. Knobs: size, bolt count, fasteners, cast iron, stainless steel and zinc finishes.",
    tags=["pipe flange","flange","pipe fitting","plumbing"],
    kit="standard-components",
    category="attachment",
    origin="base",
    compat=["mechanical","industrial","workshop","assembly"],
    triangle_budget=1500,
)
size = param("size", "standard", choices=["compact","standard","large"], label="Model size")
boltCount = param("boltCount", "4", choices=["4","8"], label="Bolt circle holes")
fasteners = param("fasteners", "open", choices=["open","installed"], label="Flange bolts")
stainless = param("stainless", "#b8c1c6", label="Neck stainless steel")
castIron = param("castIron", "#68747a", label="Flange cast iron")
zinc = param("zinc", "#b7c0c5", label="Bolt zinc plating")
presets({"dark":{"stainless":"#7d8a91","castIron":"#3b4246","zinc":"#727c81"},"brass":{"stainless":"#b38b52","castIron":"#69645b","zinc":"#a28b68"},"weathered":{"stainless":"#8b8275","castIron":"#4d4b46","zinc":"#756d62"},"clean":{"stainless":"#d2d9dd","castIron":"#9ba6ac","zinc":"#c4cbd0"}})

s = {"compact": 0.75, "standard": 1, "large": 1.25}[size]

from math import cos, sin, pi

def cyl(r, h):
    return Cylinder(r*s, h*s, align=(Align.CENTER, Align.CENTER, Align.MIN))
count = int(boltCount)
positions = [(20.5*cos(2*pi*i/count + pi/count)*s, 20.5*sin(2*pi*i/count + pi/count)*s) for i in range(count)]
flange = cyl(28, 6) - Pos(0, 0, -s)*cyl(12, 8)
for x, y in positions:
    flange -= Pos(x, y, -s)*cyl(3.2, 8)
neck = Pos(0, 0, 5.8*s)*(cyl(14, 18) - Pos(0, 0, -s)*cyl(11, 20))
emit_part('flange-ring', flange, color=castIron)
emit_part('slip-on-neck', neck, color=stainless)
if fasteners == 'installed':
    for i, (x, y) in enumerate(positions):
        head = extrude(RegularPolygon(4.1*s, 6), amount=2.1*s)
        bolt = cyl(2.35, 6) + Pos(0, 0, 5.85*s)*head
        emit_part(f'flange-bolt-{i+1}', Pos(x, y, 0)*bolt, color=zinc)
