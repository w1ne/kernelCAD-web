# SPDX-License-Identifier: MIT
"""Espressif ESP32-S3-DevKitC-1 v1.1 body, catalog id `esp32-s3-devkitc-1-board`.

Provenance: datasheet_verified (geometry). Every position is read from Espressif's own
DXF_ESP32-S3-DevKitC-1_V1.1_20220429.dxf (dl.espressif.com/dl/schematics/esp_idf/):
- BOARD_OUTLINE 25.40 x 62.865 mm (the drawing prints 62.74 from 0.127 mm inside the USB
  edge); 1.6 mm FR-4.
- No mounting holes: the drill layer holds only the 44 header holes and the Micro-USB shell
  legs, so fit.holes is empty and an enclosure captures the board by its edges or headers.
- 2 x 22 header pins 1.27 mm in from each long edge, 2.54 mm pitch, first row 7.96 mm from
  the USB edge; plastic bodies on the underside, pins pointing down (shipped soldered).
- Two Micro-USB B receptacles (J2 'UART', J4 'USB') centred at x = 6.0 / 19.4 mm with the
  mouths 0.6 mm past the USB edge (DXF connector outlines and shell-leg drills).
- ESP32-S3-WROOM-1: 18.0 x 25.5 x 3.1 mm (Espressif module datasheet), x 3.75..21.75 mm,
  overhanging the antenna end by 6.31 mm (DXF TOP layer outline).
- BOOT / RESET tact switches, CP2102N USB-UART bridge, LDO and RGB LED at their DXF outlines.
Usage: python esp32_s3_devkitc_board.py out.step
"""
import sys

from _body import BLACK, METAL, WHITE, Body, box, header, micro_usb, pcb, smd

W, L, T = 25.4, 62.865, 1.6
MASK = "#1d1d1f"           # Espressif DevKitC boards ship with black solder mask
X0, Y0 = W / 2, 31.4325    # DXF origin (USB-end corner) to the body's centred frame


def at(x, y):
    return x - X0, y - Y0


body = Body("esp32-s3-devkitc-1-board")
pins = []
for x in (1.27, 24.13):
    px, py = at(x, 7.96)
    pins += header(body, f"header_{'j1' if x < 5 else 'j3'}", px, py, 22, along="y", below=True)
body.parts.insert(0, ("pcb", pcb(W, L, T, pins=pins), MASK, "fr4"))

for name, x in (("usb_uart", 6.0), ("usb_otg", 19.4)):
    micro_usb(body, name, *at(x, -0.6), "-Y")

# ESP32-S3-WROOM-1: 0.8 mm module PCB, shield can over the RF/flash, antenna end overhangs.
mx0, my0 = at(3.75, 43.65)
mx1, my1 = at(21.75, 69.15)
body.add("module_pcb", box(mx0, my0, T, mx1, my1, T + 0.8), "#1d3f8f", "fr4")
sx0, sy0 = at(4.45, 44.35)
sx1, sy1 = at(21.05, 62.15)
body.add("module_shield", box(sx0, sy0, T + 0.8, sx1, sy1, T + 3.1), METAL, "steel")

for name, x in (("sw_boot", 7.6), ("sw_reset", 18.0)):
    cx, cy = at(x, 14.1)
    smd(body, name, cx, cy, 4.2, 3.2, 1.4, METAL, "steel")
    smd(body, f"{name}_actuator", cx, cy, 1.8, 1.8, 0.5, BLACK, "pbt", top=T + 1.4)
smd(body, "usb_uart_bridge", *at(13.6, 20.2), 4.0, 4.0, 0.85, BLACK, "epoxy")
smd(body, "ldo", *at(12.6, 28.7), 6.5, 3.5, 1.6, BLACK, "epoxy")
smd(body, "rgb_led", *at(19.5, 36.5), 2.0, 2.0, 0.9, WHITE, "epoxy")
for i, (x, y) in enumerate([(7.0, 20.0), (8.2, 23.5), (19.0, 21.0), (19.0, 24.0), (7.2, 31.0), (18.4, 31.0)]):
    smd(body, f"passive_{i}", *at(x, y), 1.6, 0.8, 0.8, "#b9a47c", "ceramic")

body.write(sys.argv[1] if len(sys.argv) > 1 else "esp32-s3-devkitc-1-board.step")
