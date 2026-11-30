# Binary DXF profile import demo

[Watch the MP4 demo](demo.mp4) for the checked-in binary DXF plate flowing
through `lib.fromDXF`, extrusion, and a through-hole subtraction. The result is
a valid local OCCT solid with volume `1143.451332235 mm³` and bounds
`[0, 0, 0]` to `[30, 20, 2] mm`.

- Capture source and exact command: [capture.mts](capture.mts),
  `timeout 180s npx tsx docs/demos/binary-dxf-import/capture.mts`
- Input model and binary fixture: [example](../../../examples/interoperability/dxf-binary/README.md)
- Machine-readable source hashes, measurements, encoder settings and MP4 probe:
  [verification.json](verification.json)
- Test command, regression evidence and scope: [verification.md](verification.md)
- Frames extracted from the final MP4 for visual review:
  [import frame](review-frame-import.png), [result frame](review-frame-result.png)

The MP4 is a local API replay and OCCT geometry validation. It does not show
simulation, deployed behavior, or hardware acceptance.
