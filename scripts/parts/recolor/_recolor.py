# SPDX-License-Identifier: MIT
"""Shared helper for the offline dev-board recolour scripts in this directory.

Vendor/community board STEPs often carry no colours, debug hues or a wrong PCB colour. Each
script here writes a coloured AP214 copy with the geometry untouched: every part is read with its
per-face source colour and each face gets the finish returned by the board's rule (recolor_faces
bakes placements; recolor_in_place keeps a big assembly's shared instances). The output is uploaded
as an asset of a new `parts-boards-coloured-vN` GitHub release and pinned in
scripts/electronics-parts.json (`url` + `sha256`, `source_url` = the vendor original). The catalog pipeline never re-runs OCCT here:
the STEP header carries a timestamp, so a re-run cannot reproduce the pinned bytes.

Needs build123d 0.13 (OCP 8) and kernelCAD's build123d step_import module; point
KERNELCAD_BUILD123D_DIR at kernelCAD-server's product-web/src/modeling/build123d.
"""
import os
import sys

sys.path.insert(0, os.environ.get(
    "KERNELCAD_BUILD123D_DIR",
    os.path.expanduser("~/projects/kernelCAD-server/product-web/src/modeling/build123d")))
import build123d as bd  # noqa: E402
import step_import  # noqa: E402
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform  # noqa: E402
from OCP.IFSelect import IFSelect_RetDone  # noqa: E402
from OCP.collections import Sequence_TDF_Label  # noqa: E402
from OCP.TDF import TDF_Label  # noqa: E402
from OCP.TopAbs import TopAbs_FACE, TopAbs_SOLID  # noqa: E402
from OCP.TopExp import TopExp_Explorer  # noqa: E402
from OCP.Interface import Interface_Static  # noqa: E402
from OCP.Quantity import Quantity_Color, Quantity_ColorRGBA, Quantity_TOC_sRGB  # noqa: E402
from OCP.STEPCAFControl import STEPCAFControl_Reader, STEPCAFControl_Writer  # noqa: E402
from OCP.STEPControl import STEPControl_AsIs  # noqa: E402
from OCP.TCollection import TCollection_ExtendedString  # noqa: E402
from OCP.TDataStd import TDataStd_Name  # noqa: E402
from OCP.TDocStd import TDocStd_Document  # noqa: E402
from OCP.TopLoc import TopLoc_Location  # noqa: E402
from OCP.XCAFDoc import XCAFDoc_ColorSurf, XCAFDoc_DocumentTool  # noqa: E402

# Shared finishes (KiCad 10 3D-model palette).
SOLDERMASK, GOLD = "#027f3c", "#b49e01"
BLACK, METAL, WHITE = "#232323", "#b8bcc0", "#e5e4d0"


def rgb(hex_):
    r, g, b = (int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return Quantity_Color(r, g, b, Quantity_TOC_sRGB)


def bake(part):
    """The part's shape with its placement baked in, so faces are plain sub-shapes."""
    placed = part["shape"].wrapped
    moved = BRepBuilderAPI_Transform(placed.Located(TopLoc_Location()), placed.Location().Transformation(), True)
    return bd.Shape.cast(moved.Shape())


def new_doc():
    doc = TDocStd_Document(TCollection_ExtendedString("MDTV-XCAF"))
    return doc, XCAFDoc_DocumentTool.ShapeTool_s(doc.Main()), XCAFDoc_DocumentTool.ColorTool_s(doc.Main())


def add_part(shapes, shape, name):
    label = shapes.AddShape(shape.wrapped, False)
    TDataStd_Name.Set_s(label, TCollection_ExtendedString(name))
    return label


def write_step(doc, dst, keep_pcurves=True):
    Interface_Static.SetCVal_s("write.step.schema", "AP214IS")
    if not keep_pcurves:  # 2D p-curves are derivable on read; dropping them keeps big boards < 20 MiB
        Interface_Static.SetIVal_s("write.surfacecurve.mode", 0)
    writer = STEPCAFControl_Writer()
    writer.SetColorMode(True)
    writer.SetNameMode(True)
    writer.Transfer(doc, STEPControl_AsIs)
    assert writer.Write(str(dst)) == IFSelect_RetDone, "STEP write failed"


def recolor_faces(src, dst, pick):
    """Colour every face `pick(part, baked_shape, face, source_hex)`; geometry is untouched."""
    doc, shapes, colors = new_doc()
    for part in step_import.read_step_parts(bd, src):
        hues = [(step_import.face_colors(f) or [None])[0] for f in part["shape"].faces()]  # before the bake
        shape = bake(part)
        add_part(shapes, shape, part["source_name"])
        for face, hue in zip(shape.faces(), hues):
            assert colors.SetColor(face.wrapped, rgb(pick(part, shape, face, hue)), XCAFDoc_ColorSurf)
    write_step(doc, dst)


def _hex(color):
    r, g, b = color.Values(Quantity_TOC_sRGB)
    return "#" + "".join(f"{round(max(0.0, min(1.0, v)) * 255):02x}" for v in (r, g, b))


def _name(label):
    name = TDataStd_Name()
    return name.Get().ToExtString() if label.FindAttribute(TDataStd_Name.GetID_s(), name) else ""


def _own_color(colors, label):
    c = Quantity_ColorRGBA()
    return _hex(c.GetRGB()) if colors.GetColor_s(label, XCAFDoc_ColorSurf, c) else None


def recolor_in_place(src, dst, pick):
    """Recolour the source XCAF document in place, keeping its assembly and shared instances.

    Colours live where the source put them: on a part, a solid or a face. `pick(part_name, face,
    source_hex)` returns the new hex or None to keep it; `face` is None for part-, instance- and
    solid-level colours which their faces inherit. Use this for large assemblies whose STEP shares one
    prototype across many instances: baking every instance (recolor_faces) multiplies the size.
    """
    doc = TDocStd_Document(TCollection_ExtendedString("MDTV-XCAF"))
    reader = STEPCAFControl_Reader()
    reader.SetColorMode(True)
    reader.SetNameMode(True)
    assert reader.ReadFile(str(src)) == IFSelect_RetDone, f"failed to read {src}"
    reader.Transfer(doc)
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    colors = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())
    labels = Sequence_TDF_Label()
    shapes.GetShapes(labels)
    changed = 0

    def apply(target, name, face, hue):
        nonlocal changed
        new = pick(name, face, hue) if hue is not None else None
        if new is not None and new != hue:
            colors.SetColor(target, rgb(new), XCAFDoc_ColorSurf)
            changed += 1

    for i in range(1, labels.Length() + 1):
        label = labels.Value(i)
        if shapes.IsAssembly_s(label):  # instance colours sit on the component labels
            components = Sequence_TDF_Label()
            shapes.GetComponents_s(label, components, False)
            for j in range(1, components.Length() + 1):
                component, ref = components.Value(j), TDF_Label()
                shapes.GetReferredShape_s(component, ref)
                apply(component, _name(ref), None, _own_color(colors, component))
            continue
        proto = _name(label)
        apply(label, proto, None, _own_color(colors, label))
        for kind in (TopAbs_SOLID, TopAbs_FACE):
            exp = TopExp_Explorer(shapes.GetShape_s(label), kind)
            while exp.More():
                sub = TDF_Label()
                if shapes.FindSubShape(label, exp.Current(), sub) and _own_color(colors, sub):
                    face = bd.Face(exp.Current()) if kind == TopAbs_FACE else None
                    apply(sub, proto, face, _own_color(colors, sub))
                exp.Next()
    assert changed, "no colour changed"
    write_step(doc, dst, keep_pcurves=False)
    return changed
