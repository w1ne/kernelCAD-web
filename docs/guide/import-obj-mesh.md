---
title: Import a closed OBJ mesh as a solid
summary: Import a Wavefront OBJ polygon mesh, including non-convex n-gon faces, as a valid faceted B-rep solid.
date: 2026-11-28
kind: guide
status: published
---

`lib.fromOBJ(path)` imports a closed Wavefront OBJ polygon mesh as faceted
B-rep geometry. The result accepts booleans, volume, mass properties and
export, like a closed `lib.fromSTL` or `lib.from3MF` import:

```ts
const bracket = await lib.fromOBJ('./l-bracket.obj');
const drilled = bracket.subtract(cylinder(7, 2).translate(25, 5, -1));
return drilled;
```

Relative paths resolve from the `.kcad.ts` script directory. OBJ declares no
unit, so coordinates are read as millimetres; scale the result if the source
used another unit.

OBJ faces can have more than three corners. Each polygon is ear-clipped in its
own plane, so a non-convex face such as the cap of an L or U profile keeps its
shape. A polygon that is not planar has more than one possible triangulation,
so it is refused; triangulate it in the source tool. Self-intersecting
polygons are also refused.

Texture coordinates, normals, groups, smoothing and materials do not change
the solid and are ignored. Point, line and free-form curve or surface
statements are refused so that geometry is not silently dropped. The mesh must
be closed, manifold and wound outward. Separate shells and sealed voids follow
the [3MF import rules](./import-3mf-mesh.md). `{ tolerance }` sets the
vertex-weld distance (default 1e-6 mm) and `{ maxTriangles }` caps the
triangle count after triangulation (default 200000).

An open surface mesh, such as a scan patch or an uncapped tube, is refused by
default. Pass `{ allowOpen: true }` to sew it into an open shell instead. The
shape is recorded with `isSolid: false`: surface area, bounds and display
tessellation work, but volume and booleans are undefined. A mesh without boundary edges must still
pass every closed-solid check, so `allowOpen` does not accept closed meshes that
are non-manifold or wound inward. See the
[open-mesh replay](../demos/fromply-open-scan/README.md).

The retained [L-bracket fixture](../../examples/interoperability/obj-l-bracket/README.md)
has 8 polygon faces. In the local API and OCCT recompute capture, it imports as
20 triangles and one valid solid of 3000 mm³ and 1900 mm². A 4 mm through hole
removes `20π mm³` and leaves one valid solid. These are measured results for
this fixture, not guarantees for arbitrary OBJ files.

OBJ import preserves triangle facets, not analytic source surfaces or feature
history. Prefer `lib.fromSTEP` or `lib.fromBREP` when an exact source is
available. See the [demo bundle](../demos/fromobj-l-bracket/README.md) for the
replay source, measured geometry, and inspected MP4.
