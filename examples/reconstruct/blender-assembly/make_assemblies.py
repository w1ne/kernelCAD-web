# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
#
# Build three small multi-object assemblies in Blender and export each one as
# an OBJ (one `o <name>` per part) for `kernelcad reconstruct --assembly`.
#
#   blender -b --python make_assemblies.py -- <out-dir>
#
# Units: 1 Blender unit = 1 mm. The OBJ export keeps Z up and writes
# triangles, so every coordinate in the file is the scene coordinate.
#
#   revolute_joint.obj  clevis bracket + link + pin (robot-style revolute joint)
#   enclosure.obj       base with 4 corner bores + lid + 4 screw stand-ins
#   grip_housing.obj    drilled housing + knob in its bore + one organic grip blob

import math
import os
import sys

import bpy

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.getcwd()
SEGMENTS = 64


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def box(name, x0, x1, y0, y1, z0, z1):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    o = bpy.context.object
    o.scale = (x1 - x0, y1 - y0, z1 - z0)
    bpy.ops.object.transform_apply(scale=True)
    o.name = name
    return o


def cylinder(name, radius, depth, location, axis="Z"):
    rot = {"Z": (0, 0, 0), "X": (0, math.pi / 2, 0), "Y": (math.pi / 2, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=SEGMENTS, radius=radius, depth=depth, location=location, rotation=rot)
    o = bpy.context.object
    bpy.ops.object.transform_apply(rotation=True)
    o.name = name
    return o


def boolean(target, tool, op="DIFFERENCE"):
    m = target.modifiers.new("b", "BOOLEAN")
    m.object = tool
    m.operation = op
    m.solver = "EXACT"
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(tool)
    return target


def export(file_name):
    path = os.path.join(OUT, file_name)
    bpy.ops.wm.obj_export(
        filepath=path,
        export_selected_objects=False,
        forward_axis="Y",
        up_axis="Z",
        export_triangulated_mesh=True,
        export_normals=False,
        export_uv=False,
        export_materials=False,
    )
    print("wrote", path)


def revolute_joint():
    reset()
    # U-shaped clevis: 6 mm base with two 6 mm cheeks, a 28 mm gap between them.
    bracket = box("ClevisBracket", -20, 20, -15, 15, 0, 6)
    boolean(bracket, box("cheekL", -20, -14, -15, 15, 6, 36), "UNION")
    boolean(bracket, box("cheekR", 14, 20, -15, 15, 6, 36), "UNION")
    boolean(bracket, cylinder("bore", 3.1, 60, (0, 0, 26), "X"))
    for y in (-8, 8):
        boolean(bracket, cylinder("mount", 2.5, 20, (0, y, 3)))
    # Link: 27 mm wide (0.5 mm side clearance in the gap), pivot bore at z 26.
    link = box("Link", -13.5, 13.5, -8, 8, 18, 70)
    boolean(link, cylinder("bore", 3.1, 40, (0, 0, 26), "X"))
    # Pin: Ø6.0 in Ø6.2 bores (0.1 mm radial clearance), 50 mm long.
    cylinder("Pin", 3.0, 50, (0, 0, 26), "X")
    export("revolute_joint.obj")


def enclosure():
    reset()
    corners = [(sx * 35, sy * 25) for sx in (-1, 1) for sy in (-1, 1)]
    base = box("Base", -40, 40, -30, 30, 0, 30)
    boolean(base, box("pocket", -32, 32, -22, 22, 5, 40))
    for x, y in corners:
        boolean(base, cylinder("bore", 1.7, 20, (x, y, 20)))  # blind Ø3.4, 20 deep from the top
    lid = box("Lid", -40, 40, -30, 30, 30, 34)
    for x, y in corners:
        boolean(lid, cylinder("hole", 1.7, 10, (x, y, 32)))
    for i, (x, y) in enumerate(corners):
        # Screw stand-in: Ø3 shank z 14..34 and a Ø6 x 2 head resting on the lid.
        screw = cylinder(f"Screw{i + 1}", 1.5, 20, (x, y, 24))
        boolean(screw, cylinder("head", 3.0, 2, (x, y, 35)), "UNION")
    export("enclosure.obj")


def grip_housing():
    reset()
    housing = box("Housing", -35, 35, -20, 20, 0, 25)
    boolean(housing, cylinder("bore", 5.0, 40, (-15, 0, 12.5)))
    boolean(housing, cylinder("bore2", 2.5, 40, (15, 0, 12.5)))
    # Knob: Ø9.8 shaft in the Ø10 bore, Ø16 x 4 cap on the top face.
    knob = cylinder("Knob", 4.9, 25, (-15, 0, 12.5))
    boolean(knob, cylinder("cap", 8.0, 4, (-15, 0, 27)), "UNION")
    # Organic grip: an ellipsoid with a smooth two-lobe ripple, pressed 1 mm
    # into the housing's +X face.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1, location=(0, 0, 0))
    grip = bpy.context.object
    grip.name = "Grip"
    for v in grip.data.vertices:
        x, y, z = v.co
        th = math.atan2(y, x)
        r = 1 + 0.08 * math.sin(2 * th) * (1 - z * z) + 0.05 * math.cos(3 * z)
        v.co = (16 * r * x, 12 * r * y, 10 * r * z)
    grip.location = (35 + 16 - 1, 0, 12.5)
    bpy.ops.object.transform_apply(location=True)
    export("grip_housing.obj")


os.makedirs(OUT, exist_ok=True)
revolute_joint()
enclosure()
grip_housing()
