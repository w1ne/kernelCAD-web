# DXF block placement with application data

This local replay uses the [mounting-plate DXF](../../../examples/interoperability/dxf-block-elevation/mounting-plate.dxf)
and the [same KernelCAD model](../../../examples/interoperability/dxf-block-elevation/import-block.kcad.ts)
with two generated inputs. Both include the point `(0, 0, 0)` inside an
application-defined record on the block reference. When the actual insertion
point is `(100, 50, 5)`, `lib.fromDXF` reports that Z = 5 leaves the XY plane.
When it is `(100, 50, 0)`, the model extrudes a valid 20 × 10 × 3 mm plate at
that location with a Ø4 mm through-hole. OCCT measures 562.301 mm³.

- [MP4 replay](demo.mp4)
- [Capture source and input generation](capture.mts)
- [Diagnostic, geometry measurements, hashes, and capture settings](verification.json)

With Node.js, the repository dependencies, `ffmpeg`, and `ffprobe` installed,
run from the repository root.

```sh
node --import tsx docs/demos/dxf-application-data/capture.mts
npx vitest run src/kernel/import/importDxf.test.ts src/kernel/import/dxfBinary.test.ts
```

The recorded result is local OCCT validation. The
[import guide](../../guide/import-dxf-profile.md) explains the DXF profile contract.
