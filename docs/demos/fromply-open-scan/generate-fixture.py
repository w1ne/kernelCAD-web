# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
# An open surface mesh, as a scan or surface export leaves it: a 32-sided tube
# (radius 20 mm, height 30 mm) with no end caps. Blender 4.0.2 writes it as
# PLY and OBJ in millimetre-valued coordinates, Z up.
# Run: blender -b --factory-startup -P docs/demos/fromply-open-scan/generate-fixture.py
import os

import bpy

here = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=20, depth=30, end_fill_type='NOTHING',
                                    location=(0, 0, 15))
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.wm.ply_export(filepath=os.path.join(here, 'open-tube.ply'), ascii_format=True,
                      forward_axis='Y', up_axis='Z', export_normals=False, export_uv=False,
                      export_colors='NONE')
bpy.ops.wm.obj_export(filepath=os.path.join(here, 'open-tube.obj'), forward_axis='Y', up_axis='Z',
                      export_normals=False, export_uv=False, export_materials=False)
