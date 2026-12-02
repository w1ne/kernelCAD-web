# A hinge collision found during refinement

The local sweep checks `swing` from 0° to 90° at 15° intervals. Refining the bar–base contact boundary catches an overlap between the bar and pin. The recorded maximum is 6 mm³ at 26.25°. The sweep reports that pair and pose in both `walks[].overlaps` and `collidingPoses`.

Watch the [nine-second replay](demo.mp4) or inspect the [recorded result and source hashes](verification.json). The [frame contact sheet](visual-inspection.png) and [video metadata](video.json) come from the encoded MP4.

## Replay

From the repository root, with the project dependencies, Python Pillow, FFmpeg and DejaVu Sans installed:

```sh
node --import tsx docs/demos/swept-refinement-only-contacts-1680/capture-demo.mts
python3 docs/demos/swept-refinement-only-contacts-1680/render-demo.py
```

The capture invokes `verify({ check: 'swept-collision' })` with [this hinge fixture](hinge-stop.kcad.ts) and writes the actual local result. The sweep deliberately extends beyond the model's authored 15° stop. The video reads that result and shows the coarse grid, the refinement hit, and the reported contact. The evidence covers local CAD geometry validation. Production behavior and hardware were outside this replay.
