# SPDX-License-Identifier: MIT
"""Realistically coloured AP214 copy of the ESP32 DevKit catalog STEP (geometry untouched).

The source STEP carries 27 arbitrary debug hues (pink resistors, blue USB shell). Each source hue
marks exactly one physical role, so it is remapped to that role's real finish. Header pins are one
solid with their plastic spacer, so those faces are split by footprint (spacer faces span the
2.54 mm pitch, pin faces do not). Plated board holes get the gold finish.
Usage: python color_esp32_devkit.py <in.step> <out.step>
"""
import sys

from _recolor import BLACK, GOLD, METAL, recolor_faces

MASK, TIN, SILK, TANTALUM, MODULE = "#14233f", "#c9ccce", "#eeeeea", "#c99a1c", "#1c1c1c"
BY_HUE = {
    "#70630c": BLACK, "#e951bc": TIN,  # 0603 resistors
    "#69bded": BLACK, "#d05151": TIN,  # resistor arrays
    "#fbafc4": METAL, "#abd32a": TIN, "#404556": BLACK,  # EN/BOOT tactile switches
    "#3d4fbd": METAL, "#5a9608": BLACK, "#608abc": TIN,  # micro-USB
    "#21ded1": BLACK, "#6960d5": TIN,  # SOT-223 regulator
    "#273f7c": BLACK, "#6324f5": TIN,  # SOT-23 transistors
    "#78d7b9": TANTALUM, "#cc626b": TIN,  # tantalum capacitor
    "#5db056": MODULE, "#077aa5": METAL, "#775006": GOLD, "#e321fd": GOLD,  # ESP-WROOM-32
    "#deb158": SILK, "#e18ba1": TIN, "#3c0c17": BLACK, "#a4cd2a": MASK,
}


def pick(part, shape, face, hue):
    if part["name"].startswith("pin"):  # spacer spans Z -2.54..0 under the PCB; pin faces are 0.64 wide
        box = face.bounding_box()
        spacer = box.min.Z >= -2.55 and box.max.Z <= 0.01 and max(box.size.X, box.size.Y) >= 0.45
        return BLACK if spacer else GOLD
    if part["name"] == "PCB" and str(face.geom_type).endswith("CYLINDER"):
        outline, c = shape.bounding_box(), face.center()
        inset = min(c.X - outline.min.X, outline.max.X - c.X, c.Y - outline.min.Y, outline.max.Y - c.Y)
        return GOLD if inset > face.radius else MASK  # plated holes, not the corner rounds
    return BY_HUE[hue]


if __name__ == "__main__":
    recolor_faces(sys.argv[1], sys.argv[2], pick)
