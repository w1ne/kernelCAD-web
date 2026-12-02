# Import a HATCH spline with omitted weights

[Watch the 10-second MP4](demo.mp4). The local replay loads the DXF with
`lib.fromDXF`, extrudes the returned sketch by 3 mm, and shows the imported
opening from the top and at an angle.

The [source DXF](../../../examples/interoperability/dxf-hatch/hatch-spline-weight-plate.dxf)
contains a 40 × 28 mm HATCH outline and a quarter-circle opening with a
12 mm radius. The spline stores the middle weight, √½, and omits the two end
weights, which default to 1. The
[example model](../../../examples/interoperability/dxf-hatch/import-hatch-spline-weight-plate.kcad.ts)
extrudes the profile in a single operation.

OCCT reports one valid solid. Each cap has one inner wire with a
B-spline arc and two straight edges. The arc measures 6π mm, and the solid
volume matches `3 × (40 × 28 − 36π)` mm³.

Decoded frames at 2 and 7 seconds show both straight sides and the curved
edge of the opening. The angled view also shows the thickness of the plate
and the inside wall of the cutout.

The replay uses the software renderer on the measured OCCT model. Run from
the repository root with FFmpeg installed.

```sh
node --import tsx docs/demos/dxf-hatch-spline-weight-defaults/capture.mts
```

[Capture source](capture.mts) · [Settings, geometry and video metadata](verification.json)
