# Import a big-endian PLY bracket

[The 8-second MP4](./demo.mp4) presents a local replay of `lib.fromPLY` reading
a closed binary big-endian L-bracket, then cutting a 4 mm through-hole. The
geometry shown comes from the OCCT tessellation captured during that replay.
The two extracted video frames, [source](./source-frame.png) and
[result](./poster.png), were visually inspected after encoding.

The fixture is a byte-order conversion of the retained ASCII bracket: 12
vertices, eight planar polygon faces, and two non-convex caps. The replay
measured a valid single solid with 40 × 30 × 5 mm bounds, 3000 mm³ volume,
and 1900 mm² surface area. The drilled solid remained valid and removed
62.83185 mm³, matching 20π mm³. Full measurements, fixture and implementation
hashes, and diagnostics are in [evidence.json](./evidence.json); captured
meshes are in [geometry.json](./geometry.json). This fixture-specific evidence
does not establish support for arbitrary PLY meshes.

Reproduce from the repository root:

```sh
node docs/demos/fromply-big-endian/generate-fixture.mjs
KCAD_PLY_DEMO_DIR=docs/demos/fromply-big-endian node --import tsx docs/demos/fromply-l-bracket/capture-demo.mts
KCAD_PLY_DEMO_DIR=docs/demos/fromply-big-endian node --import tsx docs/demos/fromply-l-bracket/make-video.mts
npx --no-install vitest run src/kernel/backends/occt/importPly.test.ts src/modeling/backends/occt/fromPLY.test.ts
```

The [generator](./generate-fixture.mjs), [binary fixture](./l-bracket.ply),
and [modeling script](./import-l-bracket.kcad.ts) are retained. The capture
and video programs are shared with the [original bracket replay](../fromply-l-bracket/README.md);
[video-evidence.json](./video-evidence.json) records encoding settings and the
MP4 hash. This is local API replay and OCCT recompute, not solver simulation,
deployed behavior, or hardware acceptance. The separate point-cloud scan reader
continues to reject big-endian PLY.
