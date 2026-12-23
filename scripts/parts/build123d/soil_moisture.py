# SPDX-License-Identifier: MIT
"""DFRobot SEN0193 "Gravity: Analog Capacitive Soil Moisture Sensor", catalog id `soil-moisture`.

Provenance: listing_verified.
- Board 98 x 23 mm, 15 g, PH2.0-3P connector: dfrobot.com/product-1385.html.
- Outline (waist, 45 degree point) and part positions are read from the square-on photograph
  with rulers on that page, SEN0193_Dim_02.jpg (98 mm = 864 px, centre line at row 494).
- Connector: JST S3B-PH-SM4-TB, surface mounted with its mouth at the board end: 9.9 x 7.6 mm
  (KiCad Connector_JST footprint, F.Fab), 5.5 mm high (JST ePH drawing). It is centred 3.7 mm
  off the board's centre line.
- Assumed: 1.6 mm board thickness; DFRobot does not state it.
- No mounting holes, no trimmer and no LED on the real board.
Usage: python soil_moisture.py out.step
"""
import sys

from _body import BLACK, METAL, WHITE, Body, bd, box, smd

L, W, T = 98.0, 23.0, 1.6


def at(px):
    """Photograph column to X in the centred frame."""
    return (px - 364) * L / 864 - L / 2


def up(px):
    """Photograph row to Y in the centred frame."""
    return (494 - px) * L / 864


body = Body("soil-moisture")

half = [(-L / 2, W / 2 - 0.9), (-L / 2 + 0.9, W / 2), (at(513), W / 2), (at(525), W / 2 - 1.8),
        (at(566), W / 2 - 1.8), (at(578), W / 2), (L / 2 - W / 2, W / 2), (L / 2, 0)]
outline = half + [(x, -y) for x, y in reversed(half[:-1])]
body.add("pcb", bd.extrude(bd.make_face(bd.Polyline(*outline, close=True)), T), "#1d1d21", "fr4")

# JST PH side-entry header: x0 is the mouth, 0.2 mm in from the board end.
x0, yc = -L / 2 + 0.2, up(461.5)
shell = box(x0, yc - 4.95, T, x0 + 6.0, yc + 4.95, T + 5.5)
shell = shell.cut(box(x0 - 1, yc - 3.95, T + 0.8, x0 + 5.0, yc + 3.95, T + 4.7),
                  *[box(x0 + 2.5, yc + s * 3.0 - 0.35, T + 4, x0 + 5.0, yc + s * 3.0 + 0.35, T + 6) for s in (-1, 1)])
shell = shell.fuse(*[box(x0 + 6.0, yc + s * 4.55 - 0.4, T, x0 + 7.6, yc + s * 4.55 + 0.4, T + 5.5) for s in (-1, 1)])
pins = []
for y in (yc - 2, yc, yc + 2):
    pins.append(box(x0 + 1.5, y - 0.25, T + 2.5, x0 + 6.5, y + 0.25, T + 3.0).fuse(
        box(x0 + 6.0, y - 0.25, T, x0 + 6.5, y + 0.25, T + 3.0), box(x0 + 6.0, y - 0.25, T, x0 + 9.2, y + 0.25, T + 0.5)))
body.add("connector", shell.cut(*pins), WHITE, "pbt")
body.add("connector_pins", bd.Compound(pins), METAL, "brass")
for s in (-1, 1):
    smd(body, f"connector_tab{s}", x0 + 1.7, yc + s * 5.3, 2.6, 0.7, 0.3, METAL, "brass")

# TLC555 timer, SOIC-8.
cx, cy = at(493), up(497.5)
body.add("timer", box(cx - 2.45, cy - 1.95, T + 0.1, cx + 2.45, cy + 1.95, T + 1.6), BLACK, "epoxy")
for i in range(4):
    x = cx + (i - 1.5) * 1.27
    for s in (-1, 1):
        lead = [box(x - 0.2, cy + s * a, T, x + 0.2, cy + s * b, T + h) if s > 0 else
                box(x - 0.2, cy - b, T, x + 0.2, cy - a, T + h) for a, b, h in ((1.95, 2.2, 0.9), (1.95, 3.1, 0.2))]
        body.add(f"timer_lead_{i}{s}", lead[0].fuse(lead[1]), METAL, "steel")

# Regulator (SOT-23) and diode (SOD-323).
rx, ry = at(388), up(538.5)
smd(body, "regulator", rx, ry, 2.9, 1.3, 1.0, BLACK, "epoxy")
for x, s in ((0, 1), (-0.95, -1), (0.95, -1)):
    smd(body, f"regulator_lead_{x}", rx + x, ry + s * 0.9, 0.4, 0.5, 0.15, METAL, "steel")
smd(body, "diode", at(551), up(486), 1.7, 1.25, 1.0, BLACK, "epoxy")
for s in (-1, 1):
    smd(body, f"diode_end{s}", at(551) + s * 1.05, up(486), 0.4, 0.4, 0.15, METAL, "steel")

# 0603 resistors and capacitors: (column, row, turned 90 degrees).
for i, (px, py, turned) in enumerate((
        (428, 519, 0), (428, 532, 0), (428, 550, 0), (428, 564, 0), (451, 524, 1), (482, 549, 0), (510, 549, 0),
        (482, 566, 0), (549, 549, 0), (549, 443, 0), (549, 457, 0), (549, 505, 0))):
    dx, dy = (0, 1) if turned else (1, 0)
    smd(body, f"p{i + 1}", at(px), up(py), 1.0 if dx else 0.8, 1.0 if dy else 0.8, 0.5, "#8a6a48", "ceramic")
    for s in (-1, 1):
        smd(body, f"p{i + 1}_end{s}", at(px) + s * 0.65 * dx, up(py) + s * 0.65 * dy,
            0.3 if dx else 0.8, 0.3 if dy else 0.8, 0.5, METAL, "steel")

# Same frame as the body this one replaced (probe along +Y, centre at 11.5, 27), so saved placements still hold.
body.parts = [(n, bd.Pos(11.5, 27, 0) * bd.Rot(0, 0, 90) * s, c, m) for n, s, c, m in body.parts]
fused = body.parts[0][1].fuse(*[s for _, p, _, _ in body.parts[1:] for s in p.solids()])
assert len(fused.solids()) == 1, f"{len(fused.solids())} separate pieces"
body.write(sys.argv[1] if len(sys.argv) > 1 else "soil-moisture.step")
