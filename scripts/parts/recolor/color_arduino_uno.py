# SPDX-License-Identifier: MIT
"""Arduino Uno R3 catalog STEP (FreeCAD-library freaduino-uno.step) with real finishes.

The source colours the PCB white, header pins pure yellow, the extra 3-pin header bases red and
yellow, and the TQFP leads orange. Remapped to Arduino teal solder mask, gold pins, black header
plastic and tinned leads; every other source colour is kept. Geometry is untouched.
Usage: python color_arduino_uno.py <in.step> <out.step>
"""
import sys

from _recolor import BLACK, GOLD, METAL, recolor_faces

MASK = "#0b6e7a"
BY_HUE = {
    "#ffffff": MASK,
    "#ffff00": GOLD, "#fff34b": METAL,  # header pins, DC-jack contact
    "#ff0000": BLACK, "#ffda06": BLACK, "#ffef05": BLACK,  # 3-pin header bases
    "#ffaa00": METAL,  # TQFP leads
}


def pick(part, shape, face, hue):
    return BY_HUE.get(hue, hue)


if __name__ == "__main__":
    recolor_faces(sys.argv[1], sys.argv[2], pick)
