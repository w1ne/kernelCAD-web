# Import a DXF profile

`lib.fromDXF(path, opts?)` reads ASCII and binary DXF drawings into ordinary
closed `Sketch` profiles. Binary files are recognized by the standard
`AutoCAD Binary DXF` sentinel; their typed group-code values are decoded into
the same profile importer used for ASCII DXF. Binary parser failures identify
the source byte offset, while ASCII failures identify the source line.

DXF sketch import reads model space. It skips entities marked as paper
space (group code `67 = 1`), including sheet borders and title-block
inserts. Move the desired profile to model space before exporting a
drawing that contains geometry only in a sheet layout. The
[mounting-plate replay](../demos/dxf-model-space/README.md) shows a mixed
drawing imported and extruded into a single part.

For `LINE` contours, both endpoints must lie in world XY at Z = 0. If an
endpoint is off the plane, the importer reports the entity and its source
location. Correct the elevation in the original drawing before re-exporting.
The [LINE elevation replay](../demos/dxf-line-elevation/README.md) shows the
diagnostic and the resulting solid after the endpoint is corrected.

Standalone `ARC` and `CIRCLE` entities also need their center at Z = 0.
An elevated arc can look connected to its neighboring edges in a top view,
and an elevated circle can look like a through-hole. Correct the elevation
in the original drawing before re-exporting. The
[circular profile replay](../demos/dxf-circular-elevation/README.md) shows
both diagnostics and the resulting plate with its round end and two bores.

Standalone `LWPOLYLINE` and legacy 2D `POLYLINE` entities need zero
elevation, stored in group `38` or in group `30` on the `POLYLINE` header,
respectively. An omitted elevation is treated as zero. If an outline or
cutout sits off the sketch plane, set its elevation to zero in the source
drawing before re-exporting. The [slotted plate replay](../demos/dxf-2d-polyline-elevation/README.md)
shows both diagnostics and the solid made from the corrected profile.

A straight 3D `POLYLINE` can form a profile when every vertex lies at
Z = 0 in model space or in its block definition. A flat `INSERT` maps
block vertices into world XY using its base point, rotation, scale, and
placement. A polyline's edges can close a loop on their own or join other
edges. Raised vertices, fitted 3D curves, and meshes produce diagnostics.
The [mounting-plate replay](../demos/dxf-flat-3d-polyline/README.md)
shows import and extrusion from model space. The
[block replay](../demos/dxf-block-flat-3d-polyline/README.md) shows a
rotated, scaled mounting plate with two through-bores.

A DXF `SOLID` can describe a filled triangle or quadrilateral. Its corners
must lie at Z = 0 and its thickness must be zero. KernelCAD imports each
outline as a closed profile, including SOLIDs inside flat blocks. The
extrusion direction can be `+Z` or `-Z`. The
[SOLID mounting-plate replay](../demos/dxf-flat-solid/README.md) shows a
mirrored trapezoid extruded with two through-bores.

Block definitions and `INSERT` references must also lie at Z = 0. A
non-zero insertion Z on `INSERT`, a non-zero base-point Z on `BLOCK`, or a
raised `ARC`, `CIRCLE`, `LWPOLYLINE`, or legacy 2D `POLYLINE` inside a block
is refused with a diagnostic that names the block and the stored Z. Before,
these values were silently flattened, so a raised block or internal curve
imported as a plausible flat profile. Zero-elevation block imports, including
nested blocks and MINSERT grids, are unchanged. The
[block-elevation replay](../demos/dxf-block-elevation/README.md) shows both
diagnostics and the plate imported from the flat drawing.

Application-defined records delimited by group `102` do not supply profile
coordinates, placement, or other entity fields. A flat `INSERT` uses its
own XY location. A raised `INSERT` still reports its actual Z, even when
its application data contains a point with Z = 0. See the
[application-data replay](../demos/dxf-application-data/README.md).

The importer returns `Sketch[]`, ordered by enclosed area. A drawing does not
tell us whether an inner loop is a hole or a separate part, so the script
chooses how to use each profile:

```ts
const [outline, ...holes] = await lib.fromDXF('./plate.dxf');
let plate = outline.extrude(2);
for (const hole of holes) plate = plate.subtract(hole.extrude(2));
return plate;
```

Units come from `$INSUNITS` when present. Pass `{ units: 'mm' }` (or another
supported length unit) to override the file. The importer keeps supported
lines, arcs, circles, ellipses, polylines, HATCH boundaries, splines and block
placements as exact sketch geometry. Unsupported or non-planar geometry is
refused with a diagnostic rather than silently omitted. Binary encoding does
not expand the supported DXF entity subset.

Zero-elevation `HATCH` boundaries may have a `+Z` or `-Z` extrusion
direction. For `-Z`, KernelCAD negates the stored X coordinate to place the
profile in world XY. The outer boundary and its holes move together, so one
`.extrude()` on the imported sketch preserves the openings. The
[negative-Z HATCH demo](../demos/dxf-hatch-negative-z/README.md) includes an
asymmetric plate with an outward arc and two through-holes.

A partial elliptical HATCH edge can end between the ellipse axes. When
only one angle interpretation closes its boundary path, KernelCAD uses it
to retain the exact elliptical arc in the sketch. The
[elliptical segment demo](../demos/dxf-hatch-elliptic-segment/README.md)
imports a closed opening with an elliptical arc and a straight chord.

A rational HATCH spline uses a weight of 1 for any control point whose
weight is omitted and keeps each weight the file supplies. The
[spline weight demo](../demos/dxf-hatch-spline-weight-defaults/README.md)
uses this to import and extrude a plate with an exact quarter-circle opening.

The [binary plate example](../../examples/interoperability/dxf-binary/README.md)
includes a 30 × 20 mm profile with a 6 mm through-hole and a reproducible
binary fixture generator. Its [demo bundle](../demos/binary-dxf-import/README.md)
contains a local replay video, capture source, and measured B-rep evidence.
