# Import a negative-Z DXF HATCH

[Watch the 10-second demo](./demo.mp4). The top view shows the rounded end
on the left, the elliptical opening near the middle and the round opening
near the square end. The oblique view shows the plate thickness and both
through-holes.

The [source drawing](../../examples/interoperability/dxf-hatch/hatch-negative-z-plate.dxf)
contains a zero-elevation HATCH with extrusion direction `(0, 0, -1)`.
The [model](../../examples/interoperability/dxf-hatch/import-hatch-negative-z-plate.kcad.ts)
imports that HATCH as one sketch and extrudes it 3 mm. The resulting valid
B-rep solid spans world X from −60 to −10 mm. Its two cap faces each have
openings centred at `(-18, 9)` and `(-37, 14)` mm. The measured volume is
2692.1681168 mm³, matching the rectangle plus the semicircle and minus the
two openings, all extruded 3 mm.

## Replay and verify

```sh
node --import tsx docs/demos/dxf-hatch-negative-z/capture.mts
npx vitest run src/modeling/parts/fromVectorFormats.test.ts -t 'negative-Z HATCH'
```

On `e390db3b8`, the test failed during `lib.fromDXF` with
`feature.kernel-failed` because the importer required a +Z normal at line 19
of this drawing. The regression checks world bounds, hole centres, topology
and measured volume after the import and extrusion.

[`verification.json`](./verification.json) records the source hashes,
invocation, measurements and encoding settings. Visual inspection used
decoded MP4 frames at 2 and 7 seconds. The evidence covers local OCCT replay
and B-rep validation.

See the [DXF import guide](../../guide/import-dxf-profile.md).
