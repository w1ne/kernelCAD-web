# SPDX-License-Identifier: MIT
"""Generic 0.96" 128x64 SSD1306 I2C OLED module (4-pin GND/VCC/SCL/SDA), catalog id
`ssd1306-oled-096`.

Provenance: listing_verified. The PCB, glass and holes follow EastRising's outline drawing
for the 0.96" module family (ER-OLEDM0.96-1 Series datasheet Rev 1.0, section 1.4.2,
buydisplay.com), which is the board the generic 4-pin I2C modules are cut from:
- PCB 27.8 x 27.3 x 1.2 mm; four plated mounting holes, drill 2.0 mm (M2), pads 3.5 mm,
  on a 23.8 x 23.3 mm rectangle (2.0 mm in from each edge);
- glass 19.26 x 26.7 x 1.45 mm starting 4.27 mm in from the header edge, top 2.8 mm above
  the PCB underside; active area 10.864 x 21.744 mm starting 6.37 mm in;
- the panel FPC wraps round the edge opposite the header.
The 4-pin straight header (2.54 mm pitch, centred on the edge, row 1.3 mm in) and the
4 g mass are from the module listings (tinytronics.nl / robu.in: 27-28 mm square, 4 g).
Usage: python ssd1306_oled_096.py out.step
"""
import sys

from _body import BLACK, Body, box, header, pcb, smd

L, W, T = 27.8, 27.3, 1.2          # X across the header row, Y along it
BLUE = "#1b4f9c"
X0 = -L / 2                         # header edge


body = Body("ssd1306-oled-096")
holes = [(sx * 11.9, sy * 11.65, 2.0) for sx in (-1, 1) for sy in (-1, 1)]
pins = header(body, "header", X0 + 1.3, -1.5 * 2.54, 4, along="y", top=T, below=True)
body.parts.insert(0, ("pcb", pcb(L, W, T, holes=holes, pins=pins), BLUE, "fr4"))

g0 = X0 + 4.27
body.add("glass", box(g0, -26.7 / 2 + 0.3, T + 0.15, g0 + 19.26, 26.7 / 2 + 0.3, T + 1.6), "#101216", "glass")
a0 = X0 + 6.37
# Foam tape holds the panel 0.15 mm off the board.
body.add("tape", box(g0 + 1, -26.7 / 2 + 1.3, T, g0 + 18.26, 26.7 / 2 - 0.7, T + 0.15), BLACK, "pbt")
body.add("active_area", box(a0, -21.744 / 2 + 0.3, T + 1.6, a0 + 10.864, 21.744 / 2 + 0.3, T + 1.62), "#0b1d3a", "glass")
fx = g0 + 19.26
body.add("fpc_fold", box(fx, -6.0, T + 0.15, fx + 0.6, 6.0, T + 0.9), "#c9822b", "pbt")
body.add("fpc_tail", box(fx - 3.0, -6.0, -0.12, fx + 0.6, 6.0, 0.0), "#c9822b", "pbt")

# Underside: 3.3 V regulator (SOT-23-5), level parts and decoupling, as on the module back.
smd(body, "ldo", 2.0, -8.0, 3.0, 1.6, 1.1, BLACK, "epoxy", top=-1.1)
for i, (x, y) in enumerate([(-3.0, 6.0), (-3.0, 3.5), (0.0, 6.0), (0.0, 3.5), (3.0, 6.0), (-6.0, -6.0)]):
    smd(body, f"passive_{i}", x, y, 1.6, 0.8, 0.5, "#b9a47c", "ceramic", top=-0.5)

body.write(sys.argv[1] if len(sys.argv) > 1 else "ssd1306-oled-096.step")
