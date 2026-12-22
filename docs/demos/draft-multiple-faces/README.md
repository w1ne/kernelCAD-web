# Multi-face draft demo

[Watch the 9-second MP4](demo.mp4). The frames are generated from local OCCT
measurements, not from a deployed browser session.

## Result

`Shape.draft(angleDeg, { face, ... })` now accepts an array of faces. One
feature tapers every selected face about one pull direction and one neutral
plane, recording `inputs.face`, `face_2`, `face_3`, … Before, `face` took a
single selector: an array was rejected as a malformed FaceQuery, so a moulded
box needed one `.draft()` call per wall.

On a 40 × 30 × 20 box with all four side walls drafted 5° about the bottom
plane and pulled along +Z:

- The top face shrinks 3.500 mm per axis to 36.500 × 26.500 mm. Each wall
  leans in by 20·tan 5° = 1.750 mm.
- The solid shrinks from 24 000 mm³ to 21 631.963 mm³, matching the analytic
  integral of (40 − 2tz)(30 − 2tz) over z = 0…20.
- A loop of four single-face `.draft()` calls builds the same 21 631.963 mm³
  solid, from the same valid B-rep. The multi-face feature records the four
  inputs and produces one valid solid with six faces.

The faces must share the requested pull direction. With no `pullDir`, the
lowerer derives the direction from the first selected face, exactly as the
single-face form does. A face parallel to that direction still fails with
`feature.draft.failed`; an unknown option key, an empty face array, or a
non-string array entry fails with `feature.invalid-args`.

## Reproduce

From the repository root:

```sh
npx tsx docs/demos/draft-multiple-faces/capture.mts
npx vitest run tests/integration/modeling/draftMultipleFaces.test.ts \
  tests/integration/modeling/draftNeutralPlane.test.ts \
  tests/unit/backends/occt/draft.test.ts \
  src/modeling/draftOptions.test.ts \
  src/agent/mcp/edits/shapeDraft.test.ts --reporter=dot
```

The fixture is [`draft-multiple-faces.kcad.ts`](draft-multiple-faces.kcad.ts).
It drafts the four side walls of a 40 × 30 × 20 box in one call.

[`behavior-removed-test.log`](behavior-removed-test.log) is the integration
run with the multi-face lowerer removed (only `face` resolved): 2 of 4 tests
fail, with the two-face volume at 23 720.634 mm³ instead of 23 441.268 mm³ and
the four-face volume at 23 720.634 mm³ instead of 23 035.226 mm³.
[`tests.log`](tests.log) is the passing run: 38 tests in 5 files.

## MP4

The three 1280 × 720 PNG frames were encoded with:

```sh
ffmpeg -y -framerate 1/3 -start_number 1 \
  -i docs/demos/draft-multiple-faces/frames/frame-%02d.png \
  -vf 'fps=24,format=yuv420p' -t 9 -an \
  -c:v libx264 -profile:v high -crf 19 -movflags +faststart \
  docs/demos/draft-multiple-faces/demo.mp4
```

`ffprobe` reports H.264, 1280 × 720, `yuv420p`, 24 fps, 9 seconds. The encoded
frames were inspected. The video shows the vertical box, the four-wall draft
with the inset top face, and the one-call result beside the four-call loop.

This bundle records local model validation only. It makes no deployed-behavior,
simulation or hardware-acceptance claim.
