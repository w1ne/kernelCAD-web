# Import a flat 3D polyline from DXF

The [10-second MP4](demo.mp4) replays a local import of a mounting plate.
Its five-sided outline is stored as a closed 3D `POLYLINE`. Each vertex is
at world Z = 0. The script extrudes the outline 4 mm and cuts the two
imported bore profiles.

- [DXF drawing](../../../examples/interoperability/dxf-flat-3d-polyline/mounting-plate.dxf)
- [KernelCAD script](../../../examples/interoperability/dxf-flat-3d-polyline/import-mounting-plate.kcad.ts)
- [Capture source](capture.mts)
- [Measurements, settings, and checksums](verification.json)

OCCT validates one 52 × 33 × 4 mm solid with five outer edges and two
inner wires on each cap. The measured volume is 6073.841 mm³, matching
`4 × (52 × 33 − 17 × 14 / 2 − 25π)`. The inspected video frames show the
import call, the clipped corner, both bores, and the plate thickness.

Run the local replay from the repository root with Node 24 and FFmpeg.

```sh
node --import tsx docs/demos/dxf-flat-3d-polyline/capture.mts
```

The mounting-plate regression fails on `a6e0f2a6d` because
`lib.fromDXF` rejects the closed 3D polyline header at line 19.

```sh
npx vitest run src/modeling/parts/fromVectorFormats.test.ts -t 'world-XY 3D polyline mounting plate'
```

See the [DXF import guide](../../guide/import-dxf-profile.md).
