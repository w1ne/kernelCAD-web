# DXF 2D polyline elevation

This local replay imports a mounting plate whose outline is an `LWPOLYLINE`
and whose rounded slot is a legacy 2D `POLYLINE`. It tries two copies of the
drawing, one with the outline at +6 mm and one with the slot at −4 mm.
`lib.fromDXF` reports the entity, line, and elevation for each copy. The
replay then imports the zero-elevation drawing and extrudes the plate.

- [12-second MP4](demo.mp4)
- [DXF drawing](../../../examples/interoperability/dxf-2d-polyline-elevation/mounting-plate.dxf) and [KernelCAD source](../../../examples/interoperability/dxf-2d-polyline-elevation/import-mounting-plate.kcad.ts)
- [Capture source](capture.mts) and [diagnostics, measurements, and capture settings](verification.json)

OCCT validates one 56 × 32 × 3 mm solid at **4858.354 mm³**. Both planar
caps have the same two openings, a 6 mm wide slot with 14 mm between its
centers and a Ø6 mm bore. This is local B-rep validation.

Run the capture from the repository root with Node.js, the installed project
dependencies, and `ffmpeg` and `ffprobe` on `PATH`.

```sh
node --import tsx docs/demos/dxf-2d-polyline-elevation/capture.mts
npx vitest run src/modeling/parts/fromVectorFormats.test.ts -t '2D polyline mounting plate'
```
