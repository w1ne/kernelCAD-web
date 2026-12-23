# SPDX-License-Identifier: MIT
"""Shared helpers for the build123d catalog bodies in this directory.

Each script here models one buyable board or module that has no redistributable vendor STEP,
from the dimensions cited at the top of that script. A body is a list of named, coloured
solids: the PCB (the solid with the largest footprint, mounting holes drilled through it)
plus one solid per component, so `board_mount(import_step(url))` finds the plate, its
holes and the parts that reach an edge (ports).

Mass is the OCCT volume of every solid times the density of its material, summed and
printed by `write()`; the script states it in scripts/electronics-parts.json
(`attributes.massG`). Output is a coloured AP214 STEP, uploaded as an asset of a
`parts-bodies-vN` GitHub release and pinned there by `url` + `sha256`, exactly like the
recoloured vendor boards in ../recolor (the STEP header carries a timestamp, so the
catalog pipeline never re-runs these).

Frame: PCB underside at Z=0, component side +Z, outline centred on the origin.
Needs build123d; see ../recolor/_recolor.py for KERNELCAD_BUILD123D_DIR.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "recolor"))
from _recolor import BLACK, GOLD, METAL, WHITE, add_part, bake, bd, new_doc, rgb, write_step  # noqa: E402,F401
from OCP.XCAFDoc import XCAFDoc_ColorSurf  # noqa: E402

# g/cm^3 == mg/mm^3
DENSITY = {
    "fr4": 1.85,        # glass-epoxy laminate
    "pbt": 1.31,        # pin-header / terminal-block housing (PBT / PA66 class)
    "brass": 8.5,       # header pins, terminal screws and clamps
    "steel": 7.85,      # USB shells, button frames, module shields (nickel-plated steel)
    "epoxy": 1.9,       # moulded IC / crystal / LED packages
    "ceramic": 3.9,     # MLCC / resistor bodies (alumina)
    "glass": 2.5,       # OLED panel glass
    "relay": 2.2,       # sealed SRD power relay, coil and contacts included (10 g, Songle SRD datasheet)
    "terminal": 2.6,    # screw terminal with its brass clamps in the housing volume
}

PIN = 0.64        # square header pin
PITCH = 2.54


class Body:
    def __init__(self, name):
        self.name, self.parts = name, []

    def add(self, name, shape, color, material):
        self.parts.append((name, shape, color, material))
        return shape

    def mass_g(self):
        return sum(s.volume * DENSITY[m] for _, s, _, m in self.parts) / 1000.0

    def write(self, dst):
        doc, shapes, colors = new_doc()
        for name, shape, color, _ in self.parts:
            # One baked solid per label: a located shape is written as an instance of an
            # uncoloured prototype, and a multi-solid compound as uncoloured components.
            solids = shape.solids()
            for i, solid in enumerate(solids):
                suffix = f"_{i + 1}" if len(solids) > 1 else ""
                label = add_part(shapes, bake({"shape": solid}), f"{self.name}:{name}{suffix}")
                colors.SetColor(label, rgb(color), XCAFDoc_ColorSurf)
        write_step(doc, dst)
        box = bd.Compound([s for _, s, _, _ in self.parts]).bounding_box()
        print(f"{dst}: {len(self.parts)} solids, mass {self.mass_g():.2f} g, "
              f"bbox {box.size.X:.2f} x {box.size.Y:.2f} x {box.size.Z:.2f} mm")


def box(x0, y0, z0, x1, y1, z1):
    """Axis-aligned solid between two corners."""
    return bd.Pos((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2) * bd.Box(x1 - x0, y1 - y0, z1 - z0)


def pcb(length, width, thick, holes=(), pins=(), corner=0.0):
    """Board plate along X; `holes` are (x, y, diameter) mounting holes, `pins` (x, y) 1.0 mm
    plated through-holes for header pins (below board_mount's 1.5 mm hole floor)."""
    plate = bd.Box(length, width, thick, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN))
    if corner:
        plate = plate.fillet(corner, plate.edges().filter_by(bd.Axis.Z))
    cuts = [bd.Pos(x, y, 0) * bd.Cylinder(d / 2, thick, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN))
            for x, y, d in list(holes) + [(x, y, 1.0) for x, y in pins]]
    return plate.cut(*cuts) if cuts else plate


