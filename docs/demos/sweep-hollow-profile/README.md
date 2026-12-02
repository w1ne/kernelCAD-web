# Sweep a hollow elbow

[Watch the 12-second demo](./demo.mp4). It shows the annular sketch section, the
swept elbow, and both open ends, rendered from the geometry built by local OCCT.

[`elbow.kcad.ts`](./elbow.kcad.ts) sweeps an 8 mm outside diameter, 6 mm bore
around a 90° bend with a 6 mm centreline radius. The two end faces each have one
opening and a 21.9911 mm² material area. The result is one valid B-rep solid
with a measured volume of 1262.8368 mm³, matching the analytic volume.

## Replay and verify

```sh
node --import tsx docs/demos/sweep-hollow-profile/capture-demo.mts
npx vitest run tests/integration/modeling/sweepHollowProfile.test.ts
```

The regression's elbow fixture reported `feature.kernel-failed`
(`SWEEP_MULTI_FACE_PROFILE`) on `develop` at `b32a7bd75`. It now checks one solid,
full BRepCheck validity, volume and the profile at both open ends.

[`verification.json`](./verification.json) records the source hash, measured
geometry, tessellation settings and MP4 hash. FFprobe confirmed H.264 at
1280 × 720, 24 fps. Decoded frames from all three stages were inspected for
legible captions, a clear annular section and visible openings on the elbow.
The capture covers local model replay and validation. Deployment, physics
simulation and hardware acceptance are outside this evidence.

See the [sweep guide](../../guide/swept-elbow-bend-radius.md) for the modelling
workflow and section constraints.
