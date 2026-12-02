# Import an off-axis elliptical HATCH edge

[Watch the 10-second demo](./demo.mp4). The top view shows one opening
with a straight chord and a curved edge. The oblique view shows the
opening through the full plate thickness.

The [source drawing](../../../examples/interoperability/dxf-hatch/hatch-elliptic-segment-plate.dxf)
contains a 44 × 24 mm rectangular HATCH and an inner path made from an
elliptical segment and a chord. The ellipse has semi-axes of 15 and 10 mm.
The [model](../../../examples/interoperability/dxf-hatch/import-hatch-elliptic-segment-plate.kcad.ts)
imports one sketch and extrudes it 3 mm. The resulting valid B-rep has one
opening on each cap. The opening spans 25.98 mm across and 5 mm from the
chord to the peak of the arc. The measured volume is 2891.6168178 mm³.

## Replay and verify

```sh
node --import tsx docs/demos/dxf-hatch-elliptic-segment/capture.mts
npx vitest run src/modeling/parts/fromVectorFormats.test.ts -t 'off-axis elliptic HATCH'
```

On `9f1889851`, the test failed in `lib.fromDXF` at line 19 of the DXF
because the importer refused elliptical endpoints at 21.0517° and
158.9483°. The straight chord fixes both endpoints in this drawing.
The regression checks solid validity, opening shape and analytic volume
after import and extrusion.

The [verification record](./verification.json) contains the invocation,
source hashes, B-rep measurements and encoding settings. Visual inspection
used decoded video frames at 2 and 7 seconds. This evidence covers local OCCT
replay. See the [DXF import guide](../../guide/import-dxf-profile.md).
