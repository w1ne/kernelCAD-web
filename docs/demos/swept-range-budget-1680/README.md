# Swept collision range size

The [eight-second MP4](demo.mp4) replays local MCP `verify` on the [hinge stop fixture](../swept-refinement-only-contacts-1680/hinge-stop.kcad.ts). The range `[0, 1, 1e-10]` is refused with `feature.invalid-args` before allocation; `[0, 25, 15]` checks three coarse poses and measures a 6 mm³ bar–pin overlap at 25°. This is local sampled CAD validation, not deployed behavior, dynamic simulation or hardware acceptance.

The [verification transcript](verification.json) records the actual MCP requests, responses and source hashes. On the base revision, the focused regression for the first range raised `RangeError: Invalid array length`. The per-joint limit is 2,000 coarse poses, including endpoints; explicit sample lists are separate.

Reproduce with Node 24, dependencies, Pillow, FFmpeg and DejaVu Sans:

```sh
npm run build:cli:bundle
node docs/demos/swept-range-budget-1680/capture-demo.mts
python3 docs/demos/swept-range-budget-1680/render-demo.py
ffmpeg -v error -i docs/demos/swept-range-budget-1680/demo.mp4 -f null -
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,nb_frames,duration -of json docs/demos/swept-range-budget-1680/demo.mp4
```
