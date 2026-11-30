# Exact witness for a non-convex swept overlap

This bundle runs the local swept-collision tool on an L-shaped common volume.
The exact overlap measures 36 mm³; its 10 × 10 mm bounding box has a midpoint
outside both legs. The report's witness is taken from the common B-rep and
checked against the authored L geometry.

## Reproduce

From the repository root:

```sh
sh docs/demos/swept-overlap-witness-20261130/render-demo.sh
```

The capture runs `checkSweptCollisionTool` on
[`nonconvex-overlap.kcad.ts`](nonconvex-overlap.kcad.ts) for the `plunge` joint
over `[0, 1] mm` at a `0.04 mm` step, with a `0.01 mm³` collision cutoff. The
renderer reads the measured `verification.json` and writes an 8-second,
1280×720 H.264 demo at 24 fps.

## Evidence

- `nonconvex-overlap.kcad.ts`: authored two-part regression geometry.
- `settings.json`: exact capture and video settings.
- `capture-demo.mts`: local tool invocation and measured result capture.
- `verification.json`: source hash, request, measured volumes/bounds/witness,
  diagnostics, and claim limits.
- `render-demo.py` and `render-demo.sh`: video source and invocation.
- `swept-overlap-witness.mp4`: short visual walkthrough of the report.
- `visual-inspection.png` and `video.json`: inspected frames and encoded video
  properties.

The bundle shows local geometry validation only. It does not establish deployed
behavior, dynamic physics simulation, or hardware acceptance.
