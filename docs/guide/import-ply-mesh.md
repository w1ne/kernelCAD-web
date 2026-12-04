---
title: Import a closed PLY polygon mesh as a solid
summary: Promote a closed ASCII or binary PLY polygon mesh into a validated faceted B-rep solid.
date: 2026-11-29
kind: guide
status: published
---

`lib.fromPLY(path)` imports a closed ASCII or binary PLY polygon
mesh as faceted B-rep geometry. The result supports booleans, volume, mass
properties and export:

```ts
const bracket = await lib.fromPLY('./l-bracket.ply');
const drilled = bracket.subtract(cylinder(7, 2).translate(25, 5, -1));
return drilled;
```

Relative paths resolve from the `.kcad.ts` script directory. PLY has no
standard length unit, so KernelCAD reads coordinates as millimetres; scale the
result if the source used another unit.

The supported PLY 1.0 subset needs one `vertex` and one `face` element. Other
elements, such as the `edge` element Blender writes for loose edges, are read
in declaration order and discarded; loose edges do not become solid geometry.
Vertices need scalar `x`, `y` and `z` properties. Faces need a
`vertex_indices` or `vertex_index` list. Additional scalar vertex or face
properties such as colour, normal and material values are ignored. A face
`texcoord` list with two values per vertex is accepted and discarded; texture
coordinates and images are not retained on the resulting solid. Planar
simple polygons are ear-clipped in their own plane, including non-convex caps.
Binary input can use either little-endian or big-endian byte order. Non-planar
or self-intersecting polygons, truncated element data, and open, non-manifold or
inward-facing meshes are refused instead of
being silently changed. `{ tolerance }` sets the vertex-weld distance (default
1e-6 mm) and `{ maxTriangles }` caps the triangle count after triangulation
(default 200000).

`{ allowOpen: true }` accepts an open surface mesh, such as a scan patch, as an
open shell with `isSolid: false`. Area, bounds and display tessellation work;
volume and booleans are undefined. Closed meshes must still be manifold and wound outward.
The [open-mesh replay](../demos/fromply-open-scan/README.md) imports an
uncapped Blender tube this way.

The retained [L-bracket fixture](../../examples/interoperability/ply-l-bracket/README.md)
has 8 polygon faces, including two non-convex caps. Local API replay and OCCT
recompute measured 20 triangles, one valid solid, 3000 mm³ volume, 1900 mm²
surface area and 40 × 30 × 5 mm bounds. A 4 mm through hole removes `20π mm³`
and leaves one valid solid. These are measurements for this fixture, not
guarantees for arbitrary PLY files.

PLY import preserves triangle facets, not analytic source surfaces or feature
history. Prefer `lib.fromSTEP` or `lib.fromBREP` when an exact source is
available. See the [demo bundle](../demos/fromply-l-bracket/README.md) for the
replay source, measured geometry, and inspected MP4. The capture demonstrates
local API replay and OCCT B-rep recompute; it does not show solver simulation,
deployed behavior, or hardware acceptance. For a big-endian example, see the
[binary PLY replay](../demos/fromply-big-endian/README.md). A
[face texture-coordinate replay](../demos/fromply-face-texcoord/README.md)
shows geometry import with the texture data discarded. A
[Blender loose-edge replay](../demos/fromply-blender-edges/README.md) shows an
exported `edge` element being skipped. The separate
point-cloud scan reader still accepts only ASCII and little-endian PLY.
