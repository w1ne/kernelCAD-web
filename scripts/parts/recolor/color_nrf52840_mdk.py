# SPDX-License-Identifier: MIT
"""makerdiary nRF52840-MDK catalog STEP with the real board finishes (geometry untouched).

The vendor STEP colours the PCB and its mask-covered copper layers (GND/power pours, tented vias
and pads: SHAPE_*/CIRCLE_*/RECT_* parts) mid grey, and the USB-C receptacle (Molex 1054500101)
off-white.
The real board is black solder mask with a nickel USB-C shell; the white header spacers and gold
pins are already right, so every other face keeps its source colour. Recoloured in place so the
STEP keeps its shared component instances.
Usage: python color_nrf52840_mdk.py <in.step> <out.step>
"""
import sys

from _recolor import METAL, recolor_in_place

MASK = "#1b1b1b"


def pick(name, face, hue):
    if hue == "#595959" and (name == "BOARD" or name.startswith(("SHAPE_", "CIRCLE_", "RECT_"))):
        return MASK
    if name.startswith("1054500101") and hue == "#f6f6f3":
        return METAL
    return None


if __name__ == "__main__":
    print(recolor_in_place(sys.argv[1], sys.argv[2], pick), "colours changed")
