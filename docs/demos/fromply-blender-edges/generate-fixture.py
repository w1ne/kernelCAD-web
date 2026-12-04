# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
# Blender 4.0.2 writes loose edges as a PLY `edge` element after the faces.
# Run: blender -b --factory-startup -P docs/demos/fromply-blender-edges/generate-fixture.py
import os

import bmesh
import bpy

here = os.path.dirname(os.path.abspath(__file__))
source = os.path.join(here, '../../../examples/interoperability/ply-l-bracket/l-bracket.ply')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.ply_import(filepath=source)
mesh = bpy.context.selected_objects[0].data
bm = bmesh.new()
bm.from_mesh(mesh)
# A loose drill-axis edge through the later hole position; it has no volume.
start = bm.verts.new((25, 5, -1))
end = bm.verts.new((25, 5, 6))
bm.edges.new((start, end))
bm.to_mesh(mesh)
bm.free()
for ascii_format, name in ((True, 'l-bracket.ply'), (False, 'l-bracket-binary.ply')):
    bpy.ops.wm.ply_export(filepath=os.path.join(here, name), ascii_format=ascii_format,
                          export_normals=False, export_uv=False, export_colors='NONE')
