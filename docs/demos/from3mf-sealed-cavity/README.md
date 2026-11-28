# Import a sealed cavity from 3MF

[demo.mp4](./demo.mp4) shows `lib.from3MF` importing a 10 mm cube mesh with an
inward-wound 4 mm cube shell. The inner shell becomes a sealed void of one B-rep
solid. A 2 mm axial bore cuts the top and bottom walls, while cutaway views show
the void and the bore.

## Replay and verification

- Modeling script: [`import-sealed-cube.kcad.ts`](./import-sealed-cube.kcad.ts)
- Fixture source: [`make-fixture.mjs`](../../../examples/interoperability/3mf-sealed-cavity/make-fixture.mjs)
- Fixture generation: `node examples/interoperability/3mf-sealed-cavity/make-fixture.mjs`
- Fixture: [`sealed-cube.3mf`](./sealed-cube.3mf), copied from
  [`examples/interoperability/3mf-sealed-cavity/`](../../../examples/interoperability/3mf-sealed-cavity/)
- Capture invocation: `node --import tsx docs/demos/from3mf-sealed-cavity/capture-demo.mts`
- Video invocation: `node --import tsx docs/demos/from3mf-sealed-cavity/make-video.mts`
- Measured geometry: [`evidence.json`](./evidence.json) and [`geometry.json`](./geometry.json)
- Video settings and output hashes: [`video-evidence.json`](./video-evidence.json)
- Preview: [`poster.png`](./poster.png)

The capture runs the adjacent `.kcad.ts` script through the local KernelCAD API
and OCCT recompute. It checks 24 input triangles, one solid with two shells,
936 mm³ volume, 10 × 10 × 10 mm bounds, B-rep validity, and a bore that removes
`6π mm³` while keeping one solid. The half-section and drilled half-section
measure half the corresponding wall volumes. The rendered cutaways come from
the actual OCCT results saved by the capture.

Before the importer change, the new nested-inward-shell regression was refused
with `inward-facing or zero-volume shell`. Reproduce the focused test set with:

```bash
npx vitest run src/kernel/backends/occt/import3mf.test.ts src/modeling/backends/occt/from3MF.test.ts -t 'sealed cavity|nested inward shell'
```

The local measurements establish behavior for this fixture. The [3MF Core
specification](https://3mf.io/spec/core-v1-3-0/) defines its Positive fill rule;
that documentation is not a measurement of another CAD application's import
behavior. The importer uses strict shell-bound nesting and a point-in-shell
test, and the assembled B-rep must pass OCCT validity. It does not separately
test shell-to-shell triangle intersections. Touching or overlapping outer
bounds, nested void bounds, zero-volume shells, open or non-manifold meshes,
non-mesh resources and unsupported required extensions remain refused. Mesh
faces stay planar facets without analytic source surfaces or feature history.

This is a local API and OCCT recompute replay. It does not show solver
simulation, deployed behavior, slicer acceptance, or hardware acceptance.
