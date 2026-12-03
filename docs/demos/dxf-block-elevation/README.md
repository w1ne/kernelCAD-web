# DXF block elevation

This local replay imports a mounting plate whose outline and bore are defined
in a block. It tries two raised copies of the drawing: one with the `INSERT`
at Z = +5 mm and one with the block-local `CIRCLE` centre at Z = +6 mm.
`lib.fromDXF` reports the block or entity, line, and stored Z for each copy.
The replay then imports the zero-elevation drawing and extrudes the plate.

- [12-second MP4](demo.mp4)
- [Flat drawing](../../../examples/interoperability/dxf-block-elevation/mounting-plate.dxf), [raised reference](../../../examples/interoperability/dxf-block-elevation/raised-insert.dxf), and [raised bore](../../../examples/interoperability/dxf-block-elevation/raised-hole.dxf)
- [KernelCAD source](../../../examples/interoperability/dxf-block-elevation/import-block.kcad.ts)
- [Capture source](capture.mts) and [diagnostics, measurements, and capture settings](verification.json)

The flat import is one valid 20 × 10 × 3 mm plate at (100, 50, 0) with a
Ø4 mm through-bore. OCCT measures **562.301 mm³**, equal to the analytic
`(20 × 10 − 4π) × 3` mm³. This is local B-rep validation, not a hosted
deployment check.

Before the fix, both raised copies imported successfully and silently became
a flat plate at Z = 0. The current diagnostics are:

```text
INSERT at line 77: insertion point Z 5 leaves the XY plane.
CIRCLE at line 55: center Z 6 in object coordinates puts the curve outside the XY plane.
```

Run the capture from the repository root with Node.js, the installed project
dependencies, and `ffmpeg` and `ffprobe` on `PATH`.

```sh
node --import tsx docs/demos/dxf-block-elevation/capture.mts
npx vitest run src/kernel/import/importDxf.test.ts -t 'block-local|INSERT whose insertion|block whose base'
```
