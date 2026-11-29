# Unknown pose after a closed-loop sweep stop

This bundle shows the over-center latch cookbook sweep. It reaches handle 4°,
then the loop solver stops at the requested 6° pose. The result lists that pose
under `walks[].unknown` and marks the check incomplete; it does not read the
unreachable pose as clear.

## Reproduce

From the repository root:

```sh
sh docs/demos/swept-loop-unknown-20261129/render-demo.sh
```

The capture calls `checkSweptCollisionTool` against
`src/agent/skills/kernelcad-kinematic/cookbook/06-over-center-latch-reachable.kcad.ts`
with `joint: handle` and `range: [-20, 120, 2]`. The render reads the actual
`verification.json` result and creates a 10-second, 1280×720 H.264 video at
24 fps. `visual-inspection.png` shows three frames sampled from the MP4.

## Evidence

- `capture-demo.mts`: actual local engine invocation and source hash capture.
- `verification.json`: request, measured tool result, and source identity.
- `render-demo.py` plus `render-demo.sh`: video source and exact invocation.
- `video.json`: `ffprobe` output for the generated MP4.
- `visual-inspection.png`: contact sheet inspected from the encoded video.

This is local source validation. It does not verify deployed behavior or
hardware acceptance.
