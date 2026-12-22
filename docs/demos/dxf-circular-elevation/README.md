# Import circular contours from a DXF bearing plate

[Watch the 12-second MP4](demo.mp4). The local replay imports two modified
copies of the drawing. The first puts the outer arc 6 mm above the edges it
appears to meet in a top view. The second raises a bore circle by 6 mm. Each
import reports the entity and its location. The planar control imports,
extrudes, and cuts both Ø6 mm bores.

- [DXF drawing](../../../examples/interoperability/dxf-circular-elevation/bearing-plate.dxf)
- [KernelCAD source](../../../examples/interoperability/dxf-circular-elevation/import-bearing-plate.kcad.ts)
- [Capture source](capture.mts)
- [Measurements, settings, and checksums](verification.json)

OCCT validates one 61 × 30 × 3 mm solid. Both caps have two inner wires.
The measured volume is 5030.642 mm³, matching
`3 × (46 × 30 + π × (15² / 2 − 2 × 3²))`.
The decoded frames show both source diagnostics, the semicircular end, the
two open bores, and the plate thickness.

Run the local replay from the repository root with Node 24 and FFmpeg.

```sh
node --import tsx docs/demos/dxf-circular-elevation/capture.mts
```

The regression checks the planar control and edits DXF group 30 separately
for the arc and the bore circle. Both raised variants imported successfully
at `3a0459719`, so both rejection checks failed on that revision. The planar
fixture also carries group 30 in application data, which the elevation
check ignores.

```sh
npx vitest run src/modeling/parts/fromVectorFormats.test.ts -t 'circular-contour plate'
```

See the [DXF import guide](../../guide/import-dxf-profile.md).
