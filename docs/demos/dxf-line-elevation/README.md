# Import an XY mounting plate from DXF LINE entities

[Watch the 10-second MP4](demo.mp4). The local replay raises one endpoint
of the mounting-plate outline by 6 mm and runs the import. The two edges
still meet in XY, but the importer identifies the off-plane LINE and its
source location. A second run imports the corrected drawing, extrudes the
outline, and cuts both bores.

- [DXF drawing](../../../examples/interoperability/dxf-line-elevation/mounting-plate.dxf)
- [KernelCAD source](../../../examples/interoperability/dxf-line-elevation/import-mounting-plate.kcad.ts)
- [Capture source](capture.mts)
- [Measurements, settings, and checksums](verification.json)

OCCT validates one 64 × 36 × 3 mm solid with a clipped corner and two
Ø6 mm through-holes. Both caps have two inner wires. The measured volume
is 6592.354 mm³, matching `3 × (64 × 36 − 50 − 18π)`.

The decoded frame at 2 seconds shows the source diagnostic. At 7 seconds
the rendered solid shows the clipped corner, both bores, and plate thickness.

Run the local replay from the repository root with Node 24 and FFmpeg.

```sh
node --import tsx docs/demos/dxf-line-elevation/capture.mts
```

The regression raises the start and end separately. Both cases imported
successfully before the fix. The planar control also includes application
data that reuses the endpoint group codes and still produces the measured
solid.

```sh
npx vitest run src/modeling/parts/fromVectorFormats.test.ts -t 'LINE plate'
```

See the [DXF import guide](../../guide/import-dxf-profile.md).
