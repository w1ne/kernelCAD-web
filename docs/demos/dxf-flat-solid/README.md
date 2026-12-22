# Import a flat DXF SOLID mounting plate

The [10-second MP4](demo.mp4) replays a local `lib.fromDXF` import and
extrusion. The drawing stores a trapezoid as a DXF `SOLID` with a `-Z`
extrusion direction and two independent bore circles. The importer maps the
trapezoid into negative world X so both bore profiles fall within the outline.

- [DXF drawing](../../../examples/interoperability/dxf-flat-solid/mounting-plate.dxf)
- [KernelCAD model](../../../examples/interoperability/dxf-flat-solid/import-mounting-plate.kcad.ts)
- [Capture source](capture.mts)
- [Measurements, settings, and checksums](verification.json)
- [Regression output](test-results.txt)

OCCT validates one 40 × 20 × 4 mm solid with four outer edges and
two through-bores of Ø6 and Ø8 mm. Its measured volume is 2365.841 mm³.
The top view shows both bores and the trapezoid's unequal sides. The oblique
view shows the plate thickness and the bore walls.

Reproduce the local replay from the repository root with Node 24 and FFmpeg.

```sh
node --import tsx docs/demos/dxf-flat-solid/capture.mts
```

See the [DXF import guide](../../guide/import-dxf-profile.md).
