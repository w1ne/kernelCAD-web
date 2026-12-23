# SPDX-License-Identifier: MIT
"""ProtoSupplies RLY-1 "Relay Module 5V x 1 Relay", catalog id `relay-1ch-module`.

Provenance: listing_verified.
- Board 43 x 18 mm, 20 mm overall height: protosupplies.com/product/relay-module-5v-x-1/.
  Part positions are read from that listing's square-on top photograph (43 mm = 630 px).
- NO mounting holes: the photograph shows none, so fit.holes is empty and an enclosure holds
  the board by its edges. (The 50 x 26 mm opto-isolated board with four 3.1 mm holes is a
  different product.)
- Relay: 19.0 x 15.4 x 15.6 mm sealed SPDT (SRD outline), pins on the KiCad
  Relay_SPDT_SANYOU_SRD_Series_Form_C pads, 3.4 mm long below the body.
- KF301-3P screw terminal, 5.08 mm pitch, wire entries facing the board end.
- 1x3 male header IN / GND / VCC, pins up; two 3 mm LEDs; three 0805 resistors, a SOT-23
  driver transistor and a glass flyback diode.
- Mass 15 g is the net weight of the same 43 mm KF301 module at eckstein-shop.de (QT03004).
Usage: python relay_1ch_module.py out.step
"""
import math
import sys

from _body import BLACK, METAL, PITCH, Body, bd, box, header, pcb, smd

L, W, T = 43.0, 18.0, 1.6
BLUE, HOUSING = "#1b57a8", "#1f5fc4"
MINZ = (bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN)


def at(x):
    """Distance from the terminal end of the board to the centred frame."""
    return x - L / 2


def cyl(x, y, z, r, h):
    return bd.Pos(x, y, z) * bd.Cylinder(r, h, align=MINZ)


body = Body("relay-1ch-module")
drills = []

# Relay. NO / NC sit beside the terminal, COM and the coil pins at the far end.
rx0 = at(9.6)
can = box(rx0, -7.7, T, rx0 + 19.0, 7.7, T + 15.6)
can = can.fillet(0.6, can.edges().filter_by(bd.Axis.Z) + can.faces().sort_by(bd.Axis.Z)[-1].edges())
com = rx0 + 19.0 - 1.3
pins = [(com, 0, 1.0), (com - 1.95, 6.0, 0.6), (com - 1.95, -6.0, 0.6), (com - 14.15, 6.0, 1.0), (com - 14.15, -6.0, 1.0)]
for x, y, w in pins:
    can = can.fuse(box(x - w / 2, y - 0.25, T - 3.4, x + w / 2, y + 0.25, T))
    drills.append((x, y, 1.3))
body.add("relay", can, HOUSING, "relay")

# KF301-3P terminal block: stepped housing, wire entries on the -X face, slotted clamp screws.
tx0 = at(1.6)
block = bd.Pos(0, 7.62, 0) * bd.extrude(bd.Plane.XZ * bd.make_face(bd.Polyline(
    (tx0, T), (tx0 + 7.6, T), (tx0 + 7.6, T + 6.8), (tx0 + 6.4, T + 10.0), (tx0 + 1.6, T + 10.0), (tx0, T + 6.8), close=True)), 15.24)
screws = []
for y in (-5.08, 0.0, 5.08):
    block = block.cut(box(tx0 - 0.1, y - 1.6, T + 1.4, tx0 + 5.0, y + 1.6, T + 5.2), cyl(tx0 + 4.0, y, T + 7.6, 2.0, 3))
    head = cyl(tx0 + 4.0, y, T + 7.6, 1.9, 1.8).cut(bd.Pos(tx0 + 4.0, y, T + 9.1) * bd.Rot(0, 0, 40) * bd.Box(5, 0.6, 1.2))
    screws.append(head)
    block = block.fuse(box(tx0 + 3.6, y - 0.45, -2.0, tx0 + 4.4, y + 0.45, T))
    drills.append((tx0 + 4.0, y, 1.3))
body.add("terminal", block, HOUSING, "terminal")
body.add("terminal_screws", bd.Compound(screws), METAL, "steel")

pin_xy = header(body, "header", at(38.2), -PITCH, 3, along="y", below=False)

for name, y, color in (("led_power", 6.4, "#d8282c"), ("led_state", -6.4, "#2fae4a")):
    x = at(39.9)
    lens = cyl(x, y, T, 1.9, 1.0).fuse(cyl(x, y, T + 1.0, 1.5, 2.8), bd.Pos(x, y, T + 3.8) * bd.Sphere(1.5))
    legs = [cyl(x, y + s * 1.27, -1.2, 0.25, T + 1.2) for s in (-1, 1)]
    body.add(name, lens.fuse(*legs), color, "epoxy")
    drills += [(x, y + s * 1.27, 0.8) for s in (-1, 1)]

for i, y in enumerate((6.7, 3.6, 0.5)):
    r = smd(body, f"r{i + 1}", at(33.0), y, 1.2, 1.25, 0.5, BLACK, "ceramic")
    for s in (-1, 1):
        smd(body, f"r{i + 1}_end{s}", at(33.0) + s * 0.8, y, 0.4, 1.25, 0.5, METAL, "steel")
smd(body, "driver_sot23", at(33.4), -2.9, 2.9, 1.3, 1.0, BLACK, "epoxy")
for x, y in ((-0.95, -4.4), (0.95, -4.4), (0, -1.4)):
    smd(body, f"driver_lead_{x}", at(33.4) + x, y, 0.4, 0.4, 0.15, METAL, "steel")
diode = bd.Pos(at(32.4), -6.4, T + 0.85) * bd.Rot(0, 90, 0) * bd.Cylinder(0.85, 3.5)
for s in (-1, 1):   # leads bent down through the board; the round body touches it along a line only
    x = at(32.4) + s * 2.6
    lead = box(min(x, x - s * 1.2) - 0.25, -6.65, T + 0.6, max(x, x - s * 1.2) + 0.25, -6.15, T + 1.1)
    diode = diode.fuse(lead, cyl(x, -6.4, -1.2, 0.25, T + 1.9))
    drills.append((x, -6.4, 0.5))   # soldered: the hole wall holds the lead
body.add("flyback_diode", diode, "#b4552d", "glass")

plate = pcb(L, W, T, pins=pin_xy)
plate = plate.cut(*[cyl(x, y, 0, d / 2, T) for x, y, d in drills])
body.parts.insert(0, ("pcb", plate, BLUE, "fr4"))
assert math.isclose(max(p[1].bounding_box().max.Z for p in body.parts), T + 15.6, abs_tol=0.01)
body.write(sys.argv[1] if len(sys.argv) > 1 else "relay-1ch-module.step")
