# Import model-space geometry from a DXF drawing

[Watch the 10-second MP4](demo.mp4). The local replay loads an R12 DXF that
contains a model-space mounting plate and a paper-space sheet border and
title block. `lib.fromDXF` returns the plate outline and the circle for the
bore. The example extrudes the outline by 3 mm and cuts the bore.

- [DXF source](../../../examples/interoperability/dxf-model-space/mounting-plate.dxf)
- [KernelCAD model](../../../examples/interoperability/dxf-model-space/import-mounting-plate.kcad.ts)
- [Capture source](capture.mts)
- [Measurements, capture settings and checksums](verification.json)

OCCT validates one 60 × 40 × 3 mm solid with a Ø10 mm through-hole. Both
caps have one inner wire with perimeter 10π mm. The measured volume is
6964.381 mm³, matching `3 × (2400 − 25π)` mm³.

The decoded frame at 2 seconds shows the rectangular outline and off-centre
bore. At 7 seconds, the angled view also shows the plate thickness and the
inside wall of the bore.

The round-trip regression expected two profiles and received four before the
fix. Re-run it with the same DXF fixture.

```sh
npx vitest run src/modeling/parts/fromVectorFormats.test.ts -t 'model-space plate'
```

The capture uses the software renderer on the measured OCCT solid. Run from
the repository root with Node 24 and FFmpeg.

```sh
node --import tsx docs/demos/dxf-model-space/capture.mts
```

See the [DXF import guide](../../guide/import-dxf-profile.md).
