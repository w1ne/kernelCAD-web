# SPDX-License-Identifier: MIT
"""Coloured AP214 copy of the official Raspberry Pi Pico STEP (RP-008311, geometry only).

Colours are the KiCad 10 RaspberryPi_Pico.step palette, assigned per vendor part name; the board
solid's plated pads and hole/castellation walls get the gold finish.
Usage: python color_pico.py <in.step> <out.step>
"""
import sys

from _recolor import BLACK, GOLD, METAL, SOLDERMASK, WHITE, add_part, bake, bd, new_doc, rgb, step_import, write_step
from OCP.XCAFDoc import XCAFDoc_ColorSurf

LED, MLCC, FERRITE, CRYSTAL = "#a3ad74", "#e6cbab", "#272626", "#c3c7cb"
BY_PART = {
    "PICO_REF_SWITCH": WHITE, "PICO_REF_MICROCONTROLLER": BLACK, "PICO_REF_LED": LED,
    "PICO_REF_ONSEMI": BLACK, "PICO_BOURNS": FERRITE, "PICO_MURATA": MLCC, "PICO_RICHTEK": BLACK,
    "PICO_DIODES": BLACK, "PICO_AEL": CRYSTAL, "PICO_WINBOND": BLACK,
}


def main(src, dst):
    doc, shapes, colors = new_doc()
    for part in step_import.read_step_parts(bd, src):
        name = part["source_name"].removesuffix(".STEP")
        shape = bake(part)
        label = add_part(shapes, shape, part["source_name"])
        if name == "PICO_REF_BOARD":
            colors.SetColor(label, rgb(SOLDERMASK), XCAFDoc_ColorSurf)
            for face in shape.faces():
                plated = str(face.geom_type).endswith("CYLINDER") or (
                    abs(abs(face.center().Y) - 0.5) < 1e-3 and face.area < 50)  # pads, not the mask face
                if plated:
                    assert colors.SetColor(face.wrapped, rgb(GOLD), XCAFDoc_ColorSurf)
        elif name == "PICO_REF_USB":
            colors.SetColor(label, rgb(METAL), XCAFDoc_ColorSurf)
            for i, solid in enumerate(shape.solids()):
                if i in (1, 2):  # contact tongue
                    assert colors.SetColor(solid.wrapped, rgb(BLACK), XCAFDoc_ColorSurf)
        else:
            colors.SetColor(label, rgb(BY_PART[name]), XCAFDoc_ColorSurf)
    write_step(doc, dst)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
