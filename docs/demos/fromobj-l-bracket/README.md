# Import a closed OBJ mesh as a solid

[demo.mp4](./demo.mp4) shows `lib.fromOBJ` importing a Wavefront OBJ L-bracket:
a 40 x 30 mm L profile with 10 mm legs, 5 mm thick. The two caps are
non-convex hexagons and the six sides are quads. The importer ear-clips each
polygon in its own plane, builds one valid faceted B-rep solid, and a 4 mm
through hole then cuts the long leg.

## Replay and verification

- Modeling script: [`import-l-bracket.kcad.ts`](./import-l-bracket.kcad.ts)
- Fixture: [`l-bracket.obj`](./l-bracket.obj), a hand-written copy of
  [`examples/interoperability/obj-l-bracket/`](../../../examples/interoperability/obj-l-bracket/)
- Capture invocation: `node --import tsx docs/demos/fromobj-l-bracket/capture-demo.mts`
- Video invocation: `node --import tsx docs/demos/fromobj-l-bracket/make-video.mts`
- Measured geometry: [`evidence.json`](./evidence.json) and [`geometry.json`](./geometry.json)
- Video settings and output hashes: [`video-evidence.json`](./video-evidence.json)
- Preview: [`poster.png`](./poster.png)

The capture runs the adjacent `.kcad.ts` script through the local KernelCAD API
and OCCT recompute. It checks 8 polygon faces read as 20 triangles, one valid
solid, 3000 mm³ volume, 1900 mm² surface area and 40 x 30 x 5 mm bounds. The
through hole removes 62.83 mm³ (`20π mm³`) and keeps one valid solid.

The surface area is the check that the caps keep their L shape. The fixture's
top cap starts at the (40, 0, 5) corner. A fan from that corner folds triangles
outside the L and back: the volume stays 3000 mm³ and BRepCheck passes, but the
area becomes 2500 mm². The regression test asserts 1900 mm².

Before this change the same script failed with `lib.fromOBJ is not a function`.
Reproduce the focused tests with:

```bash
npx vitest run src/kernel/backends/occt/importObj.test.ts src/modeling/backends/occt/fromOBJ.test.ts
```

OBJ declares no unit, so coordinates are read as millimetres. Texture
coordinates, normals, groups, smoothing and materials are ignored. Non-planar
and self-intersecting polygons, point/line/free-form statements, unrecognised
statements, and open, non-manifold or inward-facing meshes are refused.
Separate shells and sealed voids follow the `lib.from3MF` rules. The faces are
planar facets without analytic source surfaces or feature history.

This is a local API and OCCT recompute replay. It does not show solver
simulation, deployed behavior, or hardware acceptance.
