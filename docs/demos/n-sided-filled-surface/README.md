# N-sided filled surface demo

[Watch the 9-second MP4](demo.mp4). The frames are schematic views of the real
lowered model; every number comes from local OCCT measurements.

## Result

`surfaceFromBoundary(curves)` now fills a closed loop of **3 or more** boundary
curves, in walk order. Before this change the API required exactly four curves:
a triangle was rejected with `feature.surface-from-boundary.too-few-curves` and
a five-sided loop with `feature.surface-from-boundary.too-many-curves`.

On a planar five-edge loop with vertices

```
(0,0) (60,0) (75,30) (30,60) (-20,30)  mm
```

- the filled patch is one NURBS face with a **3750.000 mm²** area, equal to the
  polygon shoelace area;
- `thicken(3)` yields **one valid solid** of **11250.000 mm³**, equal to
  `3750 mm² × 3 mm`;
- the solid spans `z = 0…3 mm`. The recorded bounding box is the conservative
  OCCT box of the filled face, so its X/Y extents come from the underlying
  surface poles, not from the trimmed boundary.

The loop contract is unchanged: each curve must start where the previous one
ends, and the last must end at the first, within 1e-6 mm. `opts.continuity`
takes a single grade for every edge or one grade per curve. A loop with more
than 64 edges is refused before the kernel runs. The historical four-curve
bottom/right/top/left call and its length-4 continuity array still work.

## Reproduce

From the repository root:

```sh
npx tsx docs/demos/n-sided-filled-surface/capture.mts
npx vitest run tests/integration/filledSurfaceNBoundary.test.ts \
  tests/unit/capture/surfaceFromBoundary.test.ts \
  tests/unit/mcp/edits/addSurfaceFromBoundary.test.ts \
  tests/integration/mcp/addSurfaceFromBoundary.test.ts \
  tests/unit/capture/surfaceSweepRecords.test.ts \
  tests/unit/backends/occt/coonsPatchLowerer.test.ts \
  tests/unit/diagnostics/registryProjectionSnapshot.test.ts \
  tests/integration/mcp/listApi.driftSentinel.test.ts --reporter=dot
```

The fixture is [`n-sided-filled-surface.kcad.ts`](n-sided-filled-surface.kcad.ts).
[`behavior-removed-test.log`](behavior-removed-test.log) is the new test run
with the four-curve gate restored: all 7 tests fail. [`tests.log`](tests.log)
is the passing run: 52 tests in 8 files.

## MP4

The three 1280 × 720 PNG frames were encoded with:

```sh
ffmpeg -y -framerate 1/3 -start_number 1 \
  -i docs/demos/n-sided-filled-surface/frames/frame-%02d.png \
  -vf 'fps=24,format=yuv420p' -t 9 -an \
  -c:v libx264 -profile:v high -crf 19 -movflags +faststart \
  docs/demos/n-sided-filled-surface/demo.mp4
```

`ffprobe` reports H.264, 1280 × 720, `yuv420p`, 24 fps, 9 seconds. The encoded
frames were inspected. The video shows the five open boundary curves, the one
filled patch, and the thickened valid solid with its measured volume.

This bundle records local model validation only. It makes no deployed-behavior,
simulation or hardware-acceptance claim.
