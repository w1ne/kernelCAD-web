---
id: import-dxf-hatch-profile
title: Import closed polyline and edge boundaries, holes included, from a DXF HATCH
tags: [sketch, extrude, import, dxf]
keywords:
  - import a dxf hatch boundary
  - use hatch outline as a sketch
  - extrude a dxf hatch profile
  - dxf hatch with holes
  - hatched gasket with bolt holes from dxf
  - dxf hatch with line and arc edges
  - dxf hatch with spline or elliptic edges
when_to_use: A DXF HATCH contains closed planar polyline or edge boundaries (lines, arcs, elliptic arcs, splines), possibly with holes or islands, that should become editable sketches and solids.
example: examples/interoperability/dxf-hatch/import-hatch-gasket.kcad.ts
---

`lib.fromDXF` reads the closed boundaries of a planar `HATCH` entity and
returns ordinary `Sketch` profiles. A boundary path can be a polyline or a
chain of line, circular-arc, elliptic-arc and spline edges, which is what
AutoCAD writes for a hatch picked from LINE, ARC, CIRCLE, ELLIPSE and SPLINE
geometry. A one-path HATCH, such as
`examples/interoperability/dxf-hatch/hatch-bulged-plate.dxf`, gives one
sketch. Straight segments, DXF bulge arcs and arc edges (clockwise ones
included) stay exact; elliptic-arc and spline edges become exact NURBS
segments. Fill-pattern styling is not part of the imported geometry.

A HATCH with several boundary paths declares which loops are holes. The
importer keeps that: each filled area comes back as ONE sketch whose inner
paths are holes, so one `.extrude()` gives the plate with its cut-outs. An
island inside a hole is returned as a separate sketch. The hatch style (group
code 75) decides the fill: normal (odd parity), outer, or ignore.

```typescript
// Outline, window and four bolt holes in one HATCH -> one profile.
const [gasket] = await lib.fromDXF('hatch-gasket.dxf');
return gasket.extrude(2);
```

This import path accepts zero-elevation XY boundaries with extrusion
direction `+Z` or `-Z`. With `-Z`, the importer negates the stored X
coordinate for every path, including curved edges and holes.
For partial elliptical edges whose endpoints fall between the ellipse axes,
the importer checks whether treating groups 50 and 51 as geometric angles
or ellipse parameters closes the whole boundary path. It keeps the exact
curve when one interpretation closes the path. Ambiguous or disconnected
boundaries, crossing or touching paths, and out-of-plane hatches produce a
diagnostic.
Spline edges retain their control points and explicit weights. An omitted
control-point weight defaults to 1. The importer skips fit data on those edges
and refuses edges that contain fit points only.
`examples/interoperability/dxf-hatch/import-hatch-edge-bracket.kcad.ts`
imports an edge-path bracket plate with a slot and two round holes;
`examples/interoperability/dxf-hatch/import-hatch-curved-edge-plate.kcad.ts`
imports a plate with a spline edge, an elliptic hole and a half-ellipse hole.
See the [local verification demo](../../docs/demos/dxf-hatch-polyline-import/README.md)
for the one-path DXF fixture, invocation and measured solid result.
The [negative-Z demo](../../docs/demos/dxf-hatch-negative-z/README.md) shows a
reflected plate with one round and one elliptical through-hole.
The [elliptical segment demo](../../docs/demos/dxf-hatch-elliptic-segment/README.md)
shows a plate with an off-axis elliptical arc joined to a chord.
The [spline weight demo](../../docs/demos/dxf-hatch-spline-weight-defaults/README.md)
shows an exact quarter-circle cutout with two omitted unit weights.
