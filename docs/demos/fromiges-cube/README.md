# Import an IGES cube as a faceted solid

[demo.mp4](./demo.mp4) shows the real IGES cube imported through
`lib.fromIGES`, then cut with a through cylinder. The local OCCT recompute
measures a valid 10 mm cube at `1000 mm³` and `600 mm²`; the cut removes
`40π mm³` and leaves another valid solid.

## Replay and verification

- Modeling example: [`import-cube.kcad.ts`](../../../examples/interoperability/iges-cube/import-cube.kcad.ts)
- IGES fixture and provenance: [`cube-10x10mm.igs`](../../../examples/interoperability/iges-cube/cube-10x10mm.igs) and its [README](../../../examples/interoperability/iges-cube/README.md)
- Capture invocation: `node --import tsx docs/demos/fromiges-cube/capture-demo.mts`
- Video invocation: `node --import tsx docs/demos/fromiges-cube/make-video.mts`
- Geometry and B-rep checks: [`evidence.json`](./evidence.json)
- Captured meshes: [`geometry.json`](./geometry.json)
- Video settings, hashes and inspection record: [`video-evidence.json`](./video-evidence.json)
- Poster: [`poster.png`](./poster.png)
- Import scene extracted from the MP4 for visual review: [`import-scene.png`](./import-scene.png)

The capture runs the example through the local KernelCAD API and OCCT
recompute, then measures the imported and cut B-reps and checks each with
`BRepCheck_Analyzer`. The fixture translates to six source faces and twelve
triangles at the default tessellation settings. This is fixture-specific
evidence, not a general success claim for arbitrary IGES files.

The imported shape is a validated faceted B-rep. Analytic source surfaces,
feature history, names, PMI and assembly relationships are not preserved.
The video documents a local API and OCCT replay only; it does not show solver
simulation, deployed behavior, or hardware acceptance.

Reproduce the focused regression with:

```bash
npx vitest run src/kernel/backends/occt/importIges.test.ts src/modeling/backends/occt/fromIGES.test.ts
```
