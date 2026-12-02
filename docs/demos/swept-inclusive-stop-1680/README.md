# Swept collision at the upper limit

This local replay calls `verify({ check: 'swept-collision', joint: 'swing', range: [0, 25, 15] })` on the [hinge stop fixture](../swept-refinement-only-contacts-1680/hinge-stop.kcad.ts). The requested sweep intentionally extends past the model's authored 15° limit.

On baseline `5769de251`, the sweep checked two poses, stopped at 15° and returned `ok: true` with no contacts. The repaired sweep checks 0°, 15° and 25°. It returns `ok: false` and measures 6 mm³ of overlap between the bar and pin at 25°. Six bisections narrow the overlap entry bracket to 0.15625°.

Watch the [nine-second MP4 replay](demo.mp4), see its [decoded frames](visual-inspection.png), or inspect the [recorded result and source hashes](verification.json). The replay covers sampled CAD geometry validation in the local engine.

## Reproduce the replay

Run from the repository root with project dependencies, Python Pillow, FFmpeg and DejaVu Sans installed.

```sh
node --import tsx docs/demos/swept-inclusive-stop-1680/capture-demo.mts
python3 docs/demos/swept-inclusive-stop-1680/render-demo.py
```
