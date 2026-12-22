# Import a flat 3D polyline inside a DXF block

The [10-second MP4](demo.mp4) replays a local `lib.fromDXF` import and
extrusion. The block contains a five-sided 3D polyline and two circles.
Its reference rotates the block 90° and scales it by 1.5 about its base
point before placement at (60, 40, 0) mm.

- [Source drawing](../../../examples/interoperability/dxf-block-flat-3d-polyline/mounting-plate.dxf)
- [KernelCAD model](../../../examples/interoperability/dxf-block-flat-3d-polyline/import-mounting-plate.kcad.ts)
- [Capture source](capture.mts)
- [Measurements, settings, and checksums](verification.json)
- [Regression output](test-results.txt)

OCCT validates one 33 × 51 × 4 mm solid with five outer edges and two
through-bores of Ø6 and Ø9 mm. Its measured volume is 6229.434 mm³. The
inspected frames show the clipped corner and both openings from above,
then show the plate thickness and bore walls at an oblique angle.

Reproduce the local replay from the repository root with Node 24 and FFmpeg.

```sh
node --import tsx docs/demos/dxf-block-flat-3d-polyline/capture.mts
```

See the [DXF import guide](../../guide/import-dxf-profile.md).
