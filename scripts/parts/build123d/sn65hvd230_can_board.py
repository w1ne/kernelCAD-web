# SPDX-License-Identifier: MIT
"""The common blue SN65HVD230 CAN transceiver breakout, catalog id `sn65hvd230-can-board`.

Provenance: listing_verified. Board 28.3 x 11 mm from the dimensioned listing photo (robiz.net
sn65hvd230dip: 28.3 x 11 mm with terminal, 3 g; tinytronics.nl SN65HVD230 CAN board:
27 x 11 mm, 3 g) and the listing photo: no mounting holes; a 2-way 5.0 mm screw terminal
(CANH/CANL, KF301 class: 10.0 x 7.2 x 10.0 mm) at one end with its wire entries facing out
of that end; a vertical 1x2 CANH/CANL header beside it; the SN65HVD230 in SOIC-8
(TI SLOS346: 4.9 x 3.9 mm body, 6.0 mm over leads, 1.75 mm max) in the middle; 120 R
termination and 10 k slope resistors (0805); and a right-angle 1x4 header
(3.3V/GND/RX/TX) whose pins point out of the other end.
Usage: python sn65hvd230_can_board.py out.step
"""
import sys

from _body import BLACK, GOLD, PIN, PITCH, Body, box, pcb, smd

L, W, T = 28.3, 11.0, 1.6
BLUE = "#1b4f9c"
TERM = "#2a6fd6"

body = Body("sn65hvd230-can-board")

# Right-angle 1x4 header at +X: housing on the top copper at the edge, pins bend out +X.
hx = L / 2 - 1.27
ys = [(i - 1.5) * PITCH for i in range(4)]
body.add("header_housing", box(hx - 1.27, -2 * PITCH, T, hx + 1.27, 2 * PITCH, T + 2.5), BLACK, "pbt")
legs = [box(hx - PIN / 2, y - PIN / 2, -1.2, hx + PIN / 2, y + PIN / 2, T + 1.27 + PIN / 2) for y in ys]
arms = [box(hx - PIN / 2, y - PIN / 2, T + 1.27 - PIN / 2, hx + 1.27 + 6.0, y + PIN / 2, T + 1.27 + PIN / 2) for y in ys]
body.add("header_pins", legs[0].fuse(*legs[1:], *arms), GOLD, "brass")

# Screw terminal at -X, wire entries on the -X face.
tx0 = -L / 2
term = box(tx0, -5.0, T, tx0 + 7.2, 5.0, T + 10.0)
for y in (-2.5, 2.5):
    term = term.cut(box(tx0 - 0.1, y - 1.6, T + 2.0, tx0 + 4.0, y + 1.6, T + 5.6))   # wire entry
    term = term.cut(box(tx0 + 1.6, y - 1.6, T + 8.8, tx0 + 5.6, y + 1.6, T + 10.1))  # screw well
body.add("terminal", term, TERM, "pbt")
body.add("terminal_screws", box(tx0 + 1.9, -4.0, T + 8.0, tx0 + 5.3, -1.0, T + 9.0).fuse(
    box(tx0 + 1.9, 1.0, T + 8.0, tx0 + 5.3, 4.0, T + 9.0)), "#c8ccd0", "steel")

# Vertical 1x2 CANH/CANL header beside the terminal.
cx = tx0 + 7.2 + 1.8
body.add("can_header_housing", box(cx - 1.27, -PITCH, T, cx + 1.27, PITCH, T + 2.5), "#e5c22a", "pbt")
cp = [box(cx - PIN / 2, y - PIN / 2, -1.2, cx + PIN / 2, y + PIN / 2, T + 2.5 + 6.0) for y in (-PITCH / 2, PITCH / 2)]
body.add("can_header_pins", cp[0].fuse(cp[1]), GOLD, "brass")

smd(body, "sn65hvd230", 2.5, 0.0, 4.9, 3.9, 1.5, BLACK, "epoxy", rot=90)
smd(body, "sn65hvd230_leads", 2.5, 0.0, 6.0, 3.9, 0.6, "#c8ccd0", "steel", rot=90)
smd(body, "r_term_120", 2.5, 3.9, 2.0, 1.25, 0.5, BLACK, "ceramic")
smd(body, "r_slope_10k", 2.5, -3.9, 2.0, 1.25, 0.5, BLACK, "ceramic")
smd(body, "c_decouple", 7.0, 3.6, 1.6, 0.8, 0.8, "#b9a47c", "ceramic")

pins = [(hx, y) for y in ys] + [(cx, y) for y in (-PITCH / 2, PITCH / 2)]
body.parts.insert(0, ("pcb", pcb(L, W, T, pins=pins), BLUE, "fr4"))
body.write(sys.argv[1] if len(sys.argv) > 1 else "sn65hvd230-can-board.step")
