# Import a closed PLY mesh as a solid

[demo.mp4](./demo.mp4) shows `lib.fromPLY` importing an ASCII PLY L-bracket:
a 40 × 30 mm L profile with 10 mm legs and 5 mm thickness. Its two caps are
non-convex hexagons and its six side faces are quads. KernelCAD triangulates
each polygon in its plane, constructs one valid faceted B-rep solid, then cuts
a 4 mm through hole in the long leg.

## Replay and verification

- Modeling script: [`import-l-bracket.kcad.ts`](./import-l-bracket.kcad.ts)
- Fixture: [`l-bracket.ply`](./l-bracket.ply), copied from
  [`examples/interoperability/ply-l-bracket/`](../../../examples/interoperability/ply-l-bracket/)
- Capture invocation: `node --import tsx docs/demos/fromply-l-bracket/capture-demo.mts`
- Video invocation: `node --import tsx docs/demos/fromply-l-bracket/make-video.mts`
- Measured geometry: [`evidence.json`](./evidence.json) and [`geometry.json`](./geometry.json)
- Video settings, output hash and inspection record: [`video-evidence.json`](./video-evidence.json)
- Preview: [`poster.png`](./poster.png)

The capture runs the adjacent `.kcad.ts` script through the local KernelCAD
API and OCCT recompute. It checks 8 polygon faces read as 20 triangles, one
valid solid, 3000 mm³ volume, 1900 mm² surface area and 40 × 30 × 5 mm bounds.
The through hole removes 62.83 mm³ (`20π mm³`) and leaves one valid solid.
The surface area verifies that the caps retain the L shape; a fan triangulation
from the wrong cap corner would fold triangles across the missing corner.

Before implementation, the focused API test failed because `lib.fromPLY` was
undefined. The replay now measures the imported and drilled B-reps; the checks
are specific to this fixture and are not claims about arbitrary PLY files.
Reproduce the importer and API tests with:

```bash
npx vitest run src/kernel/backends/occt/importPly.test.ts src/modeling/backends/occt/fromPLY.test.ts
```

The importer supports ASCII and binary little-endian PLY 1.0 with `vertex`
then `face` elements. PLY coordinates are read as millimetres. Scalar vertex
and face attributes are ignored. Non-planar and self-intersecting faces,
unsupported elements, big-endian encoding, and open, non-manifold or
inward-facing meshes are refused. Faces remain planar facets without analytic
source surfaces or feature history.

This is a local API and OCCT recompute replay. It does not show solver
simulation, deployed behavior, or hardware acceptance.
