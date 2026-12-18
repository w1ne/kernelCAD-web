# SPDX-License-Identifier: MIT
"""ESP32-C3 SuperMini catalog STEP with the real board finishes (geometry untouched).

The community STEP (mrtnvgr/KiCad_ESP32-C3-SuperMini) colours the PCB mid grey and the USB-C
shell cream. The retail board is black solder mask with a nickel USB-C shell; every other
source colour is kept. The USB-C shell is the cream geometry at the +Y board end.
Usage: python color_esp32_c3_supermini.py <in.step> <out.step>
"""
import sys

from _recolor import METAL, recolor_faces

MASK = "#1b1b1b"


def pick(part, shape, face, hue):
    if hue == "#696969":
        return MASK
    if hue == "#f7eeca" and face.bounding_box().min.Y >= 5.0:
        return METAL
    return hue


if __name__ == "__main__":
    recolor_faces(sys.argv[1], sys.argv[2], pick)