def header(body, name, x, y, n, along="x", top=1.6, below=True, mate=6.0, color=BLACK):
    """Straight 2.54 mm male header soldered at the PCB (top surface `top`).

    below=True: plastic under the board, long pins pointing down (a board that plugs into a
    socket or breadboard); False: plastic on top, pins up. The soldered tail pokes 1.2 mm
    through the far side of the board. Returns the pin (x, y) list for drilling.
    """
    pts = [(x + i * PITCH, y) if along == "x" else (x, y + i * PITCH) for i in range(n)]
    span = (n * PITCH, PITCH) if along == "x" else (PITCH, n * PITCH)
    cx = sum(p[0] for p in pts) / n
    cy = sum(p[1] for p in pts) / n
    if below:
        z0, z1 = -2.5, 0.0
        pin = (z0 - mate, top + 1.2)
    else:
        z0, z1 = top, top + 2.5
        pin = (-1.2, z1 + mate)
    body.add(f"{name}_housing", box(cx - span[0] / 2, cy - span[1] / 2, z0, cx + span[0] / 2, cy + span[1] / 2, z1),
             color, "pbt")
    pins = [box(px - PIN / 2, py - PIN / 2, pin[0], px + PIN / 2, py + PIN / 2, pin[1]) for px, py in pts]
    body.add(f"{name}_pins", pins[0].fuse(*pins[1:]) if len(pins) > 1 else pins[0], GOLD, "brass")
    return pts


def smd(body, name, cx, cy, sx, sy, h, color, material, top=1.6, rot=0.0):
    """A component body of footprint sx x sy and height h sitting on the top copper."""
    part = bd.Pos(cx, cy, top) * bd.Rot(0, 0, rot) * bd.Box(sx, sy, h, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN))
    return body.add(name, part, color, material)


FACING = {"-Y": 0, "+X": 90, "+Y": 180, "-X": -90}


def place(shape, x, y, facing):
    """Move a part built with its mating face on y=0 looking toward -Y so that face looks
    toward `facing` and sits at (x, y)."""
    return bd.Pos(x, y, 0) * bd.Rot(0, 0, FACING[facing]) * shape


def micro_usb(body, name, x, y, facing, top=1.6):
    """Micro-USB B receptacle: 7.5 x 5.0 x 2.5 mm nickel shell, 6.9 x 1.85 mm mouth, mating
    face at (x, y) looking toward `facing` (USB-IF Micro-USB 1.01 receptacle envelope)."""
    shell = box(-3.75, 0, top, 3.75, 5.0, top + 2.5).cut(box(-3.45, -0.1, top + 0.33, 3.45, 4.2, top + 2.18))
    tongue = box(-2.4, 0.6, top + 1.0, 2.4, 4.2, top + 1.6)
    body.add(name, place(shell, x, y, facing), METAL, "steel")
    body.add(f"{name}_tongue", place(tongue, x, y, facing), BLACK, "pbt")


def usb_c(body, name, x, y, facing, top=1.6):
    """USB Type-C 16P receptacle: 8.94 x 7.35 x 3.26 mm stadium shell, 8.34 x 2.56 mm mouth,
    mating face at (x, y) looking toward `facing` (USB Type-C R2.0 receptacle envelope)."""
    def stadium(w, h, d, y0):
        return bd.Pos(0, y0 + d / 2, top + 3.26 / 2) * bd.Rot(90, 0, 0) * bd.extrude(bd.SlotOverall(w, h), d / 2, both=True)
    shell = stadium(8.94, 3.26, 7.35, 0).cut(stadium(8.34, 2.56, 6.2, -0.1))
    tongue = box(-3.35, 0.9, top + 1.33, 3.35, 6.0, top + 1.93)
    body.add(name, place(shell, x, y, facing), METAL, "steel")
    body.add(f"{name}_tongue", place(tongue, x, y, facing), BLACK, "pbt")
