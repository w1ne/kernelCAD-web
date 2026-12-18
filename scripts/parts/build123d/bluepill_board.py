# SPDX-License-Identifier: MIT
"""STM32F103C8T6 "Blue Pill" board body, catalog id `bluepill-board` (LabWired `stm32-dev`).

Provenance: listing_verified.
- Outline 53.0 x 22.86 x 1.6 mm: stm32-base.org Blue Pill page ("Size 23mm x 53mm", 1.6 mm FR-4)
  with the 0.9 in width the 15.24 mm header pitch implies.
- Pin grid: two 1x20 rows 15.24 mm apart at 2.54 mm pitch, the 1x4 SWD row 3.81 mm inboard of
  the last pins (piit79/Kicad-STM32 YAAJ_BluePill_SWD footprint pad coordinates).
- Components: Micro-USB B at the PA12 end, LQFP-48 7 x 7 mm STM32F103 rotated 45 deg,
  HC-49/SMD 8 MHz crystal, 6 x 3.5 mm reset tact switch, BOOT0/BOOT1 1x3 jumpers with caps,
  straight SWD header (stm32-base photos; positions +-1 mm).
- No mounting holes: the board has none, so fit.holes is empty and an enclosure captures
  it by its edges. The 40 side-header holes ship unpopulated (headers come loose in the bag).
Usage: python bluepill_board.py out.step
"""
import sys

from _body import BLACK, METAL, WHITE, Body, box, header, micro_usb, pcb, smd

L, W, T = 53.0, 22.86, 1.6
MASK = "#1b4a9c"
body = Body("bluepill-board")

row = [-24.13 + i * 2.54 for i in range(20)]
side_pins = [(x, y) for x in row for y in (-7.62, 7.62)]
swd = header(body, "swd_header", 20.32, -3.81, 4, along="y", below=False)
boot = header(body, "boot0_jumper", 8.89, 1.27, 3, below=False) + header(body, "boot1_jumper", 8.89, -1.27, 3, below=False)
body.parts.insert(0, ("pcb", pcb(L, W, T, pins=side_pins + swd + boot), MASK, "fr4"))
for y in (1.27, -1.27):  # jumper caps on pins 1-2 (BOOT = 0)
    body.add(f"jumper_cap_{'0' if y > 0 else '1'}", box(8.89 - 1.27 - 0.2, y - 1.2, T + 2.5, 11.43 + 1.27 + 0.2, y + 1.2, T + 2.5 + 6.0), BLACK, "pbt")

micro_usb(body, "usb", -L / 2 - 0.6, 0.0, "-X")
smd(body, "mcu_leads", -1.0, 0.0, 9.0, 9.0, 0.15, METAL, "brass", rot=45)
smd(body, "mcu", -1.0, 0.0, 7.0, 7.0, 1.4, BLACK, "epoxy", top=T + 0.15, rot=45)
smd(body, "crystal_8mhz", -14.0, -3.5, 11.0, 4.65, 3.6, METAL, "steel")
smd(body, "reset_switch", -15.0, 3.9, 6.0, 3.5, 2.0, METAL, "steel")
smd(body, "reset_cap", -15.0, 3.9, 2.0, 1.4, 1.5, BLACK, "pbt", top=T + 2.0)
smd(body, "crystal_32k", 6.5, -5.2, 3.2, 1.5, 0.9, METAL, "steel")
smd(body, "ldo", -19.5, 4.6, 2.9, 1.6, 1.1, BLACK, "epoxy")
smd(body, "led_pwr", -9.0, 5.4, 1.6, 0.8, 0.6, WHITE, "epoxy")
smd(body, "led_pc13", -9.0, -5.4, 1.6, 0.8, 0.6, WHITE, "epoxy")
for i, (x, y) in enumerate([(-20.0, -1.6), (-11.0, 1.6), (-6.5, 5.4), (5.5, 5.2), (14.5, -5.0), (14.5, 5.0)]):
    smd(body, f"passive_{i}", x, y, 1.6, 0.8, 0.8, "#b9a47c", "ceramic")

body.write(sys.argv[1] if len(sys.argv) > 1 else "bluepill-board.step")
