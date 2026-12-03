# Swept collision range validation

The [nine-second MP4](demo.mp4) replays the local MCP `verify` tool against the [hinge stop fixture](../swept-refinement-only-contacts-1680/hinge-stop.kcad.ts). It shows the reversed range, the structured argument error, and the collision measured after correcting the range.

On baseline `2675d7ac8`, `[25, 0, 15]` returned `ok: true` with zero checked poses. A zero step raised an MCP request error. With validation, both return `feature.invalid-args`. On the same hinge, `[0, 25, 15]` still checks three coarse poses and reports 6 mm³ of overlap between the bar and pin at 25°. The descending control `[25, 0, -15]` reaches the final pose at 0°, and the fixed-pose control `[25, 25, 15]` checks one pose. Both measure the same overlap at 25°.

The [baseline transcript](baseline.json) and [verification transcript](verification.json) record the local CLI arguments, source hashes and MCP responses. The measurements cover sampled CAD geometry.

## Reproduce the replay

Run from the repository root with Node.js 24, project dependencies, Python Pillow, FFmpeg and DejaVu Sans installed.

```sh
npm run build:cli:bundle
node docs/demos/swept-range-input-1680/capture-demo.mts
python3 docs/demos/swept-range-input-1680/render-demo.py
ffmpeg -v error -i docs/demos/swept-range-input-1680/demo.mp4 -f null -
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,nb_frames,duration -of json docs/demos/swept-range-input-1680/demo.mp4
```

For baseline capture, build the CLI and run the same capture source with `--baseline` against `2675d7ac8`.
