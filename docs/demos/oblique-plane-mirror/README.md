# Oblique plane mirror demo bundle

[`demo.mp4`](demo.mp4) replays the cookbook model at
[`examples/cookbook-parity/oblique-plane-mirror.kcad.ts`](../../../examples/cookbook-parity/oblique-plane-mirror.kcad.ts): first the extruded half-profile, then the joined mirror result and a short turntable.

- [Capture source](capture.mts) rebuilds the model with local OCCT and software-renders its actual feature-mesh triangles. It does not launch a browser or use a GPU.
- [Settings](settings.json) records video dimensions, timing, encoding, and renderer.
- [Verification](verification.json) records local diagnostics, B-rep validity, solids, bounds, and volume.
- [Hero frame](hero-frame.png) and [video contact sheet](video-contact-sheet.png) are visual review artifacts.

Reproduce from the repository root with dependencies and `ffmpeg` installed:

```sh
timeout 300s npx tsx docs/demos/oblique-plane-mirror/capture.mts
```

The real geometry regression is `src/modeling/capture/obliqueMirror.test.ts`. Its fixture and test were committed first at baseline `95d4c04a6`; running `npx vitest run src/modeling/capture/obliqueMirror.test.ts` there failed in `Shape.mirror()` with `feature.invalid-args`, because `{ origin, normal }` was rejected before OCCT lowering. After the implementation, that test checks the valid B-rep, single-solid union, volume, and bounds.

The half-profile measures `2,368 mm³`; the mirrored result measures `4,736 mm³` and is one valid B-rep solid. The orange edge marks the intersection of the oblique plane `x + y = 1` with the top face. The video reports local replay and geometry validation only; it does not show deployed behavior, simulation, or hardware acceptance.
